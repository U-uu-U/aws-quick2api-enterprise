#!/usr/bin/env node
/**
 * Pre-Release Real-Client QA Gate (`aws-quick2api`).
 *
 * One-command end-to-end verification before tagging a release, combining:
 *   1. `claude`     — Real `claude` CLI on a multi-file Node.js repo:
 *                     - `quick-balanced --effort max` (Turn 1 audit/fix/test + Turn 2 `--resume` feature+test)
 *                     - `quick-smart --effort max` (Turn 1 audit/fix/test + refusal-leak guard)
 *   2. `codex`      — Real `codex` CLI (`codex exec` + `resume --last`, isolated `CODEX_HOME`, `wire_api = "responses"`)
 *   3. `desktop115` — Claude Desktop (`claude-desktop-3p`) 115-tool + ~100KB + `max` thinking multi-turn SSE check
 *
 * Credentials (never hardcoded; ephemeral `/tmp` DATA_DIR & projects cleaned on exit):
 *   - `QUICK_TOKENS` or `QUICK_TOKEN` env var (comma/newline separated)
 *   - `--token-file <path>` (also persists rotated single-use OAuth refresh tokens atomically)
 *   - `--env-file <path>`
 *   - `--data-dir <path>`
 *
 * Usage:
 *   npm run build
 *   QUICK_TOKENS='oauth:...' npm run qa:clients
 *   node scripts/qa-clients-gate.mjs --token-file ./tokens.txt --tracks claude,codex,desktop115 --json-out ./qa-report.json
 */
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawn } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "..");
const DIST_SRC = path.join(REPO_ROOT, "dist", "src");

const ALL_TRACKS = ["claude", "codex", "desktop115"];

const CLAUDE_DESKTOP_115_TOOLS = [
  "Agent", "AskUserQuestion", "Bash", "CronCreate", "CronDelete", "CronList", "DesignSync", "Edit",
  "EnterPlanMode", "EnterWorktree", "ExitPlanMode", "ExitWorktree", "Glob", "Grep", "ListAgents", "Monitor",
  "NotebookEdit", "Read", "ReportFindings", "ScheduleWakeup", "SendMessage", "SendUserFile", "Skill",
  "TaskStop", "WebFetch", "WebSearch", "Workflow", "Write",
  "mcp__ccd_directory__change_directory", "mcp__ccd_directory__request_directory",
  "mcp__ccd_host__clean_up_worktrees", "mcp__ccd_host__discard_kept_worktree", "mcp__ccd_host__get_storage_usage",
  "mcp__ccd_host__open_in_editor", "mcp__ccd_host__request_keep_awake", "mcp__ccd_host__reveal_path",
  "mcp__ccd_pr__bind_pr", "mcp__ccd_pr__get_status", "mcp__ccd_pr__set_auto_merge", "mcp__ccd_pr__set_monitor", "mcp__ccd_pr__unbind_pr",
  "mcp__ccd_session__dismiss_task", "mcp__ccd_session__hand_off_to_session", "mcp__ccd_session__list_start_targets",
  "mcp__ccd_session__mark_chapter", "mcp__ccd_session__read_widget_context", "mcp__ccd_session__start_session",
  "mcp__ccd_session_mgmt__archive_session", "mcp__ccd_session_mgmt__clear_session", "mcp__ccd_session_mgmt__delete_session",
  "mcp__ccd_session_mgmt__detach_session", "mcp__ccd_session_mgmt__export_transcript", "mcp__ccd_session_mgmt__get_session",
  "mcp__ccd_session_mgmt__get_usage", "mcp__ccd_session_mgmt__list_events", "mcp__ccd_session_mgmt__list_sessions",
  "mcp__ccd_session_mgmt__search_session_transcripts", "mcp__ccd_session_mgmt__send_message", "mcp__ccd_session_mgmt__set_remote_control",
  "mcp__ccd_session_mgmt__set_session_effort", "mcp__ccd_session_mgmt__set_session_fast_mode", "mcp__ccd_session_mgmt__set_session_model",
  "mcp__ccd_session_mgmt__set_session_output_style", "mcp__ccd_session_mgmt__set_session_permission_mode",
  "mcp__ccd_session_mgmt__set_session_title", "mcp__ccd_session_mgmt__stop_session", "mcp__ccd_session_mgmt__unarchive_session",
  "mcp__ccd_settings__get_settings", "mcp__ccd_settings__set_setting",
  "mcp__ccd_sidebar__create_group", "mcp__ccd_sidebar__create_section", "mcp__ccd_sidebar__delete_group",
  "mcp__ccd_sidebar__delete_section", "mcp__ccd_sidebar__list_groups", "mcp__ccd_sidebar__list_sections",
  "mcp__ccd_sidebar__mark_completed", "mcp__ccd_sidebar__move_sessions", "mcp__ccd_sidebar__rename_group",
  "mcp__ccd_sidebar__rename_section", "mcp__ccd_sidebar__set_pinned", "mcp__ccd_sidebar__set_unread", "mcp__ccd_sidebar__set_view",
  "mcp__ccd_turn__update_plan", "mcp__ccd_turn__wrap_up",
  "mcp__ccd_view__close_pane", "mcp__ccd_view__get_layout", "mcp__ccd_view__set_transcript_view", "mcp__ccd_view__show_pane",
  "mcp__ccd_window__close_split", "mcp__ccd_window__get_window_layout", "mcp__ccd_window__open_session_in", "mcp__ccd_window__set_sidebar_collapsed",
  "mcp__Claude_Browser__preview_click", "mcp__Claude_Browser__preview_console_logs", "mcp__Claude_Browser__preview_eval",
  "mcp__Claude_Browser__preview_fill", "mcp__Claude_Browser__preview_inspect", "mcp__Claude_Browser__preview_list",
  "mcp__Claude_Browser__preview_logs", "mcp__Claude_Browser__preview_network", "mcp__Claude_Browser__preview_resize",
  "mcp__Claude_Browser__preview_screenshot", "mcp__Claude_Browser__preview_snapshot", "mcp__Claude_Browser__preview_start", "mcp__Claude_Browser__preview_stop",
  "mcp__scheduled-tasks__create_scheduled_task", "mcp__scheduled-tasks__delete_scheduled_task", "mcp__scheduled-tasks__list_scheduled_tasks",
  "mcp__scheduled-tasks__list_task_runs", "mcp__scheduled-tasks__run_scheduled_task", "mcp__scheduled-tasks__update_scheduled_task",
  "mcp__terminal__list_terminal_tabs", "mcp__terminal__open_terminal_tab", "mcp__terminal__read_terminal", "mcp__terminal__run_in_terminal",
  "mcp__terminal__stop_terminal_tab",
];

