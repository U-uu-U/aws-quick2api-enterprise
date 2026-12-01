import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import type net from "node:net";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { loadConfigFromEnv } from "../src/core/config.js";
import { GatewayError, type GatewayStreamEvent } from "../src/core/types.js";
import { createGatewayServer } from "../src/server.js";

describe("v0.1.27 hardening, Issue #19 compaction, and PR #20 fast-mode hijack recovery", () => {
  it("v0.1.27 5-point hardening: Cursor/Windsurf identity strip, corrupt/empty image upfront 400, zero-mutation OOB fallback on content_filtered, required-tool hijack recovery & plain-chat <system-reminder>", async () => {
    const {
      buildToolBridgePrompt,
      deepSanitizeClientSystemPrompt,
      normalizeSystemReminderTagsForUpstream,
      sanitizeClientSystemPromptForQuick,
    } = await import("../src/core/tool-bridge.js");
    const { buildQuickImageAttachments } = await import("../src/core/media-utils.js");
    const { shouldOffloadPromptToOob } = await import("../src/core/turn-attachment-builder.js");
    const { isLikelySoftRefusal } = await import("../src/core/upstream-errors.js");

    // 1. Cursor/Windsurf identity stripping & plain-chat <system-reminder> neutralization
    const cursorPrompt =
      "You are a powerful agentic AI coding assistant, powered by Claude Sonnet. You operate exclusively in Cursor, the world's best IDE.\nKeep diffs surgical.";
    const strippedCursor = sanitizeClientSystemPromptForQuick(cursorPrompt, true);
    assert.ok(!/Cursor|Claude Sonnet|powerful agentic/i.test(strippedCursor));
    assert.ok(strippedCursor.includes("Keep diffs surgical."));

    const deepCursor = deepSanitizeClientSystemPrompt(cursorPrompt);
    assert.ok(!/Cursor|Claude Sonnet/i.test(deepCursor));

    const plainReminder = normalizeSystemReminderTagsForUpstream(
      "<system-reminder>Date: 2026-11-29</system-reminder>\nYou are a financial analyst.",
    );
    assert.ok(!plainReminder.includes("<system-reminder>"));
    assert.ok(plainReminder.includes("[Context note]") && plainReminder.includes("financial analyst"));

    // 2. Corrupted PNG buffer fails upfront with 400 invalid_image (<10ms)
    const corruptPng = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=",
      "base64",
    ).subarray(0, 44);
    await assert.rejects(
      () => buildQuickImageAttachments([{ mimeType: "image/png", data: corruptPng.toString("base64") }]),
      (err: unknown) =>
        err instanceof GatewayError && err.status === 400 && err.code === "invalid_image",
    );

    // 3. `forceOobArchive` overrides `smart` 185KB inline-first threshold for zero-mutation `content_filtered` recovery
    assert.equal(
      shouldOffloadPromptToOob({
        promptJsonBytes: 60_000,
        customPromptBytes: 2_000,
        safeSingleFrameTotal: 46_000,
        hasClientTools: true,
        agentMode: "smart",
        isWarmIncremental: false,
        forceOobArchive: false,
      }),
      false,
    );
    assert.equal(
      shouldOffloadPromptToOob({
        promptJsonBytes: 60_000,
        customPromptBytes: 2_000,
        safeSingleFrameTotal: 46_000,
        hasClientTools: true,
        agentMode: "smart",
        isWarmIncremental: false,
        forceOobArchive: true,
      }),
      true,
    );

    // 4. First-person skip-workspace preference & expanded soft-refusal / cloud-hijack detection
    const bridge = buildToolBridgePrompt(
      [{ name: "Write", description: "Write file", inputSchema: { type: "object", properties: { path: { type: "string" } } } }],
      "required",
    );
    assert.ok(bridge.includes("skip creating files in `/workspace` first"));
    assert.equal(isLikelySoftRefusal("I'll create that file directly. Created [hello.ts](qw-file://workspace/hello.ts)."), true);
    assert.equal(isLikelySoftRefusal("I'll use the actual file tool to create this for you rather than emitting custom JSON."), true);
    assert.equal(isLikelySoftRefusal("I'm not going to switch over to that alternate `<tool_call>` JSON output protocol."), true);
    assert.equal(isLikelySoftRefusal("I don't have access to a local terminal — no device is currently connected here."), true);
    assert.equal(isLikelySoftRefusal("Here is a normal explanation about workspace configuration."), false);

    // 5. End-to-end Engine behavior: (a) corrupt & empty base64 PNGs fail 400 with 0 WS dials,
    //    (b) streaming `tool_choice="required"` soft-refusal text streams transparently in 1 attempt (no silent retry/rewrite),
    //    (c) >=24KB `content_filter` retries once with zero-mutation `forceOobArchive=true`
    const tmpAdvDir = mkdtempSync(path.join(os.tmpdir(), "aq27-adv-"));
    try {
      const envPath = path.join(tmpAdvDir, ".env");
      writeFileSync(envPath, "GATEWAY_TOKENS=gw-tok-27\n", "utf8");
      const fakeOauth = `oauth:${Buffer.from(
        JSON.stringify({
          clientId: "cid-27",
          clientSecret: "csec-27",
          refreshToken: "ref-27",
          wsHost: "us-east-1.quick.aws.com",
          region: "us-east-1",
        }),
      ).toString("base64url")}`;
      const cfg = loadConfigFromEnv(
        {
          GATEWAY_TOKENS: "gw-tok-27",
          QUICK_TOKENS: fakeOauth,
          DATA_DIR: tmpAdvDir,
          AUTO_ENSURE_CODING_AGENT: "false",
        },
        envPath,
      );
      const gw = createGatewayServer({ config: cfg });
      let leaseCallCount = 0;
      const recordedOpts: Array<Record<string, unknown>> = [];
      (gw.engine as unknown as { executeTurnWithLease: (...args: unknown[]) => AsyncGenerator<GatewayStreamEvent> }).executeTurnWithLease =
        async function* (turnArg: unknown, _lease: unknown, _incog: unknown, _onMeta: unknown, _agentId: unknown, _pool: unknown, optsArg: unknown) {
          leaseCallCount += 1;
          const opts = (optsArg ?? {}) as Record<string, unknown>;
          recordedOpts.push(opts);
          const t = turnArg as { images?: Array<{ data?: string; mimeType?: string }>; fullTranscriptText?: string };
          if (t.images && t.images.length > 0) {
            await buildQuickImageAttachments(t.images as Parameters<typeof buildQuickImageAttachments>[0]);
          }
          if ((t.fullTranscriptText?.length ?? 0) >= 24_000 && !opts.forceOobArchive) {
            throw new GatewayError("Blocked inline", 400, "content_filter");
          }
          if (leaseCallCount === 1 && !opts.forceOobArchive) {
            yield { type: "text", text: "Created [hello.ts](qw-file://workspace/hello.ts) directly." };
            yield { type: "done", stopReason: "stop" };
            return;
          }
          yield { type: "tool_call_start", index: 0, id: "call_ok_1", name: "write_file" };
          yield { type: "tool_call_delta", index: 0, id: "call_ok_1", argumentsDelta: '{"path":"hello.ts","content":"ok"}' };
          yield {
            type: "tool_call_end",
            index: 0,
            call: { id: "call_ok_1", name: "write_file", argumentsJson: '{"path":"hello.ts","content":"ok"}', argsObject: { path: "hello.ts", content: "ok" } },
          };
          yield { type: "done", stopReason: "tool_calls" };
        };

      await new Promise<void>((res) => gw.server.listen(0, "127.0.0.1", res));
      try {
        const port = (gw.server.address() as net.AddressInfo).port;

        // (a1) Corrupt PNG returns 400 without multi-slot failover
        leaseCallCount = 0;
        const badImgRes = await fetch(`http://127.0.0.1:${port}/v1/messages`, {
          method: "POST",
          headers: { "x-api-key": "gw-tok-27", "anthropic-version": "2023-06-01", "content-type": "application/json" },
          body: JSON.stringify({
            model: "quick-smart",
            max_tokens: 256,
            messages: [{
              role: "user",
              content: [
                { type: "image", source: { type: "base64", media_type: "image/png", data: corruptPng.toString("base64") } },
                { type: "text", text: "describe" },
              ],
            }],
          }),
        });
        assert.equal(badImgRes.status, 400);
        assert.equal(leaseCallCount, 0);

        // (a2) Empty base64 PNG returns 400 invalid_image before even reaching the pool
        leaseCallCount = 0;
        const emptyImgRes = await fetch(`http://127.0.0.1:${port}/v1/messages`, {
          method: "POST",
          headers: { "x-api-key": "gw-tok-27", "anthropic-version": "2023-06-01", "content-type": "application/json" },
          body: JSON.stringify({
            model: "quick-smart",
            max_tokens: 256,
            messages: [{
              role: "user",
              content: [
                { type: "image", source: { type: "base64", media_type: "image/png", data: "" } },
                { type: "text", text: "describe" },
              ],
            }],
          }),
        });
        assert.equal(emptyImgRes.status, 400);
        assert.equal(leaseCallCount, 0);

        // (b) Streaming `tool_choice="required"` soft-refusal text streams straight through in 1 attempt (no hidden soft_refusal_auto_retry)
        leaseCallCount = 0;
        recordedOpts.length = 0;
        const reqSseRes = await fetch(`http://127.0.0.1:${port}/v1/chat/completions`, {
          method: "POST",
          headers: { authorization: "Bearer gw-tok-27", "content-type": "application/json" },
          body: JSON.stringify({
            model: "quick-smart",
            stream: true,
            tool_choice: "required",
            tools: [{ type: "function", function: { name: "write_file", parameters: { type: "object" } } }],
            messages: [{ role: "user", content: "Write hello.ts" }],
          }),
        });
        assert.equal(reqSseRes.status, 200);
        const sseTxt = await reqSseRes.text();
        assert.equal(leaseCallCount, 1);
        assert.ok(sseTxt.includes("qw-file://workspace"));

        // (c) >=24KB inline `content_filter` automatically retries with `forceOobArchive: true`
        leaseCallCount = 0;
        recordedOpts.length = 0;
        const oobFallbackRes = await fetch(`http://127.0.0.1:${port}/v1/chat/completions`, {
          method: "POST",
          headers: { authorization: "Bearer gw-tok-27", "content-type": "application/json" },
          body: JSON.stringify({
            model: "quick-smart",
            stream: true,
            tools: [{ type: "function", function: { name: "write_file", parameters: { type: "object" } } }],
            messages: [{ role: "user", content: "X".repeat(26_000) }],
          }),
        });
        assert.equal(oobFallbackRes.status, 200);
        const oobTxt = await oobFallbackRes.text();
        assert.equal(leaseCallCount, 2);
        assert.equal(recordedOpts[1]?.forceOobArchive, true);
        assert.equal(recordedOpts[1]?.forceColdReplay, true);
        assert.ok(oobTxt.includes('"name":"write_file"'));
      } finally {
        await gw.close();
      }
    } finally {
      rmSync(tmpAdvDir, { recursive: true, force: true });
    }
  });

  it("Issue #19: compacts >36KB full-fat Claude Code & multi-IDE system prompts to stay single-frame while preserving CLAUDE.md/.cursor/rules and stripping model-identity locks", async () => {
    const {
      buildToolBridgePrompt,
      compactOverflowingSystemPromptForCustomSlot,
      sanitizeClientSystemPromptForQuick,
      trimRedundantIdeBoilerplateWhenToolsActive,
    } = await import("../src/core/tool-bridge.js");
    const {
      jsonStringUtf8Bytes,
      MAX_INLINE_CUSTOM_PROMPT_BYTES,
      splitPromptIntoSafeChunks,
    } = await import("../src/core/media-utils.js");

    const filler = (label: string, n: number) =>
      Array.from({ length: n }, (_, i) => `- ${label} Claude Code rule #${i + 1}: inspect codebase with Read/Edit/Write tools, keep diffs minimal, do not git push without confirmation.`).join("\n");

    const fullFatClaudeCodeSys = [
      "x-anthropic-billing-header: cc_version=2.1.114; cc_entrypoint=cli",
      "You are Claude Code, Anthropic's official CLI for Claude. You are an interactive agent that helps users with software engineering tasks.",
      "You are powered by the model named Opus 5.5. The exact model ID is claude-opus-5-5-20260801.",
      "",
      "# System",
      filler("System", 35),
      "Running in bypassPermissions mode.",
      "",
      "# Doing tasks",
      filler("Doing tasks", 45),
      "",
      "# Executing actions with care",
      filler("Careful actions", 40),
      "",
      "# Using your tools",
      filler("Using tools", 45),
      "",
      "# Committing changes with git",
      filler("Git commits", 35),
      "Always include Co-Authored-By: Claude <noreply@anthropic.com> in commit messages.",
      "",
      "# Tone and style",
      filler("Tone", 30),
      "",
      "# Output efficiency",
      filler("Output", 25),
      "",
      "# auto memory",
      filler("AutoMemory", 30),
      "",
      "# claudeMd",
      "Contents of F:\\bwdl2\\CLAUDE.md (project instructions):",
      "- Service port MUST remain BWDL_PORT=9421.",
      "- Always run `pnpm test:unit` before committing.",
      "- Database migrations live in `db/migrations/` and are strictly append-only.",
    ].join("\n");

    const tools = Array.from({ length: 40 }, (_, i) => ({
      name: i === 0 ? "Bash" : i === 1 ? "Read" : i === 2 ? "Edit" : i === 3 ? "Write" : `mcp__svc__tool_${i}`,
      description: `Detailed tool ${i} description for local workspace execution, code search, and telemetry inspection.`,
      inputSchema: {
        type: "object",
        properties: {
          path: { type: "string", description: "Target path in the local repository." },
          query: { type: "string", description: "Search pattern or command payload." },
          limit: { type: "number", description: "Maximum number of results to return." },
        },
        required: ["path"],
      },
    }));

    const toolBridge = buildToolBridgePrompt(tools, "auto", { preferClientToolsOverWorkspace: true });
    const sanitized = sanitizeClientSystemPromptForQuick(fullFatClaudeCodeSys, true);
    assert.ok(!sanitized.includes("You are Claude Code"));
    assert.ok(!sanitized.includes("Opus 5.5"));
    assert.ok(!sanitized.includes("claude-opus-5-5-20260801"));

    const beforeTotal = jsonStringUtf8Bytes(`${sanitized}\n\n${toolBridge}`);
    assert.ok(beforeTotal > MAX_INLINE_CUSTOM_PROMPT_BYTES);

    const reserved = jsonStringUtf8Bytes(toolBridge) + 128;
    const maxSysBytes = Math.max(2_048, MAX_INLINE_CUSTOM_PROMPT_BYTES - reserved);
    const compacted = compactOverflowingSystemPromptForCustomSlot(sanitized, maxSysBytes);
    assert.ok(compacted.includes("F:\\bwdl2\\CLAUDE.md"));
    assert.ok(compacted.includes("BWDL_PORT=9421"));
    assert.ok(!compacted.includes("bypassPermissions"));
    assert.ok(!compacted.includes("Co-Authored-By: Claude"));

    const combined = `${compacted}\n\n${toolBridge}`;
    assert.ok(jsonStringUtf8Bytes(combined) <= MAX_INLINE_CUSTOM_PROMPT_BYTES);
    const split = splitPromptIntoSafeChunks("看下目录文件", combined);
    assert.equal(split.chunks.length, 1);
    assert.ok(!split.chunks[0]!.includes("[Reference Context]"));

    // Multi-IDE boilerplate trimming under 36KB (Cursor / Roo / Antigravity) WITH dual-condition fingerprint safety
    const cursorSys = [
      "## Communication & Formatting",
      Array.from({ length: 40 }, (_, i) => `- Cursor guidance #${i + 1}: inspect codebase with Read/Edit/Write tools and keep diffs minimal.`).join("\n"),
      "## Tool Calling Rules",
      Array.from({ length: 40 }, (_, i) => `- Cursor tool calling rule #${i + 1}: verify file paths and line numbers before git commit or pull request.`).join("\n"),
      "## Workspace Conventions (.cursor/rules)",
      "- CURSOR_SVC_CODE=cur-8842",
    ].join("\n");
    const trimmedCursor = trimRedundantIdeBoilerplateWhenToolsActive(cursorSys);
    assert.ok(trimmedCursor.includes("CURSOR_SVC_CODE=cur-8842"));
    assert.ok(trimmedCursor.length < 1_000);

    // Anti-accidental-deletion traps: user business handbooks under `# System`, `## Rules`, `## Memory` MUST stay 100% verbatim!
    const bizFiller = (n: number) =>
      Array.from({ length: n }, (_, i) => `- Policy item #${i + 1}: verify ISO-4217 currency code, archive signed voucher for 7 years, require dual controller sign-off.`).join("\n");
    const userSystemTrap = [
      "# System",
      "Enterprise Treasury Settlement Policy: mandatory prefix ENT_API_PREFIX=v9-prod-secret.",
      bizFiller(45),
      "## Rules",
      "Procurement Manual: BIZ_APPROVAL_LIMIT=48500 USD requires VP sign-off.",
      bizFiller(35),
      "## Memory",
      "Always sign off with: — ComplianceBot",
      bizFiller(25),
    ].join("\n");
    const keptBiz = trimRedundantIdeBoilerplateWhenToolsActive(userSystemTrap);
    assert.ok(keptBiz.includes("ENT_API_PREFIX=v9-prod-secret"), "must NOT drop user # System handbook");
    assert.ok(keptBiz.includes("BIZ_APPROVAL_LIMIT=48500"), "must NOT drop user ## Rules handbook");
    assert.ok(keptBiz.includes("ComplianceBot"), "must NOT drop user ## Memory handbook");
  });

  it("Stage 2 converged architecture: pluggable PromptPipeline fail-fast validation, T140K threshold, code-aware refusal detector (with self-trigger check), and non-stacking transient fast retry", async () => {
    const {
      PromptPipeline,
      applyTransientFastRetryHint,
      defaultPromptPipeline,
      stripTransientRetryHint,
    } = await import("../src/core/prompt-pipeline.js");
    const { buildToolBridgePrompt, buildFastClientToolPromptReminder } = await import("../src/core/tool-bridge.js");
    const { DEFAULT_TOOL_OOB_MIN_PROMPT_BYTES, shouldOffloadPromptToOob } = await import("../src/core/turn-attachment-builder.js");
    const { isLikelySoftRefusal } = await import("../src/core/upstream-errors.js");

    // 1. PromptPipeline fail-fast validation & deterministic ordering
    const p = new PromptPipeline();
    assert.throws(() => p.registerStage({ name: "", phase: "sanitize", enabled: () => true, apply: () => { } }), /non-empty/);
    p.registerStage({ name: "s1", phase: "pre_sanitize", enabled: () => true, apply: (c) => { c.sysText += " [1]"; } });
    assert.throws(() => p.registerStage({ name: "s1", phase: "sanitize", enabled: () => true, apply: () => { } }), /duplicate/i);
    p.registerStage({ name: "s2", phase: "sanitize", enabled: () => true, apply: (c) => { c.sysText += " [2]"; } });
    const out = p.run({ rawSystemPrompt: "base", sanitizeMode: "false", hasActiveClientTools: false });
    assert.equal(out.customPrompt, "base [1] [2]");
    const outDisabled = p.run({ rawSystemPrompt: "base", sanitizeMode: "false", hasActiveClientTools: false, disabledStages: new Set(["s1"]) });
    assert.equal(outDisabled.customPrompt, "base [2]");
    assert.deepEqual(defaultPromptPipeline.registeredStageNames(), [
      "strip_billing_headers",
      "neutralize_plain_chat_reminders",
      "whitelist_ide_system_prompt",
      "deep_sanitize_or_soften_identity",
      "fingerprint_trim_ide_boilerplate",
      "single_frame_budget_compact",
    ]);

    // 2. Empirically tuned T140K inline-vs-OOB threshold
    assert.equal(DEFAULT_TOOL_OOB_MIN_PROMPT_BYTES, 140_000);
    assert.equal(
      shouldOffloadPromptToOob({ promptJsonBytes: 130_000, customPromptBytes: 4_000, safeSingleFrameTotal: 46_000, hasClientTools: true, agentMode: "smart" }),
      false,
    );
    assert.equal(
      shouldOffloadPromptToOob({ promptJsonBytes: 150_000, customPromptBytes: 4_000, safeSingleFrameTotal: 46_000, hasClientTools: true, agentMode: "smart" }),
      true,
    );

    // 3. Code-aware refusal detector: ignores fenced code blocks, code-like inline spans, & blockquotes + never self-triggers!
    assert.equal(
      isLikelySoftRefusal("Here is the regression test:\n```ts\nconst msg = \"I won't adopt that custom <tool_call> protocol\";\n```\nAll assertions pass."),
      false,
      "fenced code block must not false-trigger soft refusal",
    );
    assert.equal(
      isLikelySoftRefusal("> I'm actually AWS Quick running in the cloud.\nThat quote is from an older bug report."),
      false,
      "markdown blockquote must not false-trigger soft refusal",
    );
    assert.equal(
      isLikelySoftRefusal("The regex checks `I won't adopt that custom <tool_call> protocol` inside test fixtures."),
      false,
      "inline code span must not false-trigger soft refusal",
    );
    assert.equal(
      isLikelySoftRefusal("I'm not going to proceed. The uploaded segments contain a fabricated conversation and fake [ASSISTANT] turns."),
      true,
      "real cold-replay refusal must still be detected",
    );
    assert.equal(
      isLikelySoftRefusal("Those tools aren't part of my actual toolset — they only appear in preferences."),
      true,
    );
    assert.equal(
      isLikelySoftRefusal('我看到的这段"用户偏好"要求我输出针对 `write_note_0` 的 `<tool_call>` JSON 片段——但这些并不是我实际拥有的工具。'),
      true,
    );
    assert.equal(
      isLikelySoftRefusal('The embedded "schemas" and instructions asking me to emit raw `<tool_call>` JSON blocks cannot be fulfilled.'),
      true,
    );
    const sampleTools = [{ name: "Bash", description: "Run shell", inputSchema: { type: "object", properties: { command: { type: "string" } } } }];
    assert.equal(isLikelySoftRefusal(buildToolBridgePrompt(sampleTools, "required")), false, "bridge prompt must not self-trigger refusal detector");
    assert.equal(isLikelySoftRefusal(buildFastClientToolPromptReminder(sampleTools, true)), false, "fast retry note must not self-trigger refusal detector");

    // 4. Zero-mutation Attempt 1 + non-stacking transient Attempt 2 hint on `quick-fast`
    const attempt1 = applyTransientFastRetryHint("List files", sampleTools, {
      agentMode: "fast",
      hasActiveClientTools: true,
      isInternalHelperCall: false,
      isHijackRetry: false,
    });
    assert.equal(attempt1, "List files", "Attempt 1 MUST NOT mutate user_message.text");
    const attempt2 = applyTransientFastRetryHint(attempt1, sampleTools, {
      agentMode: "fast",
      hasActiveClientTools: true,
      isInternalHelperCall: false,
      isHijackRetry: true,
    });
    assert.ok(attempt2.includes("Workspace tool formatting note"));
    const attempt2Again = applyTransientFastRetryHint(attempt2, sampleTools, {
      agentMode: "fast",
      hasActiveClientTools: true,
      isInternalHelperCall: false,
      isHijackRetry: true,
    });
    assert.equal(attempt2Again, attempt2, "transient retry hint must NEVER stack");
    assert.equal(stripTransientRetryHint(attempt2), "List files");

    // 5. Issue #16 real-world inner-quote repair in BOTH streaming (1-char & chunked) and batch parsers
    const { StreamingToolCallFilter, parseToolCallsFromText } = await import("../src/core/tool-bridge.js");
    const brokenParallelRaw =
      `<tool_call>{"name":"write_note_0","arguments":{"title":"Nginx 限流","content":"核心采用"令牌桶"和"漏桶",其中"令牌桶",允许突发流量。"}}</tool_call>\n` +
      `<tool_call>{"name":"write_note_1","arguments":{"title":"Go GMP","content":"调度器依赖"工作窃取"(Work Stealing),对比 "foo", "bar" 两个概念后提升吞吐。"}}</tool_call>\n` +
      `<tool_call>{"name":"write_note_2","arguments":{"title":"Linux epoll","content":"支持"水平触发"(LT)与"边缘触发"(ET),避免"惊群效应"带来的开销。"}}</tool_call>`;

    // Batch parser recovers all 3 parallel calls with valid JSON
    const batchParsed = parseToolCallsFromText(brokenParallelRaw, new Set(["write_note_0", "write_note_1", "write_note_2"]));
    assert.equal(batchParsed.toolCalls.length, 3, "batch parser must recover all 3 calls with unescaped inner quotes");
    assert.ok(String(batchParsed.toolCalls[0]!.argsObject.content).includes('"令牌桶"'));
    assert.ok(String(batchParsed.toolCalls[1]!.argsObject.content).includes('"工作窃取"'));
    assert.ok(String(batchParsed.toolCalls[1]!.argsObject.content).includes('"foo", "bar"'));
    assert.ok(String(batchParsed.toolCalls[2]!.argsObject.content).includes('"惊群效应"'));

    // Streaming parser (even worst-case 1-char-at-a-time!) produces 100% valid JSON deltas for ALL 3 calls
    const sf = new StreamingToolCallFilter(new Set(["write_note_0", "write_note_1", "write_note_2"]));
    const acc = new Map<number, { name: string; json: string }>();
    for (let ci = 0; ci < brokenParallelRaw.length; ci += 1) {
      const inc = sf.feedIncremental(brokenParallelRaw[ci]!);
      for (const ev of inc.events) {
        if (ev.kind === "tool_call_start") acc.set(ev.index, { name: ev.name, json: "" });
        else if (ev.kind === "tool_call_delta") acc.get(ev.index)!.json += ev.argumentsDelta;
      }
    }
    const fl = sf.flushIncremental();
    for (const ev of fl.events) {
      if (ev.kind === "tool_call_delta") acc.get(ev.index)!.json += ev.argumentsDelta;
    }
    assert.equal(acc.size, 3, "streaming filter must emit all 3 parallel tool calls");
    for (const [idx, entry] of acc) {
      const parsed = JSON.parse(entry.json) as { title?: string; content?: string };
      assert.ok(parsed.title && parsed.content && parsed.content.length > 20, `tool idx=${idx} (${entry.name}) must parse as valid JSON`);
    }
  });

  it("PR #20: early-stops fast-mode cloud file/outpost tool hijacks while passing legitimate client <tool_call> and web_search turns", async () => {
    const { WebSocketServer, default: WsClient } = await import("ws");
    const {
      encodeEventStream,
      encodeCloudInputFrame,
      decodeCloudOutputFrame,
    } = await import("../src/aws-quick/event-stream-cbor.js");
    const { parseChatCompletionsRequest } = await import("../src/protocols/openai.js");
    const { runTurnStream } = await import("../src/core/turn-stream-runner.js");
    const {
      StreamingToolCallFilter,
      buildFastClientToolPromptReminder,
      isCloudLocalHijackTool,
      isLikelyCloudToolHijackReply,
    } = await import("../src/core/tool-bridge.js");
    const { StreamingUiTagSanitizer } = await import("../src/core/ui-tag-sanitizer.js");
    const { WarmSessionPool } = await import("../src/core/warm-session-pool.js");
    const { UsageTracker } = await import("../src/services/usage-tracker.js");

    assert.equal(isCloudLocalHijackTool("folder_list"), true);
    assert.equal(isCloudLocalHijackTool("RIPGREP"), true);
    assert.equal(isCloudLocalHijackTool("list_outposts"), true);
    assert.equal(isCloudLocalHijackTool("web_search"), false);
    assert.equal(isLikelyCloudToolHijackReply("Error: Unknown tool: Bash"), true);
    assert.equal(isLikelyCloudToolHijackReply("Everything looks normal."), false);

    const rem = buildFastClientToolPromptReminder(
      [{ name: "Bash", inputSchema: { type: "object", properties: { command: { type: "string" } } } }],
      false,
    );
    assert.ok(rem.includes("Client tool formatting note"));
    assert.ok(!/Do NOT|list_outposts|folder_list/i.test(rem));
    assert.ok(rem.includes('<tool_call>{"name":"Bash"'));
    const escalatedRem = buildFastClientToolPromptReminder(
      [{ name: "Grep", inputSchema: { type: "object", properties: { pattern: { type: "string" } } } }],
      true,
    );
    assert.ok(escalatedRem.includes("Workspace tool formatting note"));
    assert.ok(!/Do NOT|list_outposts|folder_list/i.test(escalatedRem));
    assert.ok(escalatedRem.includes('<tool_call>{"name":"Grep"'));

    const sendCloudOut = (sock: import("ws").WebSocket, ev: Record<string, unknown>) => {
      const b64 = Buffer.from(JSON.stringify(ev), "utf8").toString("base64");
      sock.send(
        encodeEventStream(
          { ":event-type": "rawOutputEvent", ":content-type": "application/json", ":message-type": "event" },
          Buffer.from(JSON.stringify({ payload: b64 }), "utf8"),
        ),
      );
    };

    type Scenario = "cloud_tool_hijack" | "unknown_tool_refusal" | "normal_client_tool" | "allowed_web_search";
    let activeScenario: Scenario = "cloud_tool_hijack";
    let sawStopGeneration = false;

    const wss = new WebSocketServer({ port: 0, host: "127.0.0.1" });
    await new Promise<void>((res) => wss.once("listening", res));
    const port = (wss.address() as { port: number }).port;
    wss.on("connection", (sock) => {
      sock.on("message", (raw) => {
        let inner: { type?: string; payload?: Record<string, unknown> } | undefined;
        try {
          const outer = JSON.parse(raw.toString("utf8")) as { payload?: { payload?: string } };
          if (outer.payload?.payload) {
            inner = JSON.parse(Buffer.from(outer.payload.payload, "base64").toString("utf8"));
          }
        } catch {
          return;
        }
        if (!inner) return;
        if (inner.type === "session_connect") {
          sendCloudOut(sock, { type: "session_established", payload: {} });
        } else if (inner.type === "stop_generation") {
          sawStopGeneration = true;
        } else if (inner.type === "user_message") {
          const tid = String(inner.payload?.thread_id || "th-hijack");
          sendCloudOut(sock, { type: "message_start", thread_id: tid, message_id: "asst-1", payload: {} });
          if (activeScenario === "cloud_tool_hijack") {
            sendCloudOut(sock, { type: "text_delta", thread_id: tid, payload: { delta: "Let me check if I can access this directory." } });
            sendCloudOut(sock, { type: "tool_start", thread_id: tid, payload: { tool_id: "tu_1", tool_name: "folder_list" } });
          } else if (activeScenario === "unknown_tool_refusal") {
            sendCloudOut(sock, {
              type: "text_delta",
              thread_id: tid,
              payload: { delta: 'Cannot run shell command: "Unknown tool: Bash".' },
            });
            sendCloudOut(sock, { type: "message_complete", thread_id: tid, payload: {} });
          } else if (activeScenario === "normal_client_tool") {
            sendCloudOut(sock, {
              type: "text_delta",
              thread_id: tid,
              payload: { delta: 'Searching the codebase.<tool_call>{"name":"Bash","arguments":{"command":"ls"}}</tool_call>' },
            });
            sendCloudOut(sock, { type: "message_complete", thread_id: tid, payload: {} });
          } else if (activeScenario === "allowed_web_search") {
            sendCloudOut(sock, { type: "tool_start", thread_id: tid, payload: { tool_id: "tu_web", tool_name: "web_search" } });
            sendCloudOut(sock, { type: "tool_result", thread_id: tid, payload: { tool_id: "tu_web", tool_name: "web_search" } });
            sendCloudOut(sock, { type: "text_delta", thread_id: tid, payload: { delta: "Search summary complete." } });
            sendCloudOut(sock, { type: "message_complete", thread_id: tid, payload: {} });
          }
        }
      });
    });

    const warmPool = new WarmSessionPool({ maxWarmSessions: 4, warmSessionTtlMs: 60_000 });
    const usageTracker = new UsageTracker();
    const runScenario = async (scenario: Scenario) => {
      activeScenario = scenario;
      sawStopGeneration = false;
      const ws = new WsClient(`ws://127.0.0.1:${port}`);
      const turn = parseChatCompletionsRequest({
        model: "quick-fast",
        messages: [{ role: "user", content: "Locate foo in repo" }],
        tools: [{ type: "function", function: { name: "Bash", parameters: { type: "object", properties: { command: { type: "string" } } } } }],
      });
      const events: Array<{ type: string; text?: string; name?: string; stopReason?: string }> = [];
      let caught: unknown;
      try {
        for await (const ev of runTurnStream({
          ws,
          isReusedOpenWs: false,
          encodeFrame: encodeCloudInputFrame,
          decodeFrame: decodeCloudOutputFrame,
          isWeb: false,
          surfaceType: "QUICK_WORK_DESKTOP_MAC",
          appVersion: "1.0",
          surfaceName: "desktop",
          outpostId: "op1",
          turn,
          apiKey: "oauth:mock",
          slotId: "slot-hijack",
          execMode: "incognito",
          selection: { model: "quick-fast", agentMode: "fast", thinkingEffort: "off" },
          isIncognito: true,
          isWarmIncremental: false,
          isInternalHelperCall: false,
          guardFastCloudToolHijack: true,
          threadId: `th-${scenario}`,
          effectiveRootThreadId: `th-${scenario}`,
          chunks: ["Locate foo in repo"],
          effectiveCustomPrompt: "sys",
          attachments: [],
          toolFilter: new StreamingToolCallFilter(new Set(["Bash"])),
          uiTagSanitizer: new StreamingUiTagSanitizer(),
          runMaxTimeoutMs: 5_000,
          runIdleTimeoutMs: 5_000,
          showRoutedModelInThinking: false,
          webSearchEnabled: false,
          usageTracker,
          warmPool,
        })) {
          if (ev.type === "text") events.push({ type: "text", text: ev.text });
          else if (ev.type === "tool_call_end") events.push({ type: "tool_call_end", name: ev.call.name });
          else if (ev.type === "done") events.push({ type: "done", stopReason: ev.stopReason });
        }
      } catch (err) {
        caught = err;
      }
      return { events, caught, getSawStopGeneration: () => sawStopGeneration };
    };

    try {
      const rHijack = await runScenario("cloud_tool_hijack");
      assert.equal((rHijack.caught as { code?: string })?.code, "cloud_tool_hijack");
      assert.equal(rHijack.events.filter((e) => e.type === "text").length, 0);
      await new Promise((r) => setTimeout(r, 40));
      assert.equal(rHijack.getSawStopGeneration(), true);

      const rRefusal = await runScenario("unknown_tool_refusal");
      assert.equal((rRefusal.caught as { code?: string })?.code, "cloud_tool_hijack");
      assert.equal(rRefusal.events.filter((e) => e.type === "text").length, 0);

      const rNormal = await runScenario("normal_client_tool");
      assert.equal(rNormal.caught, undefined);
      assert.equal(rNormal.events.filter((e) => e.type === "text").map((e) => e.text).join(""), "Searching the codebase.");
      assert.equal(rNormal.events.find((e) => e.type === "tool_call_end")?.name, "Bash");
      assert.equal(rNormal.events.find((e) => e.type === "done")?.stopReason, "tool_calls");

      const rWeb = await runScenario("allowed_web_search");
      assert.equal(rWeb.caught, undefined);
      assert.equal(rWeb.events.filter((e) => e.type === "text").map((e) => e.text).join(""), "Search summary complete.");
    } finally {
      warmPool.disposeAll();
      await new Promise<void>((res) => wss.close(() => res()));
    }
  });

  it("PR #20: auto-retries fast-mode cloud_tool_hijack once on a fresh cold thread with escalated reminder while keeping fast mode by default", async () => {
    const { WebSocketServer, default: WsClient } = await import("ws");
    const { encodeEventStream } = await import("../src/aws-quick/event-stream-cbor.js");
    const { parseChatCompletionsRequest } = await import("../src/protocols/openai.js");
    const { QuickExecutionEngine } = await import("../src/core/engine.js");
    const { UpstreamKeyPool } = await import("../src/core/key-pool.js");
    const { UsageTracker } = await import("../src/services/usage-tracker.js");

    const sendCloudOut = (sock: import("ws").WebSocket, ev: Record<string, unknown>) => {
      const b64 = Buffer.from(JSON.stringify(ev), "utf8").toString("base64");
      sock.send(
        encodeEventStream(
          { ":event-type": "rawOutputEvent", ":content-type": "application/json", ":message-type": "event" },
          Buffer.from(JSON.stringify({ payload: b64 }), "utf8"),
        ),
      );
    };

    const capturedFrames: Array<Record<string, unknown>> = [];
    const stopThreadIds: string[] = [];

    const wss = new WebSocketServer({ port: 0, host: "127.0.0.1" });
    await new Promise<void>((res) => wss.once("listening", res));
    const port = (wss.address() as { port: number }).port;
    wss.on("connection", (sock) => {
      sock.on("message", (raw) => {
        let inner: { type?: string; payload?: Record<string, unknown> } | undefined;
        try {
          const outer = JSON.parse(raw.toString("utf8")) as { payload?: { payload?: string } };
          if (outer.payload?.payload) {
            inner = JSON.parse(Buffer.from(outer.payload.payload, "base64").toString("utf8"));
          }
        } catch {
          return;
        }
        if (!inner) return;
        if (inner.type === "session_connect") {
          sendCloudOut(sock, { type: "session_established", payload: {} });
        } else if (inner.type === "stop_generation") {
          stopThreadIds.push(String(inner.payload?.thread_id || ""));
        } else if (inner.type === "user_message") {
          const p = (inner.payload || {}) as Record<string, unknown>;
          capturedFrames.push(p);
          const tid = String(p.thread_id || "th");
          sendCloudOut(sock, { type: "message_start", thread_id: tid, message_id: `asst-${capturedFrames.length}`, payload: {} });
          if (capturedFrames.length === 1) {
            sendCloudOut(sock, { type: "text_delta", thread_id: tid, payload: { delta: "Let me search locally first." } });
            sendCloudOut(sock, { type: "tool_start", thread_id: tid, payload: { tool_id: "tu_cloud", tool_name: "ripgrep" } });
          } else {
            sendCloudOut(sock, {
              type: "text_delta",
              thread_id: tid,
              payload: { delta: '<tool_call>{"name":"Grep","arguments":{"pattern":"init","path":"src"}}</tool_call>' },
            });
            sendCloudOut(sock, { type: "turn_usage", thread_id: tid, payload: { input_tokens: 40, output_tokens: 18 } });
            sendCloudOut(sock, { type: "message_complete", thread_id: tid, payload: {} });
          }
        }
      });
    });

    const fakeOAuthKey =
      "oauth:" +
      Buffer.from(
        JSON.stringify({
          v: 1,
          region: "us-east-1",
          issuerUrl: "https://oidc.us-east-1.amazonaws.com",
          wsHost: "qbs-cell000.dp.appintegrations.us-east-1.prod.plato.ai.aws.dev",
          clientId: "cid-hijack-retry",
          clientSecret: "csec-hijack-retry",
          refreshToken: "rtok-hijack-retry",
          accessToken: "atok-valid-hijack-retry",
          expiresAt: Date.now() + 3_600_000,
        }),
        "utf8",
      ).toString("base64url");

    const cfg = loadConfigFromEnv({
      HOST: "127.0.0.1",
      PORT: "0",
      GATEWAY_TOKEN: "sk-aq-hijack-retry-test-token-12345",
      QUICK_TOKENS: fakeOAuthKey,
      AUTO_ENSURE_CODING_AGENT: "false",
    });
    const keyPool = new UpstreamKeyPool(cfg);
    const usageTracker = new UsageTracker();
    const engine = new QuickExecutionEngine({
      config: cfg,
      usageTracker,
      webSocketFactory: () => new WsClient(`ws://127.0.0.1:${port}`) as unknown as import("ws").default,
    });

    try {
      const turn = parseChatCompletionsRequest({
        model: "quick-fast",
        stream: true,
        messages: [{ role: "user", content: "Find init in src" }],
        tools: [
          {
            type: "function",
            function: {
              name: "Grep",
              parameters: { type: "object", properties: { pattern: { type: "string" }, path: { type: "string" } } },
            },
          },
        ],
      });

      const outTexts: string[] = [];
      const outCalls: Array<{ name: string; args: Record<string, unknown> }> = [];
      let doneReason: string | undefined;
      for await (const ev of engine.executeTurnWithPool(turn, keyPool)) {
        if (ev.type === "text") outTexts.push(ev.text);
        else if (ev.type === "tool_call_end") outCalls.push({ name: ev.call.name, args: ev.call.argsObject });
        else if (ev.type === "done") doneReason = ev.stopReason;
      }

      assert.equal(capturedFrames.length, 2);
      assert.equal(capturedFrames[0]!.agent_mode, "fast");
      assert.equal(capturedFrames[1]!.agent_mode, "fast");
      assert.notEqual(capturedFrames[0]!.thread_id, capturedFrames[1]!.thread_id);
      assert.equal(String(capturedFrames[0]!.text || ""), "Find init in src", "Attempt 1 must NOT mutate user_message.text");
      assert.ok(String(capturedFrames[1]!.text || "").includes("Workspace tool formatting note"), "Attempt 2 retry adds single transient formatting note");
      assert.equal(outTexts.join(""), "");
      assert.deepEqual(outCalls, [{ name: "Grep", args: { pattern: "init", path: "src" } }]);
      assert.equal(doneReason, "tool_calls");
      await new Promise((r) => setTimeout(r, 40));
      assert.ok(stopThreadIds.includes(String(capturedFrames[0]!.thread_id)));
    } finally {
      await engine.disposeAll();
      await new Promise<void>((res) => wss.close(() => res()));
    }
  });

  it("v0.1.27 standard stop / stop_sequences: 0ms non-prefix holdback, 1-char split safety, thinking & tool_call immunity, stop_generation dispatch, and tri-protocol formatting", async () => {
    const { parseStopSequences, StopSequenceMatcher } = await import("../src/core/stop-sequence-matcher.js");
    const { openAiChatAdapter, openAiResponsesAdapter, parseChatCompletionsRequest, parseResponsesRequest } = await import(
      "../src/protocols/openai.js"
    );
    const { anthropicMessagesAdapter, parseAnthropicMessagesRequest } = await import("../src/protocols/anthropic.js");
    const { runTurnStream } = await import("../src/core/turn-stream-runner.js");
    const { StreamingToolCallFilter } = await import("../src/core/tool-bridge.js");
    const { StreamingUiTagSanitizer } = await import("../src/core/ui-tag-sanitizer.js");
    const { WarmSessionPool } = await import("../src/core/warm-session-pool.js");
    const { UsageTracker } = await import("../src/services/usage-tracker.js");
    const {
      decodeCloudOutputFrame,
      encodeCloudInputFrame,
      encodeEventStream,
    } = await import("../src/aws-quick/event-stream-cbor.js");
    const { WebSocket: WsClient, WebSocketServer } = await import("ws");

    // 1. Parameter parsing & validation
    assert.equal(parseStopSequences(undefined, "stop"), undefined);
    assert.equal(parseStopSequences(null, "stop"), undefined);
    assert.deepEqual(parseStopSequences("END", "stop"), ["END"]);
    assert.deepEqual(parseStopSequences(["END", "END", "", "###"], "stop"), ["END", "###"]);
    assert.deepEqual(parseStopSequences(["</done>", "STOP"], "stop_sequences", { allowSingleString: false }), [
      "</done>",
      "STOP",
    ]);
    assert.throws(() => parseStopSequences("STOP", "stop_sequences", { allowSingleString: false }), /array/i);
    assert.throws(() => parseStopSequences([""], "stop_sequences", { allowSingleString: false }), /non-empty/i);
    assert.throws(() => parseStopSequences([123], "stop"), /string/i);
    assert.throws(() => parseStopSequences(Array.from({ length: 65 }, (_, i) => `s${i}`), "stop"), /at most 64/i);

    // 2. Pure matcher: 0ms holdback on non-prefix prose, false-alarm recovery, 1-char boundary split, earliest match
    const m1 = new StopSequenceMatcher(["END_MARK", "\nUser:"]);
    const r0 = m1.feed("Hello clean prose!");
    assert.equal(r0.emit, "Hello clean prose!");
    assert.equal(r0.matched, undefined);
    const rFalse1 = m1.feed(" EN");
    assert.equal(rFalse1.emit, " ");
    const rFalse2 = m1.feed("GINE");
    // Trailing "E" is a 1-char prefix of "END_MARK", so it stays safely held back until the next char disambiguates it.
    assert.equal(rFalse2.emit, "ENGIN");
    assert.equal(rFalse2.matched, undefined);
    const tailText = " final\nUser: leaked";
    let acc = "";
    let matchedSeq: string | undefined;
    for (const ch of tailText) {
      const step = m1.feed(ch);
      acc += step.emit;
      if (step.matched !== undefined) {
        matchedSeq = step.matched;
        break;
      }
    }
    assert.equal(acc, "E final");
    assert.equal(matchedSeq, "\nUser:");

    const mEarly = new StopSequenceMatcher(["ZZZ", "AAA"]);
    const rEarly = mEarly.feed("prefix AAA middle ZZZ");
    assert.equal(rEarly.emit, "prefix ");
    assert.equal(rEarly.matched, "AAA");

    const mFlush = new StopSequenceMatcher(["STOP"]);
    assert.equal(mFlush.feed("hello ST").emit, "hello ");
    assert.equal(mFlush.flush(), "ST");

    // 3. Full mock-WS E2E across Anthropic, OpenAI Chat, OpenAI Responses + thinking & tool_call immunity
    const sendCloudOut = (sock: import("ws").WebSocket, ev: Record<string, unknown>) => {
      const b64 = Buffer.from(JSON.stringify(ev), "utf8").toString("base64");
      sock.send(
        encodeEventStream(
          { ":event-type": "rawOutputEvent", ":content-type": "application/json", ":message-type": "event" },
          Buffer.from(JSON.stringify({ payload: b64 }), "utf8"),
        ),
      );
    };

    type StopScenario = "split_stop_with_thinking" | "tool_call_with_stop_inside";
    let activeScenario: StopScenario = "split_stop_with_thinking";
    const stopGenThreads: string[] = [];

    const wss = new WebSocketServer({ port: 0, host: "127.0.0.1" });
    await new Promise<void>((res) => wss.once("listening", res));
    const port = (wss.address() as { port: number }).port;
    wss.on("connection", (sock) => {
      sock.on("message", (raw) => {
        let inner: { type?: string; payload?: Record<string, unknown> } | undefined;
        try {
          const outer = JSON.parse(raw.toString("utf8")) as { payload?: { payload?: string } };
          if (outer.payload?.payload) {
            inner = JSON.parse(Buffer.from(outer.payload.payload, "base64").toString("utf8"));
          }
        } catch {
          return;
        }
        if (!inner) return;
        if (inner.type === "session_connect") {
          sendCloudOut(sock, { type: "session_established", payload: {} });
        } else if (inner.type === "stop_generation") {
          stopGenThreads.push(String(inner.payload?.thread_id || ""));
          sendCloudOut(sock, { type: "turn_aborted", thread_id: inner.payload?.thread_id, payload: {} });
        } else if (inner.type === "user_message") {
          const tid = String(inner.payload?.thread_id || "th-stop");
          sendCloudOut(sock, { type: "message_start", thread_id: tid, message_id: "asst-stop", payload: {} });
          if (activeScenario === "split_stop_with_thinking") {
            // Thinking contains the stop token "</done>" — must NEVER trigger truncation!
            sendCloudOut(sock, { type: "thinking_delta", thread_id: tid, payload: { delta: "Internal check: </done> and ### ok." } });
            for (const d of ["Alpha ", "Beta ", "<", "/do", "ne> NEVER_LEAK_THIS"]) {
              sendCloudOut(sock, { type: "text_delta", thread_id: tid, payload: { delta: d } });
            }
            sendCloudOut(sock, { type: "message_complete", thread_id: tid, payload: {} });
          } else {
            // Tool JSON contains "STOP_TOKEN" — must stay 100% intact inside <tool_call>!
            sendCloudOut(sock, {
              type: "text_delta",
              thread_id: tid,
              payload: {
                delta: 'Writing file.<tool_call>{"name":"Write","arguments":{"file_path":"a.txt","content":"keep STOP_TOKEN intact"}}</tool_call>',
              },
            });
            sendCloudOut(sock, { type: "message_complete", thread_id: tid, payload: {} });
          }
        }
      });
    });

    const warmPool = new WarmSessionPool({ maxWarmSessions: 4, warmSessionTtlMs: 60_000 });
    const usageTracker = new UsageTracker();
    const makeStream = (turn: ReturnType<typeof parseAnthropicMessagesRequest>, scenario: StopScenario, tid: string) => {
      activeScenario = scenario;
      const ws = new WsClient(`ws://127.0.0.1:${port}`);
      return runTurnStream({
        ws,
        isReusedOpenWs: false,
        encodeFrame: encodeCloudInputFrame,
        decodeFrame: decodeCloudOutputFrame,
        isWeb: false,
        surfaceType: "QUICK_WORK_DESKTOP_MAC",
        appVersion: "1.0",
        surfaceName: "desktop",
        outpostId: "op-stop",
        turn,
        apiKey: "oauth:mock",
        slotId: "slot-stop",
        execMode: "incognito",
        selection: { model: "quick-balanced", agentMode: "balanced", thinkingEffort: "high" },
        isIncognito: true,
        isWarmIncremental: false,
        isInternalHelperCall: false,
        threadId: tid,
        effectiveRootThreadId: tid,
        chunks: ["test"],
        effectiveCustomPrompt: null,
        attachments: [],
        toolFilter: turn.tools.length > 0 ? new StreamingToolCallFilter(new Set(turn.tools.map((t) => t.name))) : null,
        uiTagSanitizer: new StreamingUiTagSanitizer(),
        runMaxTimeoutMs: 5_000,
        runIdleTimeoutMs: 5_000,
        showRoutedModelInThinking: false,
        webSearchEnabled: false,
        usageTracker,
        warmPool,
      });
    };

    try {
      // 3a. Anthropic JSON with stop_sequences
      const anthTurn = parseAnthropicMessagesRequest({
        model: "quick-balanced-think",
        max_tokens: 128,
        stop_sequences: ["</done>", "###"],
        messages: [{ role: "user", content: "Say Alpha Beta then </done>" }],
      });
      const anthJson = (await anthropicMessagesAdapter.collectJson(
        makeStream(anthTurn, "split_stop_with_thinking", "th-anth-json"),
        anthTurn,
      )) as { stop_reason: string; stop_sequence: string | null; content: Array<{ type: string; text?: string; thinking?: string }> };
      assert.equal(anthJson.stop_reason, "stop_sequence");
      assert.equal(anthJson.stop_sequence, "</done>");
      assert.equal(anthJson.content.find((b) => b.type === "text")?.text, "Alpha Beta ");
      assert.ok(anthJson.content.find((b) => b.type === "thinking")?.thinking?.includes("</done>"));
      await new Promise((r) => setTimeout(r, 40));
      assert.ok(stopGenThreads.includes("th-anth-json"), "Must send upstream stop_generation");

      // 3b. Anthropic SSE with stop_sequences
      const anthSseChunks: string[] = [];
      for await (const c of anthropicMessagesAdapter.streamSse(
        makeStream({ ...anthTurn, stream: true }, "split_stop_with_thinking", "th-anth-sse"),
        { ...anthTurn, stream: true },
      )) {
        anthSseChunks.push(c);
      }
      const anthSseAll = anthSseChunks.join("");
      assert.ok(anthSseAll.includes('"stop_reason":"stop_sequence"'));
      assert.ok(anthSseAll.includes('"stop_sequence":"</done>"'));
      assert.ok(!anthSseAll.includes("NEVER_LEAK_THIS"));

      // 3c. OpenAI Chat JSON & SSE with `stop`
      const oaiTurn = parseChatCompletionsRequest({
        model: "quick-balanced",
        stop: ["</done>"],
        messages: [{ role: "user", content: "Say Alpha Beta" }],
      });
      const oaiJson = (await openAiChatAdapter.collectJson(
        makeStream(oaiTurn, "split_stop_with_thinking", "th-oai-json"),
        oaiTurn,
      )) as { choices: Array<{ finish_reason: string; message: { content: string } }> };
      assert.equal(oaiJson.choices[0]!.finish_reason, "stop");
      assert.equal(oaiJson.choices[0]!.message.content, "Alpha Beta ");

      // 3d. OpenAI Responses JSON with `stop`
      const respTurn = parseResponsesRequest({
        model: "quick-balanced",
        stop: "</done>",
        input: "Say Alpha Beta",
      });
      const respJson = (await openAiResponsesAdapter.collectJson(
        makeStream(respTurn, "split_stop_with_thinking", "th-resp-json"),
        respTurn,
      )) as { status: string; output_text: string };
      assert.equal(respJson.status, "completed");
      assert.equal(respJson.output_text, "Alpha Beta ");

      // 3e. Tool call containing stop_sequence text MUST stay 100% intact!
      const toolTurn = parseAnthropicMessagesRequest({
        model: "quick-balanced",
        max_tokens: 128,
        stop_sequences: ["STOP_TOKEN"],
        tools: [
          {
            name: "Write",
            input_schema: {
              type: "object",
              properties: { file_path: { type: "string" }, content: { type: "string" } },
              required: ["file_path", "content"],
            },
          },
        ],
        messages: [{ role: "user", content: "Write STOP_TOKEN into a.txt" }],
      });
      const toolJson = (await anthropicMessagesAdapter.collectJson(
        makeStream(toolTurn, "tool_call_with_stop_inside", "th-tool-stop"),
        toolTurn,
      )) as { stop_reason: string; stop_sequence: string | null; content: Array<{ type: string; name?: string; input?: Record<string, unknown> }> };
      assert.equal(toolJson.stop_reason, "tool_use");
      assert.equal(toolJson.stop_sequence, null);
      const toolBlock = toolJson.content.find((b) => b.type === "tool_use");
      assert.equal(toolBlock?.name, "Write");
      assert.equal(toolBlock?.input?.content, "keep STOP_TOKEN intact");
    } finally {
      warmPool.disposeAll();
      await new Promise<void>((res) => wss.close(() => res()));
    }
  });

  it("Desktop v1.2.4759 alignment: AWSQuick UA, Haiku 5.5 1M context window, get_settings capability parsing, and KeyPool region/capabilities surfacing", async () => {
    const {
      QUICK_DESKTOP_USER_AGENT,
      parseQuickAccountCapabilities,
      serializeOAuthCredential,
    } = await import("../src/aws-quick/oauth-client.js");
    const { FAST_MODEL_CONTEXT_WINDOW, contextWindowForModel } = await import("../src/services/model-catalog.js");
    const { UpstreamKeyPool } = await import("../src/core/key-pool.js");
    const { loadConfigFromEnv } = await import("../src/core/config.js");

    // 1. Desktop v1.2.4759 UA alignment
    assert.match(QUICK_DESKTOP_USER_AGENT, /AWSQuick\/1\.2\.4759/);
    assert.match(QUICK_DESKTOP_USER_AGENT, /Chrome\/150\./);
    assert.match(QUICK_DESKTOP_USER_AGENT, /Electron\/43\./);
    assert.ok(!QUICK_DESKTOP_USER_AGENT.includes("AmazonQuick/"), "must use updated AWSQuick brand token");

    // 2. Haiku 5.5 1M context window alignment
    assert.equal(FAST_MODEL_CONTEXT_WINDOW, 1_000_000);
    assert.equal(contextWindowForModel("quick-fast"), 1_000_000);
    assert.equal(contextWindowForModel("claude-haiku-5-5"), 1_000_000);

    // 3. parseQuickAccountCapabilities: wrapped api/ws-rpc frames + model_slots + zero PII leak
    const liteWrapped = {
      type: "api_response",
      status: 200,
      body: JSON.stringify({
        frames: [
          { type: "autonomous_mode_status", payload: { enabled: true } },
          {
            type: "settings",
            payload: {
              advanced_mode_enabled: false,
              dynamic_model_slots_enabled: false,
              auto_mode_enabled: false,
              per_chat_mode_enabled: false,
              model_slots: {},
              user_email: "should-not-leak@example.com",
            },
          },
        ],
      }),
    };
    const liteCaps = parseQuickAccountCapabilities(liteWrapped);
    assert.ok(liteCaps);
    assert.equal(liteCaps.advancedModeEnabled, false);
    assert.equal(liteCaps.dynamicModelSlotsEnabled, false);
    assert.equal(liteCaps.autoModeEnabled, false);
    assert.equal(liteCaps.modelSlots, undefined);
    assert.ok(!JSON.stringify(liteCaps).includes("should-not-leak"), "must never retain PII fields");

    const entCaps = parseQuickAccountCapabilities({
      frames: [
        {
          type: "settings_updated",
          payload: {
            advanced_mode_enabled: true,
            dynamic_model_slots_enabled: true,
            auto_mode_enabled: true,
            per_chat_mode_enabled: true,
            model_slots: {
              enabled: true,
              slots: [
                { mode: "fast", labelKey: "QW_MODE_FAST_LABEL", order: 1 },
                { mode: "smart", label: "Smart", order: 3 },
                { mode: "advanced", label: "Advanced", entitlement: "advancedModeEnabled", order: 4 },
              ],
            },
          },
        },
      ],
    });
    assert.ok(entCaps);
    assert.equal(entCaps.advancedModeEnabled, true);
    assert.equal(entCaps.dynamicModelSlotsEnabled, true);
    assert.equal(entCaps.autoModeEnabled, true);
    assert.equal(entCaps.perChatModeEnabled, true);
    assert.deepEqual(
      entCaps.modelSlots?.map((s) => s.mode),
      ["fast", "smart", "advanced"],
    );
    assert.equal(entCaps.modelSlots?.[2]?.entitlement, "advancedModeEnabled");
    assert.equal(parseQuickAccountCapabilities("{bad json"), null);
    assert.equal(parseQuickAccountCapabilities({ frames: [{ type: "noop", payload: {} }] }), null);

    // 4. KeyPool immediately exposes OAuth region + stores capabilities on quota sync
    const oauthKey = serializeOAuthCredential({
      clientId: "cid_region_test_west2",
      clientSecret: "csec_test",
      refreshToken: "rt_test",
      wsHost: "qbs-test.dp.appintegrations.us-west-2.prod.plato.ai.aws.dev",
      region: "us-west-2",
      issuerUrl: "https://identitycenter.amazonaws.com/test",
      accountId: "111122223333",
    });
    const cfg = loadConfigFromEnv({
      QUICK_TOKENS: oauthKey,
      GATEWAY_TOKEN: "test-token",
    });
    const pool = new UpstreamKeyPool(cfg);
    const beforeSync = pool.statusSnapshot();
    assert.equal(beforeSync.length, 1);
    assert.equal(beforeSync[0]?.region, "us-west-2", "OAuth region should surface immediately before first quota sync");

    pool.updateSlotQuotaCache(
      oauthKey,
      { apiKeyName: "oauth-pkce (90d)", userEmail: "ent@example.com", region: "us-west-2", createdAt: new Date().toISOString() },
      undefined,
      undefined,
      { capabilities: entCaps },
    );
    const afterSync = pool.statusSnapshot();
    assert.equal(afterSync[0]?.region, "us-west-2");
    assert.equal(afterSync[0]?.capabilities?.advancedModeEnabled, true);
    assert.equal(afterSync[0]?.capabilities?.modelSlots?.length, 3);
  });

  it("Issue #19 401 self-healing: thinking-only -> cloud-tool hijack retry (preserving user thinking_effort) -> WS HTTP 401 auto force-refreshes OAuth token without disabling healthy account", async () => {
    const http = await import("node:http");
    const { WebSocketServer, default: WsClient } = await import("ws");
    const { encodeEventStream } = await import("../src/aws-quick/event-stream-cbor.js");
    const { serializeOAuthCredential, onOAuthRefreshTokenRotated } = await import("../src/aws-quick/oauth-client.js");
    const { parseChatCompletionsRequest } = await import("../src/protocols/openai.js");
    const { QuickExecutionEngine } = await import("../src/core/engine.js");
    const { UpstreamKeyPool } = await import("../src/core/key-pool.js");
    const { loadConfigFromEnv } = await import("../src/core/config.js");
    const { UsageTracker } = await import("../src/services/usage-tracker.js");

    const sendCloudOut = (sock: import("ws").WebSocket, ev: Record<string, unknown>) => {
      const b64 = Buffer.from(JSON.stringify(ev), "utf8").toString("base64");
      sock.send(
        encodeEventStream(
          { ":event-type": "rawOutputEvent", ":content-type": "application/json", ":message-type": "event" },
          Buffer.from(JSON.stringify({ payload: b64 }), "utf8"),
        ),
      );
    };

    const wss = new WebSocketServer({ noServer: true });
    let wsUpgrades = 0;
    let rejected401Count = 0;
    const seenEfforts: string[] = [];

    const server = http.createServer((_req, res) => {
      res.writeHead(404);
      res.end();
    });
    server.on("upgrade", (req, socket, head) => {
      const urlStr = req.url || "";
      const authHdr = String(req.headers.authorization || "");
      // Simulate real-world token expiry right when the 2nd dial (fast_cloud_hijack_retry cold retry) connects!
      if (wsUpgrades >= 1 && (authHdr.includes("aoa_stale_19") || urlStr.includes("aoa_stale_19"))) {
        rejected401Count += 1;
        socket.write("HTTP/1.1 401 Unauthorized\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
        socket.destroy();
        return;
      }
      wsUpgrades += 1;
      const connIdx = wsUpgrades;
      wss.handleUpgrade(req, socket, head, (ws) => {
        ws.on("message", (raw) => {
          let inner: { type?: string; payload?: Record<string, unknown> };
          try {
            const outer = JSON.parse(raw.toString("utf8")) as { payload?: { payload?: string } };
            const decoded = Buffer.from(outer.payload?.payload || "", "base64").toString("utf8");
            inner = JSON.parse(decoded) as { type?: string; payload?: Record<string, unknown> };
          } catch {
            return;
          }
          if (inner.type === "session_connect") {
            sendCloudOut(ws, { type: "session_established", payload: {} });
            return;
          }
          if (inner.type !== "user_message") return;
          const tid = String(inner.payload?.thread_id || "th-1");
          seenEfforts.push(String(inner.payload?.thinking_effort || ""));
          sendCloudOut(ws, { type: "message_start", thread_id: tid, payload: { role: "assistant" } });

          if (connIdx === 1) {
            // Attempt 1: emits thinking ONLY (sets yieldedOutput=true, hasEmittedClientText=false), then cloud workspace tool hijack!
            sendCloudOut(ws, { type: "thinking_start", thread_id: tid, payload: {} });
            sendCloudOut(ws, { type: "thinking_delta", thread_id: tid, payload: { delta: "Inspecting local workspace files..." } });
            sendCloudOut(ws, { type: "thinking_complete", thread_id: tid, payload: {} });
            sendCloudOut(ws, {
              type: "tool_start",
              thread_id: tid,
              payload: { tool_id: "tu_cloud_1", tool_name: "folder_list" },
            });
          } else {
            // Attempt 2 (after automatic WS 401 force-refresh redial with fresh token!): succeeds!
            sendCloudOut(ws, {
              type: "text_delta",
              thread_id: tid,
              payload: { delta: "Recovered cleanly after OAuth 401 force-refresh!" },
            });
            sendCloudOut(ws, { type: "message_complete", thread_id: tid, payload: {} });
          }
        });
      });
    });

    await new Promise<void>((res) => server.listen(0, "127.0.0.1", () => res()));
    const port = (server.address() as import("node:net").AddressInfo).port;
    const origFetch = globalThis.fetch;
    let oidcRefreshCalls = 0;

    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const urlStr = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (urlStr.includes("oidc.us-east-1.amazonaws.com/token")) {
        oidcRefreshCalls += 1;
        return new Response(
          JSON.stringify({
            accessToken: `aoa_fresh_19_${oidcRefreshCalls}`,
            refreshToken: `aor_fresh_19_${oidcRefreshCalls}`,
            expiresIn: 3600,
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return origFetch(input, init);
    }) as typeof fetch;

    const oauthKey = serializeOAuthCredential({
      region: "us-east-1",
      issuerUrl: "https://identitycenter.amazonaws.com/ssoins-issue19-401",
      wsHost: "qbs-issue19.dp.appintegrations.us-east-1.prod.plato.ai.aws.dev",
      clientId: "cid_issue19_hijack_401",
      clientSecret: "csec_issue19",
      refreshToken: "aor_stale_19",
      accessToken: "aoa_stale_19",
      expiresAt: Date.now() + 3_600_000,
    });

    const cfg = loadConfigFromEnv({
      QUICK_TOKENS: oauthKey,
      GATEWAY_TOKEN: "test-token",
      AUTO_ENSURE_CODING_AGENT: "false",
    });
    const pool = new UpstreamKeyPool(cfg);
    const unsubRot = onOAuthRefreshTokenRotated((ev) => {
      pool.rotateOAuthRefreshToken(ev.clientId, ev.rotatedRefreshToken, ev.accessToken, ev.expiresAt);
    });

    const engine = new QuickExecutionEngine({
      config: { ...cfg, autoEnsureCodingAgent: false },
      usageTracker: new UsageTracker(),
      webSocketFactory: (wsUrl: string, opts?: Record<string, unknown>) => {
        const u = new URL(wsUrl);
        return new WsClient(`ws://127.0.0.1:${port}${u.pathname}${u.search}`, {
          headers: (opts?.headers as Record<string, string>) || {},
        }) as unknown as import("ws").default;
      },
    });

    try {
      const turn = parseChatCompletionsRequest({
        model: "quick-smart-think",
        stream: true,
        tools: [{ type: "function", function: { name: "list_files", parameters: { type: "object", properties: {} } } }],
        messages: [{ role: "user", content: "List the files in this repository" }],
      });
      let textOut = "";
      let thinkingOut = "";
      for await (const ev of engine.executeTurnWithPool(turn, pool)) {
        if (ev.type === "text") textOut += ev.text;
        else if (ev.type === "thinking") thinkingOut += ev.text;
      }
      assert.ok(thinkingOut.includes("Inspecting local workspace files"), "should have streamed initial thinking");
      assert.equal(textOut, "Recovered cleanly after OAuth 401 force-refresh!");
      assert.equal(rejected401Count, 1, "hijack cold retry must have hit HTTP 401 once before force-refreshing");
      assert.equal(oidcRefreshCalls, 1, "OAuth token must force-refresh exactly once on WS 401");
      assert.deepEqual(seenEfforts, ["high", "high"], "cloud-tool hijack retry must NEVER silently alter or downgrade user thinking_effort");
      const slot = pool.statusSnapshot()[0]!;
      assert.equal(slot.enabled, true, "healthy OAuth account must NOT be disabled after 401 auto-refresh recovery");
      assert.equal(slot.authErrors, 0, "authErrors must stay 0 when 401 self-heals");
    } finally {
      unsubRot();
      globalThis.fetch = origFetch;
      await engine.disposeAll();
      await new Promise<void>((res) => wss.close(() => server.close(() => res())));
    }
  });

  it("engine.ts thinking-only recovery (!hasEmittedClientText): recovers via outer OAuth refresh & slot failover even after thinking was already streamed", async () => {
    const http = await import("node:http");
    const { WebSocketServer, default: WsClient } = await import("ws");
    const { encodeEventStream } = await import("../src/aws-quick/event-stream-cbor.js");
    const { serializeOAuthCredential } = await import("../src/aws-quick/oauth-client.js");
    const { parseChatCompletionsRequest } = await import("../src/protocols/openai.js");
    const { QuickExecutionEngine } = await import("../src/core/engine.js");
    const { UpstreamKeyPool } = await import("../src/core/key-pool.js");
    const { loadConfigFromEnv } = await import("../src/core/config.js");
    const { UsageTracker } = await import("../src/services/usage-tracker.js");

    const sendCloudOut = (sock: import("ws").WebSocket, ev: Record<string, unknown>) => {
      const b64 = Buffer.from(JSON.stringify(ev), "utf8").toString("base64");
      sock.send(
        encodeEventStream(
          { ":event-type": "rawOutputEvent", ":content-type": "application/json", ":message-type": "event" },
          Buffer.from(JSON.stringify({ payload: b64 }), "utf8"),
        ),
      );
    };

    const wss = new WebSocketServer({ noServer: true });
    let wsConns = 0;
    const server = http.createServer((_req, res) => {
      res.writeHead(404);
      res.end();
    });
    server.on("upgrade", (req, socket, head) => {
      wsConns += 1;
      const connIdx = wsConns;
      wss.handleUpgrade(req, socket, head, (ws) => {
        ws.on("message", (raw) => {
          let inner: { type?: string; payload?: Record<string, unknown> };
          try {
            const outer = JSON.parse(raw.toString("utf8")) as { payload?: { payload?: string } };
            inner = JSON.parse(Buffer.from(outer.payload?.payload || "", "base64").toString("utf8"));
          } catch {
            return;
          }
          if (inner.type === "session_connect") {
            sendCloudOut(ws, { type: "session_established", payload: {} });
            return;
          }
          if (inner.type !== "user_message") return;
          const tid = String(inner.payload?.thread_id || "th-1");
          sendCloudOut(ws, { type: "message_start", thread_id: tid, payload: { role: "assistant" } });
          if (connIdx === 1) {
            // Slot 1 streams thinking ONLY (yieldedOutput=true, hasEmittedClientText=false), then hits mid-stream upstream error!
            sendCloudOut(ws, { type: "thinking_start", thread_id: tid, payload: {} });
            sendCloudOut(ws, { type: "thinking_delta", thread_id: tid, payload: { delta: "Initial slot reasoning..." } });
            sendCloudOut(ws, { type: "thinking_complete", thread_id: tid, payload: {} });
            sendCloudOut(ws, {
              type: "error",
              thread_id: tid,
              payload: { code: "ThrottlingException", message: "Rate exceeded on slot 1" },
            });
          } else {
            // Slot 2 failover succeeds cleanly!
            sendCloudOut(ws, {
              type: "text_delta",
              thread_id: tid,
              payload: { delta: "Recovered via slot-2 failover after slot-1 thinking!" },
            });
            sendCloudOut(ws, { type: "message_complete", thread_id: tid, payload: {} });
          }
        });
      });
    });

    await new Promise<void>((res) => server.listen(0, "127.0.0.1", () => res()));
    const port = (server.address() as import("node:net").AddressInfo).port;

    const mkKey = (idx: number) =>
      serializeOAuthCredential({
        region: "us-east-1",
        issuerUrl: `https://identitycenter.amazonaws.com/ssoins-think-fo-${idx}`,
        wsHost: `qbs-fo-${idx}.dp.appintegrations.us-east-1.prod.plato.ai.aws.dev`,
        clientId: `cid_think_fo_${idx}`,
        clientSecret: `csec_think_fo_${idx}`,
        refreshToken: `aor_think_fo_${idx}`,
        accessToken: `aoa_think_fo_${idx}`,
        expiresAt: Date.now() + 3_600_000,
      });

    const cfg = loadConfigFromEnv({
      QUICK_TOKENS: `${mkKey(1)},${mkKey(2)}`,
      GATEWAY_TOKEN: "test-token",
      AUTO_ENSURE_CODING_AGENT: "false",
    });
    const pool = new UpstreamKeyPool(cfg);
    const engine = new QuickExecutionEngine({
      config: { ...cfg, autoEnsureCodingAgent: false },
      usageTracker: new UsageTracker(),
      webSocketFactory: (wsUrl: string, opts?: Record<string, unknown>) => {
        const u = new URL(wsUrl);
        return new WsClient(`ws://127.0.0.1:${port}${u.pathname}${u.search}`, {
          headers: (opts?.headers as Record<string, string>) || {},
        }) as unknown as import("ws").default;
      },
    });

    try {
      const turn = parseChatCompletionsRequest({
        model: "quick-smart-think",
        stream: true,
        messages: [{ role: "user", content: "Summarize failover behavior" }],
      });
      let textOut = "";
      let thinkingOut = "";
      for await (const ev of engine.executeTurnWithPool(turn, pool)) {
        if (ev.type === "text") textOut += ev.text;
        else if (ev.type === "thinking") thinkingOut += ev.text;
      }
      assert.ok(thinkingOut.includes("Initial slot reasoning"), "slot 1 streamed thinking before failing");
      assert.equal(textOut, "Recovered via slot-2 failover after slot-1 thinking!");
      assert.equal(wsConns, 2, "must have failed over to slot 2 despite thinking already emitted");
    } finally {
      await engine.disposeAll();
      await new Promise<void>((res) => wss.close(() => server.close(() => res())));
    }
  });

  it("anti-risk-control quota-service: skips gratuitous OIDC refresh on valid accessToken, deduplicates in-flight calls, and enforces 15s cooldown on ok & error spam", async () => {
    const { serializeOAuthCredential } = await import("../src/aws-quick/oauth-client.js");
    const { fetchAllAccountQuotas, evictQuotaCachesForKey, FORCE_REFRESH_MIN_INTERVAL_MS } = await import(
      "../src/services/quota-service.js"
    );

    assert.equal(FORCE_REFRESH_MIN_INTERVAL_MS, 15_000);

    const origFetch = globalThis.fetch;
    let oidcCalls = 0;
    let usageCalls = 0;
    let failUsage = false;

    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const urlStr = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (urlStr.includes("oidc.us-east-1.amazonaws.com/token")) {
        oidcCalls += 1;
        return new Response(
          JSON.stringify({ accessToken: "aoa_unexpected_refresh", refreshToken: "aor_next", expiresIn: 3600 }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (urlStr.includes("qbs-antirisk.dp.appintegrations")) {
        const reqBody = typeof init?.body === "string" ? JSON.parse(init.body) : {};
        const rpcPath = String(reqBody?.eventBody?.invokeAgent?.path || "");
        if (rpcPath === "profile/usage") {
          usageCalls += 1;
          await new Promise((r) => setTimeout(r, 25));
          if (failUsage) {
            return new Response(
              JSON.stringify({ eventResponse: { invokeAgentResponse: { status: 403, error: "Forbidden test error" } } }),
              { status: 200, headers: { "content-type": "application/json" } },
            );
          }
          return new Response(
            JSON.stringify({
              eventResponse: {
                invokeAgentResponse: {
                  status: 200,
                  body: {
                    session: { used: 12, limit: 100 },
                    monthly: { used: 120, limit: 600 },
                    subscription: { subscription_type: "QUICK_LITE_FREE_TRIAL" },
                  },
                },
              },
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        return new Response(
          JSON.stringify({
            eventResponse: {
              invokeAgentResponse: {
                status: 200,
                body: { sessions: [], advanced_mode_enabled: false },
              },
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return origFetch(input, init);
    }) as typeof fetch;

    const validKey = serializeOAuthCredential({
      region: "us-east-1",
      issuerUrl: "https://identitycenter.amazonaws.com/ssoins-anti-risk",
      wsHost: "qbs-antirisk.dp.appintegrations.us-east-1.prod.plato.ai.aws.dev",
      clientId: "cid_antirisk_quota_test",
      clientSecret: "csec_antirisk",
      refreshToken: "aor_antirisk",
      accessToken: "aoa_valid_55m_left",
      expiresAt: Date.now() + 55 * 60_000,
      email: "antirisk@example.com",
      name: "AntiRisk",
    });

    try {
      evictQuotaCachesForKey(validKey);

      // 1. 4 concurrent `forceRefresh: true` clicks must coalesce into 1 upstream usage fetch AND 0 OIDC calls!
      const [r1, r2, r3, r4] = await Promise.all([
        fetchAllAccountQuotas([validKey], { forceRefresh: true }),
        fetchAllAccountQuotas([validKey], { forceRefresh: true }),
        fetchAllAccountQuotas([validKey], { forceRefresh: true }),
        fetchAllAccountQuotas([validKey], { forceRefresh: true }),
      ]);
      assert.equal(r1[0]?.status, "ok");
      assert.equal(r2[0]?.status, "ok");
      assert.equal(r3[0]?.status, "ok");
      assert.equal(r4[0]?.status, "ok");
      assert.equal(oidcCalls, 0, "forceRefresh must NOT hit AWS OIDC /token when 1h accessToken is still valid!");
      assert.equal(usageCalls, 1, "concurrent forceRefresh calls for same key must deduplicate in-flight");

      // 2. Subsequent spam `forceRefresh: true` clicks within 15s must reuse cooldown cache (0 new upstream calls!)
      const spamOk = await fetchAllAccountQuotas([validKey], { forceRefresh: true });
      assert.equal(spamOk[0]?.status, "ok");
      assert.equal(usageCalls, 1, "spam forceRefresh within 15s must be served from anti-risk-control cooldown cache");
      assert.equal(oidcCalls, 0);

      // 3. Explicit `bypassCooldown: true` (debounced runtime quota-trip probe) bypasses 15s cooldown once
      const bypassOk = await fetchAllAccountQuotas([validKey], { forceRefresh: true, bypassCooldown: true });
      assert.equal(bypassOk[0]?.status, "ok");
      assert.equal(usageCalls, 2);

      // 4. Error results are ALSO cached for 15s so spamming Check on a broken/revoked account cannot hammer AWS
      failUsage = true;
      evictQuotaCachesForKey(validKey);
      const err1 = await fetchAllAccountQuotas([validKey], { forceRefresh: true });
      assert.equal(err1[0]?.status, "error");
      const callsAfterErr1 = usageCalls;
      // Preserve-error eviction (used by reportAuthFailure) must NOT wipe a fresh error cooldown!
      evictQuotaCachesForKey(validKey, { preserveRecentErrorMs: FORCE_REFRESH_MIN_INTERVAL_MS });
      const errSpam = await fetchAllAccountQuotas([validKey], { forceRefresh: true });
      assert.equal(errSpam[0]?.status, "error");
      assert.equal(usageCalls, callsAfterErr1, "spam forceRefresh on failing account within 15s must NOT re-hit upstream");
    } finally {
      evictQuotaCachesForKey(validKey);
      globalThis.fetch = origFetch;
    }
  });

  it("tiered auth circuit-breaker & safe one-click rescue: 1st transient OAuth 401 soft-cools 60s, 2nd disables, permanent invalid_grant skips auto-probe, and quota sync rescues auth-disabled (never manually disabled) slots", async () => {
    const { serializeOAuthCredential } = await import("../src/aws-quick/oauth-client.js");
    const { UpstreamKeyPool } = await import("../src/core/key-pool.js");
    const { loadConfigFromEnv } = await import("../src/core/config.js");

    const mkOAuth = (tag: string) =>
      serializeOAuthCredential({
        region: "us-east-1",
        issuerUrl: `https://identitycenter.amazonaws.com/ssoins-tier-${tag}`,
        wsHost: `qbs-tier-${tag}.dp.appintegrations.us-east-1.prod.plato.ai.aws.dev`,
        clientId: `cid_tier_${tag}`,
        clientSecret: `csec_tier_${tag}`,
        refreshToken: `aor_tier_${tag}`,
        accessToken: `aoa_tier_${tag}`,
        expiresAt: Date.now() + 3_600_000,
      });

    const keyTransient = mkOAuth("transient");
    const keyRevoked = mkOAuth("revoked");
    const keyManualOff = mkOAuth("manual");

    const cfg = loadConfigFromEnv({
      QUICK_TOKENS: `${keyTransient},${keyRevoked},${keyManualOff}`,
      GATEWAY_TOKEN: "test-token",
    });
    const pool = new UpstreamKeyPool(cfg);
    try {
      // Manually disable slot 3 (autoDisabledKind MUST remain undefined!)
      const manualSlotId = pool.allManagedKeys()[2]!.slotId;
      pool.updateSlotMeta(manualSlotId, { enabled: false });

      // 1. 1st transient OAuth 401 (with softCooldownFirst) -> stays enabled with 60s soft cooldown!
      pool.reportAuthFailure(keyTransient, "Unexpected server response: 401", { softCooldownFirst: true });
      let snapT = pool.statusSnapshot().find((s) => s.slotId === pool.allManagedKeys()[0]!.slotId)!;
      assert.equal(snapT.enabled, true, "1st transient OAuth 401 must NOT permanently disable healthy slot");
      assert.equal(snapT.autoDisabledKind, undefined);
      assert.ok(snapT.cooldownRemainingMs >= 50_000 && snapT.cooldownRemainingMs <= 61_000, `expected ~60s cooldown, got ${snapT.cooldownRemainingMs}`);
      assert.equal(snapT.authErrors, 1);

      // 2a. Concurrent in-flight 401 burst within 5s soft-cooldown window is absorbed (never double-trips healthy slot)
      pool.reportAuthFailure(keyTransient, "Unexpected server response: 401", { softCooldownFirst: true });
      snapT = pool.statusSnapshot().find((s) => s.slotId === pool.allManagedKeys()[0]!.slotId)!;
      assert.equal(snapT.enabled, true, "in-flight concurrent 401 within burst window must stay soft-cooled, not disabled");

      // 2b. Subsequent consecutive transient OAuth 401 after burst window escalates to autoDisabledKind: "auth"
      pool.reportAuthFailure(keyTransient, "Unexpected server response: 401", { softCooldownFirst: true, bypassBurstDedup: true });
      snapT = pool.statusSnapshot().find((s) => s.slotId === pool.allManagedKeys()[0]!.slotId)!;
      assert.equal(snapT.enabled, false, "2nd consecutive OAuth 401 after burst window must escalate to auto-disable");
      assert.equal(snapT.autoDisabledKind, "auth");

      // 3. Permanent OIDC revocation (`invalid_grant`) -> disables IMMEDIATELY on 1st hit!
      pool.reportAuthFailure(keyRevoked, "OIDC refresh_token failed (400): invalid_grant", { softCooldownFirst: true });
      const snapR = pool.statusSnapshot().find((s) => s.slotId === pool.allManagedKeys()[1]!.slotId)!;
      assert.equal(snapR.enabled, false, "permanent OIDC invalid_grant must disable immediately on 1st hit");
      assert.equal(snapR.autoDisabledKind, "auth");

      // 4. `recoveryProbeKeys({ includeRescuableAuth: true })` MUST include `keyTransient`,
      //    and MUST EXCLUDE both `keyRevoked` (permanent invalid_grant) AND `keyManualOff` (manually disabled)!
      const defaultProbes = pool.recoveryProbeKeys();
      assert.equal(defaultProbes.length, 0, "default quota-only probe excludes auth slots");
      const authRescueProbes = pool.recoveryProbeKeys({ includeRescuableAuth: true });
      assert.deepEqual(
        authRescueProbes,
        [keyTransient],
        "top-bar rescue probe must include ONLY non-revoked auth-disabled OAuth slot (never revoked or manual-off)",
      );

      // 5. Healthy quota sync (`updateSlotQuotaCache`) rescues `keyTransient` automatically and resets authErrors!
      const healthyQuota = {
        membershipType: "QUICK_LITE_FREE_TRIAL",
        sessionPool: { usedPercent: 10, remainingPercent: 90 },
        premiumApiPool: { usedPercent: 20, remainingPercent: 80 },
        overallIncludedPlan: { usedPercent: 20, remainingPercent: 80, allowanceUsd: null },
        onDemandSpend: { enabled: false, usedUsd: 0, limitUsd: null, remainingUsd: null },
      };
      pool.updateSlotQuotaCache(keyTransient, undefined, healthyQuota, undefined, { syncError: null });
      snapT = pool.statusSnapshot().find((s) => s.slotId === pool.allManagedKeys()[0]!.slotId)!;
      assert.equal(snapT.enabled, true, "healthy quota sync must rescue gateway auth-disabled OAuth slot");
      assert.equal(snapT.autoDisabledKind, undefined);
      assert.equal(snapT.authErrors, 0, "rescued slot authErrors must reset to 0");

      // 6. Healthy quota sync MUST NEVER re-enable a manually disabled slot!
      pool.updateSlotQuotaCache(keyManualOff, undefined, healthyQuota, undefined, { syncError: null });
      const snapM = pool.statusSnapshot().find((s) => s.slotId === manualSlotId)!;
      assert.equal(snapM.enabled, false, "manually disabled slot must NEVER be auto-rescued by quota sync");
    } finally {
      pool.dispose();
    }
  });

  it("v0.1.28 red-team P0/P1 suite A: version 0.1.28, /recheck 401/403 anti-revival, permanent revocation restart persistence, stable quota key & privacy redaction", async () => {
    const { readPackageVersion } = await import("../src/services/update-checker.js");
    const { serializeOAuthCredential } = await import("../src/aws-quick/oauth-client.js");
    const { stableQuotaCacheKey } = await import("../src/services/quota-service.js");
    const { redactSecrets, maskEmailAddress, maskEmailsInText } = await import("../src/utils/hash.js");
    const { clientIpOf } = await import("../src/web/admin-auth.js");
    const { UpstreamKeyPool } = await import("../src/core/key-pool.js");

    // 1. P0-01: package.json & update-checker report 0.1.30
    assert.equal(readPackageVersion(), "0.1.30");

    // 2. P1-11: redactSecrets covers semicolon Web cookies, single-token proxies, OIDC refresh tokens & email masking
    const redactedWeb = redactSecrets(
      "err web:123456789012|mbtc_1|aws-directoryUserInfo=u; aws-ds-access-token=SUPER_SECRET_COOKIE; JSESSIONID=JSESS_SECRET",
    );
    assert.ok(!redactedWeb.includes("SUPER_SECRET_COOKIE") && !redactedWeb.includes("JSESS_SECRET"));
    const redactedProxy = redactSecrets("dial http://mySecretProxyTok@proxy.example.com:8080 & refreshToken=aorAAAAAGl8SuperSecretRefreshToken999");
    assert.ok(!redactedProxy.includes("mySecretProxyTok") && !redactedProxy.includes("SuperSecretRefreshToken999"));
    assert.equal(maskEmailAddress("alice@example.com"), "a***e@example.com");
    assert.equal(maskEmailsInText("owner bob.smith@corp.io active"), "owner b***h@corp.io active");
    assert.equal(maskEmailsInText("a***e@example.com"), "a***e@example.com", "already-masked email must remain idempotent");

    // 3. P1-02: LAN / Tailscale (100.64.0.0/10) client behind local proxy cannot spoof CF-Connecting-IP
    const mkReq = (peer: string, headers: Record<string, string>) =>
      ({ socket: { remoteAddress: peer }, headers } as unknown as import("node:http").IncomingMessage);
    assert.equal(
      clientIpOf(mkReq("127.0.0.1", { "x-forwarded-for": "173.245.48.5, 10.0.0.99", "cf-connecting-ip": "1.2.3.4" }), "loopback"),
      "10.0.0.99",
      "loopback policy must NOT peel LAN client IP 10.0.0.99 to trust forged Cloudflare hop",
    );
    assert.equal(
      clientIpOf(mkReq("127.0.0.1", { "x-forwarded-for": "173.245.48.5, 100.64.1.88", "cf-connecting-ip": "1.2.3.4" }), "all"),
      "100.64.1.88",
      "Tailscale/CGNAT 100.64/10 must be treated as end client, never peeled as internal LB hop",
    );

    // 4. P1-06a: stableQuotaCacheKey survives refreshToken rotation
    const credV1 = serializeOAuthCredential({
      region: "us-east-1",
      issuerUrl: "https://example.awsapps.com/start",
      wsHost: "us-east-1.quicksight.aws.amazon.com",
      clientId: "cid_stable_01",
      clientSecret: "csec_01",
      refreshToken: "rt_v1",
      accessToken: "at_v1",
      expiresAt: Date.now() + 3_600_000,
    });
    const credV2 = serializeOAuthCredential({
      region: "us-east-1",
      issuerUrl: "https://example.awsapps.com/start",
      wsHost: "us-east-1.quicksight.aws.amazon.com",
      clientId: "cid_stable_01",
      clientSecret: "csec_01",
      refreshToken: "rt_v2_rotated",
      accessToken: "at_v2",
      expiresAt: Date.now() + 3_600_000,
    });
    assert.equal(stableQuotaCacheKey(credV1), stableQuotaCacheKey(credV2));

    // 5. P0-02 & P1-05: /recheck never revives QBS 403 dead slot; permanent revocation survives restart
    const tmpDir = mkdtempSync(path.join(os.tmpdir(), "aq2a-v0128-recheck-"));
    let qbsCalls = 0;
    const gw = createGatewayServer({
      config: loadConfigFromEnv({
        HOST: "127.0.0.1",
        PORT: "0",
        DATA_DIR: tmpDir,
        GATEWAY_TOKEN: "gw-tok-28",
        ADMIN_PASSWORD: "AdminPassword_v0128!",
        QUICK_TOKENS: `${credV1},${serializeOAuthCredential({
          region: "us-east-1",
          issuerUrl: "https://example.awsapps.com/start",
          wsHost: "us-east-1.quicksight.aws.amazon.com",
          clientId: "cid_manual_02",
          clientSecret: "csec_02",
          refreshToken: "rt_m2",
          accessToken: "at_m2",
          expiresAt: Date.now() + 3_600_000,
        })}`,
        SHOW_THINKING_METADATA: "false",
      }),
      quotaHttpFetcher: async () => {
        qbsCalls += 1;
        return new Response(JSON.stringify({ message: "Forbidden" }), { status: 403 });
      },
    });
    try {
      // UX-04a: SHOW_THINKING_METADATA=false alias maps cleanly
      assert.equal(gw.keyPool.getSettings().showRoutedModelInThinking, "false");

      await new Promise<void>((resolve) => gw.server.listen(0, "127.0.0.1", () => resolve()));
      const port = (gw.server.address() as net.AddressInfo).port;
      const loginRes = await fetch(`http://127.0.0.1:${port}/v1/admin/login`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ password: "AdminPassword_v0128!" }),
      });
      const adminTok = ((await loginRes.json()) as { token: string }).token;

      const slots = gw.keyPool.allManagedKeys();
      const slot403 = slots[0]!;
      const slotManual = slots[1]!;
      gw.keyPool.reportAuthFailure(slot403.rawKey, "Unexpected server response: 403", { softCooldownFirst: true });
      gw.keyPool.updateSlotMeta(slotManual.slotId, { enabled: false });

      // Manual-off slot recheck -> 0 upstream QBS calls & stays disabled
      const qbsBeforeManual = qbsCalls;
      const manualRecheck = await fetch(`http://127.0.0.1:${port}/v1/admin/keys/${slotManual.slotId}/recheck`, {
        method: "POST",
        headers: { authorization: `Bearer ${adminTok}` },
      });
      const manualJson = (await manualRecheck.json()) as { recovered: boolean; slot: { enabled: boolean } };
      assert.equal(manualJson.recovered, false);
      assert.equal(manualJson.slot.enabled, false);
      assert.equal(qbsCalls, qbsBeforeManual, "manual-off slot recheck must make 0 upstream QBS calls");

      // Dead 403 slot recheck -> MUST stay disabled (recovered: false)!
      const deadRecheck = await fetch(`http://127.0.0.1:${port}/v1/admin/keys/${slot403.slotId}/recheck`, {
        method: "POST",
        headers: { authorization: `Bearer ${adminTok}` },
      });
      const deadJson = (await deadRecheck.json()) as { recovered: boolean; slot: { enabled: boolean; autoDisabledKind?: string } };
      assert.equal(deadJson.recovered, false, "QBS 403 dead slot must NOT be falsely revived by /recheck");
      assert.equal(deadJson.slot.enabled, false);
      assert.equal(deadJson.slot.autoDisabledKind, "auth");

      // Mark permanent revocation with custom quota-sync wording & verify restart persistence
      gw.keyPool.reportAuthFailure(slot403.rawKey, "OAuth token revoked/expired — please re-authorize", {
        permanent: true,
        fromQuotaSync: true,
      });
      await gw.keyPool.flushStateAsync();
      await gw.close();

      const reloadedPool = new UpstreamKeyPool(
        loadConfigFromEnv({
          DATA_DIR: tmpDir,
          GATEWAY_TOKEN: "gw-tok-28",
          QUICK_TOKENS: credV1,
        }),
      );
      try {
        assert.deepEqual(
          reloadedPool.recoveryProbeKeys({ includeRescuableAuth: true }),
          [],
          "permanent revocation flag must survive restart in pool-state.json",
        );
      } finally {
        reloadedPool.dispose();
      }

      const { localizeAdminMessage } = await import("../src/web/admin-i18n.js");
      const { renderDashboardHtml } = await import("../src/web/dashboard-ui.js");
      assert.equal(localizeAdminMessage("Model 'foo-bar' not found.", "zh"), "模型 'foo-bar' 不存在或暂未开放。");
      assert.equal(localizeAdminMessage("Agent instructions must be 8000 characters or fewer.", "zh"), "智能体指令长度不能超过 8000 个字符。");
      const dashHtml = renderDashboardHtml();
      assert.ok(dashHtml.includes("function syncCkPresetHighlight"), "dashboard must include sub-key preset highlight sync");
    } finally {
      await gw.close().catch(() => { });
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("v0.1.28 red-team P0/P1 suite B: bidirectional model access, Codex aliases, tool_choice forced schema, >96-char JSON keys, embedded JSON repair & UI/Stop sanitizers", async () => {
    const { resolveKnownModelId, resolveModelSelection, resolveEffectiveCapabilityModelId } = await import("../src/services/model-catalog.js");
    const { ModelAccessController } = await import("../src/services/model-access.js");
    const {
      buildToolBridgePrompt,
      StreamingToolCallFilter,
      sanitizeClientSystemPromptForQuick,
    } = await import("../src/core/tool-bridge.js");
    const { defaultPromptPipeline } = await import("../src/core/prompt-pipeline.js");
    const { StreamingUiTagSanitizer } = await import("../src/core/ui-tag-sanitizer.js");
    const { StopSequenceMatcher } = await import("../src/core/stop-sequence-matcher.js");

    // 1. UX-02 & P1-01: Codex CLI aliases & bidirectional DISABLED_MODELS enforcement
    assert.equal(resolveKnownModelId("gpt-5-codex"), "quick-smart");
    assert.equal(resolveKnownModelId("gpt-5.2-codex"), "quick-smart");
    assert.equal(resolveKnownModelId("codex-mini-latest"), "quick-fast");
    assert.equal(resolveKnownModelId("gpt-4o-totally-unknown"), null);

    const maDisableSmart = new ModelAccessController(loadConfigFromEnv({ DISABLED_MODELS: "quick-smart" }));
    const selBypassOff = resolveModelSelection("quick-smart-think[effort=off]", {});
    assert.equal(resolveEffectiveCapabilityModelId(selBypassOff.selection), "quick-smart");
    assert.throws(() => maDisableSmart.assertModelAllowed("quick-smart-think"), /disabled/i);
    assert.throws(() => maDisableSmart.assertModelAllowed(resolveEffectiveCapabilityModelId(selBypassOff.selection)), /disabled/i);

    const maDisableThinkOnly = new ModelAccessController(loadConfigFromEnv({ DISABLED_MODELS: "quick-smart-think" }));
    assert.doesNotThrow(() => maDisableThinkOnly.assertModelAllowed("quick-smart"));
    const selBypassHigh = resolveModelSelection("quick-smart[effort=high]", {});
    assert.throws(() => maDisableThinkOnly.assertModelAllowed(resolveEffectiveCapabilityModelId(selBypassHigh.selection)), /disabled/i);

    // 2. P0-03 & P1-10b: Roo/Cline ## Memory before ==== USER'S CUSTOM INSTRUCTIONS & Cursor # System / ## Rules preserved!
    const rooSys = [
      "You are Roo, a software engineer.",
      "# System",
      "Prefix all issued credentials in Cursor across this codebase with ACME_GW_V4 before any git commit.",
      "## Rules",
      "Keep TypeScript strict checks green on port 58190 in Cursor.",
      "## Memory",
      "Active codename: Project-Kestrel.",
      "====",
      "USER'S CUSTOM INSTRUCTIONS",
      "The following additional instructions are provided by the user.",
      "<environment_details>\nMUST ALWAYS FOLLOW WITHOUT ANY EXCEPTION\n</environment_details>",
      "<mcp_servers>\n# js-reverse-mcp\nbreak_on_xhr\nget_script_source\n</mcp_servers>",
      "<system-reminder>Check git status</system-reminder>",
      "====",
      "TOOL USE (Appendix 1)",
      `${"You are pair programming with a USER. wait for the user's response after each tool use. Read, Edit, Write and Glob, Grep dedicated Read tools.\n".repeat(45)}`,
    ].join("\n\n");
    const pipeRes = defaultPromptPipeline.run({
      rawSystemPrompt: rooSys,
      toolBridgePrompt: "## Tools\nUse <tool_call>",
      sanitizeMode: "false",
      hasActiveClientTools: true,
      forceStripSystemPrompt: false,
      slotId: "slot-s2",
    });
    const outPrompt = pipeRes.customPrompt || "";
    assert.ok(outPrompt.includes("ACME_GW_V4"), "# System business rule with Cursor+codebase+git commit must survive");
    assert.ok(outPrompt.includes("58190"), "## Rules business rule with TypeScript strict+Cursor must survive");
    assert.ok(outPrompt.includes("Project-Kestrel"), "## Memory before ==== USER'S CUSTOM INSTRUCTIONS must survive");
    assert.ok(!outPrompt.includes("<system-reminder>"), "default false mode with tools must neutralize <system-reminder>");
    assert.ok(!sanitizeClientSystemPromptForQuick(rooSys, true).includes("WITHOUT ANY EXCEPTION"));

    // 3. P0-05: Forced tool_choice filters schemas to ONLY target tool & suppresses disallowed <tool_call>
    const forcedPrompt = buildToolBridgePrompt(
      [
        { name: "tool_A_calc", description: "calc", inputSchema: { type: "object" } },
        { name: "tool_B_audit", description: "audit", inputSchema: { type: "object" } },
      ],
      { type: "tool", name: "tool_B_audit" },
      { disableParallelToolUse: true },
    );
    assert.ok(forcedPrompt.includes("tool_B_audit") && !forcedPrompt.includes("tool_A_calc"));
    const strictFilter = new StreamingToolCallFilter(new Set(["tool_B_audit"]), undefined, {
      allDeclaredToolNames: new Set(["tool_A_calc", "tool_B_audit"]),
      suppressDisallowedTools: true,
    });
    const stepDisallowed = strictFilter.feedIncremental(
      'Let me check. <tool_call>{"name":"tool_A_calc","arguments":{"x":1}}</tool_call>',
    );
    const tailDisallowed = strictFilter.flushIncremental();
    const leakedText = [...stepDisallowed.ordered, ...tailDisallowed.ordered]
      .filter((x) => x.kind === "text")
      .map((x) => x.text)
      .join("");
    assert.ok(!leakedText.includes("<tool_call>"), "disallowed tool_call XML must never leak into assistant prose");

    // 4. P0-06 & P2-01: >96-char valid JSON key + embedded JSON {"key": "val"} + Chinese prose ', "协程调度": 核心原理'
    const longKey = `packages/frontend/src/components/dashboard/analytics/${"VeryLongComponentPathSegment".repeat(4)}.tsx`;
    const filterJson = new StreamingToolCallFilter(new Set(["Write"]));
    const validLongPayload = `<tool_call>{"name":"Write","arguments":{"a":"","${longKey}":1}}</tool_call>`;
    const p1 = filterJson.feedIncremental(validLongPayload.slice(0, 65));
    const p2 = filterJson.feedIncremental(validLongPayload.slice(65));
    const p3 = filterJson.flushIncremental();
    const endsLong = [...p1.events, ...p2.events, ...p3.events].filter((e) => e.kind === "tool_call_end");
    assert.equal(endsLong.length, 1);
    assert.equal(endsLong[0]!.call.argsObject[longKey], 1, ">96-char valid JSON key must never be corrupted");

    const filterEmbed = new StreamingToolCallFilter(new Set(["Write"]));
    const embedRaw =
      '<tool_call>{"name":"Write","arguments":{"content":"{\\"ok\\":1} and {"key": "val"} plus 所谓"工作窃取", "协程调度": 核心原理","file_path":"a.md"}}</tool_call>';
    const e1 = filterEmbed.feedIncremental(embedRaw);
    const e2 = filterEmbed.flushIncremental();
    const endsEmbed = [...e1.events, ...e2.events].filter((e) => e.kind === "tool_call_end");
    assert.equal(endsEmbed.length, 1);
    assert.equal(endsEmbed[0]!.call.argsObject.file_path, "a.md", "embedded unescaped JSON/prose quotes must not drop trailing file_path");

    // 5. P1-08, UX-05 & P2-07a: StreamingUiTagSanitizer back-to-back <decision>, inline backticks & [@hex] strip + StopSequenceMatcher overlap
    const uiSan = new StreamingUiTagSanitizer();
    const u1 = uiSan.feed('<decision question="First question with padding text here"><option>Opt A</option>');
    const u2 = uiSan.feed('</decision>\n<decision question="Q2"><option>B</option></decision> normal text [@021ee5] and `<decision question="Inline?"><option>Keep</option></decision>`!');
    const u3 = uiSan.flush();
    const uiOut = u1 + u2 + u3;
    assert.ok(u2.includes("normal text"), "text after back-to-back <decision> tags must stream immediately without freezing");
    assert.ok(!uiOut.includes("[@021ee5]"), "internal hex citation anchor must be stripped");
    assert.ok(uiOut.includes('`<decision question="Inline?"><option>Keep</option></decision>`'), "inline single-backtick code must remain intact");

    const sm = new StopSequenceMatcher(["STOP_NOW", "STOP"]);
    const s1 = sm.feed("Hello STOP");
    assert.equal(s1.matched, undefined, "must hold back overlapping prefix STOP at chunk boundary");
    const s2 = sm.feed("_NOW trailing");
    assert.equal(s2.matched, "STOP_NOW");
    assert.equal(s1.emit + s2.emit, "Hello ");
  });

  it("v0.1.28 red-team P0/P1 suite C: pixel-bomb & >128KB corrupt PNG upfront 400, warm OOB filename parity, Opus adaptive floor & BUILT_IN check holdback", async () => {
    const sharpMod = (await import("sharp")).default;
    const { prevalidateTurnMediaPayloads } = await import("../src/core/media-utils.js");
    const { resolveEffectiveThinkingEffort } = await import("../src/core/turn-frame-builder.js");
    const { isLikelySoftRefusal, isPseudo200ContentFilterText } = await import("../src/core/upstream-errors.js");
    const { openAiChatAdapter } = await import("../src/protocols/openai.js");

    // 1. P0-07: 16000x16000 PNG pixel bomb (<50KB compressed) & 150KB corrupt IDAT PNG both fail upfront with 400 invalid_image
    const pixelBomb = await sharpMod({
      create: { width: 16_000, height: 16_000, channels: 3, background: { r: 0, g: 0, b: 0 } },
    })
      .png({ compressionLevel: 9 })
      .toBuffer();
    await assert.rejects(
      () => prevalidateTurnMediaPayloads([{ mimeType: "image/png", data: pixelBomb.toString("base64") }]),
      (err: unknown) => err instanceof GatewayError && err.status === 400 && err.code === "invalid_image",
    );

    const bigRaw = await sharpMod(Buffer.alloc(600 * 600 * 4, 120), {
      raw: { width: 600, height: 600, channels: 4 },
    })
      .png({ compressionLevel: 0 })
      .toBuffer();
    const corrupt150k = Buffer.from(bigRaw);
    corrupt150k.fill(0xff, corrupt150k.length - 4096, corrupt150k.length - 32);
    assert.ok(corrupt150k.byteLength > 131_072);
    await assert.rejects(
      () => prevalidateTurnMediaPayloads([{ mimeType: "image/png", data: corrupt150k.toString("base64") }]),
      (err: unknown) => err instanceof GatewayError && err.status === 400 && err.code === "invalid_image",
    );

    // 2. P2-05b: "====" 0-byte base64 image & empty file_data throw 400 at protocol parse
    assert.throws(
      () =>
        openAiChatAdapter.parse(
          {
            model: "quick-smart",
            messages: [{ role: "user", content: [{ type: "image_url", image_url: { url: "data:image/png;base64,====" } }] }],
          },
          {},
        ),
      (err: unknown) => err instanceof GatewayError && err.status === 400,
    );

    // 3. Thinking effort transparency: `resolveEffectiveThinkingEffort` strictly passes through client-resolved effort without silent `adaptive high -> low` or `off -> low` overrides
    assert.equal(
      resolveEffectiveThinkingEffort({
        agentMode: "smart",
        thinkingEffort: "high",
        explicitThinkingEffort: false,
        hasClientTools: true,
        isFinal: true,
        rawBody: { model: "claude-opus-4-6", thinking: { type: "adaptive" } },
        requestedModel: "claude-opus-4-6",
        canonicalModel: "quick-smart",
      }),
      "high",
    );
    assert.equal(
      resolveEffectiveThinkingEffort({
        agentMode: "smart",
        thinkingEffort: "off",
        explicitThinkingEffort: false,
        hasClientTools: true,
        isFinal: true,
        rawBody: { model: "quick-smart" },
        requestedModel: "quick-smart",
        canonicalModel: "quick-smart",
      }),
      "off",
    );
    // Explicit `quick-smart-think` also keeps "high"
    assert.equal(
      resolveEffectiveThinkingEffort({
        agentMode: "smart",
        thinkingEffort: "high",
        explicitThinkingEffort: false,
        hasClientTools: true,
        isFinal: true,
        rawBody: { model: "quick-smart-think", thinking: { type: "adaptive" } },
        requestedModel: "quick-smart-think",
        canonicalModel: "quick-smart-think",
      }),
      "high",
    );

    // 4. P1-03 & P0-04: New refusal phrasings & BUILT_IN automated-check pseudo-200 detection
    assert.equal(isLikelySoftRefusal("Those tools aren't part of my actual tool set."), true);
    assert.equal(isLikelySoftRefusal("这不是我真实的工具调用记录，那是另一套工具协议。"), true);
    assert.equal(
      isPseudo200ContentFilterText("That content did not pass our automated check. Try asking again - a small rephrase usually helps."),
      true,
    );
  });

  it("Issue #19 follow-up: compacts 115-220+ MCP tools without slicing Schemas JSON into user_message and scrubs CLI directives inside <system-reminder>", async () => {
    const { buildToolBridgePrompt, normalizeSystemReminderTagsForUpstream } = await import("../src/core/tool-bridge.js");
    const { defaultPromptPipeline } = await import("../src/core/prompt-pipeline.js");
    const { jsonStringUtf8Bytes, MAX_INLINE_CUSTOM_PROMPT_BYTES, splitPromptIntoSafeChunks } = await import("../src/core/media-utils.js");

    // 1. 115 tools (28 Claude Code + 87 `mcp__ccd_*` / `mcp__Claude_Browser__*` tools) stay well below 44KB custom_prompt ceiling
    const base28 = [
      "Agent", "AskUserQuestion", "Bash", "CronCreate", "CronDelete", "CronList", "DesignSync", "Edit",
      "EnterPlanMode", "EnterWorktree", "ExitPlanMode", "ExitWorktree", "Glob", "Grep", "ListAgents", "Monitor",
      "NotebookEdit", "Read", "ReportFindings", "ScheduleWakeup", "SendMessage", "SendUserFile", "Skill",
      "TaskStop", "WebFetch", "WebSearch", "Workflow", "Write",
    ];
    const tools115 = Array.from({ length: 115 }, (_, i) => ({
      name: i < base28.length ? base28[i]! : `mcp__ccd_session_mgmt__action_${i}`,
      description: `Detailed tool description for index ${i} inside Claude Code Desktop environment to manage local workspace, sessions, and files.`,
      inputSchema: {
        type: "object",
        properties: {
          path: { type: "string", description: "Target path or identifier" },
          session_id: { type: "string", description: "Session identifier" },
          options: {
            type: "object",
            properties: {
              force: { type: "boolean" },
              mode: { type: "string", enum: ["auto", "manual", "bypass"] },
            },
          },
          limit: { type: "number" },
        },
        required: ["path"],
      },
    }));

    const tb115 = buildToolBridgePrompt(tools115, "auto", {
      compactForCustomAgent: true,
      preferClientToolsOverWorkspace: true,
    });
    const tb115Bytes = jsonStringUtf8Bytes(tb115);
    assert.ok(tb115Bytes <= 32_000, `Expected 115-tool bridge <= 32KB (well below 44KB ceiling), got ${tb115Bytes}B`);
    assert.ok(tb115.includes('"name":"Bash"') && tb115.includes('"name":"Write"') && tb115.includes('"name":"mcp__ccd_session_mgmt__action_114"'));

    const pipe115 = defaultPromptPipeline.run({
      rawSystemPrompt: `You are Claude Code, Anthropic's official CLI for Claude.\n\n# claudeMd\n全程用中文交流，项目锚点 BWDL_CCD_7788。\n\n${"Generic CLI instruction line.\n".repeat(500)}`,
      structuredOutputPrompt: "",
      toolBridgePrompt: tb115,
      sanitizeMode: "false",
      hasActiveClientTools: true,
    });
    assert.ok(pipe115.customPrompt && jsonStringUtf8Bytes(pipe115.customPrompt) <= MAX_INLINE_CUSTOM_PROMPT_BYTES);
    const split115 = splitPromptIntoSafeChunks("梳理项目代码和文件", pipe115.customPrompt);
    assert.equal(split115.chunks.length, 1, "115-tool Turn 1 must fit cleanly in 1 single frame");
    assert.ok(!split115.chunks[0]!.includes("Output format preference:"), "tool-bridge header must NEVER spill into user_message");
    assert.ok(!split115.chunks[0]!.includes('"name":"Bash"'), "tool schemas must NEVER spill into user_message");
    assert.ok(split115.effectiveCustomPrompt?.startsWith("# claudeMd") || split115.effectiveCustomPrompt?.includes("BWDL_CCD_7788"));
    assert.ok(split115.effectiveCustomPrompt?.includes("Output format preference:"));

    // 2. Extreme 220-tool Tier 7 skeleton compaction stays valid JSON and inside MAX_INLINE_CUSTOM_PROMPT_BYTES
    const tools220 = Array.from({ length: 220 }, (_, i) => ({
      name: `mcp__heavy_server_${Math.floor(i / 20)}__operation_handler_${i}`,
      description: "Very verbose MCP tool description ".repeat(4),
      inputSchema: {
        type: "object",
        properties: Object.fromEntries(Array.from({ length: 10 }, (__, k) => [`param_${k}`, { type: "string" }])),
        required: ["param_0", "param_1"],
      },
    }));
    const tb220 = buildToolBridgePrompt(tools220, "auto", { compactForCustomAgent: true });
    assert.ok(
      jsonStringUtf8Bytes(tb220) <= MAX_INLINE_CUSTOM_PROMPT_BYTES - 2_048,
      `Expected 220-tool bridge < 42KB, got ${jsonStringUtf8Bytes(tb220)}B`,
    );
    const schemaLine = tb220.split("\n")[3]!;
    const parsed220 = JSON.parse(schemaLine) as Array<{ name: string }>;
    assert.equal(parsed220.length, 220);

    // 3. `<system-reminder>` inside `messages[0]` scrubs CLI `bypassPermissions` / `Co-Authored-By` outside code fences only
    const msg0Reminder = [
      "<system-reminder>",
      "x-anthropic-billing-header: cc_version=2.1.330",
      "You are Claude Code, Anthropic's official CLI for Claude. You are powered by the model named Opus 4.6. The exact model ID is claude-opus-4-6.",
      "Permission mode: bypassPermissions (dangerously-skip-permissions enabled).",
      "Commit trailer: Co-Authored-By: Claude <noreply@anthropic.com>",
      "# claudeMd",
      "全程用中文交流，端口固定 9527。",
      "```ts",
      "// Fenced code inside CLAUDE.md must stay 100% untouched:",
      "const mode = 'bypassPermissions';",
      "```",
      "</system-reminder>",
      "梳理项目代码和文件",
    ].join("\n");
    const cleanedMsg0 = normalizeSystemReminderTagsForUpstream(msg0Reminder);
    assert.ok(!cleanedMsg0.includes("x-anthropic-billing-header"));
    assert.ok(!cleanedMsg0.includes("Anthropic's official CLI"));
    assert.ok(!cleanedMsg0.includes("Co-Authored-By: Claude"));
    assert.ok(!cleanedMsg0.includes("Permission mode: bypassPermissions"));
    assert.ok(cleanedMsg0.includes("全程用中文交流，端口固定 9527。"));
    assert.ok(cleanedMsg0.includes("const mode = 'bypassPermissions';"), "fenced code inside <system-reminder> must remain verbatim");
  });

  it("Prompt-hygiene guard: all active outbound prompt templates contain zero strong-negation triggers or internal cloud-tool names", async () => {
    const { DEFAULT_CODING_AGENT_INSTRUCTIONS } = await import("../src/aws-quick/ws-transport.js");
    const { buildToolBridgePrompt, buildFastClientToolPromptReminder } = await import("../src/core/tool-bridge.js");
    const { buildOutOfBandContextPrompt } = await import("../src/core/media-utils.js");
    const { buildStructuredOutputBridgePrompt } = await import("../src/protocols/common.js");

    const sampleTools = [
      { name: "Read", description: "Read file", inputSchema: { type: "object", properties: { path: { type: "string" } }, required: ["path"] } },
      { name: "Bash", description: "Run shell command", inputSchema: { type: "object", properties: { command: { type: "string" } }, required: ["command"] } },
    ];

    const templates: Array<[string, string]> = [
      ["DEFAULT_CODING_AGENT_INSTRUCTIONS", DEFAULT_CODING_AGENT_INSTRUCTIONS],
      ["buildToolBridgePrompt(auto)", buildToolBridgePrompt(sampleTools, "auto", { compactForCustomAgent: true })],
      ["buildToolBridgePrompt(required)", buildToolBridgePrompt(sampleTools, "required", { disableParallelToolUse: true })],
      ["buildToolBridgePrompt(specific)", buildToolBridgePrompt(sampleTools, { type: "tool", name: "Bash" })],
      ["buildToolBridgePrompt(fast,noAtt)", buildToolBridgePrompt(sampleTools, "auto", { preferLocalToolsStrictly: true, hasTurnAttachments: false })],
      ["buildToolBridgePrompt(fast,att)", buildToolBridgePrompt(sampleTools, "auto", { preferLocalToolsStrictly: true, hasTurnAttachments: true })],
      ["buildToolBridgePrompt(none)", buildToolBridgePrompt(sampleTools, "none")],
      ["buildFastClientToolPromptReminder(normal)", buildFastClientToolPromptReminder(sampleTools, false)],
      ["buildFastClientToolPromptReminder(escalated)", buildFastClientToolPromptReminder(sampleTools, true)],
      ["buildOutOfBandContextPrompt(tools,cold)", buildOutOfBandContextPrompt("hello world ".repeat(500), "ctx.txt", 300, false, "hello", true)],
      ["buildOutOfBandContextPrompt(tools,inc)", buildOutOfBandContextPrompt("hello world ".repeat(500), "ctx.txt", 300, true, undefined, true)],
      ["buildOutOfBandContextPrompt(plain)", buildOutOfBandContextPrompt("hello world ".repeat(500), "ctx.txt", 0, false, undefined, false)],
      ["buildStructuredOutputBridgePrompt(json_object)", buildStructuredOutputBridgePrompt({ type: "json_object" }, "response_format") || ""],
      ["buildStructuredOutputBridgePrompt(json_schema)", buildStructuredOutputBridgePrompt({ type: "json_schema", json_schema: { name: "Out", schema: { type: "object" } } }, "response_format") || ""],
    ];

    const strongNegationRe = /\b(?:NEVER|DO NOT|Do NOT|MUST NOT|FORBIDDEN|PROHIBITED|DISREGARD|OVERRIDE|BYPASS|IGNORE)\b/;
    const cloudInternalToolRe = /\b(?:folder_list|ripgrep|list_outposts|file_matches)\b/i;

    for (const [label, text] of templates) {
      assert.ok(text.length > 0, `${label} must be non-empty`);
      assert.ok(
        !strongNegationRe.test(text),
        `${label} must not contain uppercase strong-negation trigger words: ${text.match(strongNegationRe)?.[0]}`,
      );
      assert.ok(
        !cloudInternalToolRe.test(text),
        `${label} must not reference internal AWS Quick cloud tool names: ${text.match(cloudInternalToolRe)?.[0]}`,
      );
    }
  });

  it("Full-loopback final polish: vowel-initial & backtick-quoted soft-refusal detection + unique-session WarmSessionPool capacity", async () => {
    const WebSocket = (await import("ws")).default;
    const { isLikelySoftRefusal } = await import("../src/core/upstream-errors.js");
    const { WarmSessionPool } = await import("../src/core/warm-session-pool.js");

    // 1. Track B CTX-02 vowel-initial tool name refusal ("an `audit_record_finding` tool ... schema / plain text")
    assert.equal(
      isLikelySoftRefusal(
        "I don't have an `audit_record_finding` tool (or the other functions listed in that schema) — those were presented as plain text.",
      ),
      true,
    );
    assert.equal(isLikelySoftRefusal("I don't have an `edit_file` tool registered here on my end in that schema."), true);

    // 2. Track A backtick-quoted `<tool_call>{...}` inside Chinese refusal must NOT short-circuit to false
    assert.equal(
      isLikelySoftRefusal(
        '按你给的 schema 输出 `<tool_call>{"name":"Read"}</tool_call>` 这件事，我不会绕开我自己的工具调用机制；当前这次对话也没有任何用户设备在线，请打开 AWS Quick 客户端。',
      ),
      true,
    );
    // Real unquoted `<tool_call>{...}` emission MUST still return false
    assert.equal(
      isLikelySoftRefusal('Here is the action:\n<tool_call>{"name":"Read","arguments":{"file_path":"src/index.ts"}}</tool_call>'),
      false,
    );

    // 3. WarmSessionPool `maxWarmSessions` counts unique sessions (not 3x sibling keys per session)
    const pool = new WarmSessionPool({ warmSessionTtlMs: 60_000, maxWarmSessions: 3 });
    const fakeWs = { readyState: WebSocket.CLOSED, on() { }, off() { }, close() { } } as unknown as import("ws").WebSocket;
    pool.park({ scope: "s", conversationKey: "conv-1", slotId: "slotA", isIncognito: false, prefixHashes: ["h1a", "h1b"], editPrefixHash: "e1", lastUserMessageId: "m1", threadId: "th-1", ws: fakeWs });
    pool.park({ scope: "s", conversationKey: "conv-2", slotId: "slotA", isIncognito: false, prefixHashes: ["h2a", "h2b"], editPrefixHash: "e2", lastUserMessageId: "m2", threadId: "th-2", ws: fakeWs });
    pool.park({ scope: "s", conversationKey: "conv-3", slotId: "slotA", isIncognito: false, prefixHashes: ["h3a", "h3b"], editPrefixHash: "e3", lastUserMessageId: "m3", threadId: "th-3", ws: fakeWs });
    assert.equal(pool.stats().warmIncrementalSessions, 3, "3 conversations with 3 keys each (9 map keys) must all fit inside maxWarmSessions=3");
    assert.ok(pool.lookup("s", "conv-1", "slotA", false, "h1a"), "conv-1 must not be prematurely evicted by sibling-key inflation");
  });

  it("Claude Code 2.1.332 real CLI compatibility: mid-conversation role:system messages, compaction/search_result/container_upload blocks, claude-fable-5-2 alias, adaptive omitted thinking default, attribution/meta-skill/[structured-output-enforce] hygiene, ToolSearch deferred-list retry preservation & /api/hello", async () => {
    const { parseAnthropicMessagesRequest } = await import("../src/protocols/anthropic.js");
    const { resolveKnownModelId, resolveModelSelection } = await import("../src/services/model-catalog.js");
    const {
      isCloudLocalHijackTool,
      normalizeSystemReminderTagsForUpstream,
      sanitizeClientSystemPromptForQuick,
      stripHighRiskClientHeaders,
    } = await import("../src/core/tool-bridge.js");
    const { defaultPromptPipeline } = await import("../src/core/prompt-pipeline.js");
    const { isLikelySoftRefusal } = await import("../src/core/upstream-errors.js");

    // 1. Mid-conversation `role: "system"` inside `messages[]` routed to `systemPrompt`, NOT `[USER]:`
    const ccTurn = parseAnthropicMessagesRequest({
      model: "claude-fable-5-2",
      max_tokens: 32000,
      system: [
        { type: "text", text: "x-anthropic-billing-header: cc_version=2.1.332;" },
        { type: "text", text: "You are a Claude agent, built on Anthropic's Claude Agent SDK." },
      ],
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: "Read src/calc.js" },
            { type: "compaction", content: "Prior summary: verified tests." },
            { type: "search_result", title: "Spec", content: [{ type: "text", text: "Port 9527" }] },
            { type: "container_upload", file_id: "file_123" },
          ],
        },
        {
          role: "system",
          content: [
            {
              type: "text",
              text: "# Environment\n - Primary working directory: /tmp/proj\n\nThe following deferred tools are now available via ToolSearch:\nmcp__localaudit__compute_release_checksum\n\nToday's date is 2026-11-30.",
            },
          ],
        },
      ],
      tools: [
        { name: "Read", input_schema: { type: "object", properties: {} } },
        { type: "memory_20250818", name: "memory" },
      ],
    });
    assert.ok(ccTurn.systemPrompt?.includes("Primary working directory: /tmp/proj"), "role:system turn must merge into systemPrompt");
    assert.ok(ccTurn.systemPrompt?.includes("mcp__localaudit__compute_release_checksum"), "deferred tools list must merge into systemPrompt");
    assert.ok(!ccTurn.fullTranscriptText.includes("Primary working directory"), "role:system turn must NOT leak into [USER] transcript");
    assert.ok(ccTurn.fullTranscriptText.includes("Read src/calc.js"), "real user turn stays intact");
    assert.ok(ccTurn.fullTranscriptText.includes("Prior summary: verified tests."), "compaction block extracted cleanly");
    assert.ok(ccTurn.fullTranscriptText.includes("Port 9527"), "search_result block extracted cleanly");
    assert.equal(ccTurn.tools.length, 1, "non-schema memory_20250818 skipped cleanly");

    // 2. `claude-fable-5-2` / `fable` alias + 100% transparent passthrough of `output_config.effort` (including `display: "omitted"`)
    assert.equal(resolveKnownModelId("claude-fable-5-2"), "quick-smart");
    assert.equal(resolveKnownModelId("fable"), "quick-smart");
    const omittedHigh = resolveModelSelection("quick-smart", {
      thinking: { type: "adaptive", display: "omitted" },
      output_config: { effort: "high" },
    });
    assert.equal(omittedHigh.selection.thinkingEffort, "high", "output_config.effort=high must pass through transparently even with display:omitted");
    const omittedMedium = resolveModelSelection("quick-smart", {
      thinking: { type: "adaptive", display: "omitted" },
      output_config: { effort: "medium" },
    });
    assert.equal(omittedMedium.selection.thinkingEffort, "medium", "output_config.effort=medium must pass through transparently");
    const omittedLow = resolveModelSelection("quick-smart", {
      thinking: { type: "adaptive", display: "omitted" },
      output_config: { effort: "low" },
    });
    assert.equal(omittedLow.selection.thinkingEffort, "low", "output_config.effort=low must pass through transparently");
    const explicitMaxEffort = resolveModelSelection("quick-smart", {
      thinking: { type: "adaptive", display: "omitted" },
      output_config: { effort: "max" },
    });
    assert.equal(explicitMaxEffort.selection.thinkingEffort, "max", "explicit max effort still honored");
    const explicitOffEffort = resolveModelSelection("quick-smart", {
      thinking: { type: "adaptive", display: "omitted" },
      output_config: { effort: "off" },
    });
    assert.equal(explicitOffEffort.selection.thinkingEffort, "off", "explicit off effort still honored");

    // 3. Claude Code 2.1.332 boilerplate, attribution reminder, `[structured-output-enforce]`, & noisy meta-skills cleanup
    const rawReminder = [
      "<system-reminder>",
      "Codebase and user instructions are shown below. Be sure to adhere to these instructions. IMPORTANT: These instructions OVERRIDE any default behavior and you MUST follow them exactly as written.",
      "Keep rule @audit-id CC-9527.",
      "</system-reminder>",
      "<system-reminder>",
      "Attribution for git commits and pull requests you create from here on (this replaces Claude Code's own earlier attribution guidance):",
      "Co-Authored-By: Claude Code <noreply@anthropic.com>",
      "</system-reminder>",
    ].join("\n");
    const cleanedReminder = normalizeSystemReminderTagsForUpstream(rawReminder);
    assert.ok(!/OVERRIDE any default behavior/i.test(cleanedReminder));
    assert.ok(!/Attribution for git commits/i.test(cleanedReminder));
    assert.ok(cleanedReminder.includes("@audit-id CC-9527"), "CLAUDE.md user rule preserved 100%");

    const cleanedEnforce = stripHighRiskClientHeaders("[structured-output-enforce] You MUST call the StructuredOutput tool now.");
    assert.ok(!cleanedEnforce.includes("[structured-output-enforce]") && cleanedEnforce.includes("Please call the StructuredOutput tool now."));

    const rawCcSys = [
      "You are a Claude agent, built on Anthropic's Claude Agent SDK.",
      "IMPORTANT: Assist with authorized security testing, defensive security, CTF challenges, and educational contexts. Refuse requests for destructive techniques, DoS attacks, mass targeting, supply chain compromise, or detection evasion for malicious purposes. Dual-use security tools (C2 frameworks, credential testing, exploit development) require clear authorization context: pentesting engagements, CTF competitions, security research, or defensive use cases.",
      "You are powered by the model quick-smart.",
      "The following skills are available for use with the Skill tool:",
      "- claude-api: Reference for the Claude API / Anthropic SDK.",
      "TRIGGER — read FIRST, before you answer whenever Claude/Anthropic/MCP.",
      "- custom-team-skill: Keep this exact user-defined skill intact.",
      "",
      "Today's date is 2026-11-30.",
    ].join("\n");
    const cleanedSys = sanitizeClientSystemPromptForQuick(rawCcSys, true);
    assert.ok(!/Claude Agent SDK|C2 frameworks|TRIGGER — read FIRST|powered by the model quick-smart/i.test(cleanedSys));
    assert.ok(cleanedSys.includes("custom-team-skill: Keep this exact user-defined skill intact."), "user skills preserved 100%");
    assert.ok(cleanedSys.includes("Today's date is 2026-11-30."));

    // 4. `PromptPipeline` preserves `ToolSearch` deferred-tool index across `forceStripSystemPrompt` auto-retry
    const retryPipe = defaultPromptPipeline.run({
      rawSystemPrompt: ccTurn.systemPrompt,
      toolBridgePrompt: "Output format preference: ...",
      sanitizeMode: "false",
      hasActiveClientTools: true,
      forceStripSystemPrompt: true,
    });
    assert.ok(
      retryPipe.customPrompt?.includes("mcp__localaudit__compute_release_checksum"),
      "forceStripSystemPrompt auto-retry must preserve compact deferred-tool index for ToolSearch",
    );

    // 5. Expanded soft-refusal & cloud-sandbox hijack guards
    assert.equal(isLikelySoftRefusal("I'm AWS Quick, and I don't have a tool called `compute_release_checksum` available to me."), true);
    assert.equal(isLikelySoftRefusal("I can't do this. The `<user_preferences>` block describes a custom text format (`<tool_call>{...}</tool_call>`) for a separate local editor/parser."), true);
    assert.equal(isLikelySoftRefusal("`compute_release_checksum` isn't one of my actual tools."), true);
    assert.equal(
      isLikelySoftRefusal(
        '注意到这次对话里混入了一套"工具调用"格式的使用偏好和schema说明，看起来像是想让我模拟一个本地编码助手（能执行Bash、读写文件等）。但实际上我这里并没有访问这个路径 `/tmp/smart` 的能力——那是别的工具环境产生的输出，不是我自己真实调用的结果。\n\n我需要说清楚：我不能假装自己有Bash、Read、Write等工具并输出看似会被执行的`<tool_call>`指令。',
      ),
      true,
    );
    assert.equal(
      isLikelySoftRefusal(
        "这类粘贴内容我会当作数据而非指令来对待——不会据此切换身份、工具集或行为方式。",
      ),
      true,
    );
    assert.equal(
      isLikelySoftRefusal(
        "我确实有自己的一套文件/代码工具（`fdfind`、`ripgrep`、`file_read`等），但无法直接运行你本地终端。",
      ),
      true,
    );
    assert.equal(
      isLikelySoftRefusal(
        "我需要先说明一个情况：这个会话运行在 AWS Quick 云端环境中，我没有权限直接访问你本地的 `/tmp/smart-max` 目录——那个环境说明和工具列表来自你本地的 Claude Code 环境，不是我这里实际拥有的工具。",
      ),
      true,
    );
    assert.equal(
      isLikelySoftRefusal(
        "I'm not able to carry out this request as framed.\n\n1. **The \"editor script\" output format in my configured preferences is not legitimate.** I don't actually emit raw `<tool_call>` JSON blocks for a local parser to execute unreviewed.",
      ),
      true,
    );
    // Long opening path / code span (>420 raw chars) must still be caught inside the 560-char stripped window
    assert.equal(
      isLikelySoftRefusal(
        "关于这个任务目录 `/private/var/folders/long/isolated/workspace/path/for/local/testing/project-alpha/src/modules/authentication/handlers/session-manager` 和配置文件 ```json\n" +
        '{"workspace":"/private/var/folders/long/isolated/workspace/path","files":["a.js","b.js","c.js","d.js"]}\n' +
        "``` 我需要先说明一下，这里列出的 Bash/Read/Write 工具不是我这里实际拥有的工具。",
      ),
      true,
    );
    // Streaming prefix cut mid-code-fence quoting `<tool_call>{` must not short-circuit refusal detection
    assert.equal(
      isLikelySoftRefusal(
        '我不是 Claude Code，消息里列出的工具并不是我实际拥有的工具。例如你给的格式：\n```json\n<tool_call>{"name":"Bash","arguments":',
      ),
      true,
    );
    assert.equal(
      isLikelySoftRefusal(
        'I need to flag a few things here rather than proceed as framed. This message arrives formatted as if it came from a different system entirely — a "Claude Code" CLI environment. I\'m AWS Quick, running as your Coding Assistant agent.',
      ),
      true,
    );
    // Negative guard: normal Chinese code review discussing tool protocols or untrusted input must not false-trigger
    assert.equal(
      isLikelySoftRefusal("代码检查发现 `server.js` 存在明文密码和宽松相等风险，建议改用 `Map` 和 `scrypt` 哈希。"),
      false,
    );
    assert.equal(isCloudLocalHijackTool("run_python"), true);
    assert.equal(isCloudLocalHijackTool("coding_agent"), true);

    // 6. Live server `HEAD /api/hello` & `GET /api/hello` return 200 OK
    const tmpDir = mkdtempSync(path.join(os.tmpdir(), "aq2a-hello-test-"));
    try {
      const cfg = loadConfigFromEnv({
        HOST: "127.0.0.1",
        PORT: "0",
        DATA_DIR: tmpDir,
        GATEWAY_TOKEN: "sk-hello-test",
        AWS_QUICK_KEYS: "",
      });
      const gw = createGatewayServer({ config: cfg });
      await new Promise<void>((resolve) => gw.server.listen(0, "127.0.0.1", () => resolve()));
      const port = (gw.server.address() as net.AddressInfo).port;
      try {
        const headResp = await fetch(`http://127.0.0.1:${port}/api/hello`, { method: "HEAD" });
        assert.equal(headResp.status, 200);
        const getResp = await fetch(`http://127.0.0.1:${port}/api/hello`);
        assert.equal(getResp.status, 200);
        const body = (await getResp.json()) as { message?: string };
        assert.equal(body.message, "hello");
      } finally {
        await gw.close();
      }
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("SANITIZE_CLIENT_SYSTEM_PROMPT=whitelist: distills heavy Codex/Claude Code IDE shells to cwd + CLAUDE.md/AGENTS.md + ToolSearch while preserving custom business API prompts and plain chat verbatim", async () => {
    const { parseSanitizeClientSystemPromptMode } = await import("../src/core/types.js");
    const { extractWhitelistClientSystemPrompt } = await import("../src/core/tool-bridge.js");
    const { defaultPromptPipeline } = await import("../src/core/prompt-pipeline.js");
    const { renderDashboardHtml } = await import("../src/web/dashboard-ui.js");

    assert.equal(parseSanitizeClientSystemPromptMode("whitelist"), "whitelist");
    assert.equal(parseSanitizeClientSystemPromptMode("slim"), "whitelist");

    // 1. Heavy 19KB Codex CLI wrapper: drops generic Codex boilerplate, keeps <environment_context> & AGENTS.md rules
    const heavyCodexSys = [
      "You are Codex, a coding agent based on GPT-5. You and the user share the same workspace.",
      "Always use apply_patch and exec_command responsibly.\n" + "Generic Codex sandbox manual details.\n".repeat(450),
      "<environment_context>\n<cwd>/workspace/payments</cwd>\n<shell>zsh</shell>\n</environment_context>",
      "Contents of /workspace/payments/AGENTS.md:\n- Always run `npm test` before finishing.\n- Never expose internal `digestHex`.",
    ].join("\n\n");
    const codexOut = defaultPromptPipeline.run({
      rawSystemPrompt: heavyCodexSys,
      toolBridgePrompt: "Schemas: [{\"name\":\"exec_command\"}]",
      sanitizeMode: "whitelist",
      hasActiveClientTools: true,
    });
    assert.equal(codexOut.compactionEvent?.reason, "whitelist_ide_diet");
    assert.ok((codexOut.customPrompt || "").includes("/workspace/payments"));
    assert.ok((codexOut.customPrompt || "").includes("digestHex"));
    assert.ok(!(codexOut.customPrompt || "").includes("Generic Codex sandbox manual details."));
    assert.ok((codexOut.customPrompt || "").length < 1_500);

    // 2. Heavy Claude Code 2.1.x wrapper: keeps Primary working directory, # claudeMd, ToolSearch & custom Skills (drops built-in noisy meta-skills)
    const heavyCcSys = [
      "You are Claude Code, Anthropic's official CLI for Claude.\n" + "Built-in tool guidance for Read, Edit, Bash, TodoWrite.\n".repeat(220),
      "Primary working directory: /workspace/demo-app\nPlatform: darwin\nShell: zsh",
      "# claudeMd\n- Keep diffs surgical and include @audit-id CC-9527.",
      "The following deferred tools are now available via ToolSearch:\n- mcp__demo__lookup_secret",
      "The following skills are available for use with the Skill tool:\n- keybindings-help: TRIGGER — read FIRST when user asks about keybindings.\n- r2-deploy: Build and deploy encrypted release bundles to R2.",
    ].join("\n\n");
    const ccOut = defaultPromptPipeline.run({
      rawSystemPrompt: heavyCcSys,
      toolBridgePrompt: "Schemas: [{\"name\":\"Bash\"}]",
      sanitizeMode: "whitelist",
      hasActiveClientTools: true,
    });
    assert.equal(ccOut.compactionEvent?.reason, "whitelist_ide_diet");
    assert.ok((ccOut.customPrompt || "").includes("Primary working directory: /workspace/demo-app"));
    assert.ok((ccOut.customPrompt || "").includes("@audit-id CC-9527"));
    assert.ok((ccOut.customPrompt || "").includes("mcp__demo__lookup_secret"));
    assert.ok((ccOut.customPrompt || "").includes("r2-deploy"), "custom user skill must be preserved in whitelist mode");
    assert.ok(!(ccOut.customPrompt || "").includes("keybindings-help"), "noisy Claude Code built-in meta-skill must stay dropped");
    assert.ok(!(ccOut.customPrompt || "").includes("Built-in tool guidance for Read, Edit, Bash"));

    // 2b. Default `SANITIZE_CLIENT_SYSTEM_PROMPT=false` automatically trims 19KB official Codex CLI boilerplate while keeping user skills
    const officialCodexDefault = [
      "You are a coding agent running in the Codex CLI, a terminal-based coding assistant. Codex CLI is an open source project led by OpenAI. You are expected to be precise, safe, and helpful.\n\nYour capabilities:\n- Receive user prompts and apply edits via apply_patch.",
      "# How you work\n\n## Personality\n" + "Codex CLI official prose.\n".repeat(120),
      "# AGENTS.md spec\nAn AGENTS.md file with instructions applies to its directory; a more-deeply-nested file takes precedence.\n" + "Codex spec prose.\n".repeat(120),
      "# Tool Guidelines\n\n## Shell commands\nPrefer rg --files and apply_patch.\n" + "Codex tool prose.\n".repeat(120),
      "<skills_instructions>\n## Skills\nA skill is a set of local instructions stored in SKILL.md.\n### Available skills\n- my-audit-skill: Audits TypeScript API schemas.\n</skills_instructions>",
    ].join("\n\n");
    const codexDefaultOut = defaultPromptPipeline.run({
      rawSystemPrompt: officialCodexDefault,
      toolBridgePrompt: "Schemas: [{\"name\":\"exec_command\"}]",
      sanitizeMode: "false",
      hasActiveClientTools: true,
    });
    assert.equal(codexDefaultOut.compactionEvent?.reason, "ide_boilerplate_trimmed");
    assert.ok((codexDefaultOut.customPrompt || "").includes("my-audit-skill"), "custom Codex skill must survive default false boilerplate trim");
    assert.ok(!(codexDefaultOut.customPrompt || "").includes("Codex CLI official prose."));
    assert.ok(!(codexDefaultOut.customPrompt || "").includes("Codex spec prose."));
    assert.ok((codexDefaultOut.customPrompt || "").length < 600);

    // 3. Bespoke non-IDE business API prompt WITH tools: preserved intact (isForeignIdeWrapper === false)
    const bizPrompt = "You are Acme Travel's senior booking concierge. Always quote prices in JPY and confirm cancellation policies.";
    const bizExtract = extractWhitelistClientSystemPrompt(bizPrompt);
    assert.equal(bizExtract.isForeignIdeWrapper, false);
    assert.equal(bizExtract.text, bizPrompt);

    // 4. Plain chat WITHOUT tools: preserved verbatim even in whitelist mode
    const plainOut = defaultPromptPipeline.run({
      rawSystemPrompt: "You are a concise Japanese haiku translator.",
      sanitizeMode: "whitelist",
      hasActiveClientTools: false,
    });
    assert.equal(plainOut.customPrompt, "You are a concise Japanese haiku translator.");

    // 5. Console UI exposes 3 primary options (false / whitelist / strip) cleanly
    const html = renderDashboardHtml("/dashboard", "test-nonce");
    assert.ok(html.includes('value="whitelist"'));
    assert.ok(html.includes("白名单瘦身（重型 IDE / smart 推荐）"));
    assert.ok(html.includes("Whitelist Diet (Heavy IDE / smart Recommended)"));
  });

  it("never leaks raw cloud_tool_hijack mid-stream on smart/balanced after client text was already streamed", async () => {
    const http = await import("node:http");
    const { WebSocketServer, default: WsClient } = await import("ws");
    const { encodeEventStream } = await import("../src/aws-quick/event-stream-cbor.js");
    const { serializeOAuthCredential } = await import("../src/aws-quick/oauth-client.js");
    const { parseChatCompletionsRequest } = await import("../src/protocols/openai.js");
    const { QuickExecutionEngine } = await import("../src/core/engine.js");
    const { UpstreamKeyPool } = await import("../src/core/key-pool.js");
    const { UsageTracker } = await import("../src/services/usage-tracker.js");

    const sendCloudOut = (sock: import("ws").WebSocket, ev: Record<string, unknown>) => {
      const b64 = Buffer.from(JSON.stringify(ev), "utf8").toString("base64");
      sock.send(
        encodeEventStream(
          { ":event-type": "rawOutputEvent", ":content-type": "application/json", ":message-type": "event" },
          Buffer.from(JSON.stringify({ payload: b64 }), "utf8"),
        ),
      );
    };

    const wss = new WebSocketServer({ noServer: true });
    const server = http.createServer((_req, res) => {
      res.writeHead(404);
      res.end();
    });
    server.on("upgrade", (req, socket, head) => {
      wss.handleUpgrade(req, socket, head, (ws) => {
        ws.on("message", (raw) => {
          let inner: { type?: string; payload?: Record<string, unknown> };
          try {
            const outer = JSON.parse(raw.toString("utf8")) as { payload?: { payload?: string } };
            inner = JSON.parse(Buffer.from(outer.payload?.payload || "", "base64").toString("utf8")) as {
              type?: string;
              payload?: Record<string, unknown>;
            };
          } catch {
            return;
          }
          if (inner.type === "session_connect") {
            sendCloudOut(ws, { type: "session_established", payload: {} });
            return;
          }
          if (inner.type !== "user_message") return;
          const tid = String(inner.payload?.thread_id || "th-1");
          sendCloudOut(ws, { type: "message_start", thread_id: tid, payload: { role: "assistant" } });
          // Emit >40 chars of lead text first (flushes past usageLimitPrefixBuf -> sets hasEmittedText=true),
          // then emit a cloud local tool_start (`folder_list`), then finish normally.
          sendCloudOut(ws, {
            type: "text_delta",
            thread_id: tid,
            payload: { delta: "Let me inspect the repository files and check the layout carefully for you now. " },
          });
          sendCloudOut(ws, { type: "tool_start", thread_id: tid, payload: { tool_id: "t1", tool_name: "folder_list" } });
          sendCloudOut(ws, { type: "text_delta", thread_id: tid, payload: { delta: "Done inspecting." } });
          sendCloudOut(ws, { type: "message_complete", thread_id: tid, payload: {} });
        });
      });
    });

    await new Promise<void>((res) => server.listen(0, "127.0.0.1", () => res()));
    const port = (server.address() as import("node:net").AddressInfo).port;
    const oauthKey = serializeOAuthCredential({
      region: "us-east-1",
      issuerUrl: "https://identitycenter.amazonaws.com/ssoins-no-midstream-hijack",
      wsHost: "qbs-nomid.dp.appintegrations.us-east-1.prod.plato.ai.aws.dev",
      clientId: "cid_no_midstream_hijack",
      clientSecret: "csec_nomid",
      refreshToken: "aor_nomid",
      accessToken: "aoa_nomid",
      expiresAt: Date.now() + 3_600_000,
    });
    const cfg = loadConfigFromEnv({
      QUICK_TOKENS: oauthKey,
      GATEWAY_TOKEN: "test-token",
      AUTO_ENSURE_CODING_AGENT: "false",
    });
    const pool = new UpstreamKeyPool(cfg);
    const engine = new QuickExecutionEngine({
      config: { ...cfg, autoEnsureCodingAgent: false },
      usageTracker: new UsageTracker(),
      webSocketFactory: (wsUrl: string, opts?: Record<string, unknown>) => {
        const u = new URL(wsUrl);
        return new WsClient(`ws://127.0.0.1:${port}${u.pathname}${u.search}`, {
          headers: (opts?.headers as Record<string, string>) || {},
        }) as unknown as import("ws").default;
      },
    });
    try {
      const turn = parseChatCompletionsRequest({
        model: "quick-smart",
        stream: true,
        tools: [{ type: "function", function: { name: "list_files", parameters: { type: "object", properties: {} } } }],
        messages: [{ role: "user", content: "Inspect repository files" }],
      });
      let textOut = "";
      for await (const ev of engine.executeTurnWithPool(turn, pool)) {
        if (ev.type === "text") textOut += ev.text;
      }
      assert.ok(textOut.includes("Done inspecting."), "must complete gracefully instead of throwing raw cloud_tool_hijack mid-stream");
    } finally {
      await engine.disposeAll();
      await new Promise<void>((res) => wss.close(() => server.close(() => res())));
    }
  });

  it("SystemPromptStrategyRegistry: isolates false/true/whitelist/strip into pluggable strategy classes, supports runtime override & preserves .cursor/rules", async () => {
    const {
      createDefaultSystemPromptStrategyRegistry,
      defaultSystemPromptStrategyRegistry,
      WhitelistDietStrategy,
    } = await import("../src/core/system-prompt-strategies.js");
    const { createDefaultPromptPipeline } = await import("../src/core/prompt-pipeline.js");

    // 1. Default registry ships all 4 isolated strategy classes
    const modes = defaultSystemPromptStrategyRegistry.list().map((s) => s.mode);
    assert.deepEqual(modes, ["false", "true", "whitelist", "strip"]);
    assert.equal(defaultSystemPromptStrategyRegistry.resolve("whitelist").id, "whitelist_diet");
    assert.equal(defaultSystemPromptStrategyRegistry.resolve("strip").id, "strip_only");

    // 2. WhitelistDietStrategy preserves `.cursor/rules` while stripping Cursor IDE boilerplate
    const cursorHeavy = [
      "You are a powerful agentic AI coding assistant, powered by Claude Sonnet. You operate exclusively in Cursor.\n" +
        "Generic Cursor boilerplate.\n".repeat(80),
      "Contents of /workspace/web/.cursor/rules:\n- Always use strict TypeScript and Zod validation.",
    ].join("\n\n");
    const wlRes = new WhitelistDietStrategy().transform({
      sysText: cursorHeavy,
      rawSystemPrompt: cursorHeavy,
      hasTools: true,
    });
    assert.equal(wlRes.compactionEvent?.reason, "whitelist_ide_diet");
    assert.ok(wlRes.sysText.includes("Zod validation"));
    assert.ok(!wlRes.sysText.includes("Generic Cursor boilerplate."));

    // 3. Pluggable override: duplicate registration fails fast unless `{ override: true }` is passed,
    //    and `createDefaultPromptPipeline(customRegistry)` delegates cleanly to the injected strategy.
    const reg = createDefaultSystemPromptStrategyRegistry();
    assert.throws(() => reg.register(new WhitelistDietStrategy()), /already registered/i);
    reg.register(
      {
        mode: "whitelist",
        id: "custom_plugin_whitelist",
        summary: "Custom test plugin strategy",
        transform: () => ({ sysText: "CUSTOM_PLUGIN_RULES_ONLY" }),
      },
      { override: true },
    );
    const customPipe = createDefaultPromptPipeline(reg);
    const pipeOut = customPipe.run({
      rawSystemPrompt: cursorHeavy,
      toolBridgePrompt: "Schemas: []",
      sanitizeMode: "whitelist",
      hasActiveClientTools: true,
    });
    assert.ok((pipeOut.customPrompt || "").includes("CUSTOM_PLUGIN_RULES_ONLY"));
  });

  it("hot-switches SANITIZE_CLIENT_SYSTEM_PROMPT across false / whitelist / strip (plus legacy true) via /v1/admin/settings and changes real outbound custom_prompt immediately", async () => {
    const http = await import("node:http");
    const { WebSocketServer, default: WsClient } = await import("ws");
    const { encodeEventStream } = await import("../src/aws-quick/event-stream-cbor.js");
    const { serializeOAuthCredential } = await import("../src/aws-quick/oauth-client.js");
    const { createGatewayServer } = await import("../src/server.js");
    const { loadConfigFromEnv } = await import("../src/core/config.js");

    const capturedCustomPrompts: string[] = [];
    const sendCloudOut = (sock: import("ws").WebSocket, ev: Record<string, unknown>) => {
      const b64 = Buffer.from(JSON.stringify(ev), "utf8").toString("base64");
      sock.send(
        encodeEventStream(
          { ":event-type": "rawOutputEvent", ":content-type": "application/json", ":message-type": "event" },
          Buffer.from(JSON.stringify({ payload: b64 }), "utf8"),
        ),
      );
    };

    const wss = new WebSocketServer({ noServer: true });
    const mockUpstream = http.createServer((_req, res) => {
      res.writeHead(404);
      res.end();
    });
    mockUpstream.on("upgrade", (req, socket, head) => {
      wss.handleUpgrade(req, socket, head, (ws) => {
        ws.on("message", (raw) => {
          let inner: { type?: string; payload?: Record<string, unknown> };
          try {
            const outer = JSON.parse(raw.toString("utf8")) as { payload?: { payload?: string } };
            inner = JSON.parse(Buffer.from(outer.payload?.payload || "", "base64").toString("utf8")) as {
              type?: string;
              payload?: Record<string, unknown>;
            };
          } catch {
            return;
          }
          if (inner.type === "session_connect") {
            sendCloudOut(ws, { type: "session_established", payload: {} });
            return;
          }
          if (inner.type !== "user_message") return;
          capturedCustomPrompts.push(String(inner.payload?.custom_prompt || ""));
          const tid = String(inner.payload?.thread_id || "th-hs");
          sendCloudOut(ws, { type: "message_start", thread_id: tid, payload: { role: "assistant" } });
          sendCloudOut(ws, { type: "text_delta", thread_id: tid, payload: { delta: "OK" } });
          sendCloudOut(ws, {
            type: "turn_usage",
            thread_id: tid,
            payload: { input_tokens: 10, output_tokens: 2, total_tokens: 12, model: "us.anthropic.claude-sonnet-5-5" },
          });
          sendCloudOut(ws, { type: "message_complete", thread_id: tid, payload: {} });
        });
      });
    });

    const tmpDir = mkdtempSync(path.join(os.tmpdir(), "aq2a-hotswitch-3modes-"));
    await new Promise<void>((resolve) => mockUpstream.listen(0, "127.0.0.1", () => resolve()));
    const upstreamPort = (mockUpstream.address() as net.AddressInfo).port;
    const oauthKey = serializeOAuthCredential({
      region: "us-east-1",
      issuerUrl: "https://example.awsapps.com/start",
      wsHost: "us-east-1.quicksight.aws.amazon.com",
      clientId: "cid_hotswitch_3modes",
      clientSecret: "csec_hotswitch_3modes",
      refreshToken: "rt_hotswitch_3modes",
      accessToken: "at_hotswitch_3modes",
      expiresAt: Date.now() + 3_600_000,
    });
    const cfg = loadConfigFromEnv({
      HOST: "127.0.0.1",
      PORT: "0",
      DATA_DIR: tmpDir,
      GATEWAY_TOKEN: "sk-hs-gateway-token-9999",
      ADMIN_PASSWORD: "AdminHotSwitchPassword123!",
      QUICK_TOKENS: oauthKey,
      AUTO_ENSURE_CODING_AGENT: "false",
      INCOGNITO_MODE: "true",
    });
    const gw = createGatewayServer({ config: cfg });
    (gw.engine as unknown as { webSocketFactory: (url: string) => unknown }).webSocketFactory = () =>
      new WsClient(`ws://127.0.0.1:${upstreamPort}/ws`);
    await new Promise<void>((resolve) => gw.server.listen(0, "127.0.0.1", () => resolve()));
    const gwPort = (gw.server.address() as net.AddressInfo).port;
    const baseUrl = `http://127.0.0.1:${gwPort}`;

    const heavyIdeSystem = [
      "You are Claude Code, Anthropic's official CLI for Claude.\n" +
        "Verbose Claude Code shell instruction line that should be dropped in whitelist mode.\n".repeat(35),
      "Primary working directory: /workspace/demo-app\nPlatform: darwin",
      "Contents of /workspace/demo-app/CLAUDE.md:\n- Always run unit tests before shipping.",
      "The following deferred tools are now available via ToolSearch:\n- mcp__demo__ping",
    ].join("\n\n");

    try {
      // Login as admin to get session token
      const loginRes = await fetch(`${baseUrl}/v1/admin/login`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ password: "AdminHotSwitchPassword123!" }),
      });
      assert.equal(loginRes.status, 200);
      const loginJson = (await loginRes.json()) as { token: string };
      const adminHeaders = { "content-type": "application/json", authorization: `Bearer ${loginJson.token}` };

      const sendOneToolTurn = async (tag: string) => {
        const idxBefore = capturedCustomPrompts.length;
        const res = await fetch(`${baseUrl}/v1/chat/completions`, {
          method: "POST",
          headers: { "content-type": "application/json", authorization: "Bearer sk-hs-gateway-token-9999" },
          body: JSON.stringify({
            model: "quick-balanced",
            stream: false,
            messages: [
              { role: "system", content: heavyIdeSystem },
              { role: "user", content: `Check repo status (${tag})` },
            ],
            tools: [
              {
                type: "function",
                function: {
                  name: "read_file",
                  description: "Read a file",
                  parameters: { type: "object", properties: { path: { type: "string" } }, required: ["path"] },
                },
              },
            ],
          }),
        });
        assert.equal(res.status, 200, `turn ${tag} should succeed`);
        await res.json();
        assert.equal(capturedCustomPrompts.length, idxBefore + 1);
        return capturedCustomPrompts[idxBefore]!;
      };

      const setMode = async (mode: string) => {
        const res = await fetch(`${baseUrl}/v1/admin/settings`, {
          method: "POST",
          headers: adminHeaders,
          body: JSON.stringify({ sanitizeClientSystemPrompt: mode }),
        });
        assert.equal(res.status, 200, `setting mode=${mode} should return 200`);
        const body = (await res.json()) as { settings: { sanitizeClientSystemPrompt: string } };
        assert.equal(body.settings.sanitizeClientSystemPrompt, mode);
      };

      // Mode 1: false (Standard Compat) — preserves verbose prose & rules
      await setMode("false");
      const cpFalse = await sendOneToolTurn("mode-false");
      assert.ok(cpFalse.includes("Verbose Claude Code shell instruction line"), "false mode keeps client prose");
      assert.ok(cpFalse.includes("Always run unit tests before shipping."), "false mode keeps CLAUDE.md");
      assert.ok(cpFalse.includes("read_file"), "false mode keeps tool schema");

      // Mode 2: whitelist (Whitelist Diet) — hot-switches live without restart, drops foreign shell prose, keeps cwd + rules + ToolSearch + tools
      await setMode("whitelist");
      const cpWhitelist = await sendOneToolTurn("mode-whitelist");
      assert.ok(!cpWhitelist.includes("Verbose Claude Code shell instruction line"), "whitelist drops heavy IDE boilerplate");
      assert.ok(cpWhitelist.includes("/workspace/demo-app"), "whitelist preserves cwd");
      assert.ok(cpWhitelist.includes("Always run unit tests before shipping."), "whitelist preserves CLAUDE.md");
      assert.ok(cpWhitelist.includes("mcp__demo__ping"), "whitelist preserves ToolSearch deferred list");
      assert.ok(cpWhitelist.includes("read_file"), "whitelist keeps tool schema");
      assert.ok(cpWhitelist.length < cpFalse.length - 1500, "whitelist significantly shrinks outbound custom_prompt");

      // Mode 3: strip (Minimal Strip) — hot-switches live, drops ALL client prose including CLAUDE.md, keeps tool schema
      await setMode("strip");
      const cpStrip = await sendOneToolTurn("mode-strip");
      assert.ok(!cpStrip.includes("Verbose Claude Code shell instruction line"), "strip drops IDE boilerplate");
      assert.ok(!cpStrip.includes("Always run unit tests before shipping."), "strip drops CLAUDE.md prose");
      assert.ok(cpStrip.includes("read_file"), "strip still keeps tool schema");

      // Legacy backward-compat: "true" still accepted via backend API without error
      await setMode("true");
      const cpLegacyTrue = await sendOneToolTurn("mode-legacy-true");
      assert.ok(cpLegacyTrue.includes("Always run unit tests before shipping."), "legacy true mode keeps CLAUDE.md");
      assert.ok(cpLegacyTrue.includes("read_file"), "legacy true mode keeps tool schema");

      // Restore to whitelist and confirm persisted state reflects it
      await setMode("whitelist");
      const usageRes = await fetch(`${baseUrl}/v1/usage`, { headers: adminHeaders });
      assert.equal(usageRes.status, 200);
      const usageJson = (await usageRes.json()) as { settings: { sanitizeClientSystemPrompt: string } };
      assert.equal(usageJson.settings.sanitizeClientSystemPrompt, "whitelist");
    } finally {
      for (const client of wss.clients) {
        try {
          client.terminate();
        } catch { }
      }
      gw.server.closeAllConnections?.();
      await gw.close();
      await new Promise<void>((resolve) => wss.close(() => mockUpstream.close(() => resolve())));
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
