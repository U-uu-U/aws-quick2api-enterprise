import crypto from "node:crypto";
import WebSocket from "ws";
import {
  ChunkedFrameAssembler,
  drainEventStream,
} from "../aws-quick/event-stream-cbor.js";
import { cacheOAuthUserIdentity } from "../aws-quick/oauth-client.js";
import {
  DESKTOP_CAPABILITIES,
  type QuickFrameDecoder,
  type QuickFrameEncoder,
} from "../aws-quick/ws-transport.js";
import type { ExecutionModeTag, UsageTracker } from "../services/usage-tracker.js";
import { extendHashWithAssistantTurn } from "../utils/hash.js";
import { appendWsRecvBuf, type QuickAttachment } from "./media-utils.js";
import { StopSequenceMatcher } from "./stop-sequence-matcher.js";
import {
  isCloudLocalHijackTool,
  isLikelyCloudToolHijackReply,
  type StreamingToolCallEvent,
  type StreamingToolCallFilter,
} from "./tool-bridge.js";
import {
  buildOutboundChatFrame,
  resolveEffectiveThinkingEffort,
  type OutboundEditBranch,
} from "./turn-frame-builder.js";
import { TurnProtocolTracker } from "./turn-protocol-state.js";
import {
  GatewayError,
  parseRoutedModelThinkingMode,
  type GatewayStreamEvent,
  type ParsedProtocolTurn,
  type RoutedModelThinkingMode,
} from "./types.js";
import type { StreamingUiTagSanitizer } from "./ui-tag-sanitizer.js";
import {
  isLikelySoftRefusal,
  isPseudo200ContentFilterPrefix,
  isPseudo200ContentFilterText,
  isPseudo200UsageLimitPrefix,
  isPseudo200UsageLimitText,
  mapSdkError,
} from "./upstream-errors.js";
import type { WarmSessionPool } from "./warm-session-pool.js";

export { parseRoutedModelThinkingMode, type RoutedModelThinkingMode };

export interface RunTurnStreamParams {
  ws: WebSocket;
  isReusedOpenWs: boolean;
  /** True when `ws` was adopted from the pre-warmed standby pool (enables fast 10s first-response liveness guard). */
  isStandbyWs?: boolean;
  /** True when the caller already invoked `warmPool.trackActiveWsStart(slotId)` before OOB uploads. */
  alreadyTrackedActive?: boolean;
  /** True when `session_connect` was already sent during speculative parallel dial (awaiting `session_established`). */
  preSessionConnectSent?: boolean;
  /** Any raw WS chunks received during speculative parallel dial before `runTurnStream` attached listeners. */
  preBufferedFrames?: Buffer[];
  encodeFrame: QuickFrameEncoder;
  decodeFrame: QuickFrameDecoder;
  isWeb: boolean;
  oauthClientId?: string;
  surfaceType: string;
  appVersion: string;
  surfaceName: "web" | "desktop";
  outpostId: string;
  actorArn?: string;
  turn: ParsedProtocolTurn;
  apiKey: string;
  slotId: string;
  proxyUrl?: string;
  execMode: ExecutionModeTag;
  selection: {
    model: string;
    agentMode: "smart" | "balanced" | "fast" | "advanced";
    thinkingEffort?: string;
    explicitThinkingEffort?: boolean;
  };
  chatAgentId?: string;
  warmGeneration?: number;
  isIncognito: boolean;
  isWarmIncremental: boolean;
  hasThreadAttachments?: boolean;
  isInternalHelperCall: boolean;
  /** Suppresses emitting a second `[AWS Quick] mode=...` routed header on mid-stream retry/failover. */
  suppressRoutedHeader?: boolean;
  /** Prepends `\n\n` before the first real `thinking_delta` on mid-stream retry after earlier thinking chunks. */
  prependThinkingRetrySeparator?: boolean;
  /** Enables early-stop detection + pre-tool text buffering when `fast` mode invokes cloud tools instead of client `<tool_call>`. */
  guardFastCloudToolHijack?: boolean;
  /** Enables early-stop for `smart`/`balanced` if upstream invokes cloud local file tools within the buffered lead window. */
  guardCloudToolStartEarlyStop?: boolean;
  threadId: string;
  effectiveRootThreadId: string;
  chunks: string[];
  effectiveCustomPrompt: string | null;
  attachments: QuickAttachment[];
  toolFilter: StreamingToolCallFilter | null;
  uiTagSanitizer: StreamingUiTagSanitizer;
  editBranch?: OutboundEditBranch;
  onFinalChunkDispatched?: () => void;
  runMaxTimeoutMs: number;
  runIdleTimeoutMs: number;
  showRoutedModelInThinking: boolean | RoutedModelThinkingMode;
  /** Most recently observed upstream resolved model for this slot/agentMode (real `turn_usage` telemetry). */
  observedModelHint?: string;
  onResolvedModel?: (modelId: string) => void;
  webSearchEnabled: boolean;
  usageTracker: UsageTracker;
  warmPool: WarmSessionPool;
}

/**
 * Runs a single upstream WebSocket turn stream from handshake / chunk dispatch
 * through protocol frame decoding, tool/UI filtering, usage aggregation,
 * abort cancellation (`stop_generation`), and warm connection parking on
 * completion.
 */