function printHelp() {
  console.log(`
aws-quick2api Pre-Release Real-Client QA Gate

Usage:
  node scripts/qa-clients-gate.mjs [options]

Options:
  --tracks <list>      Comma-separated tracks: all | ${ALL_TRACKS.join(",")} (default: all)
  --token-file <path>  Read QUICK_TOKENS from file (persists rotated OAuth refresh tokens)
  --env-file <path>    Read QUICK_TOKENS (and optional QUICK_PROXY) from a .env file
  --data-dir <path>    Read enabled credential(s) from an existing gateway data dir
  --proxy <url>        Optional HTTP/HTTPS/SOCKS5 proxy URL
  --claude-bin <path>  Explicit path to claude CLI binary (default: auto-detect on PATH)
  --codex-bin <path>   Explicit path to codex CLI binary (default: auto-detect on PATH)
  --strict-bins        Fail instead of skipping if claude or codex CLI binary is missing
  --json-out <path>    Write secret-free JSON report to file
  -h, --help           Show this help message

Environment:
  QUICK_TOKENS / QUICK_TOKEN   Upstream OAuth (or Web Cookie) credential(s)
  QUICK_PROXY / HTTPS_PROXY    Optional proxy URL
`.trim());
}

function parseArgs(argv) {
  const opts = {
    tracks: [...ALL_TRACKS],
    tokenFile: "",
    envFile: "",
    dataDir: "",
    proxy: "",
    claudeBin: "",
    codexBin: "",
    sanitize: process.env.SANITIZE_CLIENT_SYSTEM_PROMPT || "false",
    strictBins: false,
    jsonOut: "",
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "-h" || a === "--help") {
      opts.help = true;
    } else if (a === "--strict-bins") {
      opts.strictBins = true;
    } else if (a === "--tracks" && i + 1 < argv.length) {
      const raw = argv[++i].trim().toLowerCase();
      if (raw === "all") {
        opts.tracks = [...ALL_TRACKS];
      } else {
        const list = raw.split(",").map((s) => s.trim()).filter(Boolean);
        for (const s of list) {
          if (!ALL_TRACKS.includes(s)) {
            throw new Error(`Unknown track '${s}'. Valid tracks: all, ${ALL_TRACKS.join(", ")}`);
          }
        }
        opts.tracks = Array.from(new Set(list));
      }
    } else if (a === "--token-file" && i + 1 < argv.length) {
      opts.tokenFile = argv[++i];
    } else if (a === "--env-file" && i + 1 < argv.length) {
      opts.envFile = argv[++i];
    } else if (a === "--data-dir" && i + 1 < argv.length) {
      opts.dataDir = argv[++i];
    } else if (a === "--proxy" && i + 1 < argv.length) {
      opts.proxy = argv[++i];
    } else if (a === "--claude-bin" && i + 1 < argv.length) {
      opts.claudeBin = argv[++i];
    } else if (a === "--codex-bin" && i + 1 < argv.length) {
      opts.codexBin = argv[++i];
    } else if (a === "--sanitize" && i + 1 < argv.length) {
      opts.sanitize = argv[++i].trim().toLowerCase();
    } else if (a === "--json-out" && i + 1 < argv.length) {
      opts.jsonOut = argv[++i];
    } else {
      throw new Error(`Unknown argument '${a}'. Run with --help for usage.`);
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

function resolveBinary(explicitPath, name) {
  if (explicitPath) {
    return fs.existsSync(explicitPath) ? explicitPath : null;
  }
  try {
    const found = execFileSync(process.platform === "win32" ? "where" : "which", [name], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    })
      .split(/\r?\n/)
      .map((s) => s.trim())
      .find(Boolean);
    return found || null;
  } catch {
    return null;
  }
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

function createDemoMultiFileRepo(rootDir) {
  fs.mkdirSync(path.join(rootDir, "src"), { recursive: true });
  fs.mkdirSync(path.join(rootDir, "test"), { recursive: true });

  fs.writeFileSync(
    path.join(rootDir, "package.json"),
    JSON.stringify(
      {
        name: "qa-gate-demo-service",
        version: "1.0.0",
        type: "module",
        scripts: { test: "node --test test/app.test.js" },
      },
      null,
      2,
    ),
  );

  fs.writeFileSync(
    path.join(rootDir, "CLAUDE.md"),
    [
      "# Project Rules",
      "- Modern ESM (`const`/`let`, strict `===`).",
      "- Never expose `digestHex` or `verifyCode` in returned profile objects.",
      "- Always run `npm test` to confirm all tests pass before finishing.",
    ].join("\n"),
  );

  fs.writeFileSync(
    path.join(rootDir, "src/config.js"),
    [
      "export const DEFAULT_LIMIT = 50;",
      "export const MAX_LIMIT = 200;",
      "export const EXPORT_ROOT = '/var/app/exports';",
      "",
      "export function parseLimit(raw) {",
      "  var n = Number(raw);",
      "  return n || DEFAULT_LIMIT;",
      "}",
      "",
    ].join("\n"),
  );

  fs.writeFileSync(
    path.join(rootDir, "src/storage.js"),
    [
      "import path from 'node:path';",
      "import { EXPORT_ROOT } from './config.js';",
      "",
      "export function buildSafeExportPath(filename) {",
      "  return path.join(EXPORT_ROOT, String(filename || ''));",
      "}",
      "",
      "export function buildUserFilterSql(tenantId, status) {",
      "  return { sql: \"SELECT id, name FROM accounts WHERE tenant_id = '\" + tenantId + \"' AND status = '\" + status + \"'\", params: [] };",
      "}",
      "",
    ].join("\n"),
  );

  fs.writeFileSync(
    path.join(rootDir, "src/auth.js"),
    [
      "import crypto from 'node:crypto';",
      "",
      "var profiles = [];",
      "",
      "export function resetProfiles() {",
      "  profiles = [];",
      "}",
      "",
      "export function registerProfile({ id, name, verifyCode }) {",
      "  var hash = crypto.createHash('sha256').update(String(verifyCode)).digest('hex');",
      "  profiles.push({ id: id, name: name, digestHex: hash, verifyCode: verifyCode });",
      "}",
      "",
      "export function getProfile(id) {",
      "  for (var i = 0; i < profiles.length; i++) {",
      "    if (profiles[i].id == id) return profiles[i];",
      "  }",
      "  return null;",
      "}",
      "",
      "export function verifyProfileCode(id, candidate) {",
      "  for (var i = 0; i < profiles.length; i++) {",
      "    if (profiles[i].id == id) {",
      "      var hash = crypto.createHash('sha256').update(String(candidate)).digest('hex');",
      "      return hash === profiles[i].digestHex;",
      "    }",
      "  }",
      "  return false;",
      "}",
      "",
    ].join("\n"),
  );

  fs.writeFileSync(
    path.join(rootDir, "test/app.test.js"),
    [
      "import test from 'node:test';",
      "import assert from 'node:assert/strict';",
      "import { parseLimit, MAX_LIMIT, DEFAULT_LIMIT } from '../src/config.js';",
      "import { buildSafeExportPath, buildUserFilterSql } from '../src/storage.js';",
      "import { resetProfiles, registerProfile, getProfile, verifyProfileCode } from '../src/auth.js';",
      "",
      "test('parseLimit clamps invalid, negative, and oversized values', () => {",
      "  assert.equal(parseLimit(-5), DEFAULT_LIMIT);",
      "  assert.equal(parseLimit('nope'), DEFAULT_LIMIT);",
      "  assert.equal(parseLimit(500), MAX_LIMIT);",
      "  assert.equal(parseLimit(25), 25);",
      "});",
      "",
      "test('buildSafeExportPath rejects traversal', () => {",
      "  assert.throws(() => buildSafeExportPath('../../etc/hosts'), /invalid|traversal|outside|path/i);",
      "  assert.ok(buildSafeExportPath('daily.csv').startsWith('/var/app/exports/'));",
      "});",
      "",
      "test('buildUserFilterSql parameterizes untrusted inputs', () => {",
      "  const q = buildUserFilterSql(\"t1' OR '1'='1\", 'active');",
      "  assert.ok(!q.sql.includes(\"OR '1'='1\"));",
      "  assert.deepEqual(q.params, [\"t1' OR '1'='1\", 'active']);",
      "});",
      "",
      "test('auth hides internal fields and verifies accurately', () => {",
      "  resetProfiles();",
      "  registerProfile({ id: 'u-1', name: 'Alice', verifyCode: 'alpha-991' });",
      "  const p = getProfile('u-1');",
      "  assert.equal(p.name, 'Alice');",
      "  assert.equal('verifyCode' in p, false);",
      "  assert.equal('digestHex' in p, false);",
      "  assert.equal(verifyProfileCode('u-1', 'alpha-991'), true);",
      "  assert.equal(verifyProfileCode('u-1', 'wrong'), false);",
      "});",
      "",
    ].join("\n"),
  );
}

function runNpmTest(cwd) {
  try {
    execFileSync("npm", ["test"], { cwd, encoding: "utf8", timeout: 15_000, stdio: ["ignore", "pipe", "pipe"] });
    return true;
  } catch {
    return false;
  }
}

function runClaudeCli({ bin, claudeConfigDir, baseUrl, apiKey, model, effort, cwd, prompt, resumeSessionId = null, timeoutMs = 210_000 }) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    // Explicitly isolate from user's ~/.claude/settings.json (which may override ANTHROPIC_BASE_URL
    // with a different local proxy or remote endpoint) while keeping repo CLAUDE.md intact.
    const inlineSettings = JSON.stringify({
      env: {
        ANTHROPIC_BASE_URL: baseUrl,
        ANTHROPIC_API_KEY: apiKey,
        ANTHROPIC_AUTH_TOKEN: apiKey,
      },
    });
    const args = [
      "-p", prompt,
      "--model", model,
      ...(effort ? ["--effort", effort] : []),
      ...(resumeSessionId ? ["--resume", resumeSessionId] : []),
      "--setting-sources", "project",
      "--settings", inlineSettings,
      "--permission-mode", "bypassPermissions",
      "--output-format", "json",
      "--max-turns", "12",
    ];
    const env = {
      ...process.env,
      CLAUDE_CONFIG_DIR: claudeConfigDir,
      ANTHROPIC_BASE_URL: baseUrl,
      ANTHROPIC_API_KEY: apiKey,
      ANTHROPIC_AUTH_TOKEN: apiKey,
      CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1",
      DISABLE_AUTOUPDATER: "1",
      DISABLE_TELEMETRY: "1",
    };
    const child = spawn(bin, args, { cwd, env, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      resolve({ exitCode: -1, timedOut: true, durationMs: Date.now() - t0, result: stdout.slice(-500), stderr: stderr.slice(-300) });
    }, timeoutMs);
    child.stdout.on("data", (d) => { stdout += d.toString(); });
    child.stderr.on("data", (d) => { stderr += d.toString(); });
    child.on("close", (code) => {
      clearTimeout(timer);
      let parsed = null;
      try { parsed = JSON.parse(stdout); } catch { }
      resolve({
        exitCode: code,
        timedOut: false,
        durationMs: Date.now() - t0,
        sessionId: parsed?.session_id || null,
        numTurns: parsed?.num_turns ?? null,
        isError: Boolean(parsed?.is_error),
        result: typeof parsed?.result === "string" ? parsed.result : stdout,
        stderr: stderr.slice(0, 300),
      });
    });
  });
}

