import crypto from "node:crypto";
import { defaultClientProfileRegistry } from "./client-profiles.js";
import { jsonStringUtf8Bytes } from "./media-utils.js";
import {
  deepSanitizeClientSystemPrompt,
  extractCompactCustomSkillsFromRaw,
  normalizeSystemReminderTagsForUpstream,
  sanitizeClientSystemPromptForQuick,
  trimRedundantIdeBoilerplateWhenToolsActive,
} from "./tool-bridge.js";
import type { SanitizeClientSystemPromptMode } from "./types.js";

export interface SystemPromptStrategyContext {
  /** System prompt text (after billing-header stripping). */
  readonly sysText: string;
  /** Original raw system prompt before transformations. */
  readonly rawSystemPrompt: string;
  /** Whether client-defined tools or tool-bridge instructions are active on this turn. */
  readonly hasTools: boolean;
  /** True when invoked during an automatic hijack retry (`forceStripSystemPrompt`) rather than explicit `strip` mode. */
  readonly preserveDeferredToolSearch?: boolean;
}

export interface SystemPromptStrategyCompaction {
  reason: "ide_boilerplate_trimmed" | "whitelist_ide_diet";
  beforeBytes: number;
  afterBytes: number;
}

export interface SystemPromptStrategyResult {
  readonly sysText: string;
  readonly compactionEvent?: SystemPromptStrategyCompaction;
}

/**
 * Pluggable strategy contract for transforming client-supplied `systemPrompt` text
 * according to `SANITIZE_CLIENT_SYSTEM_PROMPT` (`false` | `true` | `whitelist` | `strip`).
 *
 * Each mode lives in its own isolated class so rules can be tuned, replaced, or removed
 * cleanly without touching the streaming `<tool_call>` parser or execution engine.
 */
export interface SystemPromptStrategy {
  readonly mode: SanitizeClientSystemPromptMode;
  readonly id: string;
  readonly summary: string;
  transform(ctx: SystemPromptStrategyContext): SystemPromptStrategyResult;
}

const MAX_WHITELIST_CACHE = 64;
const whitelistPromptCache = new Map<string, { text: string; isForeignIdeWrapper: boolean }>();

function truncateAtLineBoundary(text: string, maxChars: number): string {
  const trimmed = text.trim();
  if (trimmed.length <= maxChars) return trimmed;
  let end = maxChars;
  if (end > 0 && end < trimmed.length) {
    const prev = trimmed.charCodeAt(end - 1);
    const next = trimmed.charCodeAt(end);
    if (prev >= 0xd800 && prev <= 0xdbff && next >= 0xdc00 && next <= 0xdfff) {
      end -= 1;
    }
  }
  const sliced = trimmed.slice(0, end);
  const lastNl = sliced.lastIndexOf("\n");
  if (lastNl > Math.floor(maxChars * 0.5)) {
    return sliced.slice(0, lastNl).trimEnd();
  }
  return sliced.trimEnd();
}

export function looksLikeForeignCodingIdeSystemPrompt(raw: string): boolean {
  return defaultClientProfileRegistry.isForeignCodingIdePrompt(raw);
}

export function extractDeferredToolSearchBlock(rawSystemPrompt: string): string {
  if (!rawSystemPrompt) return "";
  const match =
    /(?:^|\n)(The following deferred tools are now available via ToolSearch[^\n]*\n[\s\S]+?)(?=\n\n|$)/i.exec(
      rawSystemPrompt,
    );
  if (!match?.[1]) return "";
  return truncateAtLineBoundary(match[1], 4800);
}

