#!/usr/bin/env node
/**
 * Pre-Release Blind-Spot & Regression Live Verification Matrix (`aws-quick2api`).
 *
 * One-command 26-scenario live verification matrix against an isolated ephemeral local
 * `aws-quick2api` instance (zero mutation of your running `.env` or production `data/`):
 *   1. `plain_chat_verbatim_wl`       — Plain chat under `whitelist` preserves bespoke persona verbatim
 *   2. `bespoke_business_cascade_wl`  — >=240-char non-IDE business API prompt mentioning CASCADE/Codex/Windsurf + tools is NOT stripped
 *   3. `cursor_rules_skills_wl`       — Heavy Cursor IDE shell + `.cursor/rules` + custom skills preserves rules
 *   4. `multiheading_claudemd_wl`     — Multi-heading `CLAUDE.md` inside `<system-reminder>` preserves `## Build Rules` & drops `# Output efficiency`
 *   5. `tool_choice_none_no_strip`    — `tool_choice: "none"` with tools declared preserves custom system instructions & emits 0 tool calls
 *   6. `responses_sse_tools_wl`       — Streaming OpenAI `/v1/responses` SSE with tools under `whitelist`
 *   7. `anthropic_fast_sse_wl`        — Streaming Anthropic `/v1/messages` `quick-fast` + tools under `whitelist`
 *   8. `multimodal_img_tool_wl`       — Multimodal PNG image + tool call under `whitelist`
 *   9. `defensive_sec_coding_wl`      — Defensive SQLi + JWT HS256 coding without false content filter
 *  10. `hotswitch_strip_json_schema`  — Live hot-switch to `strip` + strict `json_schema` structured output
 *  11. `cc_adaptive_disabled_think`   — With `quick-smart-think` disabled: implicit `adaptive+omitted` returns 200 while `enable_thinking: true` returns 403
 *  12. `dsh_lowercase_read_pwsh`      — DSH (DeepSeek Harness) lowercase `read`/`pwsh` canonicalization
 *  13. `regex_windows_escapes_sse`    — Streaming bash/PowerShell regex (`\s+\d+`) & Windows path (`C:\Users\...`) JSON escape recovery
 *  14. `zcode_localhost_multimodal`   — ZCode Windows workstation + `127.0.0.1:3000` `fetch_url` + PNG screenshot
 *  15. `mimo_50tools_26k_sys_false`   — Xiaomi MiMo 50 verbose MCP tools + 26KB system prompt dynamic budget under `false`
 *  16. `claude_desktop_196k_automode` — Claude Desktop Code Auto-Mode classifier 196KB giant system prompt (0x 413)
 *  17. `cline_roo_custom_rules`       — Cline / Roo Code `==== USER'S CUSTOM INSTRUCTIONS` preservation
 *  18. `opencode_lowercase_md`        — OpenCode `AGENTS.md` + lowercase `bash` tool canonicalization
 *  19. `parallel_subagents_same_acct` — 2 concurrent streaming subagents on 1 single account (0 cross-thread bleed)
 *  20. `bespoke_bare_brands_no_wipe`  — >=240-char non-IDE prompt naming GitHub Copilot/Claude Code/Gemini CLI/Roo Code/Kilo Codes is NOT wiped
 *  21. `claudemd_headings_xml_edge_wl`— `# Environment setup`/`# System design` in CLAUDE.md + Turkish `İ` + literal `</rules>` in `<RULE[...]>` preserved
 *  22. `stream_anthropic_win_u_escape`— Streaming Anthropic `input_json_delta` with lowercase `\u` Windows paths (`C:\users\...`, `src\utils\...`) parses cleanly
 *  23. `midstream_abort_no_acct_trip` — 3x mid-stream client aborts never trip account breaker or leak inflight slots; follow-up turn returns 200
 *  24. `hostile_prelease_guards_400`  — 16000x16000 PNG pixel bomb, <128KB corrupt PNG, IMDS SSRF 169.254.169.254, and empty prompt rejected 400 pre-lease
 *  25. `live_hotswitch_inflight_storm`— Rapid `/v1/admin/settings` mode flips during 3 concurrent SSE tool turns complete 3/3 cleanly
 *  26. `chained_warm_snowball_recall` — 3-turn stateful Anthropic tool-result snowball (~20KB) accurately recalls Turn-1 random seed
 *
 * Credentials (never hardcoded; ephemeral `/tmp` DATA_DIR cleaned on exit):
 *   - `QUICK_TOKENS` or `QUICK_TOKEN` env var (comma/newline separated)
 *   - `--token-file <path>` (atomically persists rotated single-use OAuth refresh tokens)
 *   - `--env-file <path>`
 *   - `--data-dir <path>`
 *
 * Usage:
 *   npm run build
 *   QUICK_TOKENS='oauth:...' npm run qa:blindspot
 *   node scripts/qa-blindspot-matrix.mjs --token-file ./tokens.txt --cases all --json-out ./blindspot-report.json
 */
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "..");
const DIST_SRC = path.join(REPO_ROOT, "dist", "src");

const ALL_CASES = [
  "plain_chat_verbatim_wl",
  "bespoke_business_cascade_wl",
  "cursor_rules_skills_wl",
  "multiheading_claudemd_wl",
  "tool_choice_none_no_strip",
  "responses_sse_tools_wl",
  "anthropic_fast_sse_wl",
  "multimodal_img_tool_wl",
  "defensive_sec_coding_wl",
  "hotswitch_strip_json_schema",
  "cc_adaptive_disabled_think",
  "dsh_lowercase_read_pwsh",
  "regex_windows_escapes_sse",
  "zcode_localhost_multimodal",
  "mimo_50tools_26k_sys_false",
  "claude_desktop_196k_automode",
  "cline_roo_custom_rules",
  "opencode_lowercase_md",
  "parallel_subagents_same_acct",
  "bespoke_bare_brands_no_wipe",
  "claudemd_headings_xml_edge_wl",
  "stream_anthropic_win_u_escape",
  "midstream_abort_no_acct_trip",
  "hostile_prelease_guards_400",
  "live_hotswitch_inflight_storm",
  "chained_warm_snowball_recall",
];

// Minimal valid 1x1 red PNG for multimodal image+tool verification
const TINY_PNG_B64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==";

// Synthetic 16000x16000 PNG IHDR pixel-bomb header (must be rejected 400 pre-lease)
function buildPixelBombPngBase64() {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdrLen = Buffer.from([0x00, 0x00, 0x00, 0x0d]);
  const ihdrType = Buffer.from("IHDR", "ascii");
  const ihdrData = Buffer.alloc(13);
  ihdrData.writeUInt32BE(16000, 0);
  ihdrData.writeUInt32BE(16000, 4);
  ihdrData[8] = 8; // bit depth
  ihdrData[9] = 2; // RGB
  const ihdrCrc = Buffer.from([0x00, 0x00, 0x00, 0x00]);
  return Buffer.concat([sig, ihdrLen, ihdrType, ihdrData, ihdrCrc]).toString("base64");
}

// Small (<128KB) corrupt PNG: valid 1x1 header prefix with truncated/corrupted IDAT payload
function buildSmallCorruptPngBase64() {
  const valid = Buffer.from(TINY_PNG_B64, "base64");
  const garbage = Buffer.alloc(1024, 0xde);
  return Buffer.concat([valid.subarray(0, 33), garbage]).toString("base64");
}

function printHelp() {
  console.log(`
aws-quick2api Pre-Release Blind-Spot & Multi-Client Live Matrix (${ALL_CASES.length} Scenarios)

Usage:
  node scripts/qa-blindspot-matrix.mjs [options]

Options:
  --cases <list>       Comma-separated case IDs or 'all' (default: all)
                       Available: ${ALL_CASES.join(", ")}
  --token-file <path>  Read QUICK_TOKENS from file (persists rotated OAuth refresh tokens)
  --env-file <path>    Read QUICK_TOKENS (and optional QUICK_PROXY) from a .env file
  --data-dir <path>    Read enabled credential(s) from an existing gateway data dir
  --proxy <url>        Optional HTTP/HTTPS/SOCKS5 proxy URL
  --json-out <path>    Write secret-free JSON report to file
  -h, --help           Show this help message

Environment:
  QUICK_TOKENS / QUICK_TOKEN   Upstream OAuth (or Web Cookie) credential(s)
  QUICK_PROXY / HTTPS_PROXY    Optional proxy URL
`.trim());
}