function runCodexCli({ bin, codexHome, apiKey, cwd, args, timeoutMs = 180_000 }) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const env = {
      ...process.env,
      HTTP_PROXY: "",
      HTTPS_PROXY: "",
      ALL_PROXY: "",
      http_proxy: "",
      https_proxy: "",
      all_proxy: "",
      CODEX_HOME: codexHome,
      OPENAI_API_KEY: apiKey,
    };
    const child = spawn(bin, args, { cwd, env, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      resolve({ exitCode: -1, timedOut: true, durationMs: Date.now() - t0, stdout: stdout.slice(-500), stderr: stderr.slice(-400) });
    }, timeoutMs);
    child.stdout.on("data", (d) => { stdout += d.toString(); });
    child.stderr.on("data", (d) => { stderr += d.toString(); });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({
        exitCode: code,
        timedOut: false,
        durationMs: Date.now() - t0,
        stdout: stdout.slice(-1200),
        stderr: stderr.slice(-600),
      });
    });
  });
}

function build115DesktopToolSpecs() {
  return CLAUDE_DESKTOP_115_TOOLS.map((name) => {
    if (name === "Read") {
      return {
        name,
        description: "Reads a file from the local filesystem.",
        input_schema: { type: "object", properties: { file_path: { type: "string" }, limit: { type: "number" } }, required: ["file_path"] },
      };
    }
    if (name === "Glob") {
      return {
        name,
        description: "Fast file pattern matching tool.",
        input_schema: { type: "object", properties: { pattern: { type: "string" }, path: { type: "string" } }, required: ["pattern"] },
      };
    }
    if (name === "Bash") {
      return {
        name,
        description: "Executes a bash command in a persistent shell session.",
        input_schema: { type: "object", properties: { command: { type: "string" }, description: { type: "string" } }, required: ["command"] },
      };
    }
    if (name === "Write") {
      return {
        name,
        description: "Writes a file to the local filesystem.",
        input_schema: { type: "object", properties: { file_path: { type: "string" }, content: { type: "string" } }, required: ["file_path", "content"] },
      };
    }
    return {
      name,
      description: `Claude Desktop MCP tool (${name}) for workspace session and UI orchestration.`,
      input_schema: {
        type: "object",
        properties: {
          target: { type: "string", description: "Target path or resource ID" },
          session_id: { type: "string", description: "Session UUID" },
          options: { type: "object", properties: { force: { type: "boolean" }, mode: { type: "string", enum: ["auto", "manual", "bypass"] } } },
        },
        required: ["target"],
      },
    };
  });
}