const SIBLING_IDE_BOUNDARY_INNER =
  "(?:Contents of |Instructions from:|The following (?:deferred tools|skills)\\b|={4,}|<(?:environment_context|user_info|user_information|system-reminder|skills|skills_instructions|mcp_servers|workspace_context|mode_instructions|memories|user_rules|project_rules|workspace_rules|cursor_rules_context|custom_instructions)\\b|<\\/(?:system-reminder|instructions|user_instructions|project_instructions|workspace_instructions|context|claude_md)>|#[ \\t]+(?:Environment|Doing tasks|Executing actions|Using your tools|Tone and style|Tool usage|Tool Guidelines|Tool definitions|Available Tools|Output efficiency|How you work|AGENTS\\.md spec|Task Management|System)[ \\t]*(?=\\r?\\n|$))";

const SIBLING_IDE_BOUNDARY = `(?=\\n${SIBLING_IDE_BOUNDARY_INNER}|$)`;

/** Hard scan ceiling (512KB) & match caps for whitelist rule extraction to guarantee O(n) latency even on multi-MB floods. */
const MAX_WHITELIST_SCAN_CHARS = 512_000;
const MAX_RULE_MATCHES_PER_PATTERN = 64;
const MAX_KEPT_WHITELIST_BLOCKS = 64;

/**
 * Strictly O(n) linear-time XML block extractor using `indexOf` on the lowercased text.
 * Immune to O(n^2) regex backtracking when adversarial inputs contain thousands of unclosed opening tags:
 * if no closing tag exists ahead of `bodyStart`, scanning terminates immediately.
 */
function extractLinearXmlTagBlocks(
  text: string,
  asciiLowerText: string,
  openTagRe: RegExp,
  closeTagLowerPrefix: string,
  opts: { maxMatches: number; wholeMatch?: boolean; closeRequiresGt?: boolean },
): Array<{ start: number; end: number; content: string }> {
  if (!asciiLowerText.includes(closeTagLowerPrefix)) return [];
  const out: Array<{ start: number; end: number; content: string }> = [];
  openTagRe.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = openTagRe.exec(text)) && out.length < opts.maxMatches) {
    const start = m.index;
    const bodyStart = m.index + m[0].length;
    let closeIdx = -1;
    let end = -1;
    let searchPos = bodyStart;
    while (searchPos < asciiLowerText.length) {
      const idx = asciiLowerText.indexOf(closeTagLowerPrefix, searchPos);
      if (idx === -1) break;
      if (opts.closeRequiresGt) {
        const afterPrefix = asciiLowerText[idx + closeTagLowerPrefix.length];
        if (afterPrefix !== ">" && afterPrefix !== "[") {
          searchPos = idx + closeTagLowerPrefix.length;
          continue;
        }
        const gtIdx = text.indexOf(">", idx + closeTagLowerPrefix.length);
        if (gtIdx === -1 || gtIdx - idx > 256) break;
        closeIdx = idx;
        end = gtIdx + 1;
        break;
      }
      closeIdx = idx;
      end = idx + closeTagLowerPrefix.length;
      break;
    }
    if (closeIdx === -1 || end === -1) break;
    const content = opts.wholeMatch ? text.slice(start, end) : text.slice(bodyStart, closeIdx);
    out.push({ start, end, content });
    openTagRe.lastIndex = end;
  }
  return out;
}