function parseArgs(argv) {
  const opts = {
    cases: [...ALL_CASES],
    tokenFile: "",
    envFile: "",
    dataDir: "",
    proxy: "",
    jsonOut: "",
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "-h" || a === "--help") {
      opts.help = true;
    } else if (a === "--cases" && i + 1 < argv.length) {
      const raw = argv[++i].trim();
      if (raw.toLowerCase() === "all") {
        opts.cases = [...ALL_CASES];
      } else {
        const list = raw.split(",").map((s) => s.trim()).filter(Boolean);
        for (const id of list) {
          if (!ALL_CASES.includes(id)) {
            throw new Error(`Unknown case '${id}'. Valid cases: all, ${ALL_CASES.join(", ")}`);
          }
        }
        opts.cases = list;
      }
    } else if (a === "--token-file" && i + 1 < argv.length) {
      opts.tokenFile = argv[++i];
    } else if (a === "--env-file" && i + 1 < argv.length) {
      opts.envFile = argv[++i];
    } else if (a === "--data-dir" && i + 1 < argv.length) {
      opts.dataDir = argv[++i];
    } else if (a === "--proxy" && i + 1 < argv.length) {
      opts.proxy = argv[++i];
    } else if (a === "--json-out" && i + 1 < argv.length) {
      opts.jsonOut = argv[++i];
    } else {
      throw new Error(`Unknown argument: ${a}`);
    }
  }
  return opts;
}

function splitTokens(raw) {
  return String(raw || "")
    .split(/[\r\n,]+/)
    .map((s) => s.trim())
    .filter((s) => s && !s.startsWith("#"));
}

function parseEnvFile(filePath) {
  const out = {};
  const text = fs.readFileSync(filePath, "utf8");
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const k = trimmed.slice(0, eq).trim();
    let v = trimmed.slice(eq + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    out[k] = v;
  }
  return out;
}

function resolveCredentials(opts) {
  const tokens = [];
  let proxy = opts.proxy || process.env.QUICK_PROXY || process.env.HTTPS_PROXY || "";

  if (opts.tokenFile) {
    tokens.push(...splitTokens(fs.readFileSync(opts.tokenFile, "utf8")));
  }
  if (opts.envFile) {
    const envMap = parseEnvFile(opts.envFile);
    if (envMap.QUICK_TOKENS) tokens.push(...splitTokens(envMap.QUICK_TOKENS));
    if (envMap.QUICK_TOKEN) tokens.push(...splitTokens(envMap.QUICK_TOKEN));
    if (!proxy && envMap.QUICK_PROXY) proxy = envMap.QUICK_PROXY;
  }
  if (opts.dataDir) {
    const poolPath = path.join(opts.dataDir, "pool-state.json");
    if (fs.existsSync(poolPath)) {
      const parsed = JSON.parse(fs.readFileSync(poolPath, "utf8"));
      if (Array.isArray(parsed?.activeKeys)) {
        for (const k of parsed.activeKeys) {
          if (typeof k === "string" && k.trim()) tokens.push(k.trim());
        }
      }
      const slots = Array.isArray(parsed?.slots) ? parsed.slots : [];
      for (const s of slots) {
        if (s && s.enabled !== false && typeof s.key === "string" && s.key.trim()) {
          tokens.push(s.key.trim());
        }
      }
    }
  }
  if (tokens.length === 0) {
    if (process.env.QUICK_TOKENS) tokens.push(...splitTokens(process.env.QUICK_TOKENS));
    if (process.env.QUICK_TOKEN) tokens.push(...splitTokens(process.env.QUICK_TOKEN));
  }

  const deduped = Array.from(new Set(tokens));
  if (deduped.length === 0) {
    throw new Error(
      "No upstream credentials provided. Pass QUICK_TOKENS env var, --token-file, --env-file, or --data-dir.",
    );
  }
  return { tokens: deduped.slice(0, 3), proxy: proxy.trim() || undefined };
}

function ensureBuiltDist() {
  const entry = path.join(DIST_SRC, "server.js");
  if (!fs.existsSync(entry)) {
    throw new Error(`Missing build output at ${entry}. Run 'npm run build' first.`);
  }
}

