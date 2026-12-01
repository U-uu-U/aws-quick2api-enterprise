/**
 * Declarative Client Profile Registry for third-party coding IDEs & CLI agents.
 *
 * Adding support for a new client (persona/brand detection, rule file paths, structural markers)
 * requires only registering one `ClientProfile` entry here instead of patching scattered
 * regex literals across prompt sanitization & strategy modules.
 */

export interface ClientProfile {
  readonly id: string;
  readonly label: string;
  /**
   * High-confidence self-identification regex fragments (e.g. `You are Claude Code\b`,
   * `You operate exclusively in Cursor\b`) that uniquely identify a coding IDE system prompt on their own.
   */
  readonly personaPatterns?: readonly string[];
  /**
   * Bare product/CLI names (e.g. `Claude Code`, `GitHub Copilot`, `Gemini CLI`) matched with strict
   * word boundaries on BOTH sides. To prevent false positives on bespoke business prompts that merely
   * mention a product name ("Unlike GitHub Copilot, you are a support bot..."), bare brand matches
   * require at least 1 corroborating IDE structural marker or rule-file header.
   */
  readonly brandPatterns: readonly string[];
  /** Regex fragments matching rule files under `Contents of <path>:` (e.g. `CLAUDE\.md`, `\.cursor\/rules`). */
  readonly ruleFilePatterns?: readonly string[];
  /** Structural markers where >=2 hits (or >=1 hit combined with a bare brand name) identify an IDE shell. */
  readonly structuralMarkers?: readonly RegExp[];
}

const GENERIC_PERSONA_SUFFIX = "(?:[,.]|\\s+(?:an?|the)\\s+(?:AI|coding|agentic|software|powerful|best)\\b)";

