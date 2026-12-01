# aws-quick2api

English | **[简体中文](./README.md)**

[![Release](https://img.shields.io/github/v/release/kuk-888/aws-quick2api?display_name=tag&sort=semver&style=flat-square)](https://github.com/kuk-888/aws-quick2api/releases)
[![GHCR](https://img.shields.io/badge/GHCR-aws--quick2api-2496ED?logo=docker&logoColor=white&style=flat-square)](https://github.com/kuk-888/aws-quick2api/pkgs/container/aws-quick2api)
[![Community: LINUX DO](https://img.shields.io/badge/Community-LINUX%20DO-1f2937?style=flat-square)](https://linux.do)
[![Telegram](https://img.shields.io/badge/Telegram-Group-26A5E4?logo=telegram&logoColor=white&style=flat-square)](https://t.me/+-2B2GA8qESpjYWZl)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=flat-square)](./LICENSE)

Single-process **OpenAI & Anthropic API gateway** for **AWS Quick**. Runs on Linux, Docker, macOS, and Windows without installing the official desktop app, and ships with a built-in Web Console (`aws-quick-admin`).

> **Disclaimer**: Independent third-party open-source project intended strictly as an **OpenAI / Anthropic protocol compatibility & WebSocket / EventStream reverse-proxy study tool**, not affiliated with or endorsed by Amazon Web Services (AWS). Contains no proprietary AWS binaries or assets. Always authenticate exclusively with your own legitimate account and comply with upstream Terms of Service—do not use for commercial relay, resale, bulk registration, or any non-compliant purpose. Users assume full responsibility for compliant usage.

> [!TIP]
> **Community & Feedback**: Join the [**Telegram Community Group**](https://t.me/+-2B2GA8qESpjYWZl) for release announcements, setup help, and discussions, or open a [**GitHub Issue**](https://github.com/kuk-888/aws-quick2api/issues).

---

## What It Does

- **Dual-Protocol API**: Exposes OpenAI (`/v1/chat/completions`, `/v1/responses`, `/v1/models`) and Anthropic (`/v1/messages`, `/v1/messages/count_tokens`) endpoints with SSE streaming, standard streaming `stop` / `stop_sequences` truncation (immediately dispatches upstream `stop_generation` to save quota while sparing thinking and tool-call JSON), tool/function calling, thinking blocks, and multimodal image inputs (base64 & SSRF-checked remote URLs up to 10 MB).
- **Headless Auth (No Desktop App Required)**:
  - **2-step OAuth PKCE wizard** in the Web Console (universal multi-cell tenant discovery, 90-day auto-refresh, automatic email & display name extraction).
  - **Web Cookie import** (`Copy as cURL` from `quick.aws.com`), batch JSON backup/restore, and optional macOS `local-outpost` reuse.
- **Large Context & Streaming Resilience**:
  - Raised single-frame safe budget to **`59.6 KB`** (`44 KB` inline system + tool-bridge slot with 8-tier progressive schema compaction, dynamic post-strategy system-prompt byte budgeting, and binary-search truncation safety floor for extreme 300–700 MCP toolsets — full compatibility with Claude Code `2.1.x` mid-conversation `role: "system"`, deferred `ToolSearch`, `100–350+` MCP tools, 196 KB Auto-Mode classifiers, and Codex CLI `namespace`/`apply_patch` without slicing JSON). Oversized contexts on OAuth accounts automatically use AWS Quick's **native out-of-band `.txt` attachment upload** (dynamic UTF-8/JSON binary-search inline window, overlapping speculative parallel WS dial & handshake to shave ~1s off cold turns; 60s DLP poll verification + preserving the latest user request even under heavy `>44 KB` IDE system prompts + Turn-2 warm incremental reuse; upload 401/429 propagates cleanly to refresh/failover without silent chunk downgrade); non-OAuth accounts use `≤59.6 KB` JSON-escaped UTF-8 chunking (with a 45s `turn_usage` watchdog and a 12-chunk safety cap). Streaming requests above 16 KB or with tools flush `HTTP 200` + `: keepalive` heartbeats once an upstream slot is leased (preserving genuine pre-lease HTTP `429` responses while preventing Cloudflare `524` timeouts), and multi-segment deep-thinking / cloud-tool turns reset the thinking watchdog to prevent false `504` kills.
  - **11-Client Coding Ecosystem & Tool Normalization**: Declarative `ClientProfileRegistry` natively supports **Claude Code, Codex CLI, Cursor, Windsurf, Cline, Roo Code, Kilo Code, OpenCode, ZCode, DeepSeek Harness (DSH), and Antigravity / Gemini / GitHub Copilot** (plus MiMo, Cherry Studio, and any OpenAI/Anthropic client). Both streaming and non-streaming parsers share `ToolCallNormalizer` for **unambiguous case-insensitive tool-name canonicalization** (`Read -> read`, `BASH -> bash`, preventing `unknown tool` errors on lowercase-tool clients) and **RFC-8259 invalid backslash auto-repair** (automatically repairs bash regexes like `\s`/`\d`/`\w`/`\.` and non-JSON Windows path escapes like `C:\Users\...` / `src\utils\...` so tool arguments always parse as valid JSON).
  - Streaming sanitizer converts AWS Quick's proprietary `<decision>` / `<decisions>` / `<artifact>` UI XML into plain Markdown while leaving fenced code blocks untouched.
- **Auto-Managed Custom Agent & Clean Tool Bridge**:
  - Enabled by default (`AUTO_ENSURE_CODING_AGENT=true`): on the first call to an unbound account, the gateway uses AWS Quick's native WebSocket protocol to discover an existing custom agent or automatically create & publish `Coding Assistant` from your template, persisting its `chat_agent_id` to `.env` for zero-overhead reuse.
  - When a custom agent is active, tool bridging switches to ultra-clean minimal JSON schemas (no verbose anti-refusal boilerplate; zero `user_message` suffix injection on Opus/Sonnet), reliably powering local files, `.env`, shell, MCP, Skills, and Codex `apply_patch`.
  - Under **Routing & Strategy**, hot-update `AUTO_ENSURE_CODING_AGENT` and the global default instructions template `CUSTOM_AGENT_PROMPT`; under **Credentials**, click **Agent** on any account to inspect live custom agents, switch or restore default in one click, auto-create/bind, or **edit & hot-publish an existing agent's prompt directly to AWS Quick**.
- **Anti-False-Positive Sanitization & Cloud-Tool Hijack Recovery**:
  - Automatically strips forged/high-risk CLI billing headers (`x-anthropic-billing-header`), softens conflicting CLI identity lines, and normalizes outbound `<system-reminder>` tags into neutral notes without affecting conversation prefix hashes; automatically retries on a clean thread if AWS Quick's built-in cloud workspace tools hijack client tool calls (strictly preserving the user's requested model and thinking effort — never rewriting user prompts or silently downgrading).
- **Multi-Account Groups, Strict Isolation & Per-Credential Proxies**:
  - `quota-aware` (strictly shields endangered `<15%` accounts, spreads active concurrency across safe accounts first, then prefers `>=40%` top-tier slots with per-group round-robin cursors to eliminate skew and cross-group starvation), `least-busy`, and `round-robin` scheduling, sticky session affinity (high Bedrock Prompt Cache hit rate), automatic circuit-breaking on quota exhaustion, and zero-cold-start brief-backoff failover on 401/429/502/503/529/`Service is busy` (evicts only the failed conversation's affinity without disturbing other active sessions).
  - **Account Groups & Strict Sub-Key Binding**: Create, rename, or delete account groups and assign accounts individually or in batch via dropdown modal under **Credentials**; bind any `sk-aq-...` sub-key to a specific group under **Sub-Keys** for **strict in-group scheduling** (never leaks across groups or falls back to the global pool when the bound group is empty/exhausted). Moving or deleting groups immediately evicts stale affinity & warm sessions, and live request traces record both group and slot.
  - Zero-dependency per-account outbound proxy (automatically falls back to global `HTTPS_PROXY`/`HTTP_PROXY`/`ALL_PROXY` respecting IPv6/wildcard `NO_PROXY` when unset), natively supporting `http://`, `https://`, `socks5://`, `socks5h://` (remote DNS), and common provider shorthands (`host:port`, `user:pass@host:port`, `host:port:user:pass`), with automatic transient retry for outbound proxies.
- **Native Incognito Privacy & Dedicated WS Warm Reuse**:
  - Combines **native `incognito: true` (zero AWS cloud history)** with **per-conversation dedicated WebSocket keepalive & warm incremental reuse** across all protocols (with universal IDE metadata envelope normalization so dynamic `<user_info>`/`<open_and_recently_viewed_files>`/`<environment_context>`/`<system-reminder>` edits across Claude Code, Codex CLI, Cursor, Cline, Roo, Kilo, and Witan keep high warm-hit rates) for **1.2–3.2s** follow-up latency; 5-tuple session isolation prevents cross-talk, idle disconnects seamlessly fall back to lossless `59.6 KB` chunked replay with zero amnesia, and cloud mode (`INCOGNITO=false`) additionally supports cross-disconnect `thread_id` resume.
- **Built-in Web Console (`aws-quick-admin`)**:
  - Served at `/dashboard` (EN/ZH, Light/Dark). Includes overview charts, routed-model breakdown, 6-state credential multi-select filtering (Active / Cooldown / Quota Exhausted / Token Revoked / Account Suspended / Manually Disabled), live quota refresh & subscription/quota status, one-click unhealthy credential recheck or re-auth recovery, dropdown group management & batch assignment, grouped toolbar dropdowns with unified confirmation dialogs across all pages, batch cloud session cleanup, scoped `sk-aq-...` sub-keys (bound credential group, model allowlist, concurrency, quota, expiry), auto-saved routing settings, and real-time request traces.

---

## Architecture

```mermaid
flowchart LR
  C["OpenAI / Anthropic Clients<br/>Claude Code / Cursor / Cherry Studio / Cline"] -->|"HTTP / SSE"| G
  subgraph G["aws-quick2api (Node.js + TypeScript)"]
    A["Auth & Sub-Keys"] --> P["Protocol Layer<br/>OpenAI & Anthropic"]
    P --> E["Execution Engine"]
    W["Web Console (/dashboard)"] -.-> A
  end
  E -->|"Local Session (optional)"| O["Amazon Quick (macOS)"]
  E -->|"HTTPS / WSS (+ Optional Proxy)"| Q["AWS Quick Cloud"]
```

---

## Screenshots

### Overview Dashboard

![Overview](./docs/screenshots/overview.png)

### Credentials & Quota Pool

![Credentials & Quota Pool](./docs/screenshots/credentials.png)

<details>
<summary>More Console Views (Client Sub-Keys / Model Access / Routing & Incognito)</summary>

#### Client Sub-Keys & Quick Connect
![Sub-Keys](./docs/screenshots/subkeys.png)

#### Model Access Control
![Models](./docs/screenshots/models.png)

#### Routing, Affinity & Incognito
![Routing](./docs/screenshots/routing.png)

</details>

---

## Adding Credentials

Open the Web Console (`http://127.0.0.1:3456/dashboard`) and click **+ Add Credential**:

1. **OAuth PKCE Wizard (Recommended · 90-day auto-refresh)**: Follow the built-in 2-step wizard (Step 1 discovers your account's tenant/cell; Step 2 authorizes access and stores a 90-day refresh token).

![OAuth 2-Step Wizard](./docs/screenshots/oauth-wizard.png)

2. **Web Cookie Import (`Copy as cURL`)**: In a browser signed in to `quick.aws.com`, open DevTools (`F12`) → **Network** → right-click any `quick.aws.com` request → **Copy as cURL**, then paste it into the **Cookie Import** tab.

| Step 1: Copy as cURL | Step 2: Paste & Import |
| :---: | :---: |
| ![Copy as cURL](./docs/screenshots/cookie-step1-curl.png) | ![Cookie Import](./docs/screenshots/cookie-step2-import.png) |

---

## Model Mapping & Observed Routing

| Model ID | Mode | Default Reasoning | Observed Routed Model | Best For |
| :--- | :--- | :--- | :--- | :--- |
| `quick-fast` | `fast` | `off` | `us.anthropic.claude-haiku-5-5` | Fast everyday Q&A and high concurrency |
| `quick-balanced` | `balanced` | `off` | `us.anthropic.claude-sonnet-5-5` | **Recommended daily default for Claude Code / IDE tool workflows** |
| `quick-balanced-think` | `balanced` | `medium` | `us.anthropic.claude-sonnet-5-5` | Balanced tasks with thinking enabled |
| `quick-smart` | `smart` | `off` | `us.anthropic.claude-sonnet-5` / `us.anthropic.claude-opus-5-5` (dynamic) | Complex reasoning and architecture tasks |
| `quick-smart-think` | `smart` | `high` | `us.anthropic.claude-sonnet-5` / `us.anthropic.claude-opus-5-5` (dynamic) | Deep reasoning with high thinking effort |
| `quick-advanced` | `advanced` | `high` | Account-dependent | Requires Advanced entitlement; disable if unavailable on your plan |

> **Dynamic Routing (Important)**: Underlying models are assigned server-side by AWS Quick and cannot be pinned from the client. In live probes, `fast` typically lands on `claude-haiku-5-5` (1M context), `balanced` on `claude-sonnet-5-5`, and **`smart` is dynamically routed by AWS Quick to `claude-sonnet-5` or `claude-opus-5-5`** depending on upstream routing policies. **Client Model Tip**: `quick-balanced` (typically routed to the newer `claude-sonnet-5-5`) delivers the best balance of tool-calling reliability and low latency, making it the recommended daily default for Claude Code and IDE clients; use `quick-smart` / `quick-smart-think` when your subscription routes `smart` to `claude-opus-5-5` or for dedicated deep-reasoning turns. With `SHOW_ROUTED_MODEL_IN_THINKING=true` (default), line 1 of the opening thinking block surfaces mode, thinking effort, and the live observed routed model (`routed=` / `routed≈`; non-streaming responses always show exact `routed=`) on thinking-enabled turns (`effort != off` or upstream thinking) while keeping plain `effort=off` replies clean. Every request exposes `x-quick-mode` and `x-quick-effort` HTTP response headers (non-streaming requests and streaming requests on observed slots also return `x-quick-routed-model`; for the very first streaming turn on an unobserved cold slot before `turn_usage`, see the thinking header or console trace logs), OpenAI `system_fingerprint`, and console request logs. Hot-toggleable in **Routing & Strategy** (`true` / `always` / `false`).
>
> **Aliases & Overrides**: Common Claude aliases (`claude-sonnet-4-6`, `claude-opus-4-6`, `claude-fable-5-2` / `fable`, etc.), Codex CLI default models (`gpt-5-codex`, `gpt-5.1-codex*`, `gpt-5.2-codex*`, `gpt-5.3-codex*`, `codex-latest` -> `quick-smart`; `codex-mini*` -> `quick-fast`), and parenthetical hints (e.g. `quick-balanced(Sonnet)`, `quick-smart(max)`) are accepted automatically. Reasoning effort (`off` / `low` / `medium` / `high` / `max`) can be overridden and passed through natively via `reasoning_effort`, `reasoning.effort`, `thinking.enabled`, `output_config.effort`, `enable_thinking`, `-max` suffixes, or bracket syntax (`quick-smart[effort=max]`).

---

## Quick Start

### Requirements
- Node.js `>= 22.13.0` (or Docker)

### Run Locally

```bash
git clone https://github.com/kuk-888/aws-quick2api.git
cd aws-quick2api
npm install
npm test

cp .env.example .env
# Optional: set a strong random ADMIN_PASSWORD in .env (required on remote servers). Leave GATEWAY_TOKEN unset:
# a random sk-aq-... key is generated on first start (copy it from Console -> Sub-Keys). Placeholder values are rejected at startup.
npm start
```

### Run with Docker Compose

Uses the published multi-arch (`linux/amd64`, `linux/arm64`) GHCR image (`ghcr.io/kuk-888/aws-quick2api:latest`) by default:

```bash
cp .env.example .env
docker compose up -d
```

To upgrade later:

```bash
docker compose pull && docker compose up -d
```

To build from local source instead, comment out `image:` and uncomment `build: .` in `docker-compose.yml`, then run `docker compose up -d --build`.

> **Lossless Upgrades & One-Click Web Self-Update (Zero Data Loss)**: All runtime state is decoupled from the code/image — upstream pool credentials and routing settings persist atomically in `./data/pool-state.json` (with debounced best-effort mirroring back to writable `.env` on structural edits and OAuth rotations), while client sub-keys (`gateway-keys.json`), model toggles (`model-access.json`), usage ledger (`usage-ledger.json`), metadata-only request audit logs (`request-traces.json`), and admin sessions stay in `./data/`:
> - **One-Click Web Self-Update (Docker & Source, zero `docker.sock`)**: Once running under the `bootstrap.js` supervisor (pull the latest Docker image once, or start host installs via `npm start` / `node dist/src/bootstrap.js`), click the version pill in the Web Console → **Update & Restart**. Every update verifies `SHA256SUMS.txt`, checks the native dependency fingerprint (`depsHash`), flushes state cleanly, restarts in-place (~2–5s), and auto-rolls back if the new release crashes within startup grace (manual rollback is also one click away; releases that bump native dependencies like `sharp`/`ws` are safely blocked with terminal upgrade commands).
> - **Docker CLI Upgrade**: Keep `./.env` and `./data`, then run `docker compose pull && docker compose up -d` (a newer built-in image automatically supersedes any older cached hot-update);
> - **Source CLI Upgrade**: Keep `.env` and `data/`, then run `git pull && npm ci && npm run build` and restart (using `npm start` or `node dist/src/bootstrap.js`);
> - **One-time permission step only when upgrading Docker from `<= v0.1.15`**: `v0.1.16+` runs as non-root (`node`, UID/GID `1000:1000`) with `cap_drop: [ALL]`. If your existing `./data` or `.env` is owned by `root`, run `chown -R 1000:1000 data .env` once before upgrading.

- **Web Console**: `http://127.0.0.1:3456/dashboard`
- **OpenAI Base URL**: `http://127.0.0.1:3456/v1`
- **Anthropic Base URL**: `http://127.0.0.1:3456`

---

## Environment Variables

See [.env.example](./.env.example) for the full template:

| Variable | Default | Description |
| :--- | :--- | :--- |
| `HOST` / `PORT` | `127.0.0.1` / `3456` | Bind host and port (`0.0.0.0` inside Docker) |
| `GATEWAY_TOKEN` | - | Optional bootstrap bearer token(s), comma-separated. Seeded once into the console and tagged `.env`; afterwards the console is authoritative: deleting it there revokes it permanently (not re-created on restart), while removing/changing it in `.env` removes/replaces that key on next restart. Unset = a random key is auto-generated. Placeholder values (e.g. `sk-aq-change-me`) are rejected at startup |
| `ENABLE_DASHBOARD` | `true` | Enable Web Console (`false` disables all console routes) |
| `ADMIN_PASSWORD` | - | Console login password (required on remote servers; if unset, first-time setup is restricted to localhost `127.0.0.1`/`::1`) |
| `QUICK_TOKENS` | `local-outpost` | Upstream credentials (can also be added via OAuth/Cookie in Console) |
| `DISABLED_MODELS` | - | Comma-separated model IDs to hide (e.g. `quick-advanced` if unavailable on your plan) |
| `INCOGNITO` | `true` | Native incognito mode (zero AWS cloud history; hot-toggleable in Console). Keep `true` for **multi-credential routing / zero cloud history**; set `false` for **personal / high-concurrency** workloads (e.g. Claude Code subagents) so turns still resume via cloud `thread_id` even if a parked WS disconnects or is evicted |
| `WEB_SEARCH_ENABLED` | `true` | Enable AWS Quick native web search |
| `SHOW_ROUTED_MODEL_IN_THINKING` | `true` | Controls the routed-model & effort header inside thinking/reasoning blocks (compatibility alias `SHOW_THINKING_METADATA`; hot-toggleable in Console → **Routing & Strategy**, persisted to `pool-state.json`; downstream-only and never replayed upstream, zero content-filter impact): `true` (default: shows `routed=`/`routed≈` only on thinking-enabled turns, keeping plain `effort=off` and explicitly disabled thinking replies clean), `always` (forces display on every turn including `effort=off` and disabled thinking), `false` (off; `x-quick-*` HTTP headers & trace logs still remain) |
| `AWS_QUICK_LOCALE` | `en-US` | Locale sent to upstream |
| `AWS_QUICK_APP_VERSION` | `1.2.4759` | Desktop client version header override |
| `HTTPS_PROXY` / `HTTP_PROXY` / `ALL_PROXY` | - | Global default outbound proxy (case-insensitive, respects `NO_PROXY`; per-account `http://`, `https://`, `socks5://` and shorthand proxies can override in Console) |
| `SANITIZE_CLIENT_SYSTEM_PROMPT` | `false` | 3 primary modes (hot-configurable in Console; `false` by default): `false` (100% verbatim on plain chat; on tool turns only strips conflicting 3rd-party CLI/IDE brand identity lines & Codex boilerplate while keeping all business rules), `whitelist` (whitelist diet: preserves plain chat & bespoke business prompts while extracting ONLY workspace env, official project rule files (`CLAUDE.md`/`CLAUDE.local.md`/`.claude/rules`, `AGENTS.md`/`AGENTS.override.md`/`AGENTS.local.md`, `.cursor/rules`, `.windsurf/rules`, `.clinerules`/`.cline/rules`, `.roo/rules`, `.kilo/rules`/`.kilocode/rules`, `GEMINI.md`/`.agents/rules`/`.agent/rules`, `.github/copilot-instructions.md`/`.github/instructions/`), custom `<skills>`, and `ToolSearch` index from 11 heavy coding IDE shells — **recommended for heavy IDEs / shared hubs / `smart`**), `strip` (drop client `system` prose while preserving `<tool_call>` definitions & structured JSON constraints); legacy `true` remains silently supported for backward compatibility |
| `MAX_INFLIGHT_PER_KEY` / `RATE_LIMIT_COOLDOWN_MAX_MS` | `4` / `300000` | Max concurrent in-flight requests per account (`1–16`, default `4`, leaving headroom under upstream's 5-WS limit) and max exponential 429 cooldown cap in ms (default `300000` / 5 min; `0` uses default) |
| `TRUST_PROXY` | `loopback` | Client IP proxy trust policy: `loopback` (default: `127.0.0.1`/`::1`), `private` (Docker bridge / LAN multi-hop ingress), `cloudflare`, `all` (trusts private/Docker multi-hop proxies & Cloudflare CIDRs while blocking direct public non-CF spoofing of `X-Forwarded-For`/`CF-Connecting-IP`), `off`, or comma-separated proxy IPs/CIDRs |
| `WARM_SESSION_TTL_MS` / `PARKED_WS_IDLE_TTL_MS` / `MAX_WARM_SESSIONS` | `3600000` / `3600000` / `256` | Warm session cache & parked single-WS (16-thread multiplexed) idle keepalive TTL (60 min for direct OAuth; automatically capped at 25 min for proxied or Web Cookie/Outpost accounts to avoid proxy idle disconnects) |
| `UPDATE_CHECK_REPO` | `kuk-888/aws-quick2api` | GitHub `owner/repo` for non-blocking release check in Console (set `off` to disable) |
| `DISABLE_SELF_UPDATE` | `false` | Set to `true` to completely disable Web Console one-click hot-update & rollback endpoints |

---

## Known Limitations

- **Sampling parameters (`temperature`, `top_p`, `max_tokens`, `stop`, `seed`)**: Not enforced upstream; accepted for client compatibility and reported via response headers.
- **`response_format` & `n > 1`**: Structured JSON output is soft-bridged across all three APIs (OpenAI Chat `response_format`, Responses `text.format`, Anthropic `output_config.format` without returning `400`); `n > 1` is not supported and returns an explicit `400` error.
- **Attachments**: Image inputs (PNG/JPG/WebP/GIF, up to 10 per turn; exceeding returns `400`) and PDF/document inputs (Anthropic `document`, OpenAI Chat `file`, Responses `input_file`; up to 5 per turn; exceeding returns `400`) are supported. With both OAuth and Web Cookie credentials, multi-image turns (≥2 images or >20 KB) and binary files like PDFs upload natively out-of-band at full resolution (up to 10 MB per file; upload failures return explicit errors without silent downgrade); other credentials and single tiny images use `sharp` inline compression. Audio attachments are not supported yet.
- **Non-chat endpoints**: Embeddings, image generation, TTS, and Whisper are not supported.

---

## Community

- For bug reports and feature requests, please open an issue on [GitHub Issues](https://github.com/kuk-888/aws-quick2api/issues).
- Join our [Telegram Community Group](https://t.me/+-2B2GA8qESpjYWZl) for discussions and support.
- Thanks to the [LINUX DO](https://linux.do) community for providing an open and friendly technical exchange platform.

---

## License

[MIT](./LICENSE)
