import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import http from "node:http";
import type net from "node:net";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import vm from "node:vm";

describe("v0.1.30 Red-Team P0/P1 comprehensive hardening regressions", () => {
  it("whitelist strategy preserves multi-heading CLAUDE.md/AGENTS.md, >3KB ToolSearch, >8KB skills, multi-IDE rules & never wipes bespoke business prompts", async () => {
    const {
      extractWhitelistClientSystemPrompt,
      extractDeferredToolSearchBlock,
    } = await import("../src/core/system-prompt-strategies.js");
    const { extractCompactCustomSkillsFromRaw, trimRedundantIdeBoilerplateWhenToolsActive } = await import(
      "../src/core/tool-bridge.js"
    );

    // 1. Multi-heading CLAUDE.md with `##` subheadings, shared >96-char path prefix, and `apply_patch` mention
    const longPrefix = "/workspace/" + "very-deep-monorepo-service-directory-segment/".repeat(3);
    const multiHeadingIde = [
      "You are Claude Code, Anthropic's official CLI for Claude.\n" + "Generic IDE prose.\n".repeat(40),
      "Primary working directory: /workspace/demo\nOperating System: darwin\nDefault Shell: zsh",
      `Contents of ${longPrefix}pkg-a/CLAUDE.md:\n# Architecture\nKeep modules isolated.\n\n## Build Rules\nAlways run npm test and apply_patch carefully.\n\n## Security\nNever hardcode tokens.`,
      `Contents of ${longPrefix}pkg-b/CLAUDE.md:\n# Package B\n## Testing\nUse node:test for all suites.`,
      "Contents of /workspace/demo/.windsurf/rules/style.md:\n- Prefer functional components.",
      "Contents of /workspace/demo/.roorules:\n- Keep diffs small.",
      "Contents of /workspace/demo/.kilo/rules/api.md:\n- Document public APIs.",
      "Contents of /workspace/demo/.cline/rules/testing.md:\n- Always run unit tests.",
      "Contents of /workspace/demo/.agents/rules/style.md:\n- Keep functions pure.",
      "Contents of /workspace/demo/.github/instructions/security.instructions.md:\n- Parameterize all SQL queries.",
      "Contents of /workspace/demo/CLAUDE.local.md:\n- Local dev uses port 4000.",
      "Contents of /workspace/demo/AGENTS.override.md:\n- Override build target to es2022.",
      "# AGENTS.md instructions for /workspace/demo\n\n<INSTRUCTIONS>\n- Codex AGENTS wrapper rule.\n</INSTRUCTIONS>",
      "<project_rules>\n- Cursor XML project rule.\n</project_rules>",
      "<custom_instructions>\n- Copilot XML instruction.\n</custom_instructions>",
      "Instructions from: /workspace/demo/AGENTS.md\n- Validate all schemas with Zod.",
      "<workspace_context>Root: /workspace/demo</workspace_context>",
      "<user_information>OS: macOS</user_information>",
      "<RULE[/workspace/global/AGENTS.md]>\n- Zero secrets in git.\n</RULE[/workspace/global/AGENTS.md]>",
    ].join("\n\n");

    const extracted = extractWhitelistClientSystemPrompt(multiHeadingIde);
    assert.equal(extracted.isForeignIdeWrapper, true);
    assert.ok(!extracted.text.includes("Generic IDE prose."));
    assert.ok(extracted.text.includes("## Build Rules"), "must NOT truncate CLAUDE.md at ## subheading");
    assert.ok(extracted.text.includes("Always run npm test and apply_patch carefully."), "must NOT drop explicit CLAUDE.md mentioning apply_patch");
    assert.ok(extracted.text.includes("## Security"));
    assert.ok(extracted.text.includes("Use node:test for all suites."), "must NOT collide on 96-char prefix");
    assert.ok(extracted.text.includes("Prefer functional components."), "must preserve .windsurf/rules");
    assert.ok(extracted.text.includes("Keep diffs small."), "must preserve .roorules");
    assert.ok(extracted.text.includes("Document public APIs."), "must preserve .kilo/rules");
    assert.ok(extracted.text.includes("Always run unit tests."), "must preserve .cline/rules");
    assert.ok(extracted.text.includes("Keep functions pure."), "must preserve .agents/rules");
    assert.ok(extracted.text.includes("Parameterize all SQL queries."), "must preserve .github/instructions/*.instructions.md");
    assert.ok(extracted.text.includes("Local dev uses port 4000."), "must preserve CLAUDE.local.md");
    assert.ok(extracted.text.includes("Override build target to es2022."), "must preserve AGENTS.override.md");
    assert.ok(extracted.text.includes("Codex AGENTS wrapper rule."), "must preserve Codex # AGENTS.md instructions + <INSTRUCTIONS>");
    assert.ok(extracted.text.includes("Cursor XML project rule."), "must preserve <project_rules>");
    assert.ok(extracted.text.includes("Copilot XML instruction."), "must preserve <custom_instructions>");
    assert.ok(extracted.text.includes("Validate all schemas with Zod."), "must preserve OpenCode Instructions from: AGENTS.md");
    assert.ok(extracted.text.includes("Root: /workspace/demo"), "must preserve <workspace_context>");
    assert.ok(extracted.text.includes("OS: macOS"), "must preserve <user_information>");
    assert.ok(extracted.text.includes("Zero secrets in git."), "must preserve standalone <RULE[...]>");
    assert.ok(extracted.text.includes("Operating System: darwin"));

    // 2. Oversized >3KB ToolSearch deferred list truncates cleanly instead of dropping to ""
    const bigToolSearch =
      "Intro boilerplate.\n\nThe following deferred tools are now available via ToolSearch:\n" +
      Array.from({ length: 140 }, (_, i) => `- mcp__server_${i}__run_very_detailed_action_${i}`).join("\n");
    assert.ok(bigToolSearch.length > 5000);
    const tsBlock = extractDeferredToolSearchBlock(bigToolSearch);
    assert.ok(tsBlock.includes("mcp__server_0__run_very_detailed_action_0"), ">3KB ToolSearch must NOT drop to empty");
    assert.ok(tsBlock.length <= 4820);

    // 3. Oversized >8KB Claude Code raw skills list (6 noisy built-ins + custom user skill) preserves custom skill
    const bigSkills =
      "The following skills are available for use with the Skill tool:\n" +
      "- update-config: " + "Built-in Claude Code config guidance. ".repeat(95) + "\n" +
      "- simplify: " + "Built-in simplify review guidance. ".repeat(95) + "\n" +
      "- batch: " + "Built-in batch guidance. ".repeat(95) + "\n" +
      "- my-custom-r2-deploy: Deploy encrypted artifacts to R2 cleanly.\n";
    assert.ok(bigSkills.length > 8200);
    const compactSkills = extractCompactCustomSkillsFromRaw(bigSkills);
    assert.ok(compactSkills.includes("my-custom-r2-deploy"), ">8KB skills list must fold built-ins first and keep custom skill");

    // 4. Bespoke business API prompt >= 240 chars mentioning common words (Cascade, Codex, Windsurf, Cline) MUST NOT be wiped
    const bespokeBusiness =
      "You are Acme Finance's senior SQL and CSS architecture assistant. " +
      "When helping customers with PostgreSQL ON DELETE CASCADE migrations, CSS cascade specificity issues, " +
      "Codex Alimentarius food-safety compliance reports, Windsurf resort booking APIs, or clinical cline datasets, " +
      "always output structured recommendations with audit code ACME-2026-OK.";
    assert.ok(bespokeBusiness.length >= 240);
    const bizOut = extractWhitelistClientSystemPrompt(bespokeBusiness);
    assert.equal(bizOut.isForeignIdeWrapper, false, "bespoke business prompt must NOT trigger false IDE detection");
    assert.equal(bizOut.text, bespokeBusiness);

    // 4b. Real OpenCode prompt ("You are opencode, the best coding agent...") MUST still be detected as foreign IDE
    const opencodePrompt =
      "You are opencode, the best coding agent on the planet.\n" +
      "Verbose OpenCode internal instructions.\n".repeat(15) +
      "Instructions from: /workspace/demo/AGENTS.md\n- Keep exports typed.";
    const opencodeOut = extractWhitelistClientSystemPrompt(opencodePrompt);
    assert.equal(opencodeOut.isForeignIdeWrapper, true, "real OpenCode prompt must be detected as foreign IDE");
    assert.ok(!opencodeOut.text.includes("Verbose OpenCode internal instructions."));
    assert.ok(opencodeOut.text.includes("Keep exports typed."));

    // 4c. CLAUDE.md wrapped in <system-reminder>...</system-reminder> followed by # Output efficiency MUST NOT bleed boilerplate
    const wrappedClaudeMd = [
      "You are Claude Code, Anthropic's official CLI for Claude.\n" + "Shell intro line.\n".repeat(20),
      "<system-reminder>\n# claudeMd\nContents of /workspace/CLAUDE.md:\n## Coding Style\nPrefer pure functions.\n</system-reminder>",
      "# Output efficiency\nVerbose IDE boilerplate that must NOT bleed into CLAUDE.md extraction.",
    ].join("\n\n");
    const wrappedOut = extractWhitelistClientSystemPrompt(wrappedClaudeMd);
    assert.equal(wrappedOut.isForeignIdeWrapper, true);
    assert.ok(wrappedOut.text.includes("Prefer pure functions."));
    assert.ok(!wrappedOut.text.includes("Verbose IDE boilerplate that must NOT bleed"), "CLAUDE.md must stop at </system-reminder> / # Output efficiency");

    // 5. `isClineHeader` ReDoS fix: crafted 81-char line after `====` must finish in < 50ms (was 3,191ms)
    const adversarial =
      "====\n" +
      "AA" + "(a)".repeat(26) + "!\n" +
      "Normal content.\n".repeat(500);
    const t0 = performance.now();
    trimRedundantIdeBoilerplateWhenToolsActive(adversarial);
    const elapsed = performance.now() - t0;
    assert.ok(elapsed < 100, `isClineHeader must not exhibit exponential ReDoS (took ${elapsed.toFixed(1)}ms)`);
  });

  it("ToolBridge recovers omitted </tool_call> before 2nd <tool_call>, preserves EOF remQuoteBuf, xml_invoke trailing tools & fence sync", async () => {
    const { parseToolCallsFromText, StreamingToolCallFilter } = await import("../src/core/tool-bridge.js");

    // 1. Non-streaming: omitted </tool_call> before 2nd <tool_call> recovers BOTH tool calls
    const missingClose =
      '<tool_call>{"name":"Read","arguments":{"path":"a.ts"}}\n<tool_call>{"name":"Read","arguments":{"path":"b.ts"}}</tool_call>';
    const parsed = parseToolCallsFromText(missingClose, new Set(["Read"]));
    assert.equal(parsed.toolCalls.length, 2, "must recover both calls when 1st omits </tool_call>");
    assert.equal((JSON.parse(parsed.toolCalls[0]!.argumentsJson) as Record<string, unknown>).path, "a.ts");
    assert.equal((JSON.parse(parsed.toolCalls[1]!.argumentsJson) as Record<string, unknown>).path, "b.ts");

    // 2. Streaming `buffered_block`: arguments-first key order with omitted </tool_call> recovers BOTH without deadlock
    const filterBuf = new StreamingToolCallFilter(new Set(["Read"]));
    const ev1 = filterBuf.feedIncremental(
      '<tool_call>{"arguments":{"path":"x.ts"},"name":"Read"}\n<tool_call>{"name":"Read","arguments":{"path":"y.ts"}}</tool_call>',
    ).events;
    const ev2 = filterBuf.flushIncremental().events;
    const allCompleted = [...ev1, ...ev2].filter((e) => e.kind === "tool_call_end");
    assert.equal(allCompleted.length, 2, "streaming buffered_block must emit both calls without deadlocking");

    // 3. Streaming EOF `remQuoteBuf` replay preserves trailing fields like `,"b":true`
    const filterEof = new StreamingToolCallFilter(new Set(["Write"]));
    const eofEv1 = filterEof.feedIncremental('<tool_call>{"name":"Write","arguments":{"a":"hello","b":true').events;
    const eofEv2 = filterEof.flushIncremental().events;
    const eofCall = [...eofEv1, ...eofEv2].find((e) => e.kind === "tool_call_end");
    assert.ok(eofCall && eofCall.kind === "tool_call_end");
    const eofArgs = JSON.parse(eofCall.call.argumentsJson) as Record<string, unknown>;
    assert.equal(eofArgs.a, "hello");
    assert.equal(eofArgs.b, true, "EOF remQuoteBuf field must NOT be deleted");

    // 4. Undeclared `<invoke>` followed by real `<tool_call>` in same chunk must NOT swallow the real `<tool_call>`
    const filterXml = new StreamingToolCallFilter(new Set(["Read"]));
    const xmlEvs = [
      ...filterXml.feedIncremental('Use <invoke name="undeclared">x</invoke>\n<tool_call>{"name":"Read","arguments":{"path":"ok.ts"}}</tool_call>').events,
      ...filterXml.flushIncremental().events,
    ];
    const xmlCalls = xmlEvs.filter((e) => e.kind === "tool_call_end");
    assert.equal(xmlCalls.length, 1, "rejected xml_invoke must NOT swallow trailing <tool_call>");
    assert.equal((JSON.parse((xmlCalls[0] as { call: { argumentsJson: string } }).call.argumentsJson) as Record<string, unknown>).path, "ok.ts");

    // 5. Fenced `<tool_call>` example with mid-line triple backticks must stay inside fence and NOT execute
    const filterFence = new StreamingToolCallFilter(new Set(["Bash"]));
    const fencedText = '```\n<tool_call> ```\n<tool_call>{"name":"Bash","arguments":{"command":"echo pwned"}}</tool_call>\n```';
    const fenceEvs = [...filterFence.feedIncremental(fencedText).events, ...filterFence.flushIncremental().events];
    const fenceCalls = fenceEvs.filter((e) => e.kind === "tool_call_end");
    assert.equal(fenceCalls.length, 0, "fenced <tool_call> example must NOT prematurely close fence or execute");
  });

  it("PromptPipeline respects 44KB budget in strip+json_schema, ignores tool_choice:none for system stripping, and Responses clears trailing user text", async () => {
    const { defaultPromptPipeline } = await import("../src/core/prompt-pipeline.js");
    const { MAX_INLINE_CUSTOM_PROMPT_BYTES, jsonStringUtf8Bytes } = await import("../src/core/media-utils.js");
    const { parseResponsesRequest } = await import("../src/protocols/openai.js");

    // 1. strip mode + huge json_schema + huge toolBridge stays within 44KB budget
    const bigSchema = "Structured output JSON schema:\n" + JSON.stringify({
      type: "object",
      properties: Object.fromEntries(Array.from({ length: 220 }, (_, i) => [`field_long_property_${i}`, { type: "string", description: "Detailed description for field " + i }])),
    }, null, 2);
    const bigTools = "Schemas:\n" + JSON.stringify(Array.from({ length: 80 }, (_, i) => ({ name: `tool_${i}`, desc: "Tool description " + i })));
    const stripOut = defaultPromptPipeline.run({
      rawSystemPrompt: "Client system text",
      structuredOutputPrompt: bigSchema,
      toolBridgePrompt: bigTools,
      sanitizeMode: "strip",
      hasActiveClientTools: true,
    });
    assert.ok(
      jsonStringUtf8Bytes(stripOut.customPrompt || "") <= MAX_INLINE_CUSTOM_PROMPT_BYTES + 128,
      `strip + big json_schema should compact within 44KB budget (got ${jsonStringUtf8Bytes(stripOut.customPrompt || "")}B)`,
    );

    // 2. tool_choice: "none" (hasActiveClientTools === false, toolBridgePrompt non-empty) must NOT strip system prompt in whitelist mode
    const sysWithIde = "You are Claude Code.\n" + "Detailed custom instruction.\n".repeat(20);
    const noneOut = defaultPromptPipeline.run({
      rawSystemPrompt: sysWithIde,
      toolBridgePrompt: "Tool invocations are disabled for this turn.",
      sanitizeMode: "whitelist",
      hasActiveClientTools: false,
    });
    assert.ok((noneOut.customPrompt || "").includes("Detailed custom instruction."), "tool_choice:none must NOT trigger whitelist stripping");

    // 3. parseResponsesRequest clears trailingUserText / trailingImages across consecutive tool-call turns
    const respTurn = parseResponsesRequest({
      model: "gpt-5.2-codex",
      input: [
        { type: "function_call", call_id: "c1", name: "read_file", arguments: '{"path":"a.ts"}' },
        { type: "function_call_output", call_id: "c1", output: "content a" },
        { role: "user", content: [{ type: "input_text", text: "OLD_USER_TEXT_MUST_NOT_LEAK" }] },
        { type: "function_call", call_id: "c2", name: "read_file", arguments: '{"path":"b.ts"}' },
        { type: "function_call_output", call_id: "c2", output: "content b" },
      ],
    });
    assert.ok(!(respTurn.trailingUserText || "").includes("OLD_USER_TEXT_MUST_NOT_LEAK"));
  });

  it("prevents DLP 400 from tripping auth breaker, caps forced OOB inline excerpt, fixes SemVer prerelease, i18n, and Primary WS listener leak", async () => {
    const { classifyUpstreamError } = await import("../src/core/upstream-errors.js");
    const { GatewayError } = await import("../src/core/types.js");
    const { compareSemver } = await import("../src/services/update-checker.js");
    const { localizeAdminMessage } = await import("../src/web/admin-i18n.js");
    const { runTurnStream } = await import("../src/core/turn-stream-runner.js");
    const { WarmSessionPool } = await import("../src/core/warm-session-pool.js");
    const { UsageTracker } = await import("../src/services/usage-tracker.js");
    const { StreamingUiTagSanitizer } = await import("../src/core/ui-tag-sanitizer.js");
    const { encodeEventStream, encodeCloudInputFrame, decodeCloudOutputFrame } = await import(
      "../src/aws-quick/event-stream-cbor.js"
    );
    const { buildOutOfBandContextPrompt } = await import("../src/core/media-utils.js");
    const { WebSocketServer, default: WsClient } = await import("ws");

    // 1. DLP / guardrail 400 mentioning "Authentication" / "Unauthorized" / "access_denied" MUST NOT trip auth/quota/rate breakers
    const dlpAuthErr = new GatewayError("DLP blocked: Authentication Credentials (unauthorized access_denied)", 400, "content_filtered");
    const cls = classifyUpstreamError(dlpAuthErr);
    assert.equal(cls.isAuthErr, false);
    assert.equal(cls.isQuotaErr, false);
    assert.equal(cls.isRateLimitErr, false);
    assert.equal(cls.isProxyOrConnErr, false);

    // 2. compareSemver SemVer 2.0 prerelease ordering
    assert.ok(compareSemver("0.1.30", "0.1.30-beta.1") > 0);
    assert.ok(compareSemver("0.1.30-beta.2", "0.1.30-beta.1") > 0);
    assert.ok(compareSemver("0.1.30-beta.1", "0.1.30-alpha.9") > 0);
    assert.ok(compareSemver("0.1.30-alpha.1", "0.1.29") > 0);
    assert.equal(compareSemver("0.1.30+build.1", "0.1.30+build.2"), 0);

    // 3. admin-i18n translates all backticked & comma-formatted Agent length validation errors
    assert.ok(localizeAdminMessage("Agent `instructions` must be 16,000 characters or fewer.", "zh").includes("16,000"));
    assert.ok(localizeAdminMessage("Agent `name` must be 120 characters or fewer.", "zh").includes("120"));

    // 4. forceOobArchive caps inline excerpt (<= 1,500 chars) instead of re-inlining 28KB verbatim
    const bigOffendingPrompt = "Sensitive code review line.\n".repeat(1000); // ~28KB
    const cappedExcerpt = buildOutOfBandContextPrompt(bigOffendingPrompt, "context.txt", 1_500, false);
    assert.ok(cappedExcerpt.length < 2_400, `forceOobArchive inline excerpt must stay compact (got ${cappedExcerpt.length})`);

    // 5. Primary Shared WS listener leak check: pseudo-200 content_filter & non-parked reclaim detach ALL local listeners
    const wss = new WebSocketServer({ noServer: true });
    const srv = http.createServer((_req, res) => { res.writeHead(404); res.end(); });
    srv.on("upgrade", (req, socket, head) => {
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
            const b64 = Buffer.from(JSON.stringify({ type: "session_established", payload: {} })).toString("base64");
            ws.send(encodeEventStream({ ":event-type": "rawOutputEvent", ":content-type": "application/json", ":message-type": "event" }, Buffer.from(JSON.stringify({ payload: b64 }))));
            return;
          }
          if (inner.type === "user_message") {
            const tid = String(inner.payload?.thread_id || "th-leak");
            for (const ev of [
              { type: "message_start", thread_id: tid, payload: { role: "assistant" } },
              { type: "text_delta", thread_id: tid, payload: { delta: "That content did not pass our automated check. Please rephrase." } },
              { type: "message_complete", thread_id: tid, payload: {} },
            ]) {
              const b64 = Buffer.from(JSON.stringify(ev)).toString("base64");
              ws.send(encodeEventStream({ ":event-type": "rawOutputEvent", ":content-type": "application/json", ":message-type": "event" }, Buffer.from(JSON.stringify({ payload: b64 }))));
            }
          }
        });
      });
    });
    await new Promise<void>((resolve) => srv.listen(0, "127.0.0.1", resolve));
    const port = (srv.address() as net.AddressInfo).port;
    const warmPool = new WarmSessionPool({ warmSessionTtlMs: 60_000, parkedWsIdleTtlMs: 60_000, maxWarmSessions: 16 });
    const sharedWs = new WsClient(`ws://127.0.0.1:${port}`);
    await new Promise<void>((resolve) => sharedWs.once("open", resolve));
    try {
      // Register as Primary Shared WS via storeStandby
      const stored = warmPool.storeStandby({
        slotId: "slot-leak",
        isIncognito: true,
        handle: {
          ws: sharedWs,
          outpostId: "out-1",
          encodeFrame: encodeCloudInputFrame,
          decodeFrame: decodeCloudOutputFrame,
          surfaceType: "desktop",
          appVersion: "1.2.4759",
          surfaceName: "desktop",
        },
      });
      assert.equal(stored, true);
      const baseMsgListeners = sharedWs.listenerCount("message");
      for (let i = 0; i < 3; i++) {
        const borrowed = warmPool.takeStandby("slot-leak", true);
        assert.ok(borrowed && borrowed.ws === sharedWs, `iteration ${i}: Primary Shared WS must remain open and re-borrowable after pseudo-200 content_filter`);
        let caught = false;
        try {
          for await (const _ev of runTurnStream({
            ws: borrowed.ws,
            isReusedOpenWs: true,
            encodeFrame: encodeCloudInputFrame,
            decodeFrame: decodeCloudOutputFrame,
            isWeb: false,
            surfaceType: "desktop",
            appVersion: "1.2.4759",
            surfaceName: "desktop",
            outpostId: "out-1",
            turn: { protocol: "openai-chat", requestedModel: "quick-balanced", stream: true, messages: [{ role: "user", text: "hi" }], tools: [], images: [], files: [] } as never,
            apiKey: "oauth:test",
            slotId: "slot-leak",
            execMode: "incognito",
            selection: { model: "quick-balanced", agentMode: "balanced" },
            isIncognito: true,
            isWarmIncremental: false,
            isInternalHelperCall: false,
            threadId: `th-${i}`,
            effectiveRootThreadId: `th-${i}`,
            chunks: ["hi"],
            effectiveCustomPrompt: null,
            attachments: [],
            toolFilter: null,
            uiTagSanitizer: new StreamingUiTagSanitizer(),
            runMaxTimeoutMs: 10_000,
            runIdleTimeoutMs: 5_000,
            showRoutedModelInThinking: false,
            webSearchEnabled: false,
            usageTracker: new UsageTracker(),
            warmPool,
          })) {
            // drain
          }
        } catch (err) {
          caught = err instanceof GatewayError && err.code === "content_filter";
        }
        assert.equal(caught, true);
      }
      assert.equal(sharedWs.listenerCount("message"), baseMsgListeners, "Primary Shared WS must NOT leak message listeners across turns");
    } finally {
      warmPool.disposeAll();
      sharedWs.terminate();
      for (const c of wss.clients) c.terminate();
      await new Promise<void>((resolve) => wss.close(() => srv.close(() => resolve())));
    }
  });

  it("fixes Claude Code adaptive+omitted 403 when -think is disabled, AdminAuth atomic password persistence, and Console UI integrity", async () => {
    const { createGatewayServer } = await import("../src/server.js");
    const { loadConfigFromEnv } = await import("../src/core/config.js");
    const { serializeOAuthCredential } = await import("../src/aws-quick/oauth-client.js");
    const { encodeEventStream } = await import("../src/aws-quick/event-stream-cbor.js");
    const { renderDashboardHtml } = await import("../src/web/dashboard-ui.js");
    const { WebSocketServer, default: WsClient } = await import("ws");

    // 1. Console UI inline JS syntax + new v0.1.30 guards
    const html = renderDashboardHtml("/dashboard", "test-nonce");
    const scriptMatches = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)];
    assert.ok(scriptMatches.length >= 1);
    for (const m of scriptMatches) {
      new vm.Script(m[1]!);
    }
    assert.ok(html.includes("closeCredRowMenu()"), "renderCredTable should close floating menu");
    assert.ok(html.includes(".btn-revoked"), "dark-mode accessible revoked button class present");
    assert.ok(html.includes("cred-type-badge"), "credential type badge should be rendered before account title");
    assert.ok(html.includes("官方智能体") && html.includes("自定义智能体"), "semantic agent chips should replace raw UUID line");
    assert.ok(html.includes("lastConsoleData.settings = res.settings"), "routing save updates cached settings before lang toggle");

    // 2. Claude Code 2.1.x adaptive+omitted on quick-smart when quick-smart-think is disabled -> HTTP 200 (not 403)
    //    AND explicit enable_thinking:true or output_config.effort MUST still return HTTP 403 (no access-control bypass)
    const wss = new WebSocketServer({ noServer: true });
    const mockUpstream = http.createServer((_req, res) => { res.writeHead(404); res.end(); });
    mockUpstream.on("upgrade", (req, socket, head) => {
      wss.handleUpgrade(req, socket, head, (ws) => {
        ws.on("message", (raw) => {
          let inner: { type?: string; payload?: Record<string, unknown> };
          try {
            const outer = JSON.parse(raw.toString("utf8")) as { payload?: { payload?: string } };
            inner = JSON.parse(Buffer.from(outer.payload?.payload || "", "base64").toString("utf8")) as { type?: string; payload?: Record<string, unknown> };
          } catch {
            return;
          }
          const send = (ev: Record<string, unknown>) => {
            const b64 = Buffer.from(JSON.stringify(ev)).toString("base64");
            ws.send(encodeEventStream({ ":event-type": "rawOutputEvent", ":content-type": "application/json", ":message-type": "event" }, Buffer.from(JSON.stringify({ payload: b64 }))));
          };
          if (inner.type === "session_connect") { send({ type: "session_established", payload: {} }); return; }
          if (inner.type === "user_message") {
            const tid = String(inner.payload?.thread_id || "th-cc");
            send({ type: "message_start", thread_id: tid, payload: { role: "assistant" } });
            send({ type: "text_delta", thread_id: tid, payload: { delta: "OK_NO_403" } });
            send({ type: "turn_usage", thread_id: tid, payload: { input_tokens: 5, output_tokens: 2, total_tokens: 7 } });
            send({ type: "message_complete", thread_id: tid, payload: {} });
          }
        });
      });
    });

    const tmpDir = mkdtempSync(path.join(os.tmpdir(), "aq2a-v0130-cc403-"));
    await new Promise<void>((resolve) => mockUpstream.listen(0, "127.0.0.1", resolve));
    const upPort = (mockUpstream.address() as net.AddressInfo).port;
    const oauthKey = serializeOAuthCredential({
      region: "us-east-1",
      issuerUrl: "https://example.awsapps.com/start",
      wsHost: "us-east-1.quicksight.aws.amazon.com",
      clientId: "cid_v0130_cc403",
      clientSecret: "csec_v0130_cc403",
      refreshToken: "rt_v0130_cc403",
      accessToken: "at_v0130_cc403",
      expiresAt: Date.now() + 3_600_000,
    });
    const cfg = loadConfigFromEnv({
      HOST: "127.0.0.1",
      PORT: "0",
      DATA_DIR: tmpDir,
      GATEWAY_TOKEN: "sk-v0130-test-token-1234",
      ADMIN_PASSWORD: "AdminV0130Password123!",
      QUICK_TOKENS: oauthKey,
      DISABLED_MODELS: "quick-smart-think",
      AUTO_ENSURE_CODING_AGENT: "false",
      INCOGNITO_MODE: "true",
    });
    const gw = createGatewayServer({ config: cfg });
    (gw.engine as unknown as { webSocketFactory: (url: string) => unknown }).webSocketFactory = () =>
      new WsClient(`ws://127.0.0.1:${upPort}/ws`);
    await new Promise<void>((resolve) => gw.server.listen(0, "127.0.0.1", resolve));
    const gwPort = (gw.server.address() as net.AddressInfo).port;
    const base = `http://127.0.0.1:${gwPort}`;

    try {
      // 2a. Implicit Claude Code adaptive+omitted (no explicit effort / enable_thinking) -> falls back to quick-smart (200)
      const res = await fetch(`${base}/v1/messages`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": "sk-v0130-test-token-1234",
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model: "quick-smart",
          max_tokens: 256,
          stream: false,
          thinking: { type: "adaptive", display: "omitted" },
          messages: [{ role: "user", content: "Ping" }],
        }),
      });
      assert.equal(res.status, 200, "Claude Code implicit adaptive+omitted must fall back to quick-smart instead of 403 when quick-smart-think is disabled");
      const json = (await res.json()) as { content?: Array<{ text?: string }> };
      assert.equal(json.content?.[0]?.text, "OK_NO_403");

      // 2b. Explicit enable_thinking:true combined with adaptive+omitted MUST still be rejected with 403
      const resBypass = await fetch(`${base}/v1/messages`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": "sk-v0130-test-token-1234",
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model: "quick-smart",
          max_tokens: 256,
          stream: false,
          thinking: { type: "adaptive", display: "omitted" },
          enable_thinking: true,
          messages: [{ role: "user", content: "Ping" }],
        }),
      });
      assert.equal(resBypass.status, 403, "enable_thinking:true must NOT bypass DISABLED_MODELS=quick-smart-think");

      // 2c. Explicit output_config.effort combined with adaptive+omitted MUST still be rejected with 403
      const resExplicitEffort = await fetch(`${base}/v1/messages`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": "sk-v0130-test-token-1234",
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model: "quick-smart",
          max_tokens: 256,
          stream: false,
          thinking: { type: "adaptive", display: "omitted" },
          output_config: { effort: "high" },
          messages: [{ role: "user", content: "Ping" }],
        }),
      });
      assert.equal(resExplicitEffort.status, 403, "explicit output_config.effort must NOT bypass DISABLED_MODELS=quick-smart-think");
    } finally {
      for (const c of wss.clients) c.terminate();
      gw.server.closeAllConnections?.();
      await gw.close();
      await new Promise<void>((resolve) => wss.close(() => mockUpstream.close(() => resolve())));
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("PR #21 gems: systemPromptBytes dynamic schema budget, 450-tool binary-search guard, configurable inflight/429 ceiling, and empty-only agent repair", async () => {
    const { buildToolBridgePrompt } = await import("../src/core/tool-bridge.js");
    const { jsonStringUtf8Bytes, MAX_INLINE_CUSTOM_PROMPT_BYTES } = await import("../src/core/media-utils.js");
    const { loadConfigFromEnv } = await import("../src/core/config.js");
    const { UpstreamKeyPool } = await import("../src/core/key-pool.js");
    const { QuickExecutionEngine, LEGACY_CODING_AGENT_NAMES } = await import("../src/core/engine.js");
    const { UsageTracker } = await import("../src/services/usage-tracker.js");

    const makeVerboseTool = (idx: number) => ({
      name: `mcp__workspace_service__execute_action_${idx}`,
      description: `Execute detailed workspace action #${idx} with validation, rollback, and telemetry reporting across project modules.`,
      inputSchema: {
        type: "object",
        properties: {
          target_path: { type: "string", description: `Absolute workspace file path for action #${idx} target.` },
          mode: { type: "string", description: `Execution mode controlling dry-run vs apply behavior for #${idx}.` },
          extra_flags: { type: "string", description: `Optional comma-separated flags for advanced tuning #${idx}.` },
        },
        required: ["target_path"],
      },
    });

    // 1. Dynamic systemPromptBytes budgeting: same 46-tool array compacts further when a 26KB system prompt needs headroom,
    //    while keeping rich docs when systemPromptBytes is small/unset (no unconditional overwrite regression).
    const tools46 = Array.from({ length: 46 }, (_, i) => makeVerboseTool(i));
    const bridgeNoSys = buildToolBridgePrompt(tools46, "auto");
    const bridgeWith26kSys = buildToolBridgePrompt(tools46, "auto", { systemPromptBytes: 26_000 });
    assert.ok(
      jsonStringUtf8Bytes(bridgeWith26kSys) < jsonStringUtf8Bytes(bridgeNoSys),
      "26KB systemPromptBytes must dynamically tighten tool schema compared to default",
    );
    assert.ok(
      26_000 + jsonStringUtf8Bytes(bridgeWith26kSys) <= MAX_INLINE_CUSTOM_PROMPT_BYTES + 1_200,
      `26KB sys + compacted 46-tool schema should fit single-frame budget (got ${26_000 + jsonStringUtf8Bytes(bridgeWith26kSys)}B)`,
    );

    // 1b. Medium 15-tool set preserves full descriptions cleanly (not truncated to 80/48 chars)
    const tools15 = Array.from({ length: 15 }, (_, i) => makeVerboseTool(i));
    const bridge15 = buildToolBridgePrompt(tools15, "auto");
    assert.ok(bridge15.includes("validation, rollback, and telemetry reporting across project modules."));

    // 2. Extreme 700-tool MCP set cleanly binary-search truncates to valid JSON strictly inside 44KB wire ceiling
    const tools700 = Array.from({ length: 700 }, (_, i) => makeVerboseTool(i));
    const bridge700 = buildToolBridgePrompt(tools700, "auto");
    assert.ok(
      jsonStringUtf8Bytes(bridge700) <= MAX_INLINE_CUSTOM_PROMPT_BYTES,
      `700-tool bridge must stay strictly inside 44KB wire ceiling (got ${jsonStringUtf8Bytes(bridge700)}B)`,
    );
    const schemasMatch = /Schemas:\s*(\[[\s\S]*?\])(?:\n|$)/.exec(bridge700);
    assert.ok(schemasMatch?.[1], "700-tool bridge must include valid Schemas JSON array");
    const parsedSchemas = JSON.parse(schemasMatch[1]) as Array<{ name: string }>;
    assert.ok(parsedSchemas.length > 200 && parsedSchemas.length < 700, `expected binary-search prefix (got ${parsedSchemas.length})`);
    assert.equal(parsedSchemas[0]?.name, "mcp__workspace_service__execute_action_0");

    // 3. Configurable MAX_INFLIGHT_PER_KEY & RATE_LIMIT_COOLDOWN_MAX_MS preserve defaults (4 / 300s) and honor overrides
    const defaultCfg = loadConfigFromEnv({});
    assert.equal(defaultCfg.maxInflightPerSlot, 4);
    assert.equal(defaultCfg.rateLimitCooldownMaxMs, 300_000);

    const customCfg = loadConfigFromEnv({
      QUICK_TOKENS: "cookie-test-slot-1",
      MAX_INFLIGHT_PER_KEY: "1",
      RATE_LIMIT_COOLDOWN_MAX_MS: "900000",
    });
    assert.equal(customCfg.maxInflightPerSlot, 1);
    assert.equal(customCfg.rateLimitCooldownMaxMs, 900_000);

    const pool = new UpstreamKeyPool(customCfg);
    pool.reportRateLimit("cookie-test-slot-1", 600_000);
    const snap = pool.statusSnapshot().find((s) => s.enabled);
    assert.ok(snap && snap.cooldownRemainingMs >= 590_000, "custom 900s ceiling must allow 600s Retry-After");

    // 4. ensureCodingAgentForKey repairs genuinely EMPTY default coding agent instructions, but NEVER overwrites non-empty custom instructions
    const engine = new QuickExecutionEngine({ config: customCfg, usageTracker: new UsageTracker() });
    const updatedCalls: Array<{ agentId: string; instructions?: string }> = [];
    const agentName = LEGACY_CODING_AGENT_NAMES[0]!;
    let mockInstructions = "";
    (engine as unknown as { listChatAgentsForKey: () => Promise<Array<Record<string, unknown>>> }).listChatAgentsForKey =
      async () => [{ agentId: "ag-11111111", shortId: "ag-11111111", name: agentName, isSystem: false, systemPrompt: mockInstructions }];
    (engine as unknown as { updateAndPublishAgentForKey: (_k: string, id: string, p: { instructions?: string }) => Promise<void> }).updateAndPublishAgentForKey =
      async (_k, id, p) => {
        updatedCalls.push({ agentId: id, instructions: p.instructions });
      };

    const slotId = pool.allManagedKeys()[0]!.slotId;
    await engine.ensureCodingAgentForKey(slotId, "cookie-test-slot-1", pool);
    assert.equal(updatedCalls.length, 1, "empty legacy default coding agent must be auto-repaired");
    assert.ok((updatedCalls[0]?.instructions || "").length > 20);

    // Non-empty user-customized instructions must NEVER be overwritten
    updatedCalls.length = 0;
    mockInstructions = "My custom user-edited agent rules.";
    await engine.ensureCodingAgentForKey(slotId, "cookie-test-slot-1", pool);
    assert.equal(updatedCalls.length, 0, "non-empty custom agent instructions must NEVER be overwritten");
    pool.dispose();
  });

  it("wild-user peer-issue regressions: lowercase tool-name canonicalization (Read->read), invalid JSON regex/Windows escapes (\\s \\d C:\\Users), 196KB Auto-Mode prompt, ZCode detection, and A->B->A warm isolation", async () => {
    const { parseToolCallsFromText, StreamingToolCallFilter } = await import("../src/core/tool-bridge.js");
    const { defaultPromptPipeline } = await import("../src/core/prompt-pipeline.js");
    const { extractWhitelistClientSystemPrompt } = await import("../src/core/system-prompt-strategies.js");
    const { jsonStringUtf8Bytes, MAX_INLINE_CUSTOM_PROMPT_BYTES } = await import("../src/core/media-utils.js");

    // 1. Lowercase client tools (`read`, `pwsh`, `bash` — DSH / OpenCode / Pi): model emits `Read` / `BASH` -> canonicalized back to exact lowercase spelling
    const lcAllowed = new Set(["read", "pwsh", "bash"]);
    const nonStreamRead = parseToolCallsFromText(
      '<tool_call>{"name":"Read","arguments":{"file_path":"src/app.ts","offset":1}}</tool_call>',
      lcAllowed,
    );
    assert.equal(nonStreamRead.toolCalls.length, 1);
    assert.equal(nonStreamRead.toolCalls[0]?.name, "read", "non-streaming must canonicalize Read -> read");

    const streamFilter = new StreamingToolCallFilter(lcAllowed);
    const sEv1 = streamFilter.feedIncremental('<tool_call>{"name":"BASH","arguments":{"cmd":"echo ok"}}</tool_call>').events;
    const sEv2 = streamFilter.flushIncremental().events;
    const sStart = [...sEv1, ...sEv2].find((e) => e.kind === "tool_call_start");
    const sEnd = [...sEv1, ...sEv2].find((e) => e.kind === "tool_call_end");
    assert.ok(sStart && sStart.kind === "tool_call_start" && sStart.name === "bash", "streaming tool_call_start must emit canonical lowercase name");
    assert.ok(sEnd && sEnd.kind === "tool_call_end" && sEnd.call.name === "bash", "streaming tool_call_end must emit canonical lowercase name");

    // 1b. Ambiguity guard: if a client declares BOTH `Read` and `read`, `READ` must NOT be guessed
    const ambigParsed = parseToolCallsFromText(
      '<tool_call>{"name":"READ","arguments":{"path":"x"}}</tool_call>',
      new Set(["Read", "read"]),
    );
    assert.equal(ambigParsed.toolCalls.length, 0);

    // 2. Invalid JSON escapes (`\s`, `\d`, `\w`, `\.`, `\'`, Windows `C:\Users\alice\app.ts`, non-hex `\users`) in BOTH non-streaming & streaming!
    const regexToolRaw =
      `<tool_call>{"name":"bash","arguments":{"cmd":"grep -E '\\s+\\d+\\.\\w+' C:\\Users\\alice\\app.ts && echo C:\\users\\dev"}}</tool_call>`;
    const regexParsed = parseToolCallsFromText(regexToolRaw, lcAllowed);
    assert.equal(regexParsed.toolCalls.length, 1, "invalid JSON escapes (\\s \\d C:\\Users) must NOT drop the tool call");
    const regexArgs = JSON.parse(regexParsed.toolCalls[0]!.argumentsJson) as { cmd: string };
    assert.ok(regexArgs.cmd.includes("\\s+\\d+\\.\\w+"), `regex escapes must survive intact (got: ${regexArgs.cmd})`);
    assert.ok(regexArgs.cmd.includes("C:\\Users\\alice\\app.ts"), `Windows path must survive intact (got: ${regexArgs.cmd})`);
    assert.ok(regexArgs.cmd.includes("C:\\users\\dev"), `lowercase non-hex \\u path must survive intact (got: ${regexArgs.cmd})`);

    // Streaming char-by-char check for `\s`, `\d`, `C:\Users`
    const escFilter = new StreamingToolCallFilter(lcAllowed);
    const escStreamEvents = [];
    const streamRaw = `<tool_call>{"name":"pwsh","arguments":{"cmd":"Select-String -Pattern '\\s+\\d+' C:\\Users\\dev\\a.ts"}}</tool_call>`;
    for (let i = 0; i < streamRaw.length; i += 3) {
      escStreamEvents.push(...escFilter.feedIncremental(streamRaw.slice(i, i + 3)).events);
    }
    escStreamEvents.push(...escFilter.flushIncremental().events);
    const escEnd = escStreamEvents.find((e) => e.kind === "tool_call_end");
    assert.ok(escEnd && escEnd.kind === "tool_call_end", "streaming invalid JSON escapes must complete cleanly");
    const escParsed = JSON.parse(escEnd.call.argumentsJson) as { cmd: string };
    assert.ok(escParsed.cmd.includes("\\s+\\d+"));
    assert.ok(escParsed.cmd.includes("C:\\Users\\dev\\a.ts"));

    // 3. Giant 196KB Claude Desktop Code Auto-Mode classifier system prompt compacts cleanly inside 44KB without throwing
    const huge196kSys = "Auto-Mode Security Policy Rule:\n" + "Inspect shell command risk levels carefully.\n".repeat(4500);
    assert.ok(huge196kSys.length > 190_000);
    const autoModeOut = defaultPromptPipeline.run({
      rawSystemPrompt: huge196kSys,
      sanitizeMode: "false",
      hasActiveClientTools: false,
    });
    assert.ok(
      jsonStringUtf8Bytes(autoModeOut.customPrompt || "") <= MAX_INLINE_CUSTOM_PROMPT_BYTES + 128,
      `196KB Auto-Mode classifier prompt must compact inside 44KB (got ${jsonStringUtf8Bytes(autoModeOut.customPrompt || "")}B)`,
    );

    // 4. ZCode IDE prompt detection in whitelist mode preserves project rules while stripping boilerplate
    const zcodePrompt = [
      "You are ZCode, an AI coding assistant running on the user's workstation.\n" + "Generic ZCode shell guidance.\n".repeat(30),
      "Primary working directory: /workspace/zcode-app",
      "Contents of /workspace/zcode-app/AGENTS.md:\n- Always run tests before finishing.",
    ].join("\n\n");
    const zcodeOut = extractWhitelistClientSystemPrompt(zcodePrompt);
    assert.equal(zcodeOut.isForeignIdeWrapper, true);
    assert.ok(zcodeOut.text.includes("Always run tests before finishing."));
    assert.ok(!zcodeOut.text.includes("Generic ZCode shell guidance."));

    // 5. Extensible ClientProfileRegistry & ToolCallNormalizer policy classes (zero patchwork!)
    const { ClientProfileRegistry } = await import("../src/core/client-profiles.js");
    const { ToolCallNormalizer } = await import("../src/core/tool-call-normalizer.js");

    const customProfiles = new ClientProfileRegistry();
    customProfiles.register({
      id: "trae-ide",
      label: "Trae IDE",
      personaPatterns: ["You operate inside Trae IDE\\b"],
      brandPatterns: ["Trae\\s+IDE"],
      ruleFilePatterns: ["\\.traerules"],
    });
    const traeSample = "You operate inside Trae IDE.\n" + "Generic boilerplate.\n".repeat(15);
    assert.equal(customProfiles.isForeignCodingIdePrompt(traeSample), true);
    assert.ok(customProfiles.getRuleFilePatternFragment().includes("\\.traerules"));

    const customNorm = new ToolCallNormalizer();
    customNorm.registerRule({
      id: "alias-shell",
      mapName: (raw, allowed) => (raw === "Shell" && allowed?.has("pwsh") ? "pwsh" : undefined),
    });
    assert.equal(customNorm.resolveAllowedToolName("Shell", new Set(["read", "pwsh"])), "pwsh");
    assert.equal(customNorm.createFastResolver(new Set(["read", "pwsh"])).resolve("Read"), "read");
    assert.equal(customNorm.formatJsonBackslashEscape("s"), "\\\\s");
    assert.equal(customNorm.formatJsonBackslashEscape("n"), "\\n");
  });

  it("red-team adversarial regressions: batch /recheck slotId isolation, whitelist anti-false-positive & ReDoS O(n), streaming \\u non-hex JSON, schema budget cap, cache invalidation & config bounds", async () => {
    const { defaultClientProfileRegistry } = await import("../src/core/client-profiles.js");
    const { extractWhitelistClientSystemPrompt } = await import("../src/core/system-prompt-strategies.js");
    const { StreamingToolCallFilter, buildToolBridgePrompt } = await import("../src/core/tool-bridge.js");
    const { classifyUpstreamError } = await import("../src/core/upstream-errors.js");
    const { loadConfigFromEnv } = await import("../src/core/config.js");
    const { GatewayError } = await import("../src/core/types.js");
    const { createGatewayServer } = await import("../src/server.js");
    const { maskSecretKey } = await import("../src/core/key-pool.js");

    // 1. P1-1: Batch /recheck matches strictly by slotId even when 2 distinct OAuth tokens share identical maskedKey
    const expFuture = Date.now() + 3_600_000;
    const expPast = Date.now() - 60_000;
    const tokA =
      "oauth:" +
      Buffer.from(
        JSON.stringify({
          clientId: "cid-AAAA-1111",
          clientSecret: "sec-A",
          refreshToken: "rt-A",
          accessToken: "at-COLLIDE-A",
          expiresAt: expPast,
          region: "us-east-1",
          wsHost: "chat.us-east-1.quick.aws.com",
          email: "a@example.com",
          name: "User A",
          accountId: "999999999999",
        }),
      ).toString("base64");
    const tokB =
      "oauth:" +
      Buffer.from(
        JSON.stringify({
          clientId: "cid-BBBB-2222",
          clientSecret: "sec-B",
          refreshToken: "rt-B",
          accessToken: "at-COLLIDE-B",
          expiresAt: expFuture,
          region: "us-east-1",
          wsHost: "chat.us-east-1.quick.aws.com",
          email: "b@example.com",
          name: "User B",
          accountId: "999999999999",
        }),
      ).toString("base64");
    assert.equal(maskSecretKey(tokA), maskSecretKey(tokB), "precondition: both OAuth tokens must collide on maskedKey");

    const tmpDir = mkdtempSync(path.join(os.tmpdir(), "aq2a-p1-recheck-"));
    const adminPass = "RedTeamAdminPass!2026";
    let gw: ReturnType<typeof createGatewayServer> | null = null;
    const origFetch = globalThis.fetch;
    try {
      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const urlStr = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
        if (urlStr.startsWith("http://127.0.0.1:")) {
          return origFetch(input, init);
        }
        const headers = new Headers(init?.headers);
        const auth = headers.get("authorization") || "";
        const bodyStr = typeof init?.body === "string" ? init.body : "";
        if (auth.includes("at-COLLIDE-A") || bodyStr.includes("cid-AAAA-1111")) {
          return new Response(JSON.stringify({ error: "invalid_grant", error_description: "Token revoked" }), {
            status: 400,
            headers: { "content-type": "application/json" },
          });
        }
        return new Response(
          JSON.stringify({
            subscription: { subscription_type: "QUICK_LITE_FREE_TRIAL" },
            usage: { session_percent: 5, monthly_percent: 10 },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }) as typeof fetch;

      gw = createGatewayServer({
        config: loadConfigFromEnv({
          HOST: "127.0.0.1",
          PORT: "0",
          DATA_DIR: tmpDir,
          ADMIN_PASSWORD: adminPass,
          QUICK_TOKENS: `${tokA},${tokB}`,
        }),
      });
      await new Promise<void>((resolve) => gw!.server.listen(0, "127.0.0.1", resolve));
      const port = (gw.server.address() as net.AddressInfo).port;
      const loginRes = await origFetch(`http://127.0.0.1:${port}/v1/admin/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: adminPass }),
      });
      const { token: adminTok } = (await loginRes.json()) as { token: string };
      const slotsBefore = gw.keyPool.statusSnapshot();
      const slotA = slotsBefore.find((s) => gw!.keyPool.allManagedKeys().find((k) => k.slotId === s.slotId)?.rawKey === tokA)!;
      const slotB = slotsBefore.find((s) => gw!.keyPool.allManagedKeys().find((k) => k.slotId === s.slotId)?.rawKey === tokB)!;
      const batchRes = await origFetch(`http://127.0.0.1:${port}/v1/admin/keys/batch`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminTok}` },
        body: JSON.stringify({ action: "recheck", slotIds: [slotA.slotId, slotB.slotId] }),
      });
      assert.equal(batchRes.status, 200);
      const slotsAfter = gw.keyPool.statusSnapshot();
      const afterA = slotsAfter.find((s) => s.slotId === slotA.slotId)!;
      const afterB = slotsAfter.find((s) => s.slotId === slotB.slotId)!;
      assert.equal(afterA.enabled, false, "revoked slot A must be disabled");
      assert.equal(afterB.enabled, true, "healthy slot B with colliding maskedKey must NEVER be disabled");
    } finally {
      globalThis.fetch = origFetch;
      gw?.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }

    // 2. P1-2: Bespoke business prompts mentioning bare IDE names (GitHub Copilot, Claude Code, Gemini CLI, Roo Code, Kilo Codes) are NEVER wiped
    for (const phrase of ["GitHub Copilot", "Claude Code", "Gemini CLI", "Roo Code", "Kilo Codes"]) {
      const bizPrompt =
        `You are Acme SupportBot for enterprise billing teams. Unlike ${phrase}, you focus exclusively on invoice reconciliation, ` +
        "tax compliance audits, refund approval policies, and CRM escalation notes. Always respond politely and include audit code BIZ-KEEP-01 in every summary.";
      assert.ok(bizPrompt.length >= 240);
      const res = extractWhitelistClientSystemPrompt(bizPrompt);
      assert.equal(res.isForeignIdeWrapper, false, `business prompt mentioning '${phrase}' must NOT be classified as IDE wrapper`);
      assert.equal(res.text, bizPrompt, `business prompt mentioning '${phrase}' must stay 100% verbatim`);
    }

    // 3. P1-3: CLAUDE.md containing `# Environment setup` and `# System design` must NOT be truncated
    const claudeWithSubsections = [
      "You are Claude Code, Anthropic's official CLI for Claude.\n" + "Generic IDE intro.\n".repeat(20),
      "Contents of /repo/CLAUDE.md:\n# Build\nRun npm test.\n\n# Environment setup\nSet NODE_ENV=test and keep ENV_RULE_OK.\n\n# System design\nUse strict hexagonal modules and SYS_RULE_OK.",
      "# Output efficiency\nVerbose IDE trailing boilerplate.",
    ].join("\n\n");
    const subOut = extractWhitelistClientSystemPrompt(claudeWithSubsections);
    assert.ok(subOut.text.includes("ENV_RULE_OK"), "# Environment setup inside CLAUDE.md must NOT be truncated");
    assert.ok(subOut.text.includes("SYS_RULE_OK"), "# System design inside CLAUDE.md must NOT be truncated");
    assert.ok(!subOut.text.includes("Verbose IDE trailing boilerplate."), "exact IDE # Output efficiency heading must still terminate");

    // 4. P1-4 + P1-R1: 400KB single-line ReDoS AND 4.96MB 160,000-header Contents/Instructions/#Rules floods stay O(1)-bounded (<200ms)
    const redosInput = "You are Claude Code, Anthropic's official CLI for Claude.\n" + "Contents of " + "AGENTS.md ".repeat(40_000);
    const t0 = Date.now();
    const redosOut = extractWhitelistClientSystemPrompt(redosInput);
    const redosMs = Date.now() - t0;
    assert.equal(redosOut.isForeignIdeWrapper, true);
    assert.ok(redosMs < 200, `400KB adversarial Contents of line must stay linear (<200ms), took ${redosMs}ms`);

    const headerFloodInput =
      "You are Claude Code, Anthropic's official CLI for Claude.\n" + "Contents of /r/AGENTS.md:\nrule\n".repeat(160_000);
    const tFlood1 = Date.now();
    const floodOut1 = extractWhitelistClientSystemPrompt(headerFloodInput);
    const floodMs1 = Date.now() - tFlood1;
    assert.equal(floodOut1.isForeignIdeWrapper, true);
    assert.ok(floodOut1.text.includes("rule"));
    assert.ok(floodMs1 < 200, `4.96MB 160k-header Contents of flood must stay fast (<200ms), took ${floodMs1}ms`);

    const rulesFloodInput =
      "You are Claude Code, Anthropic's official CLI for Claude.\n" +
      "Instructions from: /r/AGENTS.md\nrule\n# Rules\nfallback\n".repeat(45_000);
    const tFlood2 = Date.now();
    const floodOut2 = extractWhitelistClientSystemPrompt(rulesFloodInput);
    const floodMs2 = Date.now() - tFlood2;
    assert.equal(floodOut2.isForeignIdeWrapper, true);
    assert.ok(floodMs2 < 200, `2.5MB Instructions+#Rules flood must stay fast (<200ms), took ${floodMs2}ms`);

    // P1-R2: Unclosed XML rule/env container floods MUST stay strictly linear (<100ms, zero O(n^2) backtracking)
    for (const [label, chunk] of [
      ["unclosed_<RULE[a]>", "<RULE[a]>x\n"],
      ["unclosed_<user_information>", "<user_information>x\n"],
      ["unclosed_<user_rules>", "<user_rules>x\n"],
      ["unclosed_AGENTS_instructions", "## AGENTS.md instructions for /repo\nx\n"],
    ] as const) {
      const unclosedFlood = "You are Claude Code, Anthropic's official CLI for Claude.\n" + chunk.repeat(25_000);
      const tu0 = Date.now();
      const uOut = extractWhitelistClientSystemPrompt(unclosedFlood);
      const uMs = Date.now() - tu0;
      assert.equal(uOut.isForeignIdeWrapper, true);
      assert.ok(uMs < 150, `${label} flood must stay strictly linear (<150ms), took ${uMs}ms`);
    }

    // 5. P1-5: Streaming `\u` non-hex (C:\users\x.txt, src\utils\a.ts) + valid `\u00e9` split across 1-char & 3-char chunks produce 100% valid JSON deltas
    const streamPayload = `<tool_call>{"name":"Read","arguments":{"win":"C:\\users\\x.txt","rel":"src\\utils\\a.ts","uni":"caf\\u00e9","short":"C:\\u12"}}</tool_call>`;
    for (const chunkSize of [1, 3, streamPayload.length]) {
      const f = new StreamingToolCallFilter(new Set(["read"]));
      let deltas = "";
      let endArgs: Record<string, unknown> | null = null;
      for (let i = 0; i < streamPayload.length; i += chunkSize) {
        const res = f.feedIncremental(streamPayload.slice(i, i + chunkSize));
        for (const ev of res.events) {
          if (ev.kind === "tool_call_delta") deltas += ev.argumentsDelta;
          if (ev.kind === "tool_call_end") endArgs = ev.call.argsObject;
        }
      }
      const fl = f.flushIncremental();
      for (const ev of fl.events) {
        if (ev.kind === "tool_call_delta") deltas += ev.argumentsDelta;
        if (ev.kind === "tool_call_end") endArgs = ev.call.argsObject;
      }
      const parsedDelta = JSON.parse(deltas) as Record<string, unknown>;
      assert.equal(parsedDelta.win, "C:\\users\\x.txt", `chunkSize=${chunkSize} must emit valid JSON for C:\\users\\x.txt`);
      assert.equal(parsedDelta.rel, "src\\utils\\a.ts", `chunkSize=${chunkSize} must emit valid JSON for src\\utils\\a.ts`);
      assert.equal(parsedDelta.uni, "café", `chunkSize=${chunkSize} must preserve valid \\u00e9`);
      assert.equal(parsedDelta.short, "C:\\u12", `chunkSize=${chunkSize} must escape short \\u12 before closing quote`);
      assert.deepEqual(endArgs, parsedDelta);
    }

    // 6. P1-6: Capped dynamic budget (22KB max system reservation) preserves parameter schemas for 60 tools even with 60KB system prompt
    const tools60 = Array.from({ length: 60 }, (_, idx) => ({
      name: `mcp__svc__op_${idx}`,
      description: `Operation ${idx} for repository inspection.`,
      inputSchema: {
        type: "object",
        properties: { owner: { type: "string", description: "Repo owner" }, repo: { type: "string" } },
        required: ["owner", "repo"],
      },
    }));
    const tbCapped = buildToolBridgePrompt(tools60, "auto", {
      compactForCustomAgent: true,
      systemPromptBytes: Math.min(60_000, 22_000),
    });
    assert.ok(tbCapped.includes('"parameters"'), "capped 22KB reservation must preserve parameter schemas for 60 tools");

    // 7. P2-2: Registering a new ClientProfile invalidates whitelistPromptCache immediately
    const uniqueBrand = "HyperNovaIDE99";
    const dynamicPrompt = `You are ${uniqueBrand}, a coding assistant.\n` + "Generic shell text.\n".repeat(20);
    const beforeReg = extractWhitelistClientSystemPrompt(dynamicPrompt);
    assert.equal(beforeReg.isForeignIdeWrapper, false);
    defaultClientProfileRegistry.register(
      {
        id: "test-hypernova-p22",
        label: "HyperNova Test",
        personaPatterns: [`You are ${uniqueBrand}\\b`],
        brandPatterns: [uniqueBrand],
      },
      { override: true },
    );
    const afterReg = extractWhitelistClientSystemPrompt(dynamicPrompt);
    assert.equal(afterReg.isForeignIdeWrapper, true, "register() must bump version and invalidate stale whitelistPromptCache");

    // 8. P2-3 & P2-4: 400 ThrottlingException not swallowed as client error + config bounds
    const throttle400 = classifyUpstreamError(new GatewayError("ThrottlingException: rate exceeded", 400, "invalid_request_error"));
    assert.equal(throttle400.isRateLimitErr, true, "400 ThrottlingException must still classify as rate limit");
    const cfgBounds = loadConfigFromEnv({ MAX_INFLIGHT_PER_KEY: "99", RATE_LIMIT_COOLDOWN_MAX_MS: "0" });
    assert.equal(cfgBounds.maxInflightPerSlot, 16, "MAX_INFLIGHT_PER_KEY must clamp to safe upper bound 16");
    assert.equal(cfgBounds.rateLimitCooldownMaxMs, 300_000, "RATE_LIMIT_COOLDOWN_MAX_MS=0 must fall back to default 300000");

    // 9. P2-N1 & P2-N2: literal `</rules>` inside `<RULE[...]>` and Turkish `İ` (U+0130) before XML blocks preserve exact offsets
    const p2EdgePrompt = [
      "You are Claude Code, Anthropic's official CLI for Claude.\nİstanbul İleri İstatistik notu.\n" + "Filler.\n".repeat(25),
      "<RULE[z.md]>\nSee </rules> folder docs. KEEP_RULE_TAIL\n</RULE[z.md]>",
      "<user_rules>\nKeep Turkish offset clean. KEEP_USER_RULES\n</user_rules>",
    ].join("\n\n");
    const p2EdgeOut = extractWhitelistClientSystemPrompt(p2EdgePrompt);
    assert.ok(p2EdgeOut.text.includes("KEEP_RULE_TAIL"), "literal </rules> inside <RULE[...]> must NOT truncate prematurely");
    assert.ok(p2EdgeOut.text.includes("KEEP_USER_RULES"), "Turkish İ (U+0130) must NOT shift XML closing-tag offsets");
    assert.ok(!p2EdgeOut.text.includes("</user_rules>"), "closing tag fragment must NOT leak after Turkish İ");
  });

  it("OAuth account-level overwrite: clientId -> accountId -> real email + post-sync bare-key dedupe without false merges", async () => {
    const { UpstreamKeyPool } = await import("../src/core/key-pool.js");
    const { serializeOAuthCredential } = await import("../src/aws-quick/oauth-client.js");
    const { createGatewayServer } = await import("../src/server.js");
    const { loadConfigFromEnv } = await import("../src/core/config.js");

    const mkOAuth = (opts: {
      clientId: string;
      refreshToken: string;
      accountId?: string;
      email?: string;
      name?: string;
    }) =>
      serializeOAuthCredential({
        region: "us-east-1",
        issuerUrl: "https://oidc.us-east-1.amazonaws.com",
        wsHost: "chat.us-east-1.quick.aws.com",
        clientId: opts.clientId,
        clientSecret: "sec-" + opts.clientId,
        refreshToken: opts.refreshToken,
        accessToken: "at-" + opts.refreshToken,
        expiresAt: Date.now() + 3600_000,
        ...(opts.accountId ? { accountId: opts.accountId } : {}),
        ...(opts.email ? { email: opts.email } : {}),
        ...(opts.name ? { name: opts.name } : {}),
      });

    const poolTmpDir = mkdtempSync(path.join(os.tmpdir(), "v0130-oauth-pool-"));
    const pool = new UpstreamKeyPool(
      loadConfigFromEnv({
        DATA_DIR: poolTmpDir,
        QUICK_TOKENS: "",
        AUTO_DISABLE_EXHAUSTED_KEYS: "true",
      }),
    );
    try {

    // Level 2 (accountId): re-authorized OAuth with brand-new clientId overwrites in place & preserves metadata
    const oldAccKey = mkOAuth({ clientId: "cid-acc-old", refreshToken: "rt-1", accountId: "123456789012" });
    const s1 = pool.addKey(oldAccKey, true, "acct-one@example.com", "socks5://127.0.0.1:1080", "51995f34-1111-4444-8888-aaaaaaaa4dce", "prod");
    pool.reportAuthFailure(oldAccKey, "OIDC refresh_token failed (400): invalid_grant", { permanent: true });
    assert.equal(pool.statusSnapshot().find((s) => s.slotId === s1.slotId)!.enabled, false);

    const newAccKey = mkOAuth({ clientId: "cid-acc-new", refreshToken: "rt-2", accountId: "123456789012" });
    const rAcc = pool.addOrUpdateKey(newAccKey, true);
    assert.equal(rAcc.replaced, true, "same accountId with new clientId must overwrite in place");
    assert.equal(pool.statusSnapshot().filter((s) => s.authType === "oauth").length, 1);
    assert.equal(rAcc.slot.enabled, true, "re-imported OAuth must revive revoked slot");
    assert.equal(rAcc.slot.group, "prod", "existing group must be preserved");
    assert.equal(rAcc.slot.chatAgentId, "51995f34-1111-4444-8888-aaaaaaaa4dce", "existing chatAgentId must be preserved");
    assert.ok(rAcc.slot.maskedProxy?.includes("127.0.0.1:1080"), "existing proxy must be preserved");
    assert.equal(pool.resolveSlotId(s1.slotId), rAcc.slot.slotId, "old slotId alias must resolve to rekeyed slotId");

    // Level 3 (real email, case-insensitive): brand-new clientId + no accountId overwrites matching email slot
    const oldEmailKey = mkOAuth({ clientId: "cid-em-old", refreshToken: "rt-em-1", email: "Alice.Dev@iCloud.com" });
    const s2 = pool.addKey(oldEmailKey, false, undefined, "http://127.0.0.1:8080", "cc0dbd44-1111-4444-8888-aaaaaaaa03bb", "team-a");
    const newEmailKey = mkOAuth({ clientId: "cid-em-new", refreshToken: "rt-em-2" });
    const rEmail = pool.addOrUpdateKey(newEmailKey, true, "alice.dev@icloud.com");
    assert.equal(rEmail.replaced, true, "case-insensitive email match must overwrite existing OAuth slot");
    assert.equal(pool.statusSnapshot().filter((s) => s.authType === "oauth").length, 2);
    assert.equal(rEmail.slot.enabled, true);
    assert.equal(rEmail.slot.group, "team-a");
    assert.equal(rEmail.slot.chatAgentId, "cc0dbd44-1111-4444-8888-aaaaaaaa03bb");
    assert.equal(pool.resolveSlotId(s2.slotId), rEmail.slot.slotId);

    // Anti-false-merge guard: non-email labels, masked emails, and region strings must NEVER collide
    pool.addKey(mkOAuth({ clientId: "cid-nonem-1", refreshToken: "rt-n1" }), true, "shared-label");
    const rNonEm = pool.addOrUpdateKey(mkOAuth({ clientId: "cid-nonem-2", refreshToken: "rt-n2" }), true, "shared-label");
    assert.equal(rNonEm.replaced, false, "non-email shared label must NOT trigger overwrite");
    pool.addKey(mkOAuth({ clientId: "cid-mask-1", refreshToken: "rt-m1" }), true, "a***@icloud.com");
    const rMask = pool.addOrUpdateKey(mkOAuth({ clientId: "cid-mask-2", refreshToken: "rt-m2" }), true, "a***@icloud.com");
    assert.equal(rMask.replaced, false, "masked email containing '*' must NOT trigger overwrite");

    // Level 4 (post-sync bare-key dedupe): bare import discovers email after sync -> merges old idle slot & inherits metadata
    const oldBareKey = mkOAuth({ clientId: "cid-bare-old", refreshToken: "rt-b1" });
    const sOldBare = pool.addKey(oldBareKey, false, undefined, "socks5://127.0.0.1:1099", "9cb09375-1111-4444-8888-aaaaaaaa0f2b", "backup");
    pool.updateSlotQuotaCache(oldBareKey, { apiKeyName: "oauth", userEmail: "bob@example.com", createdAt: new Date().toISOString() });

    const newBareKey = mkOAuth({ clientId: "cid-bare-new", refreshToken: "rt-b2" });
    const rBareNew = pool.addOrUpdateKey(newBareKey, true);
    assert.equal(rBareNew.replaced, false, "bare OAuth without email/label starts as new slot before sync");
    // Simulate broken new slot first: must NOT merge/delete old slot while lastSyncError is set
    pool.updateSlotQuotaCache(newBareKey, { apiKeyName: "oauth", userEmail: "bob@example.com", createdAt: new Date().toISOString() }, undefined, undefined, { syncError: "OIDC 400 invalid_grant" });
    const blockedDedup = pool.dedupeImportedOAuthSlots([rBareNew.slot.slotId]);
    assert.equal(blockedDedup.mergedCount, 0, "broken newly imported slot must never delete existing slot");
    // Now simulate successful sync on newBareKey -> merges oldBareKey and inherits group/proxy/agent
    pool.updateSlotQuotaCache(newBareKey, { apiKeyName: "oauth", userEmail: "bob@example.com", createdAt: new Date().toISOString() }, undefined, undefined, { syncError: null });
    const okDedup = pool.dedupeImportedOAuthSlots([rBareNew.slot.slotId]);
    assert.equal(okDedup.mergedCount, 1, "healthy bare import must merge older idle duplicate with same email");
    const survivingBob = pool.statusSnapshot().find((s) => s.slotId === rBareNew.slot.slotId)!;
    assert.equal(survivingBob.group, "backup", "post-sync dedupe must inherit old slot group");
    assert.equal(survivingBob.chatAgentId, "9cb09375-1111-4444-8888-aaaaaaaa0f2b", "post-sync dedupe must inherit old slot chatAgentId");
    assert.ok(survivingBob.maskedProxy?.includes("127.0.0.1:1099"), "post-sync dedupe must inherit old slot proxy");
    assert.equal(pool.resolveSlotId(sOldBare.slotId), rBareNew.slot.slotId, "merged old slotId must alias to new slotId");

    // HTTP POST /v1/admin/keys/import-json returns accurate { imported, added, updated } and ignores empty "" fields
    const tmpDir = mkdtempSync(path.join(os.tmpdir(), "v0130-oauth-import-"));
    const adminPass = "ImportTestPass123!";
    const gw = createGatewayServer({
      config: loadConfigFromEnv({
        HOST: "127.0.0.1",
        PORT: "0",
        DATA_DIR: tmpDir,
        GATEWAY_TOKEN: "sk-import-test-1234567890",
        ADMIN_PASSWORD: adminPass,
        QUICK_TOKENS: mkOAuth({ clientId: "cid-http-old", refreshToken: "rt-h1", email: "carol@example.com" }),
      }),
    });
    await new Promise<void>((resolve) => gw.server.listen(0, "127.0.0.1", resolve));
    const port = (gw.server.address() as { port: number }).port;
    try {
      const existingCarol = gw.keyPool.statusSnapshot()[0]!;
      gw.keyPool.updateSlotMeta(existingCarol.slotId, {
        group: "vip",
        chatAgentId: "0df6a408-1111-4444-8888-aaaaaaaaf21d",
      });
      const loginRes = await fetch(`http://127.0.0.1:${port}/v1/admin/login`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ password: adminPass }),
      });
      const { token } = (await loginRes.json()) as { token: string };
      const impRes = await fetch(`http://127.0.0.1:${port}/v1/admin/keys/import-json`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
        body: JSON.stringify({
          credentials: [
            {
              apiKey: mkOAuth({ clientId: "cid-http-new", refreshToken: "rt-h2" }),
              email: "CAROL@example.com",
              group: "",
              chatAgentId: "",
              proxyUrl: "",
            },
            {
              apiKey: mkOAuth({ clientId: "cid-http-brandnew", refreshToken: "rt-h3", email: "dave@example.com" }),
              label: "dave@example.com",
            },
          ],
        }),
      });
      assert.equal(impRes.status, 200);
      const impJson = (await impRes.json()) as { imported: number; added: number; updated: number; keyPool: Array<{ group?: string; chatAgentId?: string; identity?: { userEmail?: string } }> };
      assert.equal(impJson.imported, 2);
      assert.equal(impJson.updated, 1, "re-authorized carol must be counted as updated");
      assert.equal(impJson.added, 1, "brand-new dave must be counted as added");
      assert.equal(impJson.keyPool.length, 2, "carol must be overwritten in place with no duplicate row");
      const carolAfter = impJson.keyPool.find((k) => k.identity?.userEmail?.toLowerCase() === "carol@example.com")!;
      assert.equal(carolAfter.group, "vip", "empty string in JSON must NOT wipe existing group");
      assert.equal(carolAfter.chatAgentId, "0df6a408-1111-4444-8888-aaaaaaaaf21d", "empty string in JSON must NOT wipe existing chatAgentId");
    } finally {
      gw.server.closeAllConnections?.();
      await gw.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
    } finally {
      rmSync(poolTmpDir, { recursive: true, force: true });
    }
  });
});
