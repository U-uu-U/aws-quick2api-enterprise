/**
 * Centralized Tool-Call Normalizer & RFC-8259 Escape Policy.
 *
 * Single source of truth shared by both non-streaming (`parseToolCallsFromText`) and
 * incremental streaming (`StreamingToolCallFilter`) parsers so client tool-name casing,
 * invalid JSON backslash escapes (bash regexes `\s`/`\d`/`\w`, Windows paths `C:\Users\...`),
 * and future tool normalization policies never drift across code paths.
 */

const VALID_JSON_ESCAPE_AFTER_BACKSLASH = new Set(["\"", "\\", "/", "b", "f", "n", "r", "t", "u"]);
const HEX4_PREFIX_RE = /^[0-9a-fA-F]{4}/;

export interface ToolNameCanonicalizer {
  resolve(rawName: string): string | null;
}

export interface ToolCallNormalizationRule {
  readonly id: string;
  /** Optional custom name remap invoked before exact/case-insensitive resolution. */
  mapName?(rawName: string, allowedToolNames?: ReadonlySet<string>): string | undefined;
}

export class ToolCallNormalizer {
  private readonly rules: ToolCallNormalizationRule[] = [];

  registerRule(rule: ToolCallNormalizationRule): this {
    const idx = this.rules.findIndex((r) => r.id === rule.id);
    if (idx >= 0) this.rules[idx] = rule;
    else this.rules.push(rule);
    return this;
  }

  listRules(): readonly ToolCallNormalizationRule[] {
    return this.rules;
  }

  /**
   * Resolves a model-emitted tool name against `allowedToolNames`:
   * 1. Runs any registered custom `ToolCallNormalizationRule.mapName` hooks.
   * 2. Prefers an exact case-sensitive match (`allowedToolNames.has(name)`).
   * 3. Falls back to an **unambiguous** case-insensitive match (e.g. `Read` -> `read`, `BASH` -> `bash`)
   *    so case-sensitive lowercase clients (DSH, OpenCode, Pi, Cline) never drop calls or fail with
   *    `unknown tool`. If two declared tools collide in lowercase, refuses to guess and returns `null`.
   */
  resolveAllowedToolName(rawName: string, allowedToolNames?: ReadonlySet<string>): string | null {
    let candidate = rawName.trim();
    if (!candidate) return null;
    for (const rule of this.rules) {
      if (rule.mapName) {
        const mapped = rule.mapName(candidate, allowedToolNames);
        if (mapped && mapped.trim()) candidate = mapped.trim();
      }
    }
    if (!allowedToolNames || allowedToolNames.size === 0) return candidate;
    if (allowedToolNames.has(candidate)) return candidate;
    const lower = candidate.toLowerCase();
    let matched: string | null = null;
    for (const allowed of allowedToolNames) {
      if (allowed.toLowerCase() === lower) {
        if (matched !== null) return null; // ambiguous case collision
        matched = allowed;
      }
    }
    return matched;
  }

  /**
   * Builds a pre-indexed O(1) resolver for hot streaming loops (`StreamingToolCallFilter`).
   */
  createFastResolver(allowedToolNames?: ReadonlySet<string>): ToolNameCanonicalizer {
    const lowerMap = new Map<string, string | null>();
    if (allowedToolNames) {
      for (const toolName of allowedToolNames) {
        const lower = toolName.toLowerCase();
        if (lowerMap.has(lower)) lowerMap.set(lower, null);
        else lowerMap.set(lower, toolName);
      }
    }
    return {
      resolve: (rawName: string): string | null => {
        let candidate = rawName.trim();
        if (!candidate) return null;
        for (const rule of this.rules) {
          if (rule.mapName) {
            const mapped = rule.mapName(candidate, allowedToolNames);
            if (mapped && mapped.trim()) candidate = mapped.trim();
          }
        }
        if (!allowedToolNames || allowedToolNames.size === 0) return candidate;
        if (allowedToolNames.has(candidate)) return candidate;
        return lowerMap.get(candidate.toLowerCase()) ?? null;
      },
    };
  }

  /**
   * Formats a single character `ch` immediately following an unescaped `\` inside a JSON string:
   * - Preserves valid RFC-8259 escapes (`\"`, `\\`, `\/`, `\b`, `\f`, `\n`, `\r`, `\t`, `\uXXXX`).
   * - Auto-escapes invalid backslash sequences (e.g. bash regex `\s`, `\d`, `\w`, `\.`, `\'`,
   *   Windows paths `C:\Users\...`, or non-hex `\users`) as `\\<ch>` while keeping control chars safe.
   */
  formatJsonBackslashEscape(ch: string, lookahead4?: string): string {
    const isValidEscape =
      VALID_JSON_ESCAPE_AFTER_BACKSLASH.has(ch) &&
      (ch !== "u" || lookahead4 === undefined || HEX4_PREFIX_RE.test(lookahead4));
    if (isValidEscape) {
      return `\\${ch}`;
    }
    if (ch === "\n") return "\\\\\\n";
    if (ch === "\r") return "\\\\\\r";
    if (ch === "\t") return "\\\\\\t";
    const code = ch.charCodeAt(0);
    if (code < 0x20) {
      return `\\\\\\u${code.toString(16).padStart(4, "0")}`;
    }
    return `\\\\${ch}`;
  }
}

export const defaultToolCallNormalizer = new ToolCallNormalizer();