/**
 * Whitelist IDE System Prompt Diet (`SANITIZE_CLIENT_SYSTEM_PROMPT=whitelist`):
 * - For non-IDE custom API prompts (e.g., bespoke business personas with custom tools), preserves
 *   the caller's system prompt intact (only applying minimal safe identity/reminder cleanup).
 * - For heavy third-party coding IDE/CLI wrappers (Codex CLI ~19.7KB, Claude Code 2.1.x ~12-28KB,
 *   Cursor, Windsurf, Cline, Roo, Kilo, OpenCode, ZCode, DeepSeek Harness, Antigravity/Gemini/Copilot),
 *   drops foreign IDE identity & redundant tool manuals and keeps ONLY:
 *     1. Workspace environment (`cwd`, `Platform`, `Shell`, `<environment_context>`, `<user_info>`, `<user_information>`, `<workspace_context>`);
 *     2. User-authored project/global rules (`CLAUDE.md`, `CLAUDE.local.md`, `.claude/rules`, `MEMORY.md`,
 *        `AGENTS.md`, `AGENTS.override.md`, `AGENTS.local.md`, `.cursor/rules`, `.cursorrules`,
 *        `.windsurf/rules`, `.windsurfrules`, `global_rules.md`, `.clinerules`, `.cline/rules`, `.roo/rules`, `.roorules`,
 *        `.kilo/rules`, `.kilocode/rules`, `GEMINI.md`, `.agents/rules`, `.agent/rules`,
 *        `.github/copilot-instructions.md`, `.github/instructions/`, `Instructions from:`, `# AGENTS.md instructions for`,
 *        `<user_rules>`, `<project_rules>`, `<workspace_rules>`, `<cursor_rules_context>`, `<custom_instructions>`,
 *        `<RULE[...]>`, `<mode_instructions>`, `<memories>`, `USER'S CUSTOM INSTRUCTIONS`, `# claudeMd`, custom `# Rules`);
 *     3. Deferred `ToolSearch` index (if present);
 *     4. Custom user-installed workspace skills (folded & stripped of built-in IDE meta-skills).
 */