export const BUILTIN_CLIENT_PROFILES: readonly ClientProfile[] = [
  {
    id: "claude-code",
    label: "Claude Code / Agent SDK",
    personaPatterns: ["You are Claude Code\\b", "Anthropic's official CLI\\b"],
    brandPatterns: ["Claude Code", "Claude Agent SDK"],
    ruleFilePatterns: ["CLAUDE\\.md", "CLAUDE\\.local\\.md", "\\.claude\\/rules", "MEMORY\\.md"],
    structuralMarkers: [
      /\bbypassPermissions\b/,
      /\bdangerously-skip-permissions\b/,
      /\bToolSearch\b/,
      /^Primary working directory:/im,
      /^#{1,3}\s*claudeMd\b/im,
      /\bTodoWrite\b/,
    ],
  },
  {
    id: "codex-cli",
    label: "OpenAI Codex CLI",
    personaPatterns: [`You are Codex${GENERIC_PERSONA_SUFFIX}`, "powered by GPT-5\\b"],
    brandPatterns: ["Codex CLI"],
    ruleFilePatterns: ["AGENTS\\.md", "AGENTS\\.override\\.md"],
    structuralMarkers: [/\bapply_patch\b/, /<environment_context>/i, /\bexec_command\b/, /\bwrite_stdin\b/],
  },
  {
    id: "cursor",
    label: "Cursor IDE / Agent",
    personaPatterns: ["You operate exclusively in Cursor\\b", `You are Cursor${GENERIC_PERSONA_SUFFIX}`],
    brandPatterns: ["Cursor\\s+(?:IDE|Agent)"],
    ruleFilePatterns: ["\\.cursor\\/rules", "\\.cursorrules"],
    structuralMarkers: [/pair programming with a USER/i, /<(?:project_rules|cursor_rules_context)>/i],
  },
  {
    id: "windsurf",
    label: "Windsurf / Cascade",
    personaPatterns: [`You are (?:Cascade|Windsurf)${GENERIC_PERSONA_SUFFIX}`],
    brandPatterns: ["Windsurf\\s+(?:IDE|Editor|Cascade)"],
    ruleFilePatterns: ["\\.windsurf\\/rules", "\\.windsurfrules", "global_rules\\.md"],
    structuralMarkers: [/<workspace_rules>/i],
  },
  {
    id: "cline",
    label: "Cline",
    personaPatterns: [`You are Cline${GENERIC_PERSONA_SUFFIX}`],
    brandPatterns: [],
    ruleFilePatterns: ["\\.clinerules", "\\.cline\\/rules"],
    structuralMarkers: [/====\s*USER'S CUSTOM INSTRUCTIONS/i, /\bTOOL USE\s*\(/i],
  },
  {
    id: "roo-code",
    label: "Roo Code",
    personaPatterns: [`You are Roo Code${GENERIC_PERSONA_SUFFIX}`],
    brandPatterns: ["Roo Code"],
    ruleFilePatterns: ["\\.roo\\/rules", "\\.roorules"],
    structuralMarkers: [/<mode_instructions>/i],
  },
  {
    id: "kilo-code",
    label: "Kilo Code",
    personaPatterns: [`You are Kilo Code${GENERIC_PERSONA_SUFFIX}`],
    brandPatterns: ["Kilo Code"],
    ruleFilePatterns: ["\\.kilo\\/rules", "\\.kilocode\\/rules"],
  },
  {
    id: "opencode",
    label: "OpenCode",
    personaPatterns: [`You are OpenCode${GENERIC_PERSONA_SUFFIX}`],
    brandPatterns: ["OpenCode\\s+(?:CLI|Agent)"],
    ruleFilePatterns: ["AGENTS\\.md", "CLAUDE\\.md"],
  },
  {
    id: "zcode",
    label: "ZCode",
    personaPatterns: [`You are ZCode${GENERIC_PERSONA_SUFFIX}`],
    brandPatterns: ["ZCode\\s+(?:IDE|CLI|Agent)"],
    ruleFilePatterns: ["AGENTS\\.md", "CLAUDE\\.md"],
  },
  {
    id: "deepseek-harness",
    label: "DeepSeek Harness (DSH)",
    personaPatterns: ["powered by DeepSeek Harness\\b", `You are DeepSeek Harness${GENERIC_PERSONA_SUFFIX}`],
    brandPatterns: ["DeepSeek Harness"],
    ruleFilePatterns: ["AGENTS\\.md", "AGENTS\\.local\\.md", "CLAUDE\\.md", "CLAUDE\\.local\\.md"],
  },
  {
    id: "antigravity",
    label: "Antigravity / Gemini CLI / GitHub Copilot",
    personaPatterns: [
      `You are Antigravity${GENERIC_PERSONA_SUFFIX}`,
      `You are (?:GitHub Copilot|Gemini CLI)${GENERIC_PERSONA_SUFFIX}`,
    ],
    brandPatterns: ["Gemini CLI", "GitHub Copilot"],
    ruleFilePatterns: [
      "GEMINI\\.md",
      "\\.agents\\/rules",
      "\\.agent\\/rules",
      "\\.github\\/copilot-instructions\\.md",
      "\\.github\\/instructions",
    ],
    structuralMarkers: [/<workspace_context>/i, /<user_information>/i, /<mcp_servers>/i, /<custom_instructions>/i],
  },
];

const COMMON_IDE_CORROBORATORS: readonly RegExp[] = [
  /^(?:Working directory|Current working directory|Primary working directory):/im,
  /^Instructions from:[ \t]*\S+/im,
  /^Contents of [^\n]{1,300}\b(?:CLAUDE|AGENTS|GEMINI|MEMORY|rules|copilot-instructions)/im,
  /^#{1,2}[ \t]+(?:Doing tasks|Using your tools|Output efficiency|Tone and style|Executing actions)[ \t]*$/im,
];

export class ClientProfileRegistry {
  private readonly profiles = new Map<string, ClientProfile>();
  private version = 0;
  private cachedPersonaRe: RegExp | null = null;
  private cachedBrandRe: RegExp | null = null;
  private cachedRuleFileFragment: string | null = null;
  private cachedRuleFileRe: RegExp | null = null;
  private cachedStructuralMarkers: RegExp[] | null = null;

  constructor(initialProfiles: readonly ClientProfile[] = BUILTIN_CLIENT_PROFILES) {
    for (const profile of initialProfiles) {
      this.profiles.set(profile.id, profile);
    }
  }

  getVersion(): number {
    return this.version;
  }

  register(profile: ClientProfile, opts?: { override?: boolean }): this {
    if (!opts?.override && this.profiles.has(profile.id)) {
      throw new Error(`ClientProfile '${profile.id}' is already registered.`);
    }
    this.profiles.set(profile.id, profile);
    this.version += 1;
    this.cachedPersonaRe = null;
    this.cachedBrandRe = null;
    this.cachedRuleFileFragment = null;
    this.cachedRuleFileRe = null;
    this.cachedStructuralMarkers = null;
    return this;
  }

  list(): readonly ClientProfile[] {
    return Array.from(this.profiles.values());
  }

  getPersonaRegex(): RegExp | null {
    if (!this.cachedPersonaRe) {
      const patterns: string[] = [];
      for (const p of this.profiles.values()) {
        for (const frag of p.personaPatterns ?? []) {
          if (frag) patterns.push(frag);
        }
      }
      this.cachedPersonaRe = patterns.length > 0 ? new RegExp(`\\b(?:${patterns.join("|")})`, "i") : null;
    }
    return this.cachedPersonaRe;
  }

  /** Strict whole-word brand regex (`\b(?:...)\b`) so `Kilo Codes` never matches `Kilo Code`. */
  getBrandRegex(): RegExp {
    if (!this.cachedBrandRe) {
      const patterns: string[] = [];
      for (const p of this.profiles.values()) {
        for (const frag of p.brandPatterns) {
          if (frag) patterns.push(frag);
        }
      }
      this.cachedBrandRe =
        patterns.length > 0 ? new RegExp(`\\b(?:${patterns.join("|")})\\b`, "i") : /(?!)/;
    }
    return this.cachedBrandRe;
  }

  getRuleFilePatternFragment(): string {
    if (this.cachedRuleFileFragment === null) {
      const patterns = new Set<string>();
      for (const p of this.profiles.values()) {
        for (const frag of p.ruleFilePatterns ?? []) {
          if (frag) patterns.add(frag);
        }
      }
      this.cachedRuleFileFragment = Array.from(patterns).join("|");
    }
    return this.cachedRuleFileFragment;
  }

  getRuleFileRegex(): RegExp | null {
    if (!this.cachedRuleFileRe) {
      const frag = this.getRuleFilePatternFragment();
      this.cachedRuleFileRe = frag ? new RegExp(`(?:${frag})`, "i") : null;
    }
    return this.cachedRuleFileRe;
  }

  getStructuralMarkers(): readonly RegExp[] {
    if (!this.cachedStructuralMarkers) {
      const out: RegExp[] = [];
      for (const p of this.profiles.values()) {
        for (const re of p.structuralMarkers ?? []) {
          out.push(re);
        }
      }
      this.cachedStructuralMarkers = out;
    }
    return this.cachedStructuralMarkers;
  }

  /**
   * Returns `true` when `raw` looks like a heavy third-party coding IDE/CLI wrapper:
   * - Length >= 240 chars, AND one of:
   *   1. Matches a high-confidence IDE self-identification `personaPattern` (e.g. `You are Claude Code...`);
   *   2. Matches a whole-word `brandPattern` (e.g. `GitHub Copilot`, `Roo Code`) PLUS at least 1
   *      corroborating IDE structural marker or rule-file header (so bespoke business prompts merely
   *      mentioning "Unlike GitHub Copilot..." or "Kilo Codes" are NEVER misclassified);
   *   3. Matches >= 2 IDE structural markers.
   */
  isForeignCodingIdePrompt(raw: string): boolean {
    if (!raw || raw.length < 240) return false;
    const personaRe = this.getPersonaRegex();
    if (personaRe && personaRe.test(raw)) return true;

    const brandHit = this.getBrandRegex().test(raw);
    let hits = 0;
    for (const re of this.getStructuralMarkers()) {
      if (re.test(raw)) {
        hits += 1;
        if (brandHit || hits >= 2) return true;
      }
    }
    if (brandHit) {
      for (const re of COMMON_IDE_CORROBORATORS) {
        if (re.test(raw)) return true;
      }
      const ruleFileRe = this.getRuleFileRegex();
      if (ruleFileRe && /^Contents of [^\n]{1,512}$/im.test(raw)) {
        const headerRe = /^Contents of ([^\n]{1,512})$/gim;
        let hm: RegExpExecArray | null;
        while ((hm = headerRe.exec(raw))) {
          if (ruleFileRe.test(hm[1] || "")) return true;
        }
      }
    }
    return false;
  }
}

export const defaultClientProfileRegistry = new ClientProfileRegistry();