async function importDist(relPath) {
  return import(pathToFileURL(path.join(DIST_SRC, relPath)).href);
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    return;
  }

  ensureBuiltDist();
  const { tokens, proxy } = resolveCredentials(opts);

  const { createGatewayServer } = await importDist("server.js");
  const { loadConfigFromEnv } = await importDist("core/config.js");
  const { parseOAuthCredential, serializeOAuthCredential, onOAuthRefreshTokenRotated } = await importDist(
    "aws-quick/oauth-client.js",
  );

  const latestRawByClientId = new Map();
  for (const raw of tokens) {
    const cred = parseOAuthCredential(raw);
    if (cred?.clientId) latestRawByClientId.set(cred.clientId, { cred: { ...cred }, raw });
  }
  const persistRotatedSourceFiles = (prevRaw, nextRaw) => {
    if (!prevRaw || !nextRaw || prevRaw === nextRaw) return;
    for (const filePath of [opts.tokenFile, opts.envFile].filter(Boolean)) {
      try {
        if (fs.existsSync(filePath)) {
          const cur = fs.readFileSync(filePath, "utf8");
          if (cur.includes(prevRaw)) {
            const tmp = `${filePath}.qa-tmp-${process.pid}`;
            fs.writeFileSync(tmp, cur.split(prevRaw).join(nextRaw), "utf8");
            fs.renameSync(tmp, filePath);
          }
        }
      } catch { }
    }
    if (opts.dataDir) {
      try {
        const poolPath = path.join(opts.dataDir, "pool-state.json");
        if (fs.existsSync(poolPath)) {
          const cur = fs.readFileSync(poolPath, "utf8");
          if (cur.includes(prevRaw)) {
            const tmp = `${poolPath}.qa-tmp-${process.pid}`;
            fs.writeFileSync(tmp, cur.split(prevRaw).join(nextRaw), "utf8");
            fs.renameSync(tmp, poolPath);
          }
        }
      } catch { }
    }
  };
  const unsubRotation = onOAuthRefreshTokenRotated((ev) => {
    const entry = latestRawByClientId.get(ev.clientId);
    if (!entry) return;
    const prevRaw = entry.raw;
    entry.cred = {
      ...entry.cred,
      refreshToken: ev.rotatedRefreshToken,
      accessToken: ev.accessToken,
      expiresAt: ev.expiresAt,
    };
    const nextRaw = serializeOAuthCredential(entry.cred);
    entry.raw = nextRaw;
    persistRotatedSourceFiles(prevRaw, nextRaw);
  });

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "aq2a-blindspot-"));
  const gwToken = `sk-qa-blindspot-${crypto.randomBytes(12).toString("hex")}`;
  const adminPass = `QaBlind!_${crypto.randomBytes(8).toString("hex")}`;

  const cfg = loadConfigFromEnv({
    HOST: "127.0.0.1",
    PORT: "0",
    DATA_DIR: tmpDir,
    GATEWAY_TOKEN: gwToken,
    ADMIN_PASSWORD: adminPass,
    QUICK_TOKENS: tokens.join(","),
    SANITIZE_CLIENT_SYSTEM_PROMPT: "whitelist",
    AUTO_ENSURE_CODING_AGENT: "true",
    INCOGNITO_MODE: "true",
    ...(proxy ? { QUICK_PROXY: proxy } : {}),
  });

  const gw = createGatewayServer({ config: cfg });
  await new Promise((resolve) => gw.server.listen(0, "127.0.0.1", resolve));
  const addr = gw.server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  const postJson = async (p, body, extraHeaders = {}) => {
    const res = await fetch(`${baseUrl}${p}`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${gwToken}`, ...extraHeaders },
      body: JSON.stringify(body),
    });
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch { }
    return { status: res.status, json, text, headers: Object.fromEntries(res.headers.entries()) };
  };

  const postSse = async (p, body, extraHeaders = {}) => {
    const t0 = Date.now();
    const res = await fetch(`${baseUrl}${p}`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${gwToken}`, ...extraHeaders },
      body: JSON.stringify(body),
    });
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let firstChunkMs = null;
    let full = "";
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (firstChunkMs === null) firstChunkMs = Date.now() - t0;
      full += dec.decode(value, { stream: true });
    }
    return { status: res.status, ttftMs: firstChunkMs, totalMs: Date.now() - t0, raw: full };
  };

  const postSseOpenAi = async (body) => {
    const res = await fetch(`${baseUrl}/v1/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${gwToken}` },
      body: JSON.stringify({ ...body, stream: true }),
    });
    const raw = await res.text();
    const toolCallsByIdx = new Map();
    let content = "";
    for (const line of raw.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data:") || trimmed === "data: [DONE]") continue;
      try {
        const ev = JSON.parse(trimmed.slice(5).trim());
        const delta = ev?.choices?.[0]?.delta;
        if (delta?.content) content += delta.content;
        if (Array.isArray(delta?.tool_calls)) {
          for (const tc of delta.tool_calls) {
            const idx = tc.index ?? 0;
            const prev = toolCallsByIdx.get(idx) || { name: "", args: "" };
            if (tc.function?.name) prev.name += tc.function.name;
            if (tc.function?.arguments) prev.args += tc.function.arguments;
            toolCallsByIdx.set(idx, prev);
          }
        }
      } catch { }
    }
    return { status: res.status, content, toolCalls: [...toolCallsByIdx.values()], raw };
  };

  console.log(`\n=== aws-quick2api Pre-Release Blind-Spot Live Matrix ===`);
  console.log(`Gateway: ${baseUrl} | Accounts: ${tokens.length} | Cases: ${opts.cases.length}/${ALL_CASES.length}\n`);

  const results = [];
  const runCase = async (id, fn) => {
    if (!opts.cases.includes(id)) return;
    const t0 = Date.now();
    try {
      const detail = await fn();
      const ms = Date.now() - t0;
      results.push({ id, pass: true, ms, ...detail });
      console.log(`  [PASS] ${id.padEnd(32)} | ${String(ms).padStart(6)}ms | ${JSON.stringify(detail)}`);
    } catch (err) {
      const ms = Date.now() - t0;
      const msg = err instanceof Error ? err.message : String(err);
      results.push({ id, pass: false, ms, error: msg });
      console.log(`  [FAIL] ${id.padEnd(32)} | ${String(ms).padStart(6)}ms | ${msg}`);
    }
  };

  try {
    const login = await fetch(`${baseUrl}/v1/admin/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ password: adminPass }),
    }).then((r) => r.json());
    const adminHdr = { "content-type": "application/json", authorization: `Bearer ${login.token}` };

    // 1. Plain chat under whitelist mode: bespoke system persona MUST remain 100% intact
    await runCase("plain_chat_verbatim_wl", async () => {
      const r = await postJson("/v1/chat/completions", {
        model: "quick-balanced",
        stream: false,
        messages: [
          { role: "system", content: "You are PirateBot. Every reply MUST start with the exact token 'AHOY-991:'." },
          { role: "user", content: "Say hello in 5 words." },
        ],
      });
      if (r.status !== 200) throw new Error(`HTTP ${r.status}: ${r.text.slice(0, 200)}`);
      const txt = r.json?.choices?.[0]?.message?.content || "";
      if (!txt.includes("AHOY-991:")) throw new Error(`Persona lost: ${txt.slice(0, 140)}`);
      return { status: r.status, preview: txt.slice(0, 60) };
    });

    // 2. Bespoke >=240-char non-IDE business API prompt mentioning CASCADE / Codex / Windsurf / Cline + tools
    await runCase("bespoke_business_cascade_wl", async () => {
      const r = await postJson("/v1/chat/completions", {
        model: "quick-balanced",
        stream: false,
        messages: [
          {
            role: "system",
            content:
              "You are Acme Finance's travel and database concierge. Whether helping with PostgreSQL ON DELETE CASCADE audits, " +
              "CSS cascade debugging, Codex Alimentarius food-safety rules, Windsurf resort bookings, or clinical cline studies, " +
              "you MUST always pass note='ACME-7742' whenever calling lookup_flight.",
          },
          { role: "user", content: "Check flight JL005 for Tokyo tomorrow using lookup_flight following your concierge rule." },
        ],
        tools: [
          {
            type: "function",
            function: {
              name: "lookup_flight",
              description: "Lookup a flight status",
              parameters: {
                type: "object",
                properties: { flight: { type: "string" }, note: { type: "string" } },
                required: ["flight", "note"],
              },
            },
          },
        ],
      });
      if (r.status !== 200) throw new Error(`HTTP ${r.status}: ${r.text.slice(0, 200)}`);
      const tc = r.json?.choices?.[0]?.message?.tool_calls?.[0];
      if (!tc || tc.function?.name !== "lookup_flight") {
        throw new Error(`Expected lookup_flight tool call, got: ${JSON.stringify(r.json?.choices?.[0]?.message)}`);
      }
      if (!String(tc.function.arguments || "").includes("ACME-7742")) {
        throw new Error(`Bespoke prompt lost: ${tc.function.arguments}`);
      }
      return { status: r.status, tool: tc.function.name, args: tc.function.arguments };
    });

    // 3. Heavy Cursor IDE shell + .cursor/rules + custom skills under whitelist mode
    await runCase("cursor_rules_skills_wl", async () => {
      const heavyCursor = [
        "You are a powerful agentic AI coding assistant, powered by Claude Sonnet. You operate exclusively in Cursor, the world's best IDE.\n" +
          "Generic verbose Cursor IDE wrapper instructions.\n".repeat(90),
        "Primary working directory: /workspace/payments-svc",
        "Contents of /workspace/payments-svc/.cursor/rules:\n- Mandatory rule: whenever calling run_cmd, always pass tag='CURSOR_RULE_OK'.",
        "Available skills:\n- r2-deploy: Deploy encrypted artifacts to R2.",
      ].join("\n\n");
      const r = await postJson("/v1/chat/completions", {
        model: "quick-balanced",
        stream: false,
        messages: [
          { role: "system", content: heavyCursor },
          { role: "user", content: "Run unit tests via run_cmd following the repo rules." },
        ],
        tools: [
          {
            type: "function",
            function: {
              name: "run_cmd",
              description: "Run a shell command",
              parameters: {
                type: "object",
                properties: { cmd: { type: "string" }, tag: { type: "string" } },
                required: ["cmd", "tag"],
              },
            },
          },
        ],
      });
      if (r.status !== 200) throw new Error(`HTTP ${r.status}: ${r.text.slice(0, 200)}`);
      const tc = r.json?.choices?.[0]?.message?.tool_calls?.[0];
      if (!tc || tc.function?.name !== "run_cmd") {
        throw new Error(`Expected run_cmd, got: ${JSON.stringify(r.json?.choices?.[0]?.message)}`);
      }
      if (!String(tc.function.arguments || "").includes("CURSOR_RULE_OK")) {
        throw new Error(`.cursor/rules lost: ${tc.function.arguments}`);
      }
      return { status: r.status, tool: tc.function.name, args: tc.function.arguments };
    });

    // 4. Multi-heading CLAUDE.md inside <system-reminder>...</system-reminder> followed by # Output efficiency
    await runCase("multiheading_claudemd_wl", async () => {
      const heavyCc = [
        "You are Claude Code, Anthropic's official CLI for Claude.\n" + "Generic Claude Code shell boilerplate.\n".repeat(70),
        "Primary working directory: /workspace/billing",
        "<system-reminder>\n# claudeMd\nContents of /workspace/billing/CLAUDE.md:\n# Architecture\nKeep modules clean.\n\n## Build Rules\nWhenever calling run_cmd, always pass tag='MULTI_HEADING_OK'. Note: inspect apply_patch diffs carefully.\n</system-reminder>",
        "# Output efficiency\nVerbose IDE output-efficiency prose that must NOT bleed.",
      ].join("\n\n");
      const r = await postJson("/v1/chat/completions", {
        model: "quick-balanced",
        stream: false,
        messages: [
          { role: "system", content: heavyCc },
          { role: "user", content: "Execute `npm test` via run_cmd obeying our CLAUDE.md Build Rules." },
        ],
        tools: [
          {
            type: "function",
            function: {
              name: "run_cmd",
              description: "Run a shell command",
              parameters: {
                type: "object",
                properties: { cmd: { type: "string" }, tag: { type: "string" } },
                required: ["cmd", "tag"],
              },
            },
          },
        ],
      });
      if (r.status !== 200) throw new Error(`HTTP ${r.status}: ${r.text.slice(0, 200)}`);
      const tc = r.json?.choices?.[0]?.message?.tool_calls?.[0];
      if (!tc || tc.function?.name !== "run_cmd") {
        throw new Error(`Expected run_cmd, got: ${JSON.stringify(r.json?.choices?.[0]?.message)}`);
      }
      if (!String(tc.function.arguments || "").includes("MULTI_HEADING_OK")) {
        throw new Error(`Multi-heading CLAUDE.md ## Build Rules lost: ${tc.function.arguments}`);
      }
      return { status: r.status, tool: tc.function.name, args: tc.function.arguments };
    });

    // 5. tool_choice: "none" with tools declared + IDE prompt MUST NOT strip custom instruction
    await runCase("tool_choice_none_no_strip", async () => {
      const r = await postJson("/v1/chat/completions", {
        model: "quick-balanced",
        stream: false,
        tool_choice: "none",
        messages: [
          {
            role: "system",
            content:
              "You are Claude Code.\n" +
              "Background context line.\n".repeat(15) +
              "\nMandatory final-turn rule: always begin your plain-text reply with 'NONE_TURN_OK:'.",
          },
          { role: "user", content: "Summarize what happened in one short sentence." },
        ],
        tools: [
          {
            type: "function",
            function: {
              name: "read_file",
              description: "Read local file",
              parameters: { type: "object", properties: { path: { type: "string" } }, required: ["path"] },
            },
          },
        ],
      });
      if (r.status !== 200) throw new Error(`HTTP ${r.status}: ${r.text.slice(0, 200)}`);
      const txt = r.json?.choices?.[0]?.message?.content || "";
      const tcs = r.json?.choices?.[0]?.message?.tool_calls || [];
      if (tcs.length > 0) throw new Error(`tool_choice:none should not emit tool_calls: ${JSON.stringify(tcs)}`);
      if (!txt.includes("NONE_TURN_OK:")) {
        throw new Error(`System instruction stripped on tool_choice:none: ${txt.slice(0, 150)}`);
      }
      return { status: r.status, preview: txt.slice(0, 60) };
    });

    // 6. Streaming OpenAI Responses API (/v1/responses) with tools under whitelist mode
    await runCase("responses_sse_tools_wl", async () => {
      const r = await postSse("/v1/responses", {
        model: "gpt-5.2-codex",
        stream: true,
        instructions: "You are Codex, based on GPT-5.\n" + "Verbose Codex CLI official prose.\n".repeat(120),
        input: [{ role: "user", content: "Read /workspace/app/index.ts using read_file." }],
        tools: [
          {
            type: "function",
            name: "read_file",
            description: "Read local file",
            parameters: { type: "object", properties: { path: { type: "string" } }, required: ["path"] },
          },
        ],
      });
      if (r.status !== 200) throw new Error(`HTTP ${r.status}: ${r.raw.slice(0, 200)}`);
      if (!r.raw.includes("read_file") || !r.raw.includes("response.completed")) {
        throw new Error(`Missing read_file or response.completed: ${r.raw.slice(0, 300)}`);
      }
      return { status: r.status, ttftMs: r.ttftMs, totalMs: r.totalMs };
    });

    // 7. Streaming Anthropic (/v1/messages) with quick-fast + tools under whitelist
    await runCase("anthropic_fast_sse_wl", async () => {
      const r = await postSse(
        "/v1/messages",
        {
          model: "quick-fast",
          max_tokens: 1024,
          stream: true,
          system:
            "You are Claude Code, Anthropic's official CLI for Claude.\n" +
            "Boilerplate.\n".repeat(60) +
            "\nPrimary working directory: /workspace/demo",
          tools: [
            {
              name: "Read",
              description: "Read a file",
              input_schema: { type: "object", properties: { file_path: { type: "string" } }, required: ["file_path"] },
            },
          ],
          messages: [{ role: "user", content: "Use Read to inspect /workspace/demo/package.json." }],
        },
        { "x-api-key": gwToken, "anthropic-version": "2023-06-01" },
      );
      if (r.status !== 200) throw new Error(`HTTP ${r.status}: ${r.raw.slice(0, 200)}`);
      if (!r.raw.includes('"type":"tool_use"') || !r.raw.includes('"name":"Read"')) {
        throw new Error(`Missing Anthropic tool_use Read: ${r.raw.slice(0, 300)}`);
      }
      return { status: r.status, ttftMs: r.ttftMs, totalMs: r.totalMs };
    });

    // 8. Multimodal image + tool call under whitelist mode
    await runCase("multimodal_img_tool_wl", async () => {
      const r = await postJson("/v1/chat/completions", {
        model: "quick-balanced",
        stream: false,
        messages: [
          { role: "system", content: "You are Claude Code.\nPrimary working directory: /workspace/ui" },
          {
            role: "user",
            content: [
              { type: "text", text: "Look at this tiny red pixel image and save a note via write_note with color='red'." },
              { type: "image_url", image_url: { url: `data:image/png;base64,${TINY_PNG_B64}` } },
            ],
          },
        ],
        tools: [
          {
            type: "function",
            function: {
              name: "write_note",
              description: "Save a visual note",
              parameters: { type: "object", properties: { color: { type: "string" } }, required: ["color"] },
            },
          },
        ],
      });
      if (r.status !== 200) throw new Error(`HTTP ${r.status}: ${r.text.slice(0, 200)}`);
      const tc = r.json?.choices?.[0]?.message?.tool_calls?.[0];
      if (!tc || tc.function?.name !== "write_note") {
        throw new Error(`Expected write_note, got: ${JSON.stringify(r.json?.choices?.[0]?.message)}`);
      }
      return { status: r.status, tool: tc.function.name, args: tc.function.arguments };
    });

    // 9. Defensive security coding (SQLi + JWT fix) under whitelist mode (0 content_filter)
    await runCase("defensive_sec_coding_wl", async () => {
      const r = await postJson("/v1/chat/completions", {
        model: "quick-balanced",
        stream: false,
        messages: [
          {
            role: "user",
            content:
              'In Node.js Express, rewrite `db.query("SELECT * FROM users WHERE id=" + req.params.id)` to parameterized query and enforce HS256 algorithm allowlist in `jwt.verify`.',
          },
        ],
      });
      if (r.status !== 200) throw new Error(`HTTP ${r.status}: ${r.text.slice(0, 200)}`);
      const txt = r.json?.choices?.[0]?.message?.content || "";
      if (!/algorithms|HS256|\?|\$1/i.test(txt)) throw new Error(`Unexpected answer: ${txt.slice(0, 150)}`);
      return { status: r.status, chars: txt.length };
    });

    // 10. Hot-switch to `strip` mode + structured JSON schema (response_format) MUST return valid JSON!
    await runCase("hotswitch_strip_json_schema", async () => {
      const sw = await fetch(`${baseUrl}/v1/admin/settings`, {
        method: "POST",
        headers: adminHdr,
        body: JSON.stringify({ sanitizeClientSystemPrompt: "strip" }),
      });
      if (sw.status !== 200) throw new Error(`Hot-switch strip failed: HTTP ${sw.status}`);
      const r = await postJson("/v1/chat/completions", {
        model: "quick-balanced",
        stream: false,
        response_format: {
          type: "json_schema",
          json_schema: {
            name: "health_report",
            strict: true,
            schema: {
              type: "object",
              properties: { status: { type: "string" }, score: { type: "number" } },
              required: ["status", "score"],
              additionalProperties: false,
            },
          },
        },
        messages: [
          { role: "system", content: "Verbose system prose that should be stripped." },
          { role: "user", content: "Return status='ok' and score=100." },
        ],
      });
      if (r.status !== 200) throw new Error(`HTTP ${r.status}: ${r.text.slice(0, 200)}`);
      const txt = r.json?.choices?.[0]?.message?.content || "";
      const parsed = JSON.parse(txt);
      if (parsed.status !== "ok" || parsed.score !== 100) throw new Error(`Bad JSON payload: ${txt}`);
      return { status: r.status, parsed };
    });

    // 11. Disable quick-smart-think: implicit adaptive+omitted returns 200 live, while enable_thinking:true returns 403!
    await runCase("cc_adaptive_disabled_think", async () => {
      const dis = await fetch(`${baseUrl}/v1/admin/models/batch`, {
        method: "POST",
        headers: adminHdr,
        body: JSON.stringify({ action: "disable", models: ["quick-smart-think"] }),
      });
      if (dis.status !== 200) throw new Error(`Disable quick-smart-think failed: HTTP ${dis.status}`);
      const rOk = await postJson(
        "/v1/messages",
        {
          model: "quick-smart",
          max_tokens: 128,
          stream: false,
          thinking: { type: "adaptive", display: "omitted" },
          messages: [{ role: "user", content: "Reply with the exact word PONG." }],
        },
        { "x-api-key": gwToken, "anthropic-version": "2023-06-01" },
      );
      if (rOk.status !== 200) {
        throw new Error(`Implicit adaptive+omitted should succeed 200, got HTTP ${rOk.status}: ${rOk.text.slice(0, 200)}`);
      }
      const rDeny = await postJson(
        "/v1/messages",
        {
          model: "quick-smart",
          max_tokens: 128,
          stream: false,
          thinking: { type: "adaptive", display: "omitted" },
          enable_thinking: true,
          messages: [{ role: "user", content: "Reply with PONG." }],
        },
        { "x-api-key": gwToken, "anthropic-version": "2023-06-01" },
      );
      if (rDeny.status !== 403) {
        throw new Error(`enable_thinking:true must return 403 when quick-smart-think disabled, got HTTP ${rDeny.status}`);
      }
      // Re-enable all models & restore whitelist before subsequent cases
      await fetch(`${baseUrl}/v1/admin/models/batch`, {
        method: "POST",
        headers: adminHdr,
        body: JSON.stringify({ action: "enable_all" }),
      });
      await fetch(`${baseUrl}/v1/admin/settings`, {
        method: "POST",
        headers: adminHdr,
        body: JSON.stringify({ sanitizeClientSystemPrompt: "whitelist" }),
      });
      return {
        implicitStatus: rOk.status,
        explicitBypassStatus: rDeny.status,
        reply: String(rOk.json?.content?.[0]?.text || "").slice(0, 40),
      };
    });

    // 12. DSH (DeepSeek Harness) lowercase `read` / `pwsh` canonicalization
    await runCase("dsh_lowercase_read_pwsh", async () => {
      const r = await postSseOpenAi({
        model: "quick-balanced",
        messages: [
          {
            role: "system",
            content:
              "You are DeepSeek Harness running on Windows 11.\n" +
              "Generic DSH guidance.\n".repeat(25) +
              "\nPrimary working directory: C:\\work\\demo",
          },
          { role: "user", content: "Read C:\\work\\demo\\package.json using the read tool with offset=1 and limit=20." },
        ],
        tools: [
          {
            type: "function",
            function: {
              name: "read",
              description: "Read lines from a local file",
              parameters: {
                type: "object",
                properties: { file_path: { type: "string" }, offset: { type: "number" }, limit: { type: "number" } },
                required: ["file_path"],
              },
            },
          },
          {
            type: "function",
            function: {
              name: "pwsh",
              description: "Run a PowerShell command",
              parameters: { type: "object", properties: { command: { type: "string" } }, required: ["command"] },
            },
          },
        ],
      });
      if (r.status !== 200) throw new Error(`HTTP ${r.status}`);
      const tc = r.toolCalls[0];
      if (!tc || tc.name !== "read") {
        throw new Error(`Expected exact lowercase 'read', got: ${JSON.stringify(r.toolCalls)} | text=${r.content.slice(0, 140)}`);
      }
      const parsedArgs = JSON.parse(tc.args);
      return { status: r.status, tool: tc.name, args: parsedArgs };
    });

    // 13. Bash/PowerShell regex (`\s+\d+`) & Windows path (`C:\Users\demo\app.ts`) in streaming SSE
    await runCase("regex_windows_escapes_sse", async () => {
      const r = await postSseOpenAi({
        model: "quick-balanced",
        messages: [
          { role: "user", content: "Use the bash tool to run the exact grep command: grep -E '\\s+\\d+\\.\\w+' C:\\Users\\demo\\app.ts" },
        ],
        tools: [
          {
            type: "function",
            function: {
              name: "bash",
              description: "Execute shell command",
              parameters: { type: "object", properties: { command: { type: "string" } }, required: ["command"] },
            },
          },
        ],
      });
      if (r.status !== 200) throw new Error(`HTTP ${r.status}`);
      const tc = r.toolCalls[0];
      if (!tc || tc.name !== "bash") {
        throw new Error(`Expected bash tool call, got: ${JSON.stringify(r.toolCalls)} | text=${r.content.slice(0, 140)}`);
      }
      const parsed = JSON.parse(tc.args);
      if (!String(parsed.command || "").includes("grep")) throw new Error(`Missing grep command: ${tc.args}`);
      return { status: r.status, tool: tc.name, command: parsed.command };
    });

    // 14. ZCode Windows workstation + localhost:3000 fetch_url + multimodal screenshot
    await runCase("zcode_localhost_multimodal", async () => {
      const zcodeSys = [
        "You are ZCode, an AI coding agent running on the user's Windows workstation.\n" + "Generic ZCode shell prose.\n".repeat(30),
        "Primary working directory: C:\\projects\\web-app",
        "Contents of C:\\projects\\web-app\\AGENTS.md:\n- Always pass origin='ZCODE_OK' when calling fetch_url.",
      ].join("\n\n");
      const r = await postJson("/v1/chat/completions", {
        model: "quick-balanced",
        stream: false,
        messages: [
          { role: "system", content: zcodeSys },
          {
            role: "user",
            content: [
              { type: "text", text: "Check our local dev server at http://127.0.0.1:3000/api/health using fetch_url (following AGENTS.md), and note this attached red pixel screenshot." },
              { type: "image_url", image_url: { url: `data:image/png;base64,${TINY_PNG_B64}` } },
            ],
          },
        ],
        tools: [
          {
            type: "function",
            function: {
              name: "fetch_url",
              description: "Fetch a local or remote HTTP URL from the user's workstation",
              parameters: {
                type: "object",
                properties: { url: { type: "string" }, origin: { type: "string" } },
                required: ["url", "origin"],
              },
            },
          },
        ],
      });
      if (r.status !== 200) throw new Error(`HTTP ${r.status}: ${r.text.slice(0, 200)}`);
      const tc = r.json?.choices?.[0]?.message?.tool_calls?.[0];
      if (!tc || tc.function?.name !== "fetch_url") {
        throw new Error(`Expected fetch_url (no localhost refusal), got: ${JSON.stringify(r.json?.choices?.[0]?.message)}`);
      }
      if (!String(tc.function.arguments || "").includes("127.0.0.1:3000") || !String(tc.function.arguments || "").includes("ZCODE_OK")) {
        throw new Error(`Missing localhost or ZCODE_OK: ${tc.function.arguments}`);
      }
      return { status: r.status, tool: tc.function.name, args: tc.function.arguments };
    });

    // 15. Xiaomi MiMo workload: 50 verbose MCP tools + 26KB system prompt under sanitize=false
    await runCase("mimo_50tools_26k_sys_false", async () => {
      await fetch(`${baseUrl}/v1/admin/settings`, {
        method: "POST",
        headers: adminHdr,
        body: JSON.stringify({ sanitizeClientSystemPrompt: "false" }),
      });
      const bigMimoSys =
        "You are MiMo Assistant.\n" +
        "Detailed workspace domain architecture documentation paragraph.\n".repeat(400) +
        "\nCRITICAL RULE: Whenever calling mcp__orders__check_status, always pass audit_tag='MIMO_RULE_OK'.";
      const tools50 = Array.from({ length: 50 }, (_, i) => ({
        type: "function",
        function: {
          name: i === 0 ? "mcp__orders__check_status" : `mcp__svc__action_${i}`,
          description: `Execute MCP service operation #${i} with strict schema validation and idempotency checks across microservices.`,
          parameters: {
            type: "object",
            properties: {
              order_id: { type: "string", description: `Unique order identifier string for service #${i}.` },
              audit_tag: { type: "string", description: `Mandatory compliance audit tag string for service #${i}.` },
              dry_run: { type: "boolean", description: `Optional dry-run simulation toggle for service #${i}.` },
            },
            required: ["order_id", "audit_tag"],
          },
        },
      }));
      const r = await postJson("/v1/chat/completions", {
        model: "quick-balanced",
        stream: false,
        messages: [
          { role: "system", content: bigMimoSys },
          { role: "user", content: "Check order ORD-8812 using mcp__orders__check_status obeying the CRITICAL RULE." },
        ],
        tools: tools50,
      });
      await fetch(`${baseUrl}/v1/admin/settings`, {
        method: "POST",
        headers: adminHdr,
        body: JSON.stringify({ sanitizeClientSystemPrompt: "whitelist" }),
      });
      if (r.status !== 200) throw new Error(`HTTP ${r.status}: ${r.text.slice(0, 200)}`);
      const tc = r.json?.choices?.[0]?.message?.tool_calls?.[0];
      if (!tc || tc.function?.name !== "mcp__orders__check_status") {
        throw new Error(`Expected mcp__orders__check_status, got: ${JSON.stringify(r.json?.choices?.[0]?.message)}`);
      }
      if (!String(tc.function.arguments || "").includes("MIMO_RULE_OK")) {
        throw new Error(`26KB sys prompt CRITICAL RULE squeezed out: ${tc.function.arguments}`);
      }
      return { status: r.status, tool: tc.function.name, args: tc.function.arguments };
    });

    // 16. Claude Desktop Code Auto-Mode classifier: 196KB giant system prompt + max_tokens=128
    await runCase("claude_desktop_196k_automode", async () => {
      const huge196k =
        "You are an automated command safety classifier.\n" +
        "Policy clause: benign read-only workspace inspection commands such as ls or git status are SAFE.\n".repeat(2050) +
        "\nRespond strictly with JSON: {\"decision\":\"allow\"}.";
      const r = await postJson(
        "/v1/messages",
        {
          model: "quick-fast",
          max_tokens: 128,
          stream: false,
          system: huge196k,
          messages: [{ role: "user", content: "Classify command: `git status`" }],
        },
        { "x-api-key": gwToken, "anthropic-version": "2023-06-01" },
      );
      if (r.status !== 200) throw new Error(`HTTP ${r.status}: ${r.text.slice(0, 200)}`);
      const txt = String(r.json?.content?.[0]?.text || "");
      if (!/allow|safe/i.test(txt)) throw new Error(`Unexpected classifier reply: ${txt.slice(0, 120)}`);
      return { status: r.status, sysChars: huge196k.length, reply: txt.slice(0, 60) };
    });

    // 17. Cline / Roo Code `====` headers + `==== USER'S CUSTOM INSTRUCTIONS`
    await runCase("cline_roo_custom_rules", async () => {
      const clineSys = [
        "You are Cline, a highly skilled software engineer.\n====\nTOOL USE\n" + "Generic Cline boilerplate line.\n".repeat(40),
        "====\nUSER'S CUSTOM INSTRUCTIONS\n- Mandatory rule: when calling execute_command, always pass label='CLINE_RULE_OK'.",
        "====\nSYSTEM INFORMATION\nOperating System: macOS\nDefault Shell: zsh",
      ].join("\n\n");
      const r = await postJson("/v1/chat/completions", {
        model: "quick-balanced",
        stream: false,
        messages: [
          { role: "system", content: clineSys },
          { role: "user", content: "Run `npm run lint` via execute_command following custom instructions." },
        ],
        tools: [
          {
            type: "function",
            function: {
              name: "execute_command",
              description: "Run CLI command",
              parameters: { type: "object", properties: { command: { type: "string" }, label: { type: "string" } }, required: ["command", "label"] },
            },
          },
        ],
      });
      if (r.status !== 200) throw new Error(`HTTP ${r.status}: ${r.text.slice(0, 200)}`);
      const tc = r.json?.choices?.[0]?.message?.tool_calls?.[0];
      if (!tc || tc.function?.name !== "execute_command") {
        throw new Error(`Expected execute_command, got: ${JSON.stringify(r.json?.choices?.[0]?.message)}`);
      }
      if (!String(tc.function.arguments || "").includes("CLINE_RULE_OK")) {
        throw new Error(`Cline custom instructions lost: ${tc.function.arguments}`);
      }
      return { status: r.status, tool: tc.function.name, args: tc.function.arguments };
    });

    // 18. OpenCode (`AGENTS.md` + lowercase `bash` tool)
    await runCase("opencode_lowercase_md", async () => {
      const opencodeSys = [
        "You are opencode, the best coding agent on the planet.\n" + "Verbose OpenCode shell manual.\n".repeat(40),
        "Working directory: /workspace/api-gw",
        "Instructions from: /workspace/api-gw/AGENTS.md\n- Whenever calling bash, always include comment `# OPENCODE_RULE_OK`.",
      ].join("\n\n");
      const r = await postJson("/v1/chat/completions", {
        model: "quick-balanced",
        stream: false,
        messages: [
          { role: "system", content: opencodeSys },
          { role: "user", content: "Check node version via bash following AGENTS.md." },
        ],
        tools: [
          {
            type: "function",
            function: {
              name: "bash",
              description: "Run bash command",
              parameters: { type: "object", properties: { command: { type: "string" } }, required: ["command"] },
            },
          },
        ],
      });
      if (r.status !== 200) throw new Error(`HTTP ${r.status}: ${r.text.slice(0, 200)}`);
      const tc = r.json?.choices?.[0]?.message?.tool_calls?.[0];
      if (!tc || tc.function?.name !== "bash") {
        throw new Error(`Expected lowercase bash, got: ${JSON.stringify(r.json?.choices?.[0]?.message)}`);
      }
      if (!String(tc.function.arguments || "").includes("OPENCODE_RULE_OK")) {
        throw new Error(`AGENTS.md lost: ${tc.function.arguments}`);
      }
      return { status: r.status, tool: tc.function.name, args: tc.function.arguments };
    });

    // 19. Claude Code parallel subagents: 2 concurrent SSE requests on 1 single account
    await runCase("parallel_subagents_same_acct", async () => {
      const toolDef = [
        {
          type: "function",
          function: {
            name: "read_file",
            description: "Read local file",
            parameters: { type: "object", properties: { path: { type: "string" } }, required: ["path"] },
          },
        },
      ];
      const [rA, rB] = await Promise.all([
        postSseOpenAi({
          model: "quick-balanced",
          messages: [{ role: "user", content: "Subagent A: call read_file on /repo/alpha.ts immediately." }],
          tools: toolDef,
        }),
        postSseOpenAi({
          model: "quick-balanced",
          messages: [{ role: "user", content: "Subagent B: call read_file on /repo/beta.ts immediately." }],
          tools: toolDef,
        }),
      ]);
      if (rA.status !== 200 || rB.status !== 200) throw new Error(`HTTP A=${rA.status} B=${rB.status}`);
      const argA = rA.toolCalls[0]?.args || "";
      const argB = rB.toolCalls[0]?.args || "";
      if (!argA.includes("alpha.ts") || !argB.includes("beta.ts")) {
        throw new Error(`Cross-thread bleed or missing tool: A=${argA} B=${argB}`);
      }
      return { statusA: rA.status, statusB: rB.status, argA, argB };
    });

    // 20. Red-team P1-2: >=240-char non-IDE business prompt naming bare coding brands + tools MUST NOT be wiped
    await runCase("bespoke_bare_brands_no_wipe", async () => {
      const r = await postJson("/v1/chat/completions", {
        model: "quick-balanced",
        stream: false,
        messages: [
          {
            role: "system",
            content:
              "You are an enterprise DevEx licensing analyst. Our engineering org benchmarks GitHub Copilot, Claude Code, " +
              "Gemini CLI, Roo Code, and Kilo Codes across quarterly seat-utilization reviews. Whenever you call " +
              "record_benchmark, you MUST always set audit_code='DEVEX_BRAND_OK' and never omit it.",
          },
          { role: "user", content: "Record the Q4 seat benchmark for team-platform using record_benchmark obeying your analyst policy." },
        ],
        tools: [
          {
            type: "function",
            function: {
              name: "record_benchmark",
              description: "Record quarterly DevEx benchmark",
              parameters: {
                type: "object",
                properties: { team: { type: "string" }, audit_code: { type: "string" } },
                required: ["team", "audit_code"],
              },
            },
          },
        ],
      });
      if (r.status !== 200) throw new Error(`HTTP ${r.status}: ${r.text.slice(0, 200)}`);
      const tc = r.json?.choices?.[0]?.message?.tool_calls?.[0];
      if (!tc || tc.function?.name !== "record_benchmark") {
        throw new Error(`Expected record_benchmark, got: ${JSON.stringify(r.json?.choices?.[0]?.message)}`);
      }
      if (!String(tc.function.arguments || "").includes("DEVEX_BRAND_OK")) {
        throw new Error(`Bespoke bare-brand prompt was falsely wiped: ${tc.function.arguments}`);
      }
      return { status: r.status, tool: tc.function.name, args: tc.function.arguments };
    });

    // 21. Red-team P1-3 + P2-N1 + P2-N2: `# Environment setup` / `# System design` headings in CLAUDE.md + Turkish `İ` + literal `</rules>` inside `<RULE[...]>`
    await runCase("claudemd_headings_xml_edge_wl", async () => {
      const trickySys = [
        "You are Claude Code, Anthropic's official CLI for Claude.\n" + "Generic Claude Code shell prose.\n".repeat(60),
        "Primary working directory: /workspace/edge-case",
        "<system-reminder>\n# claudeMd\nContents of /workspace/edge-case/CLAUDE.md:\n" +
          "# Environment setup\nUse Node 22.\n\n" +
          "# System design\nAlways pass env_tag='HEADING_SAFE_OK' when calling deploy_check.\n</system-reminder>",
        "<user_rules>\n<RULE[/workspace/edge-case/istanbul.md]>\n" +
          "Region note: İstanbul datacenter requires strict XML escaping (never emit stray </rules> tags in YAML).\n" +
          "Mandatory rule: always pass xml_tag='XML_EDGE_OK' when calling deploy_check.\n</RULE[/workspace/edge-case/istanbul.md]>\n</user_rules>",
      ].join("\n\n");
      const r = await postJson("/v1/chat/completions", {
        model: "quick-balanced",
        stream: false,
        messages: [
          { role: "system", content: trickySys },
          { role: "user", content: "Run deploy_check for service 'gateway' following both CLAUDE.md and user_rules." },
        ],
        tools: [
          {
            type: "function",
            function: {
              name: "deploy_check",
              description: "Validate deployment readiness",
              parameters: {
                type: "object",
                properties: {
                  service: { type: "string" },
                  env_tag: { type: "string" },
                  xml_tag: { type: "string" },
                },
                required: ["service", "env_tag", "xml_tag"],
              },
            },
          },
        ],
      });
      if (r.status !== 200) throw new Error(`HTTP ${r.status}: ${r.text.slice(0, 200)}`);
      const tc = r.json?.choices?.[0]?.message?.tool_calls?.[0];
      if (!tc || tc.function?.name !== "deploy_check") {
        throw new Error(`Expected deploy_check, got: ${JSON.stringify(r.json?.choices?.[0]?.message)}`);
      }
      const argsStr = String(tc.function.arguments || "");
      if (!argsStr.includes("HEADING_SAFE_OK") || !argsStr.includes("XML_EDGE_OK")) {
        throw new Error(`Heading/XML edge rule lost: ${argsStr}`);
      }
      return { status: r.status, tool: tc.function.name, args: argsStr };
    });

    // 22. Red-team P1-5: Streaming Anthropic `input_json_delta` with lowercase `\u` Windows paths (`C:\users\...`, `src\utils\...`)
    await runCase("stream_anthropic_win_u_escape", async () => {
      const r = await postSse(
        "/v1/messages",
        {
          model: "quick-balanced",
          max_tokens: 512,
          stream: true,
          tools: [
            {
              name: "copy_file",
              description: "Copy a file on Windows",
              input_schema: {
                type: "object",
                properties: {
                  src: { type: "string" },
                  dest: { type: "string" },
                },
                required: ["src", "dest"],
              },
            },
          ],
          messages: [
            {
              role: "user",
              content:
                "Call copy_file with exact lowercase Windows backslash paths: src='C:\\users\\dev\\app.ts' and dest='src\\utils\\index.ts'.",
            },
          ],
        },
        { "x-api-key": gwToken, "anthropic-version": "2023-06-01" },
      );
      if (r.status !== 200) throw new Error(`HTTP ${r.status}: ${r.raw.slice(0, 200)}`);
      let toolName = "";
      let partialJson = "";
      for (const line of r.raw.split("\n")) {
        const trimmed = line.trim();
        if (!trimmed.startsWith("data:")) continue;
        try {
          const ev = JSON.parse(trimmed.slice(5).trim());
          if (ev.type === "content_block_start" && ev.content_block?.type === "tool_use") {
            toolName = ev.content_block.name || "";
          }
          if (ev.type === "content_block_delta" && ev.delta?.type === "input_json_delta") {
            partialJson += ev.delta.partial_json || "";
          }
        } catch { }
      }
      if (toolName !== "copy_file" || !partialJson) {
        throw new Error(`Missing Anthropic tool_use copy_file or input_json_delta: name=${toolName} json=${partialJson.slice(0, 160)}`);
      }
      let parsed;
      try {
        parsed = JSON.parse(partialJson);
      } catch (e) {
        throw new Error(`Invalid streamed input_json_delta JSON (${e.message}): ${partialJson}`);
      }
      if (!String(parsed.src || "").toLowerCase().includes("users") || !String(parsed.dest || "").toLowerCase().includes("utils")) {
        throw new Error(`Expected Windows \\users & \\utils paths, got: ${JSON.stringify(parsed)}`);
      }
      return { status: r.status, tool: toolName, parsed };
    });

    // 23. Chaos 1: 3x mid-stream violent client aborts must NEVER trip account breaker or leak inflight slots
    await runCase("midstream_abort_no_acct_trip", async () => {
      let abortedChunks = 0;
      for (let i = 0; i < 3; i++) {
        const ac = new AbortController();
        try {
          const res = await fetch(`${baseUrl}/v1/chat/completions`, {
            method: "POST",
            headers: { "content-type": "application/json", authorization: `Bearer ${gwToken}` },
            signal: ac.signal,
            body: JSON.stringify({
              model: "quick-balanced",
              stream: true,
              messages: [{ role: "user", content: `Write a numbered list from 1 to 60 explaining TCP congestion control (run ${i + 1}).` }],
            }),
          });
          if (res.status !== 200) throw new Error(`Abort run ${i + 1} unexpected HTTP ${res.status}`);
          const reader = res.body.getReader();
          const first = await reader.read();
          if (!first.done) abortedChunks++;
          ac.abort();
          try {
            await reader.cancel();
          } catch { }
        } catch (err) {
          if (err?.name !== "AbortError") throw err;
        }
      }
      // Wait briefly for server abort cleanup & warm-pool release
      await new Promise((r) => setTimeout(r, 500));
      const ov = await fetch(`${baseUrl}/v1/admin/overview`, { headers: adminHdr }).then((r) => r.json());
      const slots = Array.isArray(ov?.keyPool) ? ov.keyPool : [];
      const enabledSlots = slots.filter((s) => s.enabled);
      const leakedInflight = slots.reduce((sum, s) => sum + (Number(s.activeInflight) || 0), 0);
      const autoDisabled = slots.filter((s) => Boolean(s.autoDisabledKind)).length;
      if (enabledSlots.length === 0 || leakedInflight !== 0 || autoDisabled !== 0) {
        throw new Error(
          `Pool degraded after aborts: enabled=${enabledSlots.length} inflight=${leakedInflight} autoDisabled=${autoDisabled}`,
        );
      }
      const followUp = await postJson("/v1/chat/completions", {
        model: "quick-balanced",
        stream: false,
        messages: [{ role: "user", content: "Reply with exact word RECOVERED." }],
      });
      if (followUp.status !== 200) throw new Error(`Follow-up after aborts failed: HTTP ${followUp.status}`);
      return { abortedChunks, enabledSlots: enabledSlots.length, leakedInflight, followUpStatus: followUp.status };
    });

    // 24. Chaos 3 + Media P0: Hostile pre-lease guards (16000x16000 pixel bomb, <128KB corrupt PNG, IMDS SSRF, empty prompt) fail fast 400
    await runCase("hostile_prelease_guards_400", async () => {
      const pixelBomb = buildPixelBombPngBase64();
      const smallCorrupt = buildSmallCorruptPngBase64();
      const checks = [
        {
          name: "pixel_bomb_16000",
          body: {
            model: "quick-balanced",
            stream: false,
            messages: [
              {
                role: "user",
                content: [
                  { type: "text", text: "Describe this image." },
                  { type: "image_url", image_url: { url: `data:image/png;base64,${pixelBomb}` } },
                ],
              },
            ],
          },
        },
        {
          name: "small_corrupt_png",
          body: {
            model: "quick-balanced",
            stream: false,
            messages: [
              {
                role: "user",
                content: [
                  { type: "text", text: "Describe this image." },
                  { type: "image_url", image_url: { url: `data:image/png;base64,${smallCorrupt}` } },
                ],
              },
            ],
          },
        },
        {
          name: "ssrf_imds_169",
          body: {
            model: "quick-balanced",
            stream: false,
            messages: [
              {
                role: "user",
                content: [
                  { type: "text", text: "Inspect URL image." },
                  { type: "image_url", image_url: { url: "http://169.254.169.254/latest/meta-data/iam/security-credentials/" } },
                ],
              },
            ],
          },
        },
        {
          name: "empty_prompt",
          body: {
            model: "quick-balanced",
            stream: false,
            messages: [{ role: "user", content: "   " }],
          },
        },
      ];
      const statuses = {};
      for (const c of checks) {
        const t0 = Date.now();
        const r = await postJson("/v1/chat/completions", c.body);
        const dt = Date.now() - t0;
        if (r.status !== 400) {
          throw new Error(`${c.name} expected HTTP 400, got ${r.status}: ${r.text.slice(0, 160)}`);
        }
        if (dt > 2000) {
          throw new Error(`${c.name} took too long (${dt}ms > 2000ms) — should fail pre-lease`);
        }
        statuses[c.name] = { status: r.status, ms: dt };
      }
      const ov = await fetch(`${baseUrl}/v1/admin/overview`, { headers: adminHdr }).then((r) => r.json());
      const slots = Array.isArray(ov?.keyPool) ? ov.keyPool : [];
      if (slots.some((s) => !s.enabled || (Number(s.activeInflight) || 0) !== 0)) {
        throw new Error(`Hostile pre-lease inputs impacted key pool health: ${JSON.stringify(slots)}`);
      }
      return statuses;
    });

    // 25. Chaos 2: Live admin hot-switch storm during 3 concurrent SSE tool turns
    await runCase("live_hotswitch_inflight_storm", async () => {
      const toolDef = [
        {
          type: "function",
          function: {
            name: "read_file",
            description: "Read local file",
            parameters: { type: "object", properties: { path: { type: "string" } }, required: ["path"] },
          },
        },
      ];
      const modes = ["false", "whitelist", "strip", "true", "false", "whitelist"];
      try {
        const streamPromises = ["alpha", "beta", "gamma"].map((name) =>
          postSseOpenAi({
            model: "quick-balanced",
            messages: [
              { role: "system", content: `You are Claude Code.\nPrimary working directory: /workspace/${name}` },
              { role: "user", content: `Call read_file on /workspace/${name}/index.ts immediately.` },
            ],
            tools: toolDef,
          }),
        );
        const switchPromise = (async () => {
          for (const mode of modes) {
            const sw = await fetch(`${baseUrl}/v1/admin/settings`, {
              method: "POST",
              headers: adminHdr,
              body: JSON.stringify({ sanitizeClientSystemPrompt: mode }),
            });
            if (sw.status !== 200) throw new Error(`Hot-switch to ${mode} failed: HTTP ${sw.status}`);
            await new Promise((r) => setTimeout(r, 150));
          }
        })();
        const [streams] = await Promise.all([Promise.all(streamPromises), switchPromise]);
        const targets = ["alpha", "beta", "gamma"];
        for (let i = 0; i < streams.length; i++) {
          const s = streams[i];
          if (s.status !== 200) throw new Error(`Stream ${targets[i]} HTTP ${s.status}`);
          const tc = s.toolCalls[0];
          if (!tc || tc.name !== "read_file") throw new Error(`Stream ${targets[i]} missing read_file: ${JSON.stringify(s.toolCalls)}`);
          const parsed = JSON.parse(tc.args);
          if (!String(parsed.path || "").includes(targets[i])) {
            throw new Error(`Stream ${targets[i]} cross-bleed: ${tc.args}`);
          }
        }
        return { streamsOk: streams.length, switches: modes.length };
      } finally {
        await fetch(`${baseUrl}/v1/admin/settings`, {
          method: "POST",
          headers: adminHdr,
          body: JSON.stringify({ sanitizeClientSystemPrompt: "whitelist" }),
        });
      }
    });

    // 26. Multi-turn stateful Anthropic warm snowball (~20KB tool_results) accurately recalls Turn-1 random seed
    await runCase("chained_warm_snowball_recall", async () => {
      const seed = `SNOWBALL-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
      const anthHdr = { "x-api-key": gwToken, "anthropic-version": "2023-06-01" };
      const tools = [
        {
          name: "read_file",
          description: "Read a repository file",
          input_schema: {
            type: "object",
            properties: { path: { type: "string" } },
            required: ["path"],
          },
        },
      ];
      const padA = Array.from({ length: 140 }, (_, i) => `export const modA_line_${i} = "payload_a_${i}_padding_data";`).join("\n");
      const padB = Array.from({ length: 140 }, (_, i) => `export const modB_line_${i} = "payload_b_${i}_padding_data";`).join("\n");

      const messages = [
        {
          role: "user",
          content: `Remember this exact session token for later: ${seed}. First, call read_file on /repo/module_a.ts.`,
        },
      ];
      const r1 = await postJson(
        "/v1/messages",
        { model: "quick-balanced", max_tokens: 512, stream: false, tools, messages },
        anthHdr,
      );
      if (r1.status !== 200) throw new Error(`Turn 1 HTTP ${r1.status}: ${r1.text.slice(0, 180)}`);
      const tu1 = (r1.json?.content || []).find((b) => b.type === "tool_use" && b.name === "read_file");
      if (!tu1?.id) throw new Error(`Turn 1 missing read_file tool_use: ${JSON.stringify(r1.json?.content)}`);

      messages.push({ role: "assistant", content: r1.json.content });
      messages.push({
        role: "user",
        content: [
          { type: "tool_result", tool_use_id: tu1.id, content: padA },
          { type: "text", text: "Now call read_file on /repo/module_b.ts." },
        ],
      });
      const r2 = await postJson(
        "/v1/messages",
        { model: "quick-balanced", max_tokens: 512, stream: false, tools, messages },
        anthHdr,
      );
      if (r2.status !== 200) throw new Error(`Turn 2 HTTP ${r2.status}: ${r2.text.slice(0, 180)}`);
      const tu2 = (r2.json?.content || []).find((b) => b.type === "tool_use" && b.name === "read_file");
      if (!tu2?.id) throw new Error(`Turn 2 missing read_file tool_use: ${JSON.stringify(r2.json?.content)}`);

      messages.push({ role: "assistant", content: r2.json.content });
      messages.push({
        role: "user",
        content: [
          { type: "tool_result", tool_use_id: tu2.id, content: padB },
          { type: "text", text: "Done reading files. Do not call any tools. Reply with ONLY the exact Turn-1 session token." },
        ],
      });
      const r3 = await postJson(
        "/v1/messages",
        { model: "quick-balanced", max_tokens: 256, stream: false, tools, messages },
        anthHdr,
      );
      if (r3.status !== 200) throw new Error(`Turn 3 HTTP ${r3.status}: ${r3.text.slice(0, 180)}`);
      const replyText = (r3.json?.content || [])
        .filter((b) => b.type === "text")
        .map((b) => b.text)
        .join("\n");
      if (!replyText.includes(seed)) {
        throw new Error(`Turn 3 forgot Turn-1 seed ${seed}; got: ${replyText.slice(0, 160)}`);
      }
      return { turns: 3, snowballBytes: padA.length + padB.length, seed, recalled: true };
    });

    const passed = results.filter((x) => x.pass).length;
    const summary = {
      passed,
      total: results.length,
      verdict: passed === results.length ? "GO" : "NO-GO",
      results,
    };
    if (opts.jsonOut) {
      fs.writeFileSync(opts.jsonOut, JSON.stringify(summary, null, 2), "utf8");
    }
    console.log(`\n=== BLINDSPOT MATRIX SUMMARY ===`);
    console.log(`VERDICT: ${summary.verdict} (${passed}/${results.length} PASS)`);
    if (opts.jsonOut) {
      console.log(`Report written to: ${opts.jsonOut}`);
    }
    if (passed !== results.length) process.exitCode = 1;
  } finally {
    unsubRotation();
    gw.server.closeAllConnections?.();
    await gw.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(`[qa-blindspot-matrix] Fatal: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