export function extractWhitelistClientSystemPrompt(systemPrompt: string): {
  text: string;
  isForeignIdeWrapper: boolean;
} {
  const raw = systemPrompt.trim();
  if (!raw) return { text: "", isForeignIdeWrapper: false };

  const cacheKey = crypto
    .createHash("sha256")
    .update(`v${defaultClientProfileRegistry.getVersion()}\0`)
    .update(raw)
    .digest("hex");
  const cached = whitelistPromptCache.get(cacheKey);
  if (cached) {
    whitelistPromptCache.delete(cacheKey);
    whitelistPromptCache.set(cacheKey, cached);
    return { ...cached };
  }

  const storeCache = (result: { text: string; isForeignIdeWrapper: boolean }) => {
    if (whitelistPromptCache.size >= MAX_WHITELIST_CACHE) {
      const oldest = whitelistPromptCache.keys().next().value;
      if (oldest) whitelistPromptCache.delete(oldest);
    }
    whitelistPromptCache.set(cacheKey, result);
    return { ...result };
  };

  if (!looksLikeForeignCodingIdeSystemPrompt(raw)) {
    return storeCache({
      text: sanitizeClientSystemPromptForQuick(raw, true),
      isForeignIdeWrapper: false,
    });
  }

  const kept: string[] = [];
  const keptHashes = new Set<string>();
  const pushUnique = (block: string) => {
    if (kept.length >= MAX_KEPT_WHITELIST_BLOCKS) return;
    const clean = block.trim();
    if (!clean) return;
    const normalized = clean.replace(/\r\n/g, "\n").replace(/[ \t]+$/gm, "");
    const fp = crypto.createHash("sha256").update(normalized).digest("hex");
    if (!keptHashes.has(fp)) {
      keptHashes.add(fp);
      kept.push(clean);
    }
  };

  const scanText = raw.length > MAX_WHITELIST_SCAN_CHARS ? raw.slice(0, MAX_WHITELIST_SCAN_CHARS) : raw;
  // ASCII-only lowercasing guarantees 1:1 UTF-16 index parity with `scanText` (even with Turkish `İ` U+0130).
  const scanLower = scanText.replace(/[A-Z]/g, (c) => c.toLowerCase());

  // 1. Concise workspace environment lines & <environment_context>/<user_info>/<user_information>/<workspace_context>
  const envLineRe =
    /^(?:Primary working directory|Working directory|Current working directory|cwd|Platform|OS Version|Operating System|OS|Default Shell|Shell|Home Directory|Is directory a git repo|Today's date|Current date|Git branch):/i;
  const envLines: string[] = [];
  for (const line of scanText.split("\n")) {
    const t = line.trim();
    if (envLineRe.test(t) || /^<cwd>.*<\/cwd>$/i.test(t)) {
      envLines.push(t);
      if (envLines.length >= 48) break;
    }
  }
  const envXmlTags = ["environment_context", "user_info", "user_information", "workspace_context"] as const;
  for (const tag of envXmlTags) {
    const blocks = extractLinearXmlTagBlocks(
      scanText,
      scanLower,
      new RegExp(`<${tag}>`, "gi"),
      `</${tag}>`,
      { maxMatches: 16 },
    );
    for (const b of blocks) {
      const inner = truncateAtLineBoundary(b.content, 2000);
      if (inner) envLines.push(inner);
    }
  }
  if (envLines.length > 0) {
    pushUnique(`## Workspace Environment\n${Array.from(new Set(envLines)).slice(0, 24).join("\n")}`);
  }

  // 2. User-authored project/global rule blocks (explicit IDE rule containers compiled from ClientProfileRegistry)
  const coveredExplicitRanges: Array<[number, number]> = [];
  const addCoveredRange = (start: number, end: number) => {
    const last = coveredExplicitRanges[coveredExplicitRanges.length - 1];
    if (last && start <= last[1] + 2 && start >= last[0]) {
      last[1] = Math.max(last[1], end);
      return;
    }
    coveredExplicitRanges.push([start, end]);
  };
  const isInsideExplicitRange = (start: number, end: number): boolean =>
    coveredExplicitRanges.some(([s, e]) => start >= s && end <= e);

  // Zero-copy linear-time O(n) scanner for `Contents of <ruleFile>:\n...` blocks using `lastIndex` directly
  // on `scanText` (eliminates both regex backtracking and O(K^2) slice/range-scan amplification on header floods).
  const ruleFileRe = defaultClientProfileRegistry.getRuleFileRegex();
  if (ruleFileRe) {
    const contentsHeaderRe = /^(Contents of [^\n]{1,512})\r?\n/gim;
    const siblingBoundaryGlobalRe = new RegExp(`^${SIBLING_IDE_BOUNDARY_INNER}`, "gim");
    let hm: RegExpExecArray | null;
    let matches = 0;
    while ((hm = contentsHeaderRe.exec(scanText)) && matches < MAX_RULE_MATCHES_PER_PATTERN && kept.length < MAX_KEPT_WHITELIST_BLOCKS) {
      const headerLine = hm[1] || "";
      if (!ruleFileRe.test(headerLine)) continue;
      matches += 1;
      const mStart = hm.index;
      const bodyStart = hm.index + hm[0].length;
      siblingBoundaryGlobalRe.lastIndex = bodyStart;
      const boundaryMatch = siblingBoundaryGlobalRe.exec(scanText);
      const mEnd = boundaryMatch ? boundaryMatch.index : scanText.length;
      if (isInsideExplicitRange(mStart, mEnd)) {
        contentsHeaderRe.lastIndex = Math.max(bodyStart, mEnd);
        continue;
      }
      const blk = truncateAtLineBoundary(scanText.slice(mStart, mEnd), 12000);
      if (blk) {
        addCoveredRange(mStart, mEnd);
        pushUnique(blk);
      }
      contentsHeaderRe.lastIndex = Math.max(bodyStart, mEnd);
    }
  }

  // Strictly O(n) linear XML / `<INSTRUCTIONS>` rule containers (immune to unclosed-tag backtracking)
  const linearXmlRuleContainers: ReadonlyArray<{
    openRe: RegExp;
    closePrefix: string;
    maxChars: number;
    wholeMatch?: boolean;
    closeRequiresGt?: boolean;
  }> = [
    {
      openRe: /^#{1,3}\s*AGENTS\.md instructions for [^\n]{1,512}\r?\n/gim,
      closePrefix: "</instructions>",
      maxChars: 12000,
      wholeMatch: true,
    },
    { openRe: /<user_rules>/gi, closePrefix: "</user_rules>", maxChars: 12000 },
    { openRe: /<project_rules>/gi, closePrefix: "</project_rules>", maxChars: 12000 },
    { openRe: /<workspace_rules>/gi, closePrefix: "</workspace_rules>", maxChars: 12000 },
    { openRe: /<cursor_rules_context>/gi, closePrefix: "</cursor_rules_context>", maxChars: 12000 },
    { openRe: /<custom_instructions>/gi, closePrefix: "</custom_instructions>", maxChars: 12000 },
    {
      openRe: /<RULE\[[^\]]{0,512}\]>/gi,
      closePrefix: "</rule",
      maxChars: 12000,
      wholeMatch: true,
      closeRequiresGt: true,
    },
    { openRe: /<mode_instructions>/gi, closePrefix: "</mode_instructions>", maxChars: 8000 },
    { openRe: /<memories>/gi, closePrefix: "</memories>", maxChars: 8000 },
  ];
  for (const spec of linearXmlRuleContainers) {
    if (kept.length >= MAX_KEPT_WHITELIST_BLOCKS) break;
    const blocks = extractLinearXmlTagBlocks(scanText, scanLower, spec.openRe, spec.closePrefix, {
      maxMatches: MAX_RULE_MATCHES_PER_PATTERN,
      wholeMatch: spec.wholeMatch,
      closeRequiresGt: spec.closeRequiresGt,
    });
    for (const b of blocks) {
      if (kept.length >= MAX_KEPT_WHITELIST_BLOCKS) break;
      if (isInsideExplicitRange(b.start, b.end)) continue;
      const blk = truncateAtLineBoundary(b.content, spec.maxChars);
      if (blk) {
        addCoveredRange(b.start, b.end);
        pushUnique(blk);
      }
    }
  }

  const explicitRulePatterns: ReadonlyArray<{ re: RegExp; maxChars: number; wholeMatch?: boolean }> = [
    {
      re: new RegExp(`(?:^|\\n)(#{1,3}\\s*claudeMd\\b[\\s\\S]+?)${SIBLING_IDE_BOUNDARY}`, "gi"),
      maxChars: 12000,
    },
    {
      re: new RegExp(`(?:^|\\n)(Instructions from:[ \\t]*[^\\n]{1,512}\\n[\\s\\S]+?)${SIBLING_IDE_BOUNDARY}`, "gi"),
      maxChars: 12000,
    },
    {
      re: /(?:^|\n)(====\s*USER'S CUSTOM INSTRUCTIONS[\s\S]+?)(?=\n====|$)/gi,
      maxChars: 12000,
    },
  ];

  for (const { re, maxChars, wholeMatch } of explicitRulePatterns) {
    if (kept.length >= MAX_KEPT_WHITELIST_BLOCKS) break;
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    let matches = 0;
    while ((m = re.exec(scanText)) && matches < MAX_RULE_MATCHES_PER_PATTERN && kept.length < MAX_KEPT_WHITELIST_BLOCKS) {
      matches += 1;
      const mStart = m.index;
      const mEnd = m.index + m[0].length;
      if (isInsideExplicitRange(mStart, mEnd)) continue;
      const candidate = wholeMatch ? m[0] : (m[1] || "");
      const blk = truncateAtLineBoundary(candidate, maxChars);
      if (blk) {
        addCoveredRange(mStart, mEnd);
        pushUnique(blk);
      }
    }
  }

  // Generic `# Project Rules` / `# Workspace Conventions` / `# Memory` / `# Rules` fallback:
  // Apply IDE boilerplate rejection ONLY here, NEVER to explicit rule files above.
  const genericRuleFallbackRe = new RegExp(
    `(?:^|\\n)(#{1,3}\\s*(?:Project Rules|Workspace Conventions|Memory|Rules)\\b[^\\n]*\\n[\\s\\S]+?)${SIBLING_IDE_BOUNDARY}`,
    "gi",
  );
  let fm: RegExpExecArray | null;
  let genericMatches = 0;
  while (
    (fm = genericRuleFallbackRe.exec(scanText)) &&
    genericMatches < MAX_RULE_MATCHES_PER_PATTERN &&
    kept.length < MAX_KEPT_WHITELIST_BLOCKS
  ) {
    genericMatches += 1;
    const mStart = fm.index;
    const mEnd = fm.index + fm[0].length;
    if (isInsideExplicitRange(mStart, mEnd)) continue;
    const blk = truncateAtLineBoundary(fm[1] || "", 8000);
    if (blk && !/\b(?:apply_patch|bypassPermissions|You are Codex|You are Claude Code)\b/i.test(blk)) {
      pushUnique(blk);
    }
  }

  // 3. Deferred ToolSearch index (Claude Code MCP discovery)
  const deferred = extractDeferredToolSearchBlock(scanText);
  if (deferred) {
    pushUnique(deferred);
  }

  // 4. Custom user-installed workspace skills (folded & stripped of built-in IDE meta-skills)
  const customSkills = extractCompactCustomSkillsFromRaw(scanText);
  if (customSkills) {
    pushUnique(customSkills);
  }

  const joined = kept.join("\n\n").trim();
  if (!joined) {
    return storeCache({ text: "", isForeignIdeWrapper: true });
  }
  const cleaned = sanitizeClientSystemPromptForQuick(normalizeSystemReminderTagsForUpstream(joined), true);
  return storeCache({ text: cleaned, isForeignIdeWrapper: true });
}

/** Mode `"false"` (default): 100% verbatim on plain chat; minimal brand-collision softening on tool turns. */
export class MinimalCompatStrategy implements SystemPromptStrategy {
  readonly mode: SanitizeClientSystemPromptMode = "false";
  readonly id = "minimal_compat";
  readonly summary = "Minimal changes: verbatim on plain chat; softens conflicting IDE brand identity on tool turns.";

  transform(ctx: SystemPromptStrategyContext): SystemPromptStrategyResult {
    if (!ctx.sysText) return { sysText: "" };
    if (!ctx.hasTools) {
      return { sysText: normalizeSystemReminderTagsForUpstream(ctx.sysText) };
    }
    return { sysText: sanitizeClientSystemPromptForQuick(ctx.sysText, true) };
  }
}

/** Mode `"true"`: Deep-softens heavy IDE anti-bypass wrappers & folds high-risk skill/MCP descriptions. */
export class DeepSoftenStrategy implements SystemPromptStrategy {
  readonly mode: SanitizeClientSystemPromptMode = "true";
  readonly id = "deep_soften";
  readonly summary = "Deep-softens heavy IDE anti-bypass boilerplate & high-risk skills while preserving business rules.";

  transform(ctx: SystemPromptStrategyContext): SystemPromptStrategyResult {
    if (!ctx.sysText) return { sysText: "" };
    return { sysText: deepSanitizeClientSystemPrompt(ctx.sysText) };
  }
}

/** Mode `"whitelist"`: Keeps plain chat & bespoke business prompts intact; extracts only rules/cwd/skills/ToolSearch from heavy IDEs. */
export class WhitelistDietStrategy implements SystemPromptStrategy {
  readonly mode: SanitizeClientSystemPromptMode = "whitelist";
  readonly id = "whitelist_diet";
  readonly summary = "Allowlist diet: preserves plain chat & bespoke APIs; extracts only cwd, rules, custom skills & ToolSearch from heavy IDEs.";

  transform(ctx: SystemPromptStrategyContext): SystemPromptStrategyResult {
    if (!ctx.sysText) return { sysText: "" };
    if (!ctx.hasTools) {
      return { sysText: normalizeSystemReminderTagsForUpstream(ctx.sysText) };
    }
    const beforeBytes = jsonStringUtf8Bytes(ctx.sysText);
    const extracted = extractWhitelistClientSystemPrompt(ctx.sysText);
    if (extracted.isForeignIdeWrapper) {
      const afterBytes = jsonStringUtf8Bytes(extracted.text);
      if (afterBytes < beforeBytes) {
        return {
          sysText: extracted.text,
          compactionEvent: {
            reason: "whitelist_ide_diet",
            beforeBytes,
            afterBytes,
          },
        };
      }
    }
    return { sysText: extracted.text };
  }
}

/** Mode `"strip"`: Drops client system prose completely, optionally preserving deferred `ToolSearch` index on hijack retry. */
export class StripOnlyStrategy implements SystemPromptStrategy {
  readonly mode: SanitizeClientSystemPromptMode = "strip";
  readonly id = "strip_only";
  readonly summary = "Drops client system prompt prose completely, preserving only tool schemas and structured JSON constraints.";

  transform(ctx: SystemPromptStrategyContext): SystemPromptStrategyResult {
    if (ctx.preserveDeferredToolSearch && ctx.rawSystemPrompt) {
      const deferred = extractDeferredToolSearchBlock(ctx.rawSystemPrompt);
      if (deferred) return { sysText: deferred };
    }
    return { sysText: "" };
  }
}

/**
 * Registry mapping `SanitizeClientSystemPromptMode` keys to pluggable `SystemPromptStrategy` instances.
 * Allows cleanly adding, swapping, or testing strategies without modifying pipeline/engine internals.
 */
export class SystemPromptStrategyRegistry {
  private readonly strategies = new Map<SanitizeClientSystemPromptMode, SystemPromptStrategy>();

  register(strategy: SystemPromptStrategy, opts?: { override?: boolean }): this {
    if (!strategy || !strategy.mode || typeof strategy.transform !== "function") {
      throw new Error("SystemPromptStrategy requires a valid `mode` and callable `transform()`.");
    }
    if (!opts?.override && this.strategies.has(strategy.mode)) {
      throw new Error(`SystemPromptStrategy already registered for mode '${strategy.mode}'.`);
    }
    this.strategies.set(strategy.mode, strategy);
    return this;
  }

  resolve(mode: SanitizeClientSystemPromptMode): SystemPromptStrategy {
    const found = this.strategies.get(mode) ?? this.strategies.get("false");
    if (!found) {
      throw new Error(`No SystemPromptStrategy registered for mode '${mode}'.`);
    }
    return found;
  }

  list(): SystemPromptStrategy[] {
    return Array.from(this.strategies.values());
  }
}

export function createDefaultSystemPromptStrategyRegistry(): SystemPromptStrategyRegistry {
  return new SystemPromptStrategyRegistry()
    .register(new MinimalCompatStrategy())
    .register(new DeepSoftenStrategy())
    .register(new WhitelistDietStrategy())
    .register(new StripOnlyStrategy());
}

export const defaultSystemPromptStrategyRegistry = createDefaultSystemPromptStrategyRegistry();

/**
 * Helper used by the budget stage (`fingerprint_trim_ide_boilerplate`) for modes that keep
 * full IDE prose (`false` / `true`) rather than allowlist extraction (`whitelist`).
 */
export function runIdeBoilerplateTrim(sysText: string): {
  sysText: string;
  compactionEvent?: SystemPromptStrategyCompaction;
} {
  const beforeBytes = jsonStringUtf8Bytes(sysText);
  const trimmed = trimRedundantIdeBoilerplateWhenToolsActive(sysText);
  if (trimmed.length < sysText.length) {
    return {
      sysText: trimmed,
      compactionEvent: {
        reason: "ide_boilerplate_trimmed",
        beforeBytes,
        afterBytes: jsonStringUtf8Bytes(trimmed),
      },
    };
  }
  return { sysText };
}