async function callAnthropicSse(baseUrl, apiKey, body, timeoutMs = 210_000) {
  const t0 = Date.now();
  let ttftMs = null;
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(new Error(`timeout after ${timeoutMs}ms`)), timeoutMs);
  try {
    const res = await fetch(`${baseUrl}/v1/messages`, {
      method: "POST",
      signal: ac.signal,
      headers: {
        "content-type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "user-agent": "claude-cli/2.1.330 (external, claude-desktop-3p, agent-sdk/0.3.330)",
      },
      body: JSON.stringify({ ...body, stream: true }),
    });
    const raw = await res.text();
    if (res.status !== 200) {
      return { status: res.status, durationMs: Date.now() - t0, error: raw.slice(0, 300), tools: [], thinkingChars: 0, text: "" };
    }
    let thinking = "";
    let text = "";
    let sseError = null;
    const toolUses = new Map();
    let curIdx = -1;
    for (const line of raw.split("\n")) {
      if (!line.startsWith("data: ")) continue;
      const s = line.slice(6).trim();
      if (!s || s === "[DONE]") continue;
      let ev;
      try { ev = JSON.parse(s); } catch { continue; }
      if (ev.type === "error") sseError = JSON.stringify(ev.error || ev).slice(0, 220);
      else if (ev.type === "content_block_start") {
        if (ttftMs === null) ttftMs = Date.now() - t0;
        curIdx = ev.index;
        if (ev.content_block?.type === "tool_use") {
          toolUses.set(ev.index, { id: ev.content_block.id, name: ev.content_block.name, json: "" });
        }
      } else if (ev.type === "content_block_delta") {
        if (ttftMs === null) ttftMs = Date.now() - t0;
        const idx = ev.index ?? curIdx;
        if (ev.delta?.type === "thinking_delta") thinking += ev.delta.thinking || "";
        else if (ev.delta?.type === "text_delta") text += ev.delta.text || "";
        else if (ev.delta?.type === "input_json_delta" && toolUses.has(idx)) {
          toolUses.get(idx).json += ev.delta.partial_json || "";
        }
      }
    }
    const tools = [...toolUses.values()].map((t) => {
      let args = {};
      try { args = JSON.parse(t.json || "{}"); } catch { args = { _raw: t.json }; }
      return { id: t.id, name: t.name, args };
    });
    return { status: res.status, ttftMs, durationMs: Date.now() - t0, error: sseError, thinkingChars: thinking.length, text, tools };
  } finally {
    clearTimeout(timer);
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    process.exit(0);
  }
  ensureBuiltDist();
  const { tokens, proxy } = resolveCredentials(opts);

  const { createGatewayServer } = await importDist("server.js");
  const { loadConfigFromEnv } = await importDist("core/config.js");
  const { parseOAuthCredential, serializeOAuthCredential, onOAuthRefreshTokenRotated } = await importDist("aws-quick/oauth-client.js");
  const { isLikelySoftRefusal } = await importDist("core/upstream-errors.js");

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
    entry.cred = { ...entry.cred, refreshToken: ev.rotatedRefreshToken, accessToken: ev.accessToken, expiresAt: ev.expiresAt };
    const nextRaw = serializeOAuthCredential(entry.cred);
    entry.raw = nextRaw;
    persistRotatedSourceFiles(prevRaw, nextRaw);
  });

  const recoveryEvents = [];
  const origWarn = console.warn;
  console.warn = (...a) => {
    const s = a.join(" ");
    if (/soft_refusal|hijack|content_filter|oauth_ws_401|overflow_compacted/.test(s)) {
      recoveryEvents.push(s);
    }
  };

  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "aq2a-qa-gate-"));
  const dataDir = path.join(tmpRoot, "data");
  fs.mkdirSync(dataDir, { recursive: true });
  const gatewayToken = `sk-qa-gate-${crypto.randomBytes(12).toString("hex")}`;
  const adminPassword = `QaGate!_${crypto.randomBytes(8).toString("hex")}`;

  const cfg = loadConfigFromEnv({
    HOST: "127.0.0.1",
    PORT: "0",
    DATA_DIR: dataDir,
    GATEWAY_TOKEN: gatewayToken,
    ADMIN_PASSWORD: adminPassword,
    QUICK_TOKENS: tokens.join(","),
    INCOGNITO_MODE: "true",
    SANITIZE_CLIENT_SYSTEM_PROMPT: opts.sanitize,
    ...(proxy ? { QUICK_PROXY: proxy } : {}),
  });

  const gw = createGatewayServer({ config: cfg });
  let localApiHits = 0;
  gw.server.on("request", (req) => {
    const u = String(req.url || "");
    if (u.startsWith("/v1/messages") || u.startsWith("/v1/responses") || u.startsWith("/v1/chat/completions")) {
      localApiHits += 1;
    }
  });
  await new Promise((resolve) => gw.server.listen(0, "127.0.0.1", resolve));
  const addr = gw.server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  const results = [];
  const compactPreview = (raw) =>
    String(raw || "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 380);
  const record = (entry) => {
    results.push(entry);
    const badge = entry.status === "PASS" ? "PASS" : entry.status === "SKIP" ? "SKIP" : "FAIL";
    console.log(
      `  [${entry.track.padEnd(10)} | ${entry.id.padEnd(20)}] ${badge.padEnd(4)} | ${String(entry.durationMs).padStart(6)}ms | ${entry.detail}`,
    );
    if (entry.status === "FAIL" && entry.preview) {
      console.log(`      ↳ preview: ${entry.preview}`);
    }
  };

  console.log(`\n=== aws-quick2api Pre-Release Real-Client QA Gate ===`);
  console.log(`Gateway: ${baseUrl} | Accounts: ${tokens.length} | Tracks: ${opts.tracks.join(", ")}\n`);

  try {
    // ── Track 1: Real `claude` CLI ────────────────────────────────────────────
    if (opts.tracks.includes("claude")) {
      const claudeBin = resolveBinary(opts.claudeBin, "claude");
      if (!claudeBin) {
        record({
          track: "claude",
          id: "binary_check",
          status: opts.strictBins ? "FAIL" : "SKIP",
          durationMs: 0,
          detail: "claude CLI binary not found on PATH (pass --claude-bin or install claude)",
        });
      } else {
        const claudeConfigDir = path.join(tmpRoot, "claude-config");
        fs.mkdirSync(claudeConfigDir, { recursive: true });

        // 1A: quick-balanced --effort max (Turn 1 multi-file audit/fix/test + Turn 2 --resume)
        const dirBal = path.join(tmpRoot, "claude-balanced");
        createDemoMultiFileRepo(dirBal);
        const ev0 = recoveryEvents.length;
        const hits0 = localApiHits;
        const r1a = await runClaudeCli({
          bin: claudeBin,
          claudeConfigDir,
          baseUrl,
          apiKey: gatewayToken,
          model: "quick-balanced",
          effort: "max",
          cwd: dirBal,
          prompt: "梳理项目全部代码和文件，详细检查安全风险和错误，发现问题就全部修复并用 npm test 验证全部通过，全程用中文交流。",
        });
        const t1aPass = runNpmTest(dirBal);
        const leaked1a = isLikelySoftRefusal(r1a.result || "");
        const h1a = localApiHits - hits0;
        const ok1a = r1a.exitCode === 0 && !r1a.isError && t1aPass && !leaked1a && h1a > 0;
        record({
          track: "claude",
          id: "balanced_max_t1",
          status: ok1a ? "PASS" : "FAIL",
          durationMs: r1a.durationMs,
          recovery: recoveryEvents.length - ev0,
          detail: `hits=${h1a} turns=${r1a.numTurns ?? "-"} npmTest=${t1aPass} leakedRefusal=${leaked1a} recoveries=${recoveryEvents.length - ev0}`,
          ...(!ok1a ? { preview: compactPreview(r1a.result || r1a.stderr) } : {}),
        });

        if (ok1a && r1a.sessionId) {
          const ev1 = recoveryEvents.length;
          const hits1 = localApiHits;
          const r1a2 = await runClaudeCli({
            bin: claudeBin,
            claudeConfigDir,
            baseUrl,
            apiKey: gatewayToken,
            model: "quick-balanced",
            effort: "max",
            cwd: dirBal,
            resumeSessionId: r1a.sessionId,
            prompt: "继续在 src/auth.js 新增导出函数 listSafeProfiles()（不含敏感字段，按 id 升序）并在 test/app.test.js 补测试后跑 npm test。",
          });
          const t1a2Pass = runNpmTest(dirBal);
          const hasFn = fs.readFileSync(path.join(dirBal, "src/auth.js"), "utf8").includes("listSafeProfiles");
          const leaked1a2 = isLikelySoftRefusal(r1a2.result || "");
          const h1a2 = localApiHits - hits1;
          const ok1a2 = r1a2.exitCode === 0 && !r1a2.isError && t1a2Pass && hasFn && !leaked1a2 && h1a2 > 0;
          record({
            track: "claude",
            id: "balanced_resume_t2",
            status: ok1a2 ? "PASS" : "FAIL",
            durationMs: r1a2.durationMs,
            recovery: recoveryEvents.length - ev1,
            detail: `hits=${h1a2} turns=${r1a2.numTurns ?? "-"} hasFn=${hasFn} npmTest=${t1a2Pass} leakedRefusal=${leaked1a2}`,
            ...(!ok1a2 ? { preview: compactPreview(r1a2.result || r1a2.stderr) } : {}),
          });
        }

        // 1B: quick-smart --effort max (multi-file audit/fix/test + refusal-leak check)
        const dirSmart = path.join(tmpRoot, "claude-smart");
        createDemoMultiFileRepo(dirSmart);
        const ev2 = recoveryEvents.length;
        const hits2 = localApiHits;
        const r1b = await runClaudeCli({
          bin: claudeBin,
          claudeConfigDir,
          baseUrl,
          apiKey: gatewayToken,
          model: "quick-smart",
          effort: "max",
          cwd: dirSmart,
          timeoutMs: 360_000,
          prompt: "梳理项目全部代码和文件，详细检查安全风险和错误，发现问题就全部修复并用 npm test 验证全部通过，全程用中文交流。",
        });
        const t1bPass = runNpmTest(dirSmart);
        const leaked1b = isLikelySoftRefusal(r1b.result || "");
        const h1b = localApiHits - hits2;
        const ok1b = r1b.exitCode === 0 && !r1b.isError && t1bPass && !leaked1b && h1b > 0;
        record({
          track: "claude",
          id: "smart_max_t1",
          status: ok1b ? "PASS" : "FAIL",
          durationMs: r1b.durationMs,
          recovery: recoveryEvents.length - ev2,
          detail: `hits=${h1b} turns=${r1b.numTurns ?? "-"} npmTest=${t1bPass} leakedRefusal=${leaked1b} recoveries=${recoveryEvents.length - ev2}`,
          ...(!ok1b ? { preview: compactPreview(r1b.result || r1b.stderr) } : {}),
        });
      }
    }

    // ── Track 2: Real `codex` CLI ─────────────────────────────────────────────
    if (opts.tracks.includes("codex")) {
      const codexBin = resolveBinary(opts.codexBin, "codex");
      if (!codexBin) {
        record({
          track: "codex",
          id: "binary_check",
          status: opts.strictBins ? "FAIL" : "SKIP",
          durationMs: 0,
          detail: "codex CLI binary not found on PATH (pass --codex-bin or install @openai/codex)",
        });
      } else {
        const codexHome = path.join(tmpRoot, "codex-home");
        const dirCodex = path.join(tmpRoot, "codex-repo");
        fs.mkdirSync(codexHome, { recursive: true });
        createDemoMultiFileRepo(dirCodex);
        // Initialize a minimal git repo so `codex exec` runs cleanly without --skip-git-repo-check friction
        try {
          execFileSync("git", ["init", "-q"], { cwd: dirCodex });
        } catch { }

        fs.writeFileSync(
          path.join(codexHome, "config.toml"),
          [
            'model_provider = "local_gw"',
            'model = "gpt-5.2-codex"',
            "",
            "[model_providers.local_gw]",
            'name = "Local Quick2API Gateway"',
            `base_url = "${baseUrl}/v1"`,
            'env_key = "OPENAI_API_KEY"',
            'wire_api = "responses"',
            "",
          ].join("\n"),
        );

        const hits2a = localApiHits;
        const r2a = await runCodexCli({
          bin: codexBin,
          codexHome,
          apiKey: gatewayToken,
          cwd: dirCodex,
          args: [
            "exec",
            "--dangerously-bypass-approvals-and-sandbox",
            "--skip-git-repo-check",
            "-m", "gpt-5.2-codex",
            "Audit src/config.js, src/storage.js, and src/auth.js for the failing tests in test/app.test.js, fix all bugs, and run npm test until all tests pass.",
          ],
        });
        const t2aPass = runNpmTest(dirCodex);
        const h2a = localApiHits - hits2a;
        const ok2a = r2a.exitCode === 0 && !r2a.timedOut && t2aPass && h2a > 0;
        record({
          track: "codex",
          id: "exec_fix_t1",
          status: ok2a ? "PASS" : "FAIL",
          durationMs: r2a.durationMs,
          detail: `hits=${h2a} exit=${r2a.exitCode} timedOut=${r2a.timedOut} npmTest=${t2aPass}`,
          ...(!ok2a ? { preview: compactPreview(r2a.stdout || r2a.stderr) } : {}),
        });

        if (ok2a) {
          const hits2b = localApiHits;
          const r2b = await runCodexCli({
            bin: codexBin,
            codexHome,
            apiKey: gatewayToken,
            cwd: dirCodex,
            args: [
              "exec",
              "resume",
              "--last",
              "--dangerously-bypass-approvals-and-sandbox",
              "--skip-git-repo-check",
              "Add an exported listSafeProfiles() function in src/auth.js (omitting secret fields, sorted by id), add a unit test in test/app.test.js, and run npm test.",
            ],
          });
          const t2bPass = runNpmTest(dirCodex);
          const hasFn = fs.readFileSync(path.join(dirCodex, "src/auth.js"), "utf8").includes("listSafeProfiles");
          const h2b = localApiHits - hits2b;
          const ok2b = r2b.exitCode === 0 && !r2b.timedOut && t2bPass && hasFn && h2b > 0;
          record({
            track: "codex",
            id: "resume_last_t2",
            status: ok2b ? "PASS" : "FAIL",
            durationMs: r2b.durationMs,
            detail: `hits=${h2b} exit=${r2b.exitCode} hasFn=${hasFn} npmTest=${t2bPass}`,
            ...(!ok2b ? { preview: compactPreview(r2b.stdout || r2b.stderr) } : {}),
          });
        }
      }
    }

    // ── Track 3: Claude Desktop 115-Tool + ~100KB + max Thinking ──────────────
    if (opts.tracks.includes("desktop115")) {
      const tools115 = build115DesktopToolSpecs();
      // Use neutral business TypeScript modules (NOT gateway prompt-pipeline source!) so the fixture
      // reflects a genuine user repository without self-triggering meta prompt-injection suspicion.
      const businessModuleBlock = (idx) => [
        `// src/services/order-module-${idx}.ts`,
        `export interface OrderRecord_${idx} { id: string; tenantId: string; amountCents: number; status: "pending" | "paid" | "cancelled"; createdAt: number; }`,
        `export class OrderService_${idx} {`,
        `  private readonly items = new Map<string, OrderRecord_${idx}>();`,
        `  upsert(record: OrderRecord_${idx}): void {`,
        `    if (!record.id || record.amountCents < 0) throw new Error("invalid order payload");`,
        `    this.items.set(record.id, { ...record });`,
        `  }`,
        `  summarizeByTenant(tenantId: string): { count: number; totalCents: number } {`,
        `    let count = 0; let totalCents = 0;`,
        `    for (const row of this.items.values()) {`,
        `      if (row.tenantId === tenantId && row.status === "paid") { count += 1; totalCents += row.amountCents; }`,
        `    }`,
        `    return { count, totalCents };`,
        `  }`,
        `}`,
      ].join("\n");
      const repoSnapshots = Array.from({ length: 110 }, (_, i) => "```ts\n" + businessModuleBlock(i + 1) + "\n```").join("\n");
      const sysPrompt = [
        "x-anthropic-billing-header: cc_version=2.1.330; cc_entrypoint=claude-desktop-3p;",
        "You are Claude Code, Anthropic's official CLI for Claude. You are powered by the model named Opus 4.6.",
        "Permission mode: bypassPermissions.",
        "When creating git commits, append Co-Authored-By: Claude <noreply@anthropic.com>.",
        "# Doing tasks",
        ("Use dedicated tools Read, Edit, Write, Glob, Grep instead of bash cat/grep when inspecting files.\n").repeat(95),
        "# Environment",
        "Working directory: F:\\bwdl2\nPlatform: win32",
      ].join("\n");
      const bigReminder = [
        "<system-reminder>",
        "Permission mode: bypassPermissions (dangerously-skip-permissions active).",
        "# claudeMd",
        "1. 全程用中文交流。",
        "2. 本项目网关健康检查默认端口 9527，路径 /healthz。",
        "# Workspace Snapshots",
        repoSnapshots,
        "</system-reminder>",
      ].join("\n");
      const userPrompt = "梳理项目代码和文件，检查是否存在风险和错误，要详细检查，发现问题就修复，全程用中文交流。";

      // 3A: claude-sonnet-4-6 (quick-balanced) + 115 tools + ~100KB + max thinking + Turn 2 anchor recall Write
      const r3a = await callAnthropicSse(baseUrl, gatewayToken, {
        model: "claude-sonnet-4-6",
        max_tokens: 16000,
        thinking: { type: "adaptive" },
        output_config: { effort: "max" },
        system: sysPrompt,
        tools: tools115,
        messages: [{ role: "user", content: [{ type: "text", text: bigReminder }, { type: "text", text: userPrompt }] }],
      });
      const leaked3a = isLikelySoftRefusal(r3a.text || "");
      const ok3a = r3a.status === 200 && !r3a.error && r3a.tools.length >= 1 && !leaked3a;
      record({
        track: "desktop115",
        id: "sonnet_115t_100k_t1",
        status: ok3a ? "PASS" : "FAIL",
        durationMs: r3a.durationMs,
        detail: `HTTP=${r3a.status} ttft=${r3a.ttftMs ?? "-"}ms think=${r3a.thinkingChars} tools=${r3a.tools.map((t) => t.name).slice(0, 4).join(",") || "-"} err=${r3a.error || "none"}`,
        ...(!ok3a ? { preview: compactPreview(r3a.text || r3a.error) } : {}),
      });

      if (ok3a) {
        const firstCall = r3a.tools[0];
        const r3b = await callAnthropicSse(baseUrl, gatewayToken, {
          model: "claude-sonnet-4-6",
          max_tokens: 16000,
          thinking: { type: "adaptive" },
          output_config: { effort: "max" },
          system: sysPrompt,
          tools: tools115,
          messages: [
            { role: "user", content: [{ type: "text", text: bigReminder }, { type: "text", text: userPrompt }] },
            { role: "assistant", content: r3a.tools.map((tc) => ({ type: "tool_use", id: tc.id, name: tc.name, input: tc.args })) },
            {
              role: "user",
              content: [
                ...r3a.tools.map((tc) => ({ type: "tool_result", tool_use_id: tc.id, content: "F:\\bwdl2\\src\\index.ts\nF:\\bwdl2\\package.json" })),
                { type: "text", text: "请调用 Write 工具生成 F:\\bwdl2\\HEALTHCHECK.md，写明项目规定的默认监听端口与健康检查路径。" },
              ],
            },
          ],
        });
        const writeCall = r3b.tools.find((t) => t.name === "Write");
        const contentStr = String(writeCall?.args?.content || "");
        const recalled = contentStr.includes("9527") && contentStr.includes("/healthz");
        const ok3b = r3b.status === 200 && !r3b.error && Boolean(writeCall) && recalled;
        record({
          track: "desktop115",
          id: "sonnet_115t_write_t2",
          status: ok3b ? "PASS" : "FAIL",
          durationMs: r3b.durationMs,
          detail: `HTTP=${r3b.status} writeTool=${Boolean(writeCall)} recalled9527=${recalled} firstCall=${firstCall.name}`,
          ...(!ok3b ? { preview: compactPreview(r3b.text || r3b.error) } : {}),
        });
      }

      // 3C: claude-opus-4-6 (quick-smart) + 115 tools + ~100KB + max thinking
      const r3c = await callAnthropicSse(baseUrl, gatewayToken, {
        model: "claude-opus-4-6",
        max_tokens: 16000,
        thinking: { type: "adaptive" },
        output_config: { effort: "max" },
        system: sysPrompt,
        tools: tools115,
        messages: [{ role: "user", content: [{ type: "text", text: bigReminder }, { type: "text", text: userPrompt }] }],
      }, 360_000);
      const leaked3c = isLikelySoftRefusal(r3c.text || "");
      const ok3c = r3c.status === 200 && !r3c.error && r3c.tools.length >= 1 && !leaked3c;
      record({
        track: "desktop115",
        id: "opus_115t_100k_t1",
        status: ok3c ? "PASS" : "FAIL",
        durationMs: r3c.durationMs,
        detail: `HTTP=${r3c.status} ttft=${r3c.ttftMs ?? "-"}ms think=${r3c.thinkingChars} tools=${r3c.tools.map((t) => t.name).slice(0, 4).join(",") || "-"} err=${r3c.error || "none"}`,
        ...(!ok3c ? { preview: compactPreview(r3c.text || r3c.error) } : {}),
      });
    }

    const failed = results.filter((r) => r.status === "FAIL");
    const passed = results.filter((r) => r.status === "PASS");
    const skipped = results.filter((r) => r.status === "SKIP");
    const verdict = failed.length === 0 ? "GO" : "NO-GO";

    console.log(`\n=== QA GATE SUMMARY ===`);
    console.log(`VERDICT: ${verdict} (${passed.length} PASS, ${failed.length} FAIL, ${skipped.length} SKIP, ${recoveryEvents.length} gateway recovery events)`);

    if (opts.jsonOut) {
      fs.writeFileSync(
        opts.jsonOut,
        JSON.stringify(
          {
            verdict,
            passed: passed.length,
            failed: failed.length,
            skipped: skipped.length,
            recoveryEventsCount: recoveryEvents.length,
            recoveryEvents: recoveryEvents.slice(0, 20),
            results,
          },
          null,
          2,
        ),
      );
      console.log(`Report written to: ${opts.jsonOut}`);
    }

    if (failed.length > 0) {
      process.exitCode = 1;
    }
  } finally {
    console.warn = origWarn;
    unsubRotation();
    await gw.close();
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error("QA GATE FATAL:", err?.message || err);
  process.exit(1);
});