export async function* runTurnStream(
  params: RunTurnStreamParams,
): AsyncGenerator<GatewayStreamEvent, void, unknown> {
  const {
    ws,
    isReusedOpenWs,
    isStandbyWs,
    alreadyTrackedActive,
    preSessionConnectSent,
    preBufferedFrames,
    encodeFrame,
    decodeFrame,
    isWeb,
    oauthClientId,
    surfaceType,
    appVersion,
    surfaceName,
    outpostId,
    actorArn,
    turn,
    apiKey,
    slotId,
    proxyUrl,
    execMode,
    selection,
    chatAgentId,
    warmGeneration,
    isIncognito,
    isWarmIncremental,
    hasThreadAttachments,
    isInternalHelperCall,
    suppressRoutedHeader,
    prependThinkingRetrySeparator,
    guardFastCloudToolHijack,
    guardCloudToolStartEarlyStop,
    threadId,
    chunks,
    effectiveCustomPrompt,
    attachments,
    toolFilter,
    uiTagSanitizer,
    editBranch,
    onFinalChunkDispatched,
    runMaxTimeoutMs,
    runIdleTimeoutMs,
    showRoutedModelInThinking,
    observedModelHint,
    onResolvedModel,
    webSearchEnabled,
    usageTracker,
    warmPool,
  } = params;

  const totalChunks = chunks.length;
  let effectiveRootThreadId = params.effectiveRootThreadId;
  let activeKernelThreadId = threadId;

  if (!alreadyTrackedActive) {
    warmPool.trackActiveWsStart(slotId);
  }

  const queue: Array<GatewayStreamEvent | { type: "__error"; error: Error }> = [];
  let qHead = 0;
  let notify: (() => void) | null = null;
  let ended = false;
  const push = (item: GatewayStreamEvent | { type: "__error"; error: Error }) => {
    queue.push(item);
    if (notify) {
      const fn = notify;
      notify = null;
      fn();
    }
  };
  const waitNext = () =>
    new Promise<void>((resolve) => {
      if (qHead < queue.length || ended) {
        resolve();
        return;
      }
      notify = resolve;
    });

  let activeChunkIndex = 0;
  let advancingChunk = false;
  let awaitingChunkAck = false;
  let initialChunkSent = false;
  const proto = new TurnProtocolTracker();
  const chunkedAssembler = new ChunkedFrameAssembler();

  const timer = setTimeout(() => {
    if (!ended) {
      clearAllStreamTimers();
      ended = true;
      push({ type: "__error", error: new GatewayError("AWS Quick stream timed out", 504, "timeout_error") });
      safeCloseWs();
    }
  }, (runMaxTimeoutMs || 120_000) + Math.max(0, totalChunks - 1) * 50_000);
  timer.unref?.();

  let pingTimer: NodeJS.Timeout | null = null;
  let postUsageTimer: NodeJS.Timeout | null = null;
  let handshakeTimer: NodeJS.Timeout | null = null;
  let chunkAdvanceTimer: NodeJS.Timeout | null = null;
  let idleTimer: NodeJS.Timeout | null = null;
  let standbyLivenessTimer: NodeJS.Timeout | null = null;
  const idleTimeoutMs = runIdleTimeoutMs > 0 ? runIdleTimeoutMs : 0;

  const clearPing = () => {
    if (pingTimer) {
      clearInterval(pingTimer);
      pingTimer = null;
    }
  };
  const clearPostUsageTimer = () => {
    if (postUsageTimer) {
      clearTimeout(postUsageTimer);
      postUsageTimer = null;
    }
  };
  const clearAuxTimers = () => {
    if (handshakeTimer) {
      clearTimeout(handshakeTimer);
      handshakeTimer = null;
    }
    if (chunkAdvanceTimer) {
      clearTimeout(chunkAdvanceTimer);
      chunkAdvanceTimer = null;
    }
  };
  const clearIdleTimer = () => {
    if (idleTimer) {
      clearTimeout(idleTimer);
      idleTimer = null;
    }
  };
  const clearStandbyLivenessTimer = () => {
    if (standbyLivenessTimer) {
      clearTimeout(standbyLivenessTimer);
      standbyLivenessTimer = null;
    }
  };
  const clearAllStreamTimers = () => {
    clearPing();
    clearPostUsageTimer();
    clearAuxTimers();
    clearIdleTimer();
    clearStandbyLivenessTimer();
  };
  const touchIdleTimer = () => {
    if (!idleTimeoutMs || ended) return;
    clearIdleTimer();
    idleTimer = setTimeout(() => {
      if (!ended) {
        ended = true;
        clearAllStreamTimers();
        push({ type: "__error", error: new GatewayError("AWS Quick stream idle timed out", 504, "timeout_error") });
        try {
          ws.close();
        } catch { }
      }
    }, idleTimeoutMs);
    idleTimer.unref?.();
  };

  let deferredGraceClose = false;
  let deferActiveWsEndToDrain = false;
  const safeCloseWs = () => {
    ws.on("error", () => { });
    try {
      ws.close();
    } catch { }
  };

  const sendStopGenerationAndGracefulCleanup = (nonPrimaryGraceMs: number, isPrimaryShared: boolean) => {
    const assistantMsgId = proto.getAssistantMessageId();
    deferredGraceClose = true;
    ws.off("message", onWsMessage);
    ws.off("error", onWsError);
    ws.off("close", onWsClose);
    const frameBytes = encodeFrame({
      type: "stop_generation",
      payload: {
        ...(assistantMsgId ? { message_id: assistantMsgId } : {}),
        thread_id: activeKernelThreadId || threadId,
      },
    });
    if (isPrimaryShared) {
      try {
        ws.send(frameBytes);
      } catch { }
      // Keep the draining Primary Shared WS counted in `activeWsBySlot` until drain settles
      // so concurrent headroom checks never dial a 6th physical WebSocket during the 2.5s window.
      deferActiveWsEndToDrain = true;
      // Graceful abort drain for Primary Shared WS: wait up to 2.5s for upstream to confirm
      // `turn_aborted` / `message_complete` / `stream_ended` so we can return the shared WS
      // to idle instead of closing it and wiping up to 15 unrelated warm sessions on this slot.
      let drainSettled = false;
      let drainBuf = Buffer.alloc(0);
      const drainAssembler = new ChunkedFrameAssembler();
      const finishDrain = (reclaim: boolean) => {
        if (drainSettled) return;
        drainSettled = true;
        clearTimeout(drainTimer);
        ws.off("message", onDrainMsg);
        ws.off("error", onDrainDead);
        ws.off("close", onDrainDead);
        drainAssembler.clear();
        warmPool.trackActiveWsEnd(slotId);
        if (reclaim && ws.readyState === WebSocket.OPEN && warmPool.releaseUntouchedWs(slotId, ws)) {
          return;
        }
        safeCloseWs();
      };
      const onDrainDead = () => finishDrain(false);
      const onDrainMsg = (data: Buffer) => {
        if (drainSettled) return;
        try {
          drainBuf = appendWsRecvBuf(drainBuf, data);
          const { messages, consumed } = drainEventStream(drainBuf, 0);
          if (consumed > 0) drainBuf = consumed >= drainBuf.length ? EMPTY_RECV_BUF : drainBuf.subarray(consumed);
          for (const esMsg of messages) {
            const decoded = decodeFrame(esMsg);
            if (!decoded || decoded.type === "error") continue;
            const ev = drainAssembler.push(decoded.data);
            if (!ev) continue;
            const et = String(ev.type || "");
            const evTid = typeof ev.thread_id === "string" ? ev.thread_id.trim() : "";
            if (
              evTid &&
              evTid !== threadId &&
              evTid !== activeKernelThreadId &&
              evTid !== effectiveRootThreadId
            ) {
              continue;
            }
            if (et === "turn_aborted" || et === "message_complete" || et === "stream_ended") {
              finishDrain(true);
              return;
            }
          }
        } catch {
          finishDrain(false);
        }
      };
      ws.on("message", onDrainMsg);
      ws.once("error", onDrainDead);
      ws.once("close", onDrainDead);
      const drainTimer = setTimeout(() => finishDrain(false), 2_500);
      drainTimer.unref?.();
    } else {
      ws.on("error", () => { });
      try {
        ws.send(frameBytes, () => {
          const graceClose = setTimeout(() => safeCloseWs(), nonPrimaryGraceMs);
          graceClose.unref?.();
        });
      } catch {
        safeCloseWs();
      }
    }
  };

  const onAbort = () => {
    if (!ended) {
      ended = true;
      clearAllStreamTimers();
      const isPrimaryShared = warmPool.isPrimarySharedWs(slotId, ws);
      const assistantMsgId = proto.getAssistantMessageId();
      if (ws.readyState === WebSocket.OPEN && !initialChunkSent && isPrimaryShared) {
        // Request aborted before any chat frame was dispatched on the Primary Shared WS:
        // reclaim it immediately without closing so sibling warm sessions stay alive.
        ws.off("message", onWsMessage);
        ws.off("error", onWsError);
        ws.off("close", onWsClose);
        if (warmPool.releaseUntouchedWs(slotId, ws)) {
          wsParked = true;
        } else {
          safeCloseWs();
        }
      } else if (ws.readyState === WebSocket.OPEN && (assistantMsgId || (initialChunkSent && isPrimaryShared))) {
        sendStopGenerationAndGracefulCleanup(350, isPrimaryShared);
      } else {
        safeCloseWs();
      }
      push({
        type: "__error",
        error: new GatewayError("Request aborted by client.", 499, "client_aborted"),
      });
    }
  };

  let recvBuf = Buffer.alloc(0);
  let emittedRoutedModel = false;
  let emittedRoutedThinkingToClient = false;
  let emittedRoutedModelName: string | undefined;
  let emittedRoutedExact = false;
  let hasEmittedText = false;
  let assistantOutputText = "";
  let usageLimitPrefixBuf = "";
  let usageLimitChecked = false;
  let contentFilterPrefixBuf = "";
  let contentFilterPrefixChecked = false;
  let resolvedModelId: string | undefined;
  let wsParked = false;
  let lastSentMessageId: string | undefined;
  let pendingRoutedThinking: string | null = null;
  let pendingLateRoutingCorrection: string | null = null;
  let sawRealThinking = false;
  let usageRecordedForTurn = false;
  const routedThinkingMode: RoutedModelThinkingMode = parseRoutedModelThinkingMode(showRoutedModelInThinking);

  const abortPseudo200QuotaLimit = () => {
    clearAllStreamTimers();
    ended = true;
    push({
      type: "__error",
      error: new GatewayError("AWS Quick account reached its usage limit (quota_exhausted).", 402, "quota_exhausted"),
    });
    try {
      ws.close();
    } catch { }
  };

  const buildContentFilterError = (rawDetail = ""): GatewayError => {
    const detailSuffix = rawDetail ? ` [upstream: ${rawDetail}]` : "";
    return new GatewayError(
      `AWS Quick upstream content filter blocked this reply (content_filtered${detailSuffix}). Rephrase or start a new chat. / 上游 AWS Quick 内容安全审核拦截了本次回复${detailSuffix}，请调整措辞或新开会话。`,
      400,
      "content_filter",
    );
  };

  const abortPseudo200ContentFilter = (allowParkWs = true) => {
    clearAllStreamTimers();
    ended = true;
    contentFilterPrefixBuf = "";
    pendingRoutedThinking = null;
    const gatewayErr = buildContentFilterError("BUILT_IN automated check");
    push({ type: "__error", error: gatewayErr });
    if (
      allowParkWs &&
      warmPool.isPrimarySharedWs(slotId, ws) &&
      ws.readyState === WebSocket.OPEN &&
      warmPool.releaseUntouchedWs(slotId, ws)
    ) {
      wsParked = true;
    } else {
      safeCloseWs();
    }
  };

  const flushPendingRoutedThinking = () => {
    if (pendingRoutedThinking) {
      const text = pendingRoutedThinking;
      pendingRoutedThinking = null;
      emittedRoutedThinkingToClient = true;
      push({ type: "thinking", text });
    }
  };

  const flushAggregatedTurnUsage = () => {
    if (usageRecordedForTurn) return;
    const metrics = proto.buildFinalMetrics();
    if (!metrics) return;
    usageRecordedForTurn = true;
    usageTracker.recordTurn({
      apiKey,
      modelId: metrics.resolvedModel ? `${selection.model} (${metrics.resolvedModel})` : selection.model,
      mode: execMode,
      metrics: {
        inputTokens: metrics.inputTokens,
        outputTokens: metrics.outputTokens,
        cacheReadTokens: metrics.cacheReadTokens,
        cacheWriteTokens: metrics.cacheWriteTokens,
        ...(metrics.totalTokens !== undefined ? { totalTokens: metrics.totalTokens } : {}),
        ...(metrics.contextWindow !== undefined ? { contextWindow: metrics.contextWindow } : {}),
        ...(metrics.contextPercent !== undefined ? { contextPercent: metrics.contextPercent } : {}),
      },
    });
    push({ type: "usage", metrics });
  };

  let hijackGuardActive = Boolean(guardFastCloudToolHijack);
  let hijackGuardBuf = "";
  const HIJACK_GUARD_MAX_BUFFER_CHARS = selection.agentMode === "fast" ? 600 : 240;
  const stopMatcher =
    turn.stopSequences && turn.stopSequences.length > 0 ? new StopSequenceMatcher(turn.stopSequences) : null;

  const maxTokensLimit =
    typeof turn.maxTokens === "number" && Number.isFinite(turn.maxTokens) && turn.maxTokens > 0
      ? Math.floor(turn.maxTokens)
      : 0;
  let emittedOutputTokenWeight = 0;

  const charTokenWeight = (code: number): number => {
    if (code <= 0x7f) return 0.26;
    return 1.25;
  };
  const chunkTokenWeight = (text: string): number => {
    let w = 0;
    for (let i = 0; i < text.length; i++) {
      w += charTokenWeight(text.charCodeAt(i));
    }
    return w;
  };
  const sliceToTokenBudget = (text: string, budget: number): string => {
    if (budget <= 0 || !text) return "";
    let acc = 0;
    let end = 0;
    for (let i = 0; i < text.length; i++) {
      const code = text.charCodeAt(i);
      const w = charTokenWeight(code);
      if (acc + w > budget && end > 0) break;
      acc += w;
      end = i + 1;
      if (code >= 0xd800 && code <= 0xdbff && i + 1 < text.length) {
        i += 1;
        end = i + 1;
      }
      if (acc >= budget) break;
    }
    return text.slice(0, end);
  };

  const finalizeMaxTokensLimit = (): void => {
    if (ended) return;
    clearAllStreamTimers();
    hijackGuardActive = false;
    hijackGuardBuf = "";
    usageLimitPrefixBuf = "";
    contentFilterPrefixBuf = "";
    pendingRoutedThinking = null;
    if (!usageRecordedForTurn) {
      const cappedOut = Math.min(maxTokensLimit, Math.max(1, Math.round(emittedOutputTokenWeight)));
      const estMetrics = {
        inputTokens: Math.max(1, turn.estimatedInputTokens || 1),
        outputTokens: cappedOut,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        ...(resolvedModelId ? { resolvedModel: resolvedModelId } : {}),
      };
      usageRecordedForTurn = true;
      usageTracker.recordTurn({
        apiKey,
        modelId: estMetrics.resolvedModel ? `${selection.model} (${estMetrics.resolvedModel})` : selection.model,
        mode: execMode,
        metrics: estMetrics,
      });
      push({ type: "usage", metrics: estMetrics });
    }
    ended = true;
    if (ws.readyState === WebSocket.OPEN) {
      sendStopGenerationAndGracefulCleanup(250, warmPool.isPrimarySharedWs(slotId, ws));
    } else {
      safeCloseWs();
    }
    push({ type: "done", stopReason: "length" });
  };

  const emitTextWithMaxTokens = (text: string): boolean => {
    if (!text || ended) return ended;
    if (maxTokensLimit > 0 && !hasEmittedToolCall) {
      const remaining = maxTokensLimit - emittedOutputTokenWeight;
      const w = chunkTokenWeight(text);
      if (w >= remaining) {
        const part = sliceToTokenBudget(text, remaining);
        if (part) {
          hasEmittedText = true;
          assistantOutputText += part;
          emittedOutputTokenWeight += chunkTokenWeight(part);
          push({ type: "text", text: part });
        }
        finalizeMaxTokensLimit();
        return true;
      }
      emittedOutputTokenWeight += w;
    }
    hasEmittedText = true;
    assistantOutputText += text;
    push({ type: "text", text });
    return false;
  };

  const finalizeStopSequenceMatch = (matched: string): void => {
    if (ended) return;
    clearAllStreamTimers();
    hijackGuardActive = false;
    hijackGuardBuf = "";
    usageLimitPrefixBuf = "";
    contentFilterPrefixBuf = "";
    pendingRoutedThinking = null;
    if (!usageRecordedForTurn) {
      flushAggregatedTurnUsage();
      if (!usageRecordedForTurn) {
        const estMetrics = {
          inputTokens: Math.max(1, turn.estimatedInputTokens || 1),
          outputTokens: Math.max(1, Math.ceil(assistantOutputText.length / 4)),
          cacheReadTokens: 0,
          cacheWriteTokens: 0,
          ...(resolvedModelId ? { resolvedModel: resolvedModelId } : {}),
        };
        usageRecordedForTurn = true;
        usageTracker.recordTurn({
          apiKey,
          modelId: estMetrics.resolvedModel ? `${selection.model} (${estMetrics.resolvedModel})` : selection.model,
          mode: execMode,
          metrics: estMetrics,
        });
        push({ type: "usage", metrics: estMetrics });
      }
    }
    ended = true;
    // Stop upstream generation to save quota while preserving Primary Shared WS for unrelated warm sessions,
    // and intentionally skip parking this truncated thread so Turn 2 never diverges from server history.
    if (ws.readyState === WebSocket.OPEN) {
      sendStopGenerationAndGracefulCleanup(250, warmPool.isPrimarySharedWs(slotId, ws));
    } else {
      safeCloseWs();
    }
    push({ type: "done", stopReason: "stop_sequence", stopSequence: matched });
  };

  const emitAssistantTextChunk = (chunk: string): boolean => {
    if (!chunk || ended) return ended;
    if (!stopMatcher) {
      return emitTextWithMaxTokens(chunk);
    }
    const res = stopMatcher.feed(chunk);
    if (res.emit) {
      if (emitTextWithMaxTokens(res.emit)) return true;
    }
    if (res.matched !== undefined) {
      finalizeStopSequenceMatch(res.matched);
      return true;
    }
    return false;
  };

  const flushStopMatcherTail = (): void => {
    if (!stopMatcher || ended) return;
    const tail = stopMatcher.flush();
    if (tail) {
      if (emitTextWithMaxTokens(tail)) return;
    }
    const matchedAtEof = stopMatcher.getMatched();
    if (matchedAtEof !== undefined) {
      finalizeStopSequenceMatch(matchedAtEof);
    }
  };

  const flushHijackGuardBuffer = (): boolean => {
    if (!hijackGuardActive && !hijackGuardBuf) return false;
    hijackGuardActive = false;
    if (!hijackGuardBuf) return false;
    const flushed = hijackGuardBuf;
    hijackGuardBuf = "";
    flushPendingRoutedThinking();
    return emitAssistantTextChunk(flushed);
  };

  const abortForCloudToolHijack = (reason: string): void => {
    clearAllStreamTimers();
    ended = true;
    hijackGuardActive = false;
    hijackGuardBuf = "";
    usageLimitPrefixBuf = "";
    contentFilterPrefixBuf = "";
    pendingRoutedThinking = null;
    if (ws.readyState === WebSocket.OPEN) {
      sendStopGenerationAndGracefulCleanup(150, warmPool.isPrimarySharedWs(slotId, ws));
    } else {
      safeCloseWs();
    }
    push({
      type: "__error",
      error: new GatewayError(reason, 502, "cloud_tool_hijack"),
    });
  };

  const emitPostGuardText = (textPart: string): boolean => {
    if (!textPart || ended) return ended;
    if (hijackGuardActive) {
      hijackGuardBuf += textPart;
      if (hijackGuardBuf.length >= HIJACK_GUARD_MAX_BUFFER_CHARS) {
        return flushHijackGuardBuffer();
      }
      return false;
    }
    flushPendingRoutedThinking();
    return emitAssistantTextChunk(textPart);
  };

  const emitContentFilterGuarded = (textPart: string): boolean => {
    if (!textPart || ended) return ended;
    if (!contentFilterPrefixChecked) {
      contentFilterPrefixBuf += textPart;
      const mightBeBuiltInFilter =
        contentFilterPrefixBuf.length <= 240 &&
        (isPseudo200ContentFilterPrefix(contentFilterPrefixBuf) ||
          isPseudo200ContentFilterText(contentFilterPrefixBuf));
      if (mightBeBuiltInFilter) return false;
      contentFilterPrefixChecked = true;
      const flushed = contentFilterPrefixBuf;
      contentFilterPrefixBuf = "";
      return emitPostGuardText(flushed);
    }
    return emitPostGuardText(textPart);
  };

  const emitGuardedText = (chunk: string): boolean => {
    if (!chunk || ended) return ended;
    if (!usageLimitChecked) {
      usageLimitPrefixBuf += chunk;
      const mightBePseudoLimit =
        usageLimitPrefixBuf.length <= 160 &&
        (isPseudo200UsageLimitPrefix(usageLimitPrefixBuf) || isPseudo200UsageLimitText(usageLimitPrefixBuf));
      if (mightBePseudoLimit) return false;
      usageLimitChecked = true;
      const flushed = usageLimitPrefixBuf;
      usageLimitPrefixBuf = "";
      return emitContentFilterGuarded(flushed);
    }
    return emitContentFilterGuarded(chunk);
  };

  const rawToolChoiceObjForStream =
    turn.rawBody?.tool_choice && typeof turn.rawBody.tool_choice === "object"
      ? (turn.rawBody.tool_choice as { disable_parallel_tool_use?: unknown })
      : undefined;
  const singleToolOnly =
    turn.rawBody?.parallel_tool_calls === false ||
    rawToolChoiceObjForStream?.disable_parallel_tool_use === true;
  const allowedStreamToolIndices = new Set<number>();
  const completedStreamToolCalls: import("./types.js").NormalizedToolCall[] = [];
  let trimmedParallelToolCalls = false;
  let hasEmittedToolCall = false;

  const flushBufferedTextBeforeToolCall = (): boolean => {
    if (flushHijackGuardBuffer()) return true;
    if (usageLimitPrefixBuf || contentFilterPrefixBuf) {
      usageLimitChecked = true;
      contentFilterPrefixChecked = true;
      flushPendingRoutedThinking();
      const flushed = usageLimitPrefixBuf + contentFilterPrefixBuf;
      usageLimitPrefixBuf = "";
      contentFilterPrefixBuf = "";
      if (flushed && emitAssistantTextChunk(flushed)) return true;
    } else {
      usageLimitChecked = true;
      contentFilterPrefixChecked = true;
      flushPendingRoutedThinking();
    }
    const pendingUi = uiTagSanitizer.flush();
    if (pendingUi && emitAssistantTextChunk(pendingUi)) return true;
    flushStopMatcherTail();
    return ended;
  };

  const emitStreamingToolEvents = (
    toolEvents: readonly StreamingToolCallEvent[],
    onBeforeToolStart?: () => void,
  ) => {
    for (const te of toolEvents) {
      if (ended) return;
      if (te.kind === "tool_call_start") {
        if (singleToolOnly && allowedStreamToolIndices.size >= 1) {
          trimmedParallelToolCalls = true;
          continue;
        }
        allowedStreamToolIndices.add(te.index);
        onBeforeToolStart?.();
        if (flushBufferedTextBeforeToolCall()) return;
        hasEmittedToolCall = true;
        push({ type: "tool_call_start", index: te.index, id: te.id, name: te.name });
      } else if (te.kind === "tool_call_delta") {
        if (!allowedStreamToolIndices.has(te.index)) continue;
        push({ type: "tool_call_delta", index: te.index, id: te.id, argumentsDelta: te.argumentsDelta });
      } else if (te.kind === "tool_call_end") {
        if (!allowedStreamToolIndices.has(te.index)) continue;
        completedStreamToolCalls.push(te.call);
        push({ type: "tool_call_end", index: te.index, call: te.call });
      }
    }
  };

  const finalizeTurn = (realThreadId: string, allowParkWs = true) => {
    if (ended) return;
    clearAllStreamTimers();
    if (usageLimitPrefixBuf) {
      if (!sawRealThinking && !hasEmittedToolCall && isPseudo200UsageLimitText(usageLimitPrefixBuf)) {
        usageLimitPrefixBuf = "";
        pendingRoutedThinking = null;
        abortPseudo200QuotaLimit();
        return;
      }
      usageLimitChecked = true;
      const flushed = usageLimitPrefixBuf;
      usageLimitPrefixBuf = "";
      contentFilterPrefixBuf = flushed + contentFilterPrefixBuf;
    } else {
      usageLimitChecked = true;
    }
    if (contentFilterPrefixBuf) {
      if (!hasEmittedToolCall && isPseudo200ContentFilterText(contentFilterPrefixBuf)) {
        abortPseudo200ContentFilter(allowParkWs);
        return;
      }
      contentFilterPrefixChecked = true;
      const flushed = contentFilterPrefixBuf;
      contentFilterPrefixBuf = "";
      if (hijackGuardActive) {
        hijackGuardBuf += flushed;
      } else {
        flushPendingRoutedThinking();
        if (emitAssistantTextChunk(flushed)) return;
      }
    } else {
      contentFilterPrefixChecked = true;
      if (!hijackGuardActive) {
        flushPendingRoutedThinking();
      }
    }
    let stopReason: "stop" | "tool_calls" = "stop";
    let emittedToolCalls: Array<{ id: string; name: string }> = [];
    const finalOrdered = toolFilter ? toolFilter.flushIncremental().ordered : [];
    const hasFinalToolEvents = finalOrdered.some((item) => item.kind !== "text");
    if (hijackGuardActive && completedStreamToolCalls.length === 0 && !hasFinalToolEvents) {
      let deferredTail = "";
      for (const item of finalOrdered) {
        if (item.kind === "text") {
          const cleanRem = uiTagSanitizer.feed(item.text);
          if (cleanRem) deferredTail += cleanRem;
        }
      }
      const tailText = uiTagSanitizer.flush();
      if (tailText) deferredTail += tailText;
      if (isLikelyCloudToolHijackReply(hijackGuardBuf + deferredTail)) {
        abortForCloudToolHijack("AWS Quick fast mode emitted cloud-tool hijack refusal instead of client <tool_call>.");
        return;
      }
      if (flushHijackGuardBuffer()) return;
      if (deferredTail && emitAssistantTextChunk(deferredTail)) return;
    } else {
      if (flushHijackGuardBuffer()) return;
      for (const item of finalOrdered) {
        if (ended) return;
        if (item.kind === "text") {
          const cleanRem = uiTagSanitizer.feed(item.text);
          if (cleanRem && emitAssistantTextChunk(cleanRem)) return;
        } else {
          emitStreamingToolEvents([item]);
        }
      }
      const tailText = uiTagSanitizer.flush();
      if (tailText && emitAssistantTextChunk(tailText)) return;
    }
    flushStopMatcherTail();
    if (ended) return;
    if (pendingLateRoutingCorrection) {
      const corrected = pendingLateRoutingCorrection;
      pendingLateRoutingCorrection = null;
      push({
        type: "thinking",
        text: `\n[AWS Quick] actual_routed=${corrected}\n`,
        lateRoutingCorrection: true,
        actualRoutedModel: corrected,
      });
    }
    if (completedStreamToolCalls.length > 0) {
      emittedToolCalls = completedStreamToolCalls.map((tc) => {
        const matchedTool = turn.tools.find((t) => t.name === tc.name || t.wireName === tc.name);
        return { id: tc.id, name: matchedTool?.name || tc.name };
      });
      stopReason = "tool_calls";
    }
    flushAggregatedTurnUsage();
    let parkedForReuse = false;
    const effectiveFinishThreadId = activeKernelThreadId || realThreadId;
    const defaultWindow = 1_000_000;
    const effectiveContextWindow = proto.getMaxContextWindow() > 0 ? proto.getMaxContextWindow() : defaultWindow;
    const nearUpstreamContextLimit =
      proto.getMaxContextPercent() >= 80 ||
      proto.getMaxTotalTokens() >= Math.floor(effectiveContextWindow * 0.8);
    const cloudWorkspaceHijacked =
      turn.tools.length > 0 &&
      turn.toolChoice !== "none" &&
      completedStreamToolCalls.length === 0 &&
      (/qw-file:\/\/workspace\//i.test(assistantOutputText) ||
        isLikelyCloudToolHijackReply(assistantOutputText) ||
        isLikelySoftRefusal(assistantOutputText));
    const hasUnparsedNonStreamBareFence =
      !turn.stream &&
      turn.tools.length > 0 &&
      turn.toolChoice !== "none" &&
      completedStreamToolCalls.length === 0 &&
      /(?:^|\n)[`~]{3,}[ \t]*\n[ \t]*<tool_call>[\s\S]*?<\/tool_call>[ \t]*\n[`~]{3,}[ \t]*$/i.test(
        assistantOutputText.trim(),
      );
    // When `parallel_tool_calls: false` / `disable_parallel_tool_use: true` trimmed extra tool calls,
    // skip parking this thread so Turn 2 replays the exact single-tool history instead of diverging
    // from the upstream thread (which still remembers attempting the dropped parallel tool call).
    if (
      turn.currentInputPrefixHash &&
      !trimmedParallelToolCalls &&
      !hasUnparsedNonStreamBareFence &&
      (completedStreamToolCalls.length > 0 || !isLikelySoftRefusal(assistantOutputText)) &&
      !cloudWorkspaceHijacked &&
      !nearUpstreamContextLimit &&
      intermediateChunkChars <= 96 &&
      !intermediateChunkCloudToolUsed
    ) {
      const nextHashes: string[] = [];
      if (stopReason === "stop" && assistantOutputText.trim().length > 0) {
        nextHashes.push(extendHashWithAssistantTurn(turn.currentInputPrefixHash, assistantOutputText));
      } else if (stopReason === "tool_calls" && emittedToolCalls.length > 0) {
        nextHashes.push(
          extendHashWithAssistantTurn(turn.currentInputPrefixHash, assistantOutputText, emittedToolCalls),
        );
        if (assistantOutputText.trim().length > 0) {
          nextHashes.push(extendHashWithAssistantTurn(turn.currentInputPrefixHash, "", emittedToolCalls));
        }
      }
      if (nextHashes.length > 0) {
        ws.off("message", onWsMessage);
        ws.off("error", onWsError);
        ws.off("close", onWsClose);
        // Guard `editKey` registration against theoretical shared-API-key Turn-1 collisions:
        // only enable native `edit_message` Retry/Edit when the caller supplies an explicit session
        // identifier (`hdr_`/`pck_`/`meta_`/`usr_`, i.e. not implicit first-message `anc_`) OR the
        // conversation already spans >= 2 completed prior assistant turns.
        const hasExplicitSessionKey = Boolean(turn.conversationKey) && !/(?:^|:)anc_/.test(turn.conversationKey!);
        const allowEditKey = hasExplicitSessionKey || (turn.priorAssistantTurns ?? 0) >= 2;
        parkedForReuse = warmPool.park({
          scope: turn.scope,
          conversationKey: turn.conversationKey,
          slotId,
          isIncognito,
          ...(chatAgentId ? { chatAgentId } : {}),
          ...(warmGeneration !== undefined ? { expectedGeneration: warmGeneration } : {}),
          prefixHashes: nextHashes,
          ...(totalChunks === 1 && lastSentMessageId && turn.priorPrefixHash && !isInternalHelperCall && allowEditKey
            ? { editPrefixHash: turn.priorPrefixHash, lastUserMessageId: lastSentMessageId }
            : {}),
          threadId: effectiveFinishThreadId,
          rootThreadId: effectiveRootThreadId,
          priority: isWarmIncremental || turn.estimatedInputTokens >= 1_500 ? 2 : 1,
          ...(hasThreadAttachments || attachments.length > 0 ? { hasAttachments: true } : {}),
          ...(allowParkWs
            ? {
              ws,
              outpostId,
              encodeFrame,
              sharedHandleMeta: {
                decodeFrame,
                surfaceType,
                appVersion,
                surfaceName,
                ...(actorArn ? { actorArn } : {}),
              },
              apiKey,
              proxyUrl,
              lastAckSeq: proto.getLastAckSequence(),
            }
            : {}),
        });
      }
    }
    let reclaimedPrimary = false;
    if (!parkedForReuse && allowParkWs && warmPool.isPrimarySharedWs(slotId, ws)) {
      reclaimedPrimary = warmPool.releaseUntouchedWs(slotId, ws);
    }
    wsParked = parkedForReuse || reclaimedPrimary;
    ended = true;
    push({ type: "done", stopReason });
    if (!parkedForReuse && !reclaimedPrimary) {
      safeCloseWs();
    }
  };

  let intermediateChunkChars = 0;
  let intermediateChunkCloudToolUsed = false;
  let intermediateChunkTextBuf = "";

  const sendChunkMessage = (idx: number) => {
    if (ws.readyState !== WebSocket.OPEN || ended) return;
    const isFinal = idx >= totalChunks - 1;
    awaitingChunkAck = !isFinal;
    intermediateChunkTextBuf = "";
    const chunkText =
      totalChunks === 1
        ? chunks[idx]!
        : isFinal
          ? `[Context segment ${idx + 1}/${totalChunks} — final segment.]\n\n${chunks[idx]!}`
          : `[Context segment ${idx + 1}/${totalChunks} uploaded; awaiting remaining segments. Reply "OK" only and wait for the final segment.]\n\n${chunks[idx]!}`;
    const msgId = `msg-${crypto.randomUUID().replace(/-/g, "").slice(0, 8)}`;
    if (isFinal) {
      lastSentMessageId = msgId;
      cumulativeNoOutputStartedAt = 0;
      onFinalChunkDispatched?.();
    }
    touchIdleTimer();
    const frame = buildOutboundChatFrame({
      chunkText,
      msgId,
      isFinal,
      isInternalRephraseCall: isInternalHelperCall,
      webSearchEnabled,
      turn,
      agentMode: selection.agentMode,
      canonicalModel: selection.model,
      thinkingEffort: selection.thinkingEffort,
      explicitThinkingEffort: selection.explicitThinkingEffort,
      chatAgentId,
      effectiveCustomPrompt,
      attachments,
      surfaceType,
      outpostId,
      appVersion,
      surfaceName,
      threadId,
      isIncognito,
      hasThreadAttachments,
      ...(editBranch && totalChunks === 1 && isFinal ? { editBranch } : {}),
    });
    try {
      ws.send(encodeFrame(frame));
    } catch (sendErr) {
      onWsError(sendErr instanceof Error ? sendErr : new Error(String(sendErr)));
    }
  };

  const triggerInitialSend = () => {
    if (initialChunkSent || ended) return;
    initialChunkSent = true;
    if (handshakeTimer) {
      clearTimeout(handshakeTimer);
      handshakeTimer = null;
    }
    sendChunkMessage(0);
  };

  let missedPongs = 0;
  let thinkingOnlyStartedAt = 0;
  let cumulativeNoOutputStartedAt = 0;
  // Cap continuous thinking-only loops AND monotonic cumulative zero-output loops (never reset by
  // thinking_complete / cloud tool_start / tool_result; cleared only on non-empty text_delta or tool_call).
  // Respects user-configured `RUN_IDLE_TIMEOUT_MS` (default 600s) in production, and guarantees at least 120s
  // when high/max extended thinking must also read large OOB attachments (PK-4 empirical finding on 225KB).
  const isDeepThinkingWithAttachments =
    attachments.length > 0 && (selection.thinkingEffort === "high" || selection.thinkingEffort === "max");
  const baseThinkingOnlyMs = runIdleTimeoutMs > 0 ? runIdleTimeoutMs : 600_000;
  const maxThinkingOnlyMs =
    isDeepThinkingWithAttachments && runIdleTimeoutMs >= 5_000
      ? Math.min(runMaxTimeoutMs, Math.max(baseThinkingOnlyMs, 120_000))
      : baseThinkingOnlyMs;
  const maxCumulativeNoOutputMs =
    runIdleTimeoutMs > 0 && runIdleTimeoutMs < 5_000
      ? Math.min(runMaxTimeoutMs, runIdleTimeoutMs * 3)
      : Math.min(runMaxTimeoutMs, maxThinkingOnlyMs);
  const checkCumulativeNoOutputCap = (): boolean => {
    if (hasEmittedText || hasEmittedToolCall) return false;
    const now = Date.now();
    if (!cumulativeNoOutputStartedAt) {
      cumulativeNoOutputStartedAt = now;
      return false;
    }
    if (now - cumulativeNoOutputStartedAt > maxCumulativeNoOutputMs) {
      clearAllStreamTimers();
      ended = true;
      push({
        type: "__error",
        error: new GatewayError(
          `AWS Quick produced no assistant text or tool call after ${Math.round(maxCumulativeNoOutputMs / 1000)}s of internal thinking/cloud-tool activity.`,
          504,
          "timeout_error",
        ),
      });
      try {
        ws.terminate();
      } catch { }
      return true;
    }
    return false;
  };
  const onWsPong = () => {
    missedPongs = 0;
    clearStandbyLivenessTimer();
  };
  ws.on("pong", onWsPong);

  const startTurnPing = () => {
    clearPing();
    missedPongs = 0;
    pingTimer = setInterval(() => {
      if (ws.readyState === WebSocket.OPEN && !ended) {
        if (missedPongs >= 2) {
          clearAllStreamTimers();
          ended = true;
          push({ type: "__error", error: new GatewayError("AWS Quick WebSocket heartbeat timed out (no pong).", 504, "timeout_error") });
          try {
            ws.terminate();
          } catch { }
          return;
        }
        missedPongs += 1;
        try {
          ws.ping();
          const ack = proto.getLastAckSequence();
          ws.send(encodeFrame({ type: "ping", payload: { timestamp: Date.now(), ...(ack ? { ack } : {}) } }));
        } catch (pingErr) {
          clearAllStreamTimers();
          ended = true;
          push({
            type: "__error",
            error: new GatewayError(
              `AWS Quick WebSocket ping failed: ${pingErr instanceof Error ? pingErr.message : String(pingErr)}`,
              502,
              "upstream_error",
            ),
          });
          try {
            ws.terminate();
          } catch { }
        }
      }
    }, 25_000);
    pingTimer.unref?.();
  };

  const EMPTY_RECV_BUF = Buffer.alloc(0);
  const rawThinkingObj =
    turn.rawBody?.thinking && typeof turn.rawBody.thinking === "object"
      ? (turn.rawBody.thinking as { type?: unknown; budget_tokens?: unknown })
      : undefined;
  const rawReasoningObj =
    turn.rawBody?.reasoning && typeof turn.rawBody.reasoning === "object"
      ? (turn.rawBody.reasoning as { effort?: unknown })
      : undefined;
  const rawOutputCfgObj =
    turn.rawBody?.output_config && typeof turn.rawBody.output_config === "object"
      ? (turn.rawBody.output_config as { effort?: unknown })
      : undefined;
  const isOffToken = (v: unknown): boolean => {
    if (typeof v !== "string") return false;
    const k = v.trim().toLowerCase();
    return k === "none" || k === "off" || k === "disabled" || k === "false";
  };
  const hasClientToolsForEffort = turn.tools.length > 0 && turn.toolChoice !== "none";
  const effectiveWireThinkingEffort =
    resolveEffectiveThinkingEffort({
      agentMode: selection.agentMode,
      thinkingEffort: selection.thinkingEffort,
      explicitThinkingEffort: selection.explicitThinkingEffort,
      hasClientTools: hasClientToolsForEffort,
      isFinal: true,
      isInternalRephraseCall: isInternalHelperCall,
      rawBody: turn.rawBody,
      requestedModel: turn.requestedModel,
      canonicalModel: selection.model,
    }) || selection.thinkingEffort || "off";
  const explicitThinkingDisabled =
    isOffToken(rawThinkingObj?.type) ||
    (typeof rawThinkingObj?.budget_tokens === "number" && rawThinkingObj.budget_tokens <= 0) ||
    turn.rawBody?.thinking === false ||
    turn.rawBody?.reasoning === false ||
    turn.rawBody?.reasoning === null ||
    turn.rawBody?.enable_thinking === false ||
    isOffToken(turn.rawBody?.reasoning_effort) ||
    isOffToken(turn.rawBody?.effort) ||
    isOffToken(rawReasoningObj?.effort) ||
    isOffToken(rawOutputCfgObj?.effort) ||
    /(?:\[effort=off\]|\(off\)|-off)$/i.test(turn.requestedModel.trim()) ||
    Boolean(selection.explicitThinkingEffort && selection.thinkingEffort === "off");
  const suppressDownstreamThinking =
    routedThinkingMode !== "always" && explicitThinkingDisabled;
  const canEmitRoutedThinking = (hasRealThinkingDelta = false) =>
    !suppressRoutedHeader &&
    !isInternalHelperCall &&
    routedThinkingMode !== "false" &&
    (routedThinkingMode === "always" ||
      (!suppressDownstreamThinking && hasRealThinkingDelta)) &&
    !emittedRoutedModel &&
    !hasEmittedText;
  const formatRoutedHeaderLine = (modelName?: string, isExact = true) => {
    const routedPart = modelName
      ? (isExact ? ` · routed=${modelName}` : ` · routed≈${modelName}`)
      : "";
    const leadSep = prependThinkingRetrySeparator ? "\n\n" : "";
    return `${leadSep}[AWS Quick] mode=${selection.agentMode} · effort=${effectiveWireThinkingEffort}${routedPart}\n`;
  };
  const emitOrDeferRoutedThinking = (modelName?: string, isExact = true) => {
    emittedRoutedModel = true;
    emittedRoutedModelName = modelName || undefined;
    emittedRoutedExact = Boolean(modelName && isExact);
    const line = formatRoutedHeaderLine(modelName, isExact);
    if (!usageLimitChecked) pendingRoutedThinking = line;
    else {
      emittedRoutedThinkingToClient = true;
      push({ type: "thinking", text: line });
    }
  };
  const advanceIntermediateChunk = (forChunkIdx: number) => {
    if (!awaitingChunkAck || advancingChunk || ended || activeChunkIndex !== forChunkIdx || activeChunkIndex >= totalChunks - 1) return;
    if (intermediateChunkTextBuf) {
      const chunkReply = intermediateChunkTextBuf;
      intermediateChunkTextBuf = "";
      if (isPseudo200UsageLimitText(chunkReply)) {
        abortPseudo200QuotaLimit();
        return;
      }
      if (isPseudo200ContentFilterText(chunkReply)) {
        abortPseudo200ContentFilter(false);
        return;
      }
    }
    awaitingChunkAck = false;
    clearPostUsageTimer();
    advancingChunk = true;
    chunkAdvanceTimer = setTimeout(() => {
      chunkAdvanceTimer = null;
      if (ended || activeChunkIndex !== forChunkIdx) {
        advancingChunk = false;
        return;
      }
      activeChunkIndex += 1;
      advancingChunk = false;
      sendChunkMessage(activeChunkIndex);
    }, 50);
  };

  const onWsMessage = (data: Buffer) => {
    if (ended) return;
    missedPongs = 0;
    clearStandbyLivenessTimer();
    let drainedMessages;
    try {
      recvBuf = appendWsRecvBuf(recvBuf, data);
      const { messages, consumed } = drainEventStream(recvBuf, 0);
      if (consumed > 0) {
        recvBuf = consumed >= recvBuf.length ? EMPTY_RECV_BUF : recvBuf.subarray(consumed);
      }
      drainedMessages = messages;
    } catch (err) {
      clearAllStreamTimers();
      ended = true;
      push({ type: "__error", error: err instanceof Error ? err : new Error(String(err)) });
      try {
        ws.close();
      } catch { }
      return;
    }

    for (const esMsg of drainedMessages) {
      if (ended) break;
      let decoded;
      try {
        decoded = decodeFrame(esMsg);
      } catch {
        continue;
      }
      if (!decoded) continue;
      if (decoded.type === "error") {
        clearAllStreamTimers();
        ended = true;
        push({ type: "__error", error: new GatewayError(`[${decoded.code}] ${decoded.message}`, 502, "upstream_error") });
        try {
          ws.close();
        } catch { }
        return;
      }

      const ev = chunkedAssembler.push(decoded.data);
      if (!ev) continue;

      proto.observeTransport(ev);
      const evType = String(ev.type || "");
      const payload = (ev.payload && typeof ev.payload === "object" ? ev.payload : {}) as Record<string, unknown>;
      const evScope = typeof ev.scope === "string" ? ev.scope.trim() : "";
      if (evScope === "task_stream") {
        continue;
      }
      const evThreadId = typeof ev.thread_id === "string" ? ev.thread_id.trim() : "";
      const payloadRootId =
        typeof payload.root_session_id === "string" ? payload.root_session_id.trim() : "";

      if (evType === "session_established" || evType === "connected") {
        if (evType === "connected" && oauthClientId) {
          const u = payload.user as Record<string, unknown> | undefined;
          if (u && typeof u === "object") {
            cacheOAuthUserIdentity(oauthClientId, {
              ...(typeof u.email === "string" ? { email: u.email } : {}),
              ...(typeof u.name === "string" ? { name: u.name } : {}),
              ...(typeof u.aws_account_id === "string" ? { accountId: u.aws_account_id } : {}),
            });
          }
        }
        if (!initialChunkSent) triggerInitialSend();
        continue;
      }

      // Adopt new branch IDs emitted during `edit_message` branching (`tree_sync` / `tree_delta` / `runs_updated`).
      if (
        editBranch &&
        evThreadId &&
        evThreadId.startsWith("branch-") &&
        (evType === "runs_updated" || evType === "tree_delta" || evType === "tree_sync" || evType === "message_start")
      ) {
        activeKernelThreadId = evThreadId;
      }

      // Strict per-thread S2C isolation: ignore any stale/late frames from another thread_id
      // so multiplexed/background sessions can never bleed into or terminate the active turn.
      if (
        evThreadId &&
        evThreadId !== threadId &&
        evThreadId !== activeKernelThreadId &&
        evThreadId !== effectiveRootThreadId &&
        evThreadId !== editBranch?.threadId &&
        !(payloadRootId && payloadRootId === effectiveRootThreadId) &&
        !(editBranch && evThreadId.startsWith("branch-"))
      ) {
        continue;
      }

      if (evType === "tree_sync" || evType === "tree_delta") {
        const syncInfo = TurnProtocolTracker.parseTreeSync(payload);
        if (syncInfo.activeBranchId) activeKernelThreadId = syncInfo.activeBranchId;
        if (syncInfo.rootSessionId) effectiveRootThreadId = syncInfo.rootSessionId;
        touchIdleTimer();
        continue;
      }

      if (evType === "keepalive" || evType === "status" || evType === "_transport_setup_ok") {
        // Transport-level heartbeats confirm socket liveness (missedPongs already reset),
        // but must NOT reset the content-progress idleTimer so silent upstream loops still time out.
        continue;
      }

      if (advancingChunk && evType !== "error" && evType !== "guardrail_blocked") continue;
      if (activeChunkIndex < totalChunks - 1) {
        const curIdx = activeChunkIndex;
        if (evType === "message_complete") {
          const chunkReply = intermediateChunkTextBuf;
          intermediateChunkTextBuf = "";
          if (chunkReply && isPseudo200UsageLimitText(chunkReply)) {
            abortPseudo200QuotaLimit();
            return;
          }
          if (chunkReply && isPseudo200ContentFilterText(chunkReply)) {
            abortPseudo200ContentFilter(false);
            return;
          }
          advanceIntermediateChunk(curIdx);
          continue;
        } else if (evType === "stream_ended" || evType === "turn_aborted" || evType === "session_end") {
          clearAllStreamTimers();
          ended = true;
          push({ type: "__error", error: new GatewayError(`AWS Quick terminated mid-chunk upload (${evType})`, 502, "upstream_error") });
          try {
            ws.close();
          } catch { }
          return;
        } else if (evType === "text_delta" || evType === "thinking_delta" || evType === "tool_start" || evType === "tool_progress" || evType === "tool_result") {
          touchIdleTimer();
          if (checkCumulativeNoOutputCap()) return;
          if (evType === "text_delta") {
            const deltaText = String(payload.delta || "");
            intermediateChunkChars += deltaText.trim().length;
            if (deltaText && intermediateChunkTextBuf.length < 512) {
              intermediateChunkTextBuf += deltaText.slice(0, 512 - intermediateChunkTextBuf.length);
            }
          } else if (evType === "tool_start" || evType === "tool_result") {
            intermediateChunkCloudToolUsed = true;
          }
          if (postUsageTimer) {
            clearPostUsageTimer();
            postUsageTimer = setTimeout(() => advanceIntermediateChunk(curIdx), 45_000);
          }
          continue;
        } else if (evType === "turn_usage") {
          touchIdleTimer();
          if (checkCumulativeNoOutputCap()) return;
          clearPostUsageTimer();
          postUsageTimer = setTimeout(() => advanceIntermediateChunk(curIdx), 45_000);
          continue;
        } else if (evType !== "error" && evType !== "guardrail_blocked") {
          continue;
        }
      }

      const rearmPostUsageIfNeeded = () => {
        if (proto.hasUsage() && !proto.hasActiveCloudTools()) {
          clearPostUsageTimer();
          const usageThreadId = String(ev.thread_id || threadId);
          postUsageTimer = setTimeout(() => finalizeTurn(usageThreadId, false), 20_000);
          postUsageTimer.unref?.();
        }
      };

      if (typeof payload.kernel_thread_id === "string" && payload.kernel_thread_id.trim()) {
        activeKernelThreadId = payload.kernel_thread_id.trim();
      }

      if (evType === "message_start" || evType === "text_complete") {
        touchIdleTimer();
        continue;
      }
      if (evType === "thinking_start") {
        clearPostUsageTimer();
        touchIdleTimer();
        if (checkCumulativeNoOutputCap()) return;
        proto.onThinkingStart();
        rearmPostUsageIfNeeded();
        continue;
      }
      if (evType === "thinking_complete") {
        clearPostUsageTimer();
        thinkingOnlyStartedAt = 0;
        touchIdleTimer();
        if (checkCumulativeNoOutputCap()) return;
        proto.onThinkingComplete();
        rearmPostUsageIfNeeded();
        continue;
      }
      if (evType === "tool_start") {
        clearPostUsageTimer();
        thinkingOnlyStartedAt = 0;
        touchIdleTimer();
        if (checkCumulativeNoOutputCap()) return;
        const cloudToolName =
          typeof payload.tool_name === "string"
            ? payload.tool_name
            : typeof payload.name === "string"
              ? payload.name
              : undefined;
        const emittedTextChars =
          assistantOutputText.length +
          usageLimitPrefixBuf.length +
          contentFilterPrefixBuf.length +
          hijackGuardBuf.length;
        // On streaming `smart`/`balanced` turns (0ms direct streaming, no downstream text holdback),
        // only abort with `cloud_tool_hijack` while `!hasEmittedText` so `engine.ts` is ALWAYS
        // guaranteed to catch it via `fast_cloud_hijack_retry` and NEVER leak raw `cloud_tool_hijack`
        // errors mid-stream to the client.
        const canEarlyStopCloudTool =
          hijackGuardActive ||
          (guardCloudToolStartEarlyStop && (!turn.stream ? emittedTextChars <= 8_192 : !hasEmittedText));
        if (
          !hasEmittedToolCall &&
          isCloudLocalHijackTool(cloudToolName) &&
          canEarlyStopCloudTool
        ) {
          abortForCloudToolHijack(
            `AWS Quick ${selection.agentMode} mode invoked cloud tool '${cloudToolName}' instead of client <tool_call>.`,
          );
          return;
        }
        proto.onCloudToolStart(
          typeof payload.tool_id === "string" ? payload.tool_id : undefined,
          cloudToolName,
        );
        continue;
      }
      if (evType === "tool_progress" || evType === "tool_arguments") {
        clearPostUsageTimer();
        thinkingOnlyStartedAt = 0;
        touchIdleTimer();
        if (checkCumulativeNoOutputCap()) return;
        continue;
      }
      if (evType === "tool_result" || evType === "tool_error") {
        clearPostUsageTimer();
        thinkingOnlyStartedAt = 0;
        touchIdleTimer();
        if (checkCumulativeNoOutputCap()) return;
        proto.onCloudToolResult(
          typeof payload.tool_id === "string" ? payload.tool_id : undefined,
          typeof payload.tool_name === "string" ? payload.tool_name : undefined,
        );
        rearmPostUsageIfNeeded();
        continue;
      }

      if (evType === "routing_decision") {
        touchIdleTimer();
        const routed = String(payload.resolved_model_id || payload.model_id || payload.model || "");
        if (routed) {
          resolvedModelId = routed;
          proto.setResolvedModel(routed);
          onResolvedModel?.(routed);
          if (canEmitRoutedThinking()) emitOrDeferRoutedThinking(routed, true);
        }
      } else if (evType === "text_delta") {
        clearPostUsageTimer();
        const delta = String(payload.delta || "");
        if (delta) {
          thinkingOnlyStartedAt = 0;
          cumulativeNoOutputStartedAt = 0;
          touchIdleTimer();
          const emitRoutedIfNeeded = () => {
            if (canEmitRoutedThinking()) {
              if (resolvedModelId) emitOrDeferRoutedThinking(resolvedModelId, true);
              else if (observedModelHint) emitOrDeferRoutedThinking(observedModelHint, false);
              else emitOrDeferRoutedThinking(undefined, false);
            }
          };
          if (toolFilter) {
            const inc = toolFilter.feedIncremental(delta);
            // Emit text and streaming tool events in EXACT chronological order so trailing text/newlines
            // after `</tool_call>` never prematurely close an active `tool_use` block before its final delta.
            for (const item of inc.ordered) {
              if (ended) return;
              if (item.kind === "text") {
                const emitText = uiTagSanitizer.feed(item.text);
                if (emitText) {
                  emitRoutedIfNeeded();
                  if (emitGuardedText(emitText)) return;
                }
              } else {
                emitStreamingToolEvents([item], emitRoutedIfNeeded);
              }
            }
          } else {
            const emitText = uiTagSanitizer.feed(delta);
            if (emitText) {
              emitRoutedIfNeeded();
              if (emitGuardedText(emitText)) return;
            }
          }
        }
        if (ended) return;
        rearmPostUsageIfNeeded();
      } else if (evType === "thinking_delta") {
        clearPostUsageTimer();
        const delta = String(payload.delta || "");
        if (delta) {
          touchIdleTimer();
          if (checkCumulativeNoOutputCap()) return;
          if (!thinkingOnlyStartedAt) thinkingOnlyStartedAt = Date.now();
          if (Date.now() - thinkingOnlyStartedAt > maxThinkingOnlyMs) {
            clearAllStreamTimers();
            ended = true;
            push({ type: "__error", error: new GatewayError("AWS Quick thinking stream stalled without producing output.", 504, "timeout_error") });
            try {
              ws.terminate();
            } catch { }
            return;
          }
          usageLimitChecked = true;
          if (canEmitRoutedThinking(true)) {
            if (resolvedModelId) emitOrDeferRoutedThinking(resolvedModelId, true);
            else if (observedModelHint) emitOrDeferRoutedThinking(observedModelHint, false);
            else emitOrDeferRoutedThinking(undefined, false);
          }
          const isFirstRealThinking = !sawRealThinking;
          sawRealThinking = true;
          flushPendingRoutedThinking();
          if (usageLimitPrefixBuf || contentFilterPrefixBuf) {
            const flushed = usageLimitPrefixBuf + contentFilterPrefixBuf;
            usageLimitPrefixBuf = "";
            contentFilterPrefixBuf = "";
            if (flushed.trim()) {
              contentFilterPrefixChecked = true;
              if (emitAssistantTextChunk(flushed)) return;
            }
          }
          if (!suppressDownstreamThinking) {
            let prefixedDelta =
              isFirstRealThinking && emittedRoutedThinkingToClient && !delta.startsWith("\n")
                ? `\n${delta}`
                : delta;
            if (
              isFirstRealThinking &&
              prependThinkingRetrySeparator &&
              !emittedRoutedThinkingToClient &&
              !prefixedDelta.startsWith("\n")
            ) {
              prefixedDelta = `\n\n${prefixedDelta}`;
            }
            if (maxTokensLimit > 0 && !hasEmittedToolCall) {
              const remaining = maxTokensLimit - emittedOutputTokenWeight;
              const w = chunkTokenWeight(prefixedDelta);
              if (w >= remaining) {
                const part = sliceToTokenBudget(prefixedDelta, remaining);
                if (part) {
                  emittedOutputTokenWeight += chunkTokenWeight(part);
                  push({ type: "thinking", text: part });
                }
                finalizeMaxTokensLimit();
                return;
              }
              emittedOutputTokenWeight += w;
            }
            push({ type: "thinking", text: prefixedDelta });
          }
        }
        rearmPostUsageIfNeeded();
      } else if (evType === "turn_usage") {
        touchIdleTimer();
        const inputTokens = Number(payload.input_tokens || 0);
        const outputTokens = Number(payload.output_tokens || 0);
        const cacheReadTokens = Number(payload.cache_read_tokens || 0);
        const cacheWriteTokens = Number(payload.cache_write_tokens || 0);
        const rawTotalTokens = Number(payload.total_tokens || 0);
        const contextWindow = Number(payload.context_window || 0);
        const rawContextPercent = Number(payload.context_percent || 0);
        const served = String(payload.resolved_model_id || payload.served_model_id || "");
        if (served) {
          resolvedModelId = served;
          onResolvedModel?.(served);
          if (canEmitRoutedThinking()) {
            emitOrDeferRoutedThinking(served, true);
          } else if (pendingRoutedThinking && !emittedRoutedThinkingToClient && !emittedRoutedExact) {
            pendingRoutedThinking = formatRoutedHeaderLine(served, true);
            emittedRoutedModelName = served;
            emittedRoutedExact = true;
          } else if (emittedRoutedThinkingToClient && !emittedRoutedExact && emittedRoutedModelName !== served) {
            emittedRoutedModelName = served;
            emittedRoutedExact = true;
            // Defer trailing correction until finalizeTurn() after toolFilter/uiTagSanitizer flush
            // so buffered tail text (e.g. closing ``` fence) or multi-step cloud tool text is never split.
            pendingLateRoutingCorrection = served;
          }
        }
        proto.recordTurnUsage({
          inputTokens,
          outputTokens,
          cacheReadTokens,
          cacheWriteTokens,
          totalTokens: rawTotalTokens,
          contextWindow,
          contextPercent: rawContextPercent,
          ...(resolvedModelId ? { resolvedModel: resolvedModelId } : {}),
        });
        if (!proto.hasActiveCloudTools() && (hasEmittedText || usageLimitPrefixBuf.length > 0 || contentFilterPrefixBuf.length > 0 || hijackGuardBuf.length > 0 || outputTokens > 0)) {
          clearPostUsageTimer();
          const usageThreadId = String(ev.thread_id || threadId);
          postUsageTimer = setTimeout(() => finalizeTurn(usageThreadId, false), 20_000);
        }
      } else if (evType === "message_complete" || evType === "stream_ended") {
        finalizeTurn(String(ev.thread_id || threadId), evType === "message_complete");
        return;
      } else if (evType === "turn_aborted" || evType === "session_end") {
        if (hasEmittedText || hasEmittedToolCall || usageLimitPrefixBuf.length > 0 || contentFilterPrefixBuf.length > 0 || hijackGuardBuf.length > 0) {
          finalizeTurn(String(ev.thread_id || threadId), false);
        } else {
          clearAllStreamTimers();
          ended = true;
          push({ type: "__error", error: new GatewayError(`AWS Quick ended turn unexpectedly (${evType})`, 502, "upstream_error") });
          try {
            ws.close();
          } catch { }
        }
        return;
      } else if (evType === "error" || evType === "guardrail_blocked") {
        clearAllStreamTimers();
        ended = true;
        const errCode = String(payload.error_code || "");
        const errText =
          typeof payload.error === "string" && payload.error.trim()
            ? payload.error
            : typeof payload.message === "string"
              ? payload.message
              : "";
        let gatewayErr: GatewayError;
        if (evType === "guardrail_blocked" || errCode === "content_filtered") {
          contentFilterPrefixBuf = "";
          pendingRoutedThinking = null;
          const rawDetail = [
            errCode && errCode !== "content_filtered" ? errCode : "",
            typeof payload.reason === "string" ? payload.reason.trim() : "",
            errText.trim(),
          ]
            .filter(Boolean)
            .join(" | ")
            .slice(0, 180);
          gatewayErr = buildContentFilterError(rawDetail);
        } else if (selection.agentMode === "advanced" && payload.turn_fatal === true) {
          gatewayErr = new GatewayError(
            "AWS Quick Advanced mode is not enabled on this account. Free-tier accounts should use quick-smart(Opus) or disable quick-advanced in Models.",
            403,
            "model_not_available",
          );
        } else if (errText) {
          gatewayErr = new GatewayError(
            `AWS Quick upstream error${errCode ? ` (${errCode})` : ""}: ${errText}`,
            502,
            "upstream_error",
          );
        } else {
          gatewayErr = new GatewayError(`${evType}: ${JSON.stringify(payload)}`, 502, "upstream_error");
        }
        push({ type: "__error", error: gatewayErr });
        try {
          ws.close();
        } catch { }
        return;
      }
    }
  };

  const onWsError = (err: Error) => {
    clearAllStreamTimers();
    if (!ended) {
      ended = true;
      push({ type: "__error", error: mapSdkError(err) });
    }
  };

  const onWsClose = (code: number, reason: Buffer) => {
    clearAllStreamTimers();
    if (!ended) {
      // If upstream already delivered usage & text/tool call (with no pending cloud tools) and dropped the
      // socket right before `turn_complete`, finalize cleanly instead of failing the turn with 502.
      if (proto.hasUsage() && !proto.hasActiveCloudTools() && (hasEmittedText || hasEmittedToolCall || usageLimitPrefixBuf.length > 0 || contentFilterPrefixBuf.length > 0 || hijackGuardBuf.length > 0)) {
        finalizeTurn(activeKernelThreadId || threadId, false);
        return;
      }
      ended = true;
      push({ type: "__error", error: new GatewayError(`WebSocket closed (${code}): ${reason.toString("utf8")}`, 502, "upstream_error") });
    }
  };

  let onWsOpen: (() => void) | null = null;
  ws.on("message", onWsMessage);
  ws.once("error", onWsError);
  ws.once("close", onWsClose);

  try {
    turn.signal?.addEventListener("abort", onAbort, { once: true });
    if (turn.signal?.aborted) onAbort();
    if (!ended && (ws.readyState === WebSocket.CLOSING || ws.readyState === WebSocket.CLOSED)) {
      clearAllStreamTimers();
      ended = true;
      push({ type: "__error", error: new GatewayError("WebSocket closed before turn dispatch", 502, "upstream_error") });
    }
    if (!ended && preBufferedFrames && preBufferedFrames.length > 0) {
      for (const frameBuf of preBufferedFrames) {
        if (!ended) onWsMessage(frameBuf);
      }
    }
    if (!ended) {
      if (isReusedOpenWs && ws.readyState === WebSocket.OPEN) {
        startTurnPing();
        if (isStandbyWs) {
          // Fast half-open proxy detection: probe immediately with a WS ping and fail over in <=10s
          // if neither a pong nor any upstream frame arrives (prevents 90s+ dead NAT socket stalls).
          try {
            ws.ping();
          } catch { }
          standbyLivenessTimer = setTimeout(() => {
            if (!ended) {
              clearAllStreamTimers();
              ended = true;
              push({
                type: "__error",
                error: new GatewayError("Adopted standby WebSocket unresponsive (half-open proxy socket).", 502, "upstream_error"),
              });
              try {
                ws.terminate();
              } catch { }
            }
          }, 10_000);
          standbyLivenessTimer.unref?.();
        }
        if (!initialChunkSent) triggerInitialSend();
      } else if (preSessionConnectSent && ws.readyState === WebSocket.OPEN) {
        startTurnPing();
        if (!initialChunkSent) {
          if (!isWeb) {
            triggerInitialSend();
          } else {
            handshakeTimer = setTimeout(() => {
              try {
                triggerInitialSend();
              } catch (sendErr) {
                onWsError(sendErr instanceof Error ? sendErr : new Error(String(sendErr)));
              }
            }, 200);
            handshakeTimer.unref?.();
          }
        }
      } else {
        const sendConnectAndSchedule = () => {
          onWsOpen = null;
          if (ended) return;
          try {
            ws.send(
              encodeFrame({
                type: "session_connect",
                payload: {
                  ...(actorArn ? { actor_id: actorArn } : {}),
                  surfaceType,
                  outpostId,
                  appVersion,
                  ...DESKTOP_CAPABILITIES,
                  ...(isIncognito ? { incognito: true } : {}),
                },
              }),
            );
            if (!isWeb) {
              ws.send(encodeFrame({ type: "federate_status", payload: {} }));
            }
            startTurnPing();
            if (!isWeb) {
              // Live-verified on AWS Quick desktop WS: pipelining `user_message` immediately after
              // `session_connect` + `federate_status` eliminates a full handshake RTT (~350-512ms).
              triggerInitialSend();
            } else {
              handshakeTimer = setTimeout(() => {
                try {
                  triggerInitialSend();
                } catch (sendErr) {
                  onWsError(sendErr instanceof Error ? sendErr : new Error(String(sendErr)));
                }
              }, 200);
              handshakeTimer.unref?.();
            }
          } catch (openSendErr) {
            onWsError(openSendErr instanceof Error ? openSendErr : new Error(String(openSendErr)));
          }
        };
        if (ws.readyState === WebSocket.OPEN) {
          sendConnectAndSchedule();
        } else {
          onWsOpen = sendConnectAndSchedule;
          ws.once("open", sendConnectAndSchedule);
        }
      }
    }

    while (true) {
      await waitNext();
      while (qHead < queue.length) {
        const item = queue[qHead++]!;
        if (qHead >= 64 && qHead === queue.length) {
          queue.length = 0;
          qHead = 0;
        }
        if (item.type === "__error") throw item.error;
        yield item;
        if (item.type === "done") return;
      }
      if (ended) return;
    }
  } finally {
    if (!deferActiveWsEndToDrain) {
      warmPool.trackActiveWsEnd(slotId);
    }
    clearAllStreamTimers();
    clearTimeout(timer);
    chunkedAssembler.clear();
    turn.signal?.removeEventListener("abort", onAbort);
    if (onWsOpen) {
      ws.off("open", onWsOpen);
      onWsOpen = null;
    }
    ws.off("pong", onWsPong);
    if (!deferredGraceClose) {
      ws.off("message", onWsMessage);
      ws.off("error", onWsError);
      ws.off("close", onWsClose);
      if (!wsParked) {
        safeCloseWs();
      }
    }
  }
}
