import { realpathSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { SDKModel } from "./aws-quick/types.js";
import { closeAllOAuthServers, isAccountSuspendedError, isPermanentOAuthRevocationError } from "./aws-quick/oauth-client.js";
import {
  assertDataDirWritable,
  findInsecurePlaceholderConfig,
  isDockerDataDirMounted,
  isPlaceholderSecret,
  loadConfigFromEnv,
  loadDotEnv,
} from "./core/config.js";
import { QuickExecutionEngine, mapSdkError, type AgentFactory } from "./core/engine.js";
import { UpstreamKeyPool } from "./core/key-pool.js";
import { GatewayError, type GatewayConfig, type GatewayStreamEvent } from "./core/types.js";
import {
  anthropicMessagesAdapter,
  estimateAnthropicTokens,
  formatAnthropicError
} from "./protocols/anthropic.js";
import type { ProtocolAdapter } from "./protocols/common.js";
import {
  formatOpenAiError,
  openAiChatAdapter,
  openAiResponsesAdapter
} from "./protocols/openai.js";
import { ClientGatewayKeyManager, type AuthenticatedClientIdentity } from "./services/client-keys.js";
import { ModelAccessController } from "./services/model-access.js";
import {
  contextWindowForModel,
  DEFAULT_MODEL_CREATED_UNIX,
  formatOpenAiModelList,
  listLiveModels,
  resolveEffectiveCapabilityModelId,
  resolveKnownModelId,
  resolveModelSelection,
  type ResolvedModelSelection,
} from "./services/model-catalog.js";
import { fetchAllAccountQuotas } from "./services/quota-service.js";
import { RequestTraceLogger, type RequestProtocolTag } from "./services/request-logger.js";
import { EXIT_CODE_SELF_UPDATE_RESTART } from "./services/self-updater.js";
import { readPackageVersion } from "./services/update-checker.js";
import { UsageLedger } from "./services/usage-ledger.js";
import { UsageTracker } from "./services/usage-tracker.js";
import { redactSecrets } from "./utils/hash.js";
import { classifyClient, sanitizeUserAgent } from "./utils/user-agent.js";
import { AdminAuthManager, AuthFailureThrottle, clientIpOf, isDirectLoopbackRequest } from "./web/admin-auth.js";
import { localizeAdminError, resolveAdminLang } from "./web/admin-i18n.js";
import { tryHandleWebAdminRoute } from "./web/admin-routes.js";

export interface GatewayServerOptions {
  config: GatewayConfig;
  agentFactory?: AgentFactory;
  modelListFetcher?: (apiKey: string) => Promise<SDKModel[]>;
  quotaHttpFetcher?: typeof fetch;
  sessionRpcFetcher?: typeof fetch;
  meFetcher?: NonNullable<Parameters<typeof fetchAllAccountQuotas>[1]>["meFetcher"];
  /** Optional override for the 10s delayed post-dispatch SSE keepalive threshold (primarily for deterministic tests). */
  flushEarlyDelayMs?: number;
  /** Optional override for the 25s post-lease max-wait SSE keepalive floor preventing 30s client/proxy 499s. */
  flushEarlyMaxTotalWaitMs?: number;
  /** Optional callback triggered after a verified Web Console self-update/rollback requests process restart. */
  requestSelfUpdateRestart?: () => void;
  /** Optional custom fetch used by Web Console self-update downloads (primarily for tests). */
  selfUpdateFetcher?: typeof fetch;
}

export interface GatewayServerInstance {
  server: http.Server;
  engine: QuickExecutionEngine;
  keyPool: UpstreamKeyPool;
  clientKeys: ClientGatewayKeyManager;
  modelAccess: ModelAccessController;
  usageTracker: UsageTracker;
  usageLedger: UsageLedger;
  traceLogger: RequestTraceLogger;
  close: () => Promise<void>;
}

const SSE_KEEPALIVE_INTERVAL_MS = 10_000;
const SSE_EARLY_FLUSH_BYTES = 16_384;

const SECURITY_HEADERS: Record<string, string> = {
  "x-frame-options": "DENY",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "x-robots-tag": "noindex, nofollow"
};

const PROTOCOL_ROUTES: Record<string, { adapter: ProtocolAdapter; tag: RequestProtocolTag }> = {
  "/v1/chat/completions": { adapter: openAiChatAdapter, tag: "openai-chat" },
  "/chat/completions": { adapter: openAiChatAdapter, tag: "openai-chat" },
  "/v1/responses": { adapter: openAiResponsesAdapter, tag: "openai-responses" },
  "/responses": { adapter: openAiResponsesAdapter, tag: "openai-responses" },
  "/v1/messages": { adapter: anthropicMessagesAdapter, tag: "anthropic-messages" },
  "/messages": { adapter: anthropicMessagesAdapter, tag: "anthropic-messages" }
};

function extractClientCredential(req: http.IncomingMessage): string {
  const auth = req.headers.authorization;
  if (typeof auth === "string") {
    const m = /^Bearer\s+(.+)$/i.exec(auth.trim());
    if (m?.[1]) return m[1].trim();
  }
  const xApiKey = req.headers["x-api-key"];
  if (typeof xApiKey === "string" && xApiKey.trim()) {
    return xApiKey.trim();
  }
  return "";
}

function normalizeRoutePath(rawUrl: string | undefined): string {
  let pathname: string;
  try {
    pathname = new URL(rawUrl || "/", "http://localhost").pathname;
  } catch {
    // Malformed request target (e.g. `//[`): treat as an unknown route instead of crashing the process.
    pathname = "/__invalid__";
  }
  const trimmed = pathname.replace(/\/+$/, "") || "/";
  if (trimmed.startsWith("/v1/v1/")) return trimmed.slice(3);
  return trimmed;
}

function isAdminSurfaceRoute(route: string, dashboardPath: string): boolean {
  return (
    route === dashboardPath ||
    route === "/dashboard" ||
    route.startsWith("/v1/admin") ||
    route === "/v1/quota" ||
    route === "/quota" ||
    route === "/v1/usage" ||
    route === "/usage"
  );
}

function assertJsonContentType(req: http.IncomingMessage): void {
  const raw = req.headers["content-type"];
  const ct = Array.isArray(raw) ? raw[0] : raw;
  if (!ct) return;
  const mime = ct.split(";")[0]?.trim().toLowerCase() ?? "";
  if (mime === "application/json" || mime.endsWith("+json")) return;
  throw new GatewayError("Content-Type must be application/json.", 415, "unsupported_media_type");
}

async function readJsonBody(req: http.IncomingMessage, res: http.ServerResponse, maxBytes: number): Promise<unknown> {
  const declared = Number.parseInt(String(req.headers["content-length"] ?? ""), 10);
  if (Number.isFinite(declared) && declared > maxBytes) {
    req.pause();
    res.once("finish", () => {
      if (!req.destroyed) req.destroy();
    });
    throw new GatewayError(`Request body exceeds limit of ${maxBytes} bytes.`, 413, "request_too_large");
  }
  assertJsonContentType(req);
  const chunks: Buffer[] = [];
  let total = 0;
  try {
    for await (const chunk of req) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += buf.length;
      if (total > maxBytes) {
        req.pause();
        res.once("finish", () => {
          if (!req.destroyed) req.destroy();
        });
        throw new GatewayError(`Request body exceeds limit of ${maxBytes} bytes.`, 413, "request_too_large");
      }
      chunks.push(buf);
    }
  } catch (err) {
    if (err instanceof GatewayError) throw err;
    throw new GatewayError("Failed to read request body.", 400, "invalid_request_error");
  }
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    throw new GatewayError("Malformed JSON request body.", 400, "invalid_json");
  }
}

function isAnthropicCaller(req: http.IncomingMessage): boolean {
  return Boolean(req.headers["anthropic-version"]) || (!req.headers.authorization && Boolean(req.headers["x-api-key"]));
}

function anthropicModelEntry(m: {
  id: string;
  name?: string;
  created?: number;
  context_length?: number;
  max_input_tokens?: number;
}): Record<string, unknown> {
  const createdSec = m.created && m.created > 0 ? m.created : DEFAULT_MODEL_CREATED_UNIX;
  return {
    type: "model",
    id: m.id,
    display_name: m.name || m.id,
    created_at: new Date(createdSec * 1000).toISOString(),
    max_input_tokens: m.max_input_tokens ?? m.context_length ?? contextWindowForModel(m.id),
  };
}

function sendJson(
  res: http.ServerResponse,
  status: number,
  payload: unknown,
  opts: { allowCors?: boolean; extraHeaders?: Record<string, string> } = {}
): void {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(body),
    "cache-control": "no-store",
    ...SECURITY_HEADERS,
    ...(opts.allowCors
      ? {
        "access-control-allow-origin": "*",
        "access-control-expose-headers": "x-gateway-ignored-params, retry-after, x-quick-mode, x-quick-effort, x-quick-routed-model",
      }
      : {}),
    ...opts.extraHeaders
  });
  res.end(body);
}

function sendHtml(res: http.ServerResponse, html: string, nonce = ""): void {
  res.writeHead(200, {
    "content-security-policy": [
      "default-src 'none'",
      `script-src 'nonce-${nonce}'`,
      "style-src 'unsafe-inline'",
      "img-src 'self' data:",
      "connect-src 'self'",
      "base-uri 'none'",
      "form-action 'self'",
      "frame-ancestors 'none'"
    ].join("; "),
    "content-type": "text/html; charset=utf-8",
    "content-length": Buffer.byteLength(html),
    "cache-control": "no-store",
    ...SECURITY_HEADERS
  });
  res.end(html);
}

/** Sampling / length hints AWS Quick cannot honour. Accepted for compatibility, but declared in a header. */
const IGNORED_REQUEST_PARAMS = [
  "temperature", "top_p", "top_k",
  "seed", "presence_penalty", "frequency_penalty", "logit_bias", "logprobs"
] as const;

function ignoredParamsHeader(body: unknown): Record<string, string> {
  if (typeof body !== "object" || body === null) return {};
  const hit = IGNORED_REQUEST_PARAMS.filter((k) => (body as Record<string, unknown>)[k] != null);
  return hit.length ? { "x-gateway-ignored-params": hit.join(",") } : {};
}

async function pipeSseStream(
  res: http.ServerResponse,
  chunks: AsyncIterable<string>,
  onErrorChunk: (err: GatewayError) => string,
  extraHeaders: Record<string, string> | (() => Record<string, string>) = {},
  opts: {
    flushEarly?: boolean;
    flushEarlyDelayMs?: number;
    flushEarlyMaxTotalWaitMs?: number;
    flushEarlyController?: {
      subscribe(cb: (armed: boolean) => void): () => void;
    };
    postStartKeepAliveFrame?: string;
  } = {}
): Promise<void> {
  const iterator = chunks[Symbol.asyncIterator]();
  let headersCommitted = false;
  const commitHeaders = () => {
    if (headersCommitted) return;
    headersCommitted = true;
    res.socket?.setNoDelay(true);
    const resolvedExtra = typeof extraHeaders === "function" ? extraHeaders() : extraHeaders;
    res.writeHead(200, {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no",
      "access-control-allow-origin": "*",
      "access-control-expose-headers": "x-gateway-ignored-params, retry-after, x-quick-mode, x-quick-effort, x-quick-routed-model",
      ...SECURITY_HEADERS,
      ...resolvedExtra
    });
    res.flushHeaders();
  };

  let firstFrameSent = false;
  let keepAlive: ReturnType<typeof setInterval> | null = null;
  const startKeepAlive = () => {
    if (keepAlive) return;
    keepAlive = setInterval(() => {
      if (!res.writableEnded && !res.destroyed) {
        const frame =
          firstFrameSent && opts.postStartKeepAliveFrame
            ? opts.postStartKeepAliveFrame
            : ": keepalive\n\n";
        res.write(frame);
      }
    }, SSE_KEEPALIVE_INTERVAL_MS);
    keepAlive.unref?.();
  };

  let first: IteratorResult<string>;
  if (opts.flushEarly && opts.flushEarlyController) {
    // Wait until OOB attachment uploads + WS dial complete (`armed = true`), then give upstream 10s
    // to emit the first chunk or return a real HTTP error (400/401/403/429/502). On account failover
    // (`armed = false`), cancel the 10s post-dispatch timer so the new attempt starts fresh, while
    // keeping a 25s post-lease total-wait floor so slow OOB/failover chains emit `: keepalive` before
    // 30s/60s client or reverse-proxy timeouts abort with HTTP 499.
    const delayMs = Math.max(10, opts.flushEarlyDelayMs ?? 10_000);
    const maxTotalWaitMs = Math.max(delayMs, opts.flushEarlyMaxTotalWaitMs ?? 25_000);
    let settled = false;
    let delayedFlushTimer: NodeJS.Timeout | null = null;
    let maxTotalWaitTimer: NodeJS.Timeout | null = null;
    const clearFlushTimers = () => {
      if (delayedFlushTimer) {
        clearTimeout(delayedFlushTimer);
        delayedFlushTimer = null;
      }
      if (maxTotalWaitTimer) {
        clearTimeout(maxTotalWaitTimer);
        maxTotalWaitTimer = null;
      }
    };
    const flushKeepAliveNow = () => {
      if (!settled && !headersCommitted && !res.writableEnded && !res.destroyed) {
        commitHeaders();
        res.write(": keepalive\n\n");
        startKeepAlive();
      }
    };
    res.once("close", clearFlushTimers);
    const unsubscribe = opts.flushEarlyController.subscribe((armed) => {
      if (delayedFlushTimer) {
        clearTimeout(delayedFlushTimer);
        delayedFlushTimer = null;
      }
      if (settled || headersCommitted || res.writableEnded || res.destroyed) return;
      if (!maxTotalWaitTimer && maxTotalWaitMs > 0) {
        maxTotalWaitTimer = setTimeout(() => {
          maxTotalWaitTimer = null;
          flushKeepAliveNow();
        }, maxTotalWaitMs);
        maxTotalWaitTimer.unref?.();
      }
      if (!armed) return;
      delayedFlushTimer = setTimeout(() => {
        delayedFlushTimer = null;
        flushKeepAliveNow();
      }, delayMs);
      delayedFlushTimer.unref?.();
    });
    const nextPromise = iterator.next();
    try {
      first = await nextPromise;
      settled = true;
      unsubscribe();
      clearFlushTimers();
      res.off("close", clearFlushTimers);
    } catch (err) {
      settled = true;
      unsubscribe();
      clearFlushTimers();
      res.off("close", clearFlushTimers);
      if (keepAlive) clearInterval(keepAlive);
      if (headersCommitted) {
        if (!res.writableEnded && !res.destroyed) {
          res.write(onErrorChunk(mapSdkError(err)));
          res.end();
        }
        await iterator.return?.().catch(() => undefined);
        return;
      }
      await iterator.return?.().catch(() => undefined);
      throw err;
    }
    commitHeaders();
    startKeepAlive();
  } else {
    // Pull the first frame BEFORE committing to a 200: errors raised before any output
    // (no usable key, upstream 401/429, bad model) must surface as real HTTP statuses.
    // A throw here propagates to the route's catch, which sends JSON with the proper status.
    try {
      first = await iterator.next();
    } catch (err) {
      await iterator.return?.().catch(() => undefined);
      throw err;
    }
    commitHeaders();
    startKeepAlive();
  }

  const waitDrainOrClose = (): Promise<void> =>
    new Promise<void>((resolve) => {
      const done = () => {
        res.off("drain", done);
        res.off("close", done);
        resolve();
      };
      res.once("drain", done);
      res.once("close", done);
    });

  try {
    let step = first;
    while (!step.done) {
      if (res.writableEnded || res.destroyed) {
        await iterator.return?.().catch(() => undefined);
        break;
      }
      if (!res.write(step.value)) {
        await waitDrainOrClose();
        if (res.writableEnded || res.destroyed) {
          await iterator.return?.().catch(() => undefined);
          break;
        }
      }
      firstFrameSent = true;
      step = await iterator.next();
    }
  } catch (err) {
    const gwErr = mapSdkError(err);
    if (!res.writableEnded && !res.destroyed) {
      res.write(onErrorChunk(gwErr));
    }
  } finally {
    if (keepAlive) clearInterval(keepAlive);
    if (!res.writableEnded && !res.destroyed) {
      res.end();
    }
  }
}

export function createGatewayServer(options: GatewayServerOptions): GatewayServerInstance {
  const { config } = options;
  const adminAuth = new AdminAuthManager(config);
  const clientKeys = new ClientGatewayKeyManager(config);
  const protocolAuthThrottle = new AuthFailureThrottle();
  const authenticateProtocolClient = (req: http.IncomingMessage, opts: { checkQuotaCap?: boolean } = {}) => {
    const ip = clientIpOf(req, config.trustProxy);
    const cred = extractClientCredential(req);
    try {
      const auth = clientKeys.authenticateClient(cred, opts);
      protocolAuthThrottle.recordSuccess(ip);
      return auth;
    } catch (err) {
      const gwErr = mapSdkError(err);
      if (gwErr.status === 401) {
        protocolAuthThrottle.assertAllowed(ip);
        protocolAuthThrottle.recordFailure(ip);
      } else {
        // Locked-out IPs must not probe disabled/expired/exhausted keys to enumerate key metadata.
        protocolAuthThrottle.assertAllowed(ip);
      }
      throw err;
    }
  };
  const keyPool = new UpstreamKeyPool(config);
  const modelAccess = new ModelAccessController(config);
  const usageTracker = new UsageTracker();
  const usageLedger = new UsageLedger(config.usageLedgerFile, config.recordClientIp !== false);
  const traceFilePath = config.dataDir ? path.join(config.dataDir, "request-traces.json") : undefined;
  const traceLogger = new RequestTraceLogger(100, traceFilePath);
  const engine = new QuickExecutionEngine({
    config,
    usageTracker,
    agentFactory: options.agentFactory,
    modelListFetcher: options.modelListFetcher
  });
  engine.seedObservedModels(
    traceLogger
      .listSummaries(100)
      .reverse()
      .filter((r) => typeof r.metrics?.resolvedModel === "string" && r.metrics.resolvedModel.trim().length > 0)
      .map((r) => {
        let agentMode = r.agentMode;
        if (!agentMode && r.requestedModel && resolveKnownModelId(r.requestedModel)) {
          try {
            agentMode = resolveModelSelection(r.requestedModel, {}).selection.agentMode;
          } catch {
            agentMode = undefined;
          }
        }
        return {
          slotId: r.slotId,
          agentMode,
          resolvedModel: r.metrics?.resolvedModel,
        };
      }),
  );
  keyPool.setOnSlotInvalidated((slotId, opts) => {
    engine.invalidateWarmSessionsForSlot(slotId, opts);
  });
  keyPool.setOnSlotRekeyed((oldSlotId, newSlotId, newRawKey) => {
    engine.rekeyWarmSessionsForSlot(oldSlotId, newSlotId, newRawKey);
  });
  keyPool.setStandbyProbe((slotId) => engine.hasOpenStandbyForSlot(slotId, keyPool.getSettings().incognitoMode));

  /** Reject unknown base model ids with 404 before any account-pool / spend-guard logic runs. Does not touch pool scheduling state. */
  async function assertModelExists(requestedModel: string, accountGroup?: string | null): Promise<void> {
    const canonical = resolveKnownModelId(requestedModel);
    if (!canonical) {
      throw new GatewayError(`Model '${requestedModel}' not found.`, 404, "model_not_found", "model");
    }
    if (!options.modelListFetcher) return;
    const probeKey =
      keyPool.enabledKeyCount(accountGroup) > 0
        ? keyPool.peekKeyForCatalog(accountGroup)
        : undefined;
    if (!probeKey) return;
    let catalog: Awaited<ReturnType<typeof listLiveModels>>;
    try {
      catalog = await listLiveModels(probeKey, options.modelListFetcher);
    } catch {
      return;
    }
    if (!catalog.some((m) => m.id.toLowerCase() === canonical.toLowerCase())) {
      throw new GatewayError(`Model '${requestedModel}' not found.`, 404, "model_not_found", "model");
    }
  }

  /**
   * Enforce global disabled-model and per-key allowlist rules.
   * When Claude Code 2.1.x sends its implicit default `thinking: { type: "adaptive", display: "omitted" }`
   * on a non-`-think` base model (e.g. `quick-smart` or `quick-balanced`), keep thinking enabled when the
   * `-think` capability is permitted, or cleanly fall back to the base model with thinking `"off"` if only
   * the base model is allowed (preventing spurious 403s on restricted keys/servers).
   */
  function enforceModelAccessWithAdaptiveFallback(
    clientAuth: AuthenticatedClientIdentity,
    canonicalModelId: string,
    selection: ResolvedModelSelection,
    rawBody: Record<string, unknown>,
  ): { fallbackToBase: boolean } {
    const effectiveModelId = resolveEffectiveCapabilityModelId(selection);
    if (selection.implicitAdaptiveOmitted && effectiveModelId !== canonicalModelId) {
      modelAccess.assertModelAllowed(canonicalModelId);
      clientKeys.assertModelPermitted(clientAuth, canonicalModelId);
      try {
        modelAccess.assertModelAllowed(effectiveModelId);
        clientKeys.assertModelPermitted(clientAuth, effectiveModelId);
        return { fallbackToBase: false };
      } catch (err) {
        if (
          err instanceof GatewayError &&
          err.status === 403 &&
          (err.code === "model_disabled" || err.code === "model_not_allowed_for_key")
        ) {
          selection.thinkingEffort = "off";
          selection.explicitThinkingEffort = false;
          return { fallbackToBase: true };
        }
        throw err;
      }
    }
    modelAccess.assertModelAllowed(canonicalModelId, rawBody);
    modelAccess.assertModelAllowed(effectiveModelId);
    clientKeys.assertModelPermitted(clientAuth, canonicalModelId, rawBody);
    clientKeys.assertModelPermitted(clientAuth, effectiveModelId);
    return { fallbackToBase: false };
  }

  async function* tapStreamWithTrace(
    events: AsyncGenerator<GatewayStreamEvent, void, unknown>,
    traceId: string | null,
    clientKeyId?: string
  ): AsyncGenerator<GatewayStreamEvent, void, unknown> {
    if (!traceId && !clientKeyId) {
      yield* events;
      return;
    }
    let doneReason: string | undefined;
    let settled = false;
    try {
      for await (const ev of events) {
        if (ev.type === "reset") {
          traceLogger.resetTraceProgress(traceId);
          doneReason = undefined;
        } else if (ev.type === "thinking") traceLogger.recordThinkingDelta(traceId, ev.text);
        else if (ev.type === "text") traceLogger.recordTextDelta(traceId, ev.text);
        else if (ev.type === "tool_call_start") traceLogger.recordToolCallStart(traceId);
        else if (ev.type === "tool_call_end") traceLogger.recordToolCallCompleted(traceId);
        else if (ev.type === "tool_calls") traceLogger.recordToolCalls(traceId, ev.calls);
        else if (ev.type === "usage") {
          traceLogger.recordUsage(traceId, ev.metrics);
          clientKeys.recordUsage(
            clientKeyId,
            ev.metrics.inputTokens + ev.metrics.cacheReadTokens + ev.metrics.cacheWriteTokens,
            ev.metrics.outputTokens,
          );
        } else if (ev.type === "done") doneReason = ev.stopReason;
        yield ev;
      }
      settled = true;
      traceLogger.finishSuccess(traceId, doneReason);
    } catch (err) {
      settled = true;
      const gwErr = mapSdkError(err);
      traceLogger.finishError(traceId, gwErr.status, gwErr.message);
      throw gwErr;
    } finally {
      if (!settled) {
        traceLogger.finishError(traceId, 499, "Client disconnected before stream completed");
      }
    }
  }


  /** Records one metadata-only ledger row per finished request (success or failure); never message content. */
  async function* tapStreamWithLedger(
    events: AsyncGenerator<GatewayStreamEvent, void, unknown>,
    info: { model: string; key: string; ip: string; ua: string; protocol: string; stream: boolean; meta: { account: string; execMode: string; usedProxy: boolean; startedAt: number } }
  ): AsyncGenerator<GatewayStreamEvent, void, unknown> {
    let usage = { inputTokens: 0, cacheReadTokens: 0, outputTokens: 0 };
    let routedModel: string | undefined;
    let ttftMs: number | undefined;
    let status = 200;
    let completed = false;
    let logged = false;
    const finish = () => {
      if (logged) return;
      logged = true;
      usageLedger.record({
        at: Date.now(),
        model: info.model,
        ...(routedModel ? { routedModel } : {}),
        key: info.key,
        ip: info.ip,
        ua: info.ua,
        client: classifyClient(info.ua),
        account: info.meta.account,
        ...(info.meta.execMode ? { execMode: info.meta.execMode } : {}),
        ...(info.meta.usedProxy ? { usedProxy: true } : {}),
        ok: status < 400,
        status,
        durationMs: Date.now() - info.meta.startedAt,
        ...(ttftMs !== undefined ? { ttftMs } : {}),
        protocol: info.protocol,
        stream: info.stream,
        ...usage
      });
    };
    try {
      for await (const ev of events) {
        if (ev.type === "reset") {
          ttftMs = undefined;
        } else if (
          ttftMs === undefined &&
          (ev.type === "text" || ev.type === "thinking" || ev.type === "tool_call_start" || ev.type === "tool_calls")
        ) {
          ttftMs = Date.now() - info.meta.startedAt;
        }
        if (ev.type === "usage") {
          if (ev.metrics.resolvedModel) routedModel = ev.metrics.resolvedModel;
          usage = {
            // Include cacheWriteTokens in uncached inputTokens so prompt cache hit rate
            // reflects cacheRead / (input + cacheWrite + cacheRead) instead of inflating to 100%.
            inputTokens: (ev.metrics.inputTokens || 0) + (ev.metrics.cacheWriteTokens || 0),
            cacheReadTokens: ev.metrics.cacheReadTokens || 0,
            outputTokens: ev.metrics.outputTokens || 0
          };
        }
        yield ev;
      }
      completed = true;
    } catch (err) {
      completed = true;
      status = mapSdkError(err).status;
      throw err;
    } finally {
      if (!completed && status === 200) {
        status = 499;
      }
      // Also covers a client that disconnects mid-stream (generator return()).
      finish();
    }
  }

  const syncKeyQuotas = async (opts: {
    includeDisabled?: boolean;
    forceRefresh?: boolean;
    bypassCooldown?: boolean;
    includeRecoveryProbes?: boolean;
    includeRescuableAuthProbes?: boolean;
    slotIds?: string[];
  } = {}) => {
    const managed = keyPool.allManagedKeys();
    const slotFilter = opts.slotIds?.length ? new Set(opts.slotIds.map((id) => keyPool.resolveSlotId(id))) : null;
    const targetManaged = slotFilter
      ? managed.filter((m) => slotFilter.has(m.slotId))
      : opts.includeDisabled
        ? managed
        : managed.filter((m) => m.enabled);
    const rawKeys = targetManaged.length > 0
      ? targetManaged.map((m) => m.rawKey)
      : [];
    if (opts.includeRecoveryProbes && !slotFilter) {
      for (const k of keyPool.recoveryProbeKeys({ includeRescuableAuth: Boolean(opts.includeRescuableAuthProbes) })) {
        if (!rawKeys.includes(k)) rawKeys.push(k);
      }
    }

    const reports = await fetchAllAccountQuotas(rawKeys, {
      forceRefresh: opts.forceRefresh,
      bypassCooldown: opts.bypassCooldown,
      fetcher: options.quotaHttpFetcher,
      meFetcher: options.meFetcher,
      proxyByKey: (k) => keyPool.proxyUrlForKey(k),
    });

    const annotatedReports = reports.map((rep, idx) => {
      const rawKey = rawKeys[idx];
      const allNow = keyPool.allManagedKeys();
      const matchedSlot =
        (rawKey ? allNow.find((m) => m.rawKey === rawKey) : undefined) ||
        (targetManaged[idx]
          ? allNow.find((m) => m.slotId === keyPool.resolveSlotId(targetManaged[idx]!.slotId))
          : undefined);
      const slotId = matchedSlot?.slotId ?? (targetManaged[idx] ? keyPool.resolveSlotId(targetManaged[idx]!.slotId) : undefined);
      return slotId ? { ...rep, slotId } : rep;
    });

    rawKeys.forEach((rawKey, idx) => {
      const rep = annotatedReports[idx];
      if (rep) {
        keyPool.updateSlotQuotaCache(rawKey, rep.identity, rep.quota, rep.bot, {
          cloudSessionCount: rep.cloudSessionCount,
          tokenRemainingSec: rep.tokenRemainingSec,
          capabilities: rep.capabilities,
          syncError: rep.status === "error" ? (rep.error || "Sync failed") : null,
        });
        if (rep.status === "error" && (isPermanentOAuthRevocationError(rep.error) || isAccountSuspendedError(rep.error))) {
          keyPool.reportAuthFailure(
            rawKey,
            rep.error || "OAuth token revoked/expired (invalid_grant) — please re-authorize",
            {
              permanent: true,
              fromQuotaSync: true,
            },
          );
        }
        const detectedEmail = rep.identity?.userEmail;
        if (detectedEmail && detectedEmail.includes("@")) {
          const allNow = keyPool.allManagedKeys();
          const slot =
            allNow.find((m) => m.rawKey === rawKey) ||
            (targetManaged[idx]
              ? allNow.find((m) => m.slotId === keyPool.resolveSlotId(targetManaged[idx]!.slotId))
              : undefined);
          const curLabel = (slot?.label || "").trim();
          const isLegacyMaskedEmailLabel = /^[^\s@]+\*\*\*[^\s@]*@[^\s@]+$/.test(curLabel);
          if (slot && (!curLabel || /^(Account #\d+|AWS #[A-Za-z0-9]+)$/i.test(curLabel) || isLegacyMaskedEmailLabel)) {
            keyPool.updateSlotMeta(slot.slotId, { label: detectedEmail.trim() });
          }
        }
      }
    });
    return annotatedReports;
  };

  // Upstream quota is fetched on explicit admin action AND as a single debounced one-shot probe
  // when an account trips runtime quota exhaustion (so 5h burst trips immediately learn AWS's exact resume_in_minutes).
  keyPool.setOnQuotaExhausted((slotId) => {
    void syncKeyQuotas({ includeDisabled: true, forceRefresh: true, bypassCooldown: true, slotIds: [slotId] }).catch(() => undefined);
  });

  // Periodic background quota & Web Cookie keepalive sync (default every 10 minutes)
  const periodicQuotaIntervalMs = Math.max(60_000, Number(process.env.QUOTA_SYNC_INTERVAL_MS || 10 * 60 * 1000));
  const periodicQuotaTimer = setInterval(() => {
    if (keyPool.enabledKeyCount() === 0) return;
    void syncKeyQuotas({ includeDisabled: false, forceRefresh: true }).catch(() => undefined);
  }, periodicQuotaIntervalMs);
  periodicQuotaTimer.unref?.();

  const activeByClientKey = new Map<string, number>();
  const activeByClientKeyIp = new Map<string, number>();
  const server = http.createServer({ maxHeaderSize: 16_384 }, async (req, res) => {
    const route = normalizeRoutePath(req.url);
    const adminSurface = isAdminSurfaceRoute(route, config.dashboardPath);

    if (req.method === "OPTIONS") {
      if (adminSurface) {
        res.writeHead(204, SECURITY_HEADERS);
      } else {
        const staticCorsHeaders =
          "authorization, content-type, x-api-key, anthropic-version, anthropic-beta, anthropic-dangerous-direct-browser-access, openai-beta, openai-organization, openai-project, x-session-id, session-id, x-conversation-id, openai-conversation-id, x-session-affinity, x-stainless-lang, x-stainless-package-version, x-stainless-os, x-stainless-arch, x-stainless-runtime, x-stainless-runtime-version, x-stainless-retry-count, x-stainless-timeout, x-stainless-helper-method, http-referer, x-title, x-request-id";
        const reqCorsHdrRaw = Array.isArray(req.headers["access-control-request-headers"])
          ? req.headers["access-control-request-headers"].join(", ")
          : String(req.headers["access-control-request-headers"] || "");
        const sanitizedReqHdrs = reqCorsHdrRaw
          .replace(/[\r\n\x00-\x1f\x7f]/g, "")
          .replace(/[^a-zA-Z0-9_,\-\s]/g, "")
          .trim()
          .slice(0, 1024);
        res.writeHead(204, {
          "access-control-allow-origin": "*",
          "access-control-expose-headers": "x-gateway-ignored-params, retry-after, x-quick-mode, x-quick-effort, x-quick-routed-model",
          "access-control-allow-methods": "GET, POST, OPTIONS",
          "access-control-allow-headers": sanitizedReqHdrs || staticCorsHeaders,
          "access-control-max-age": "86400",
          ...(sanitizedReqHdrs ? { vary: "Access-Control-Request-Headers" } : {}),
          ...SECURITY_HEADERS
        });
      }
      res.end();
      return;
    }

    const protocolEntry = PROTOCOL_ROUTES[route];
    const protocolAdapter = protocolEntry?.adapter;
    const isModelsRoute = /^(?:\/v1)?\/models(?:\/.+)?$/.test(route);
    const anthropicModels = isModelsRoute && isAnthropicCaller(req);
    const useAnthropicError = protocolAdapter?.errorFormat === "anthropic"
      || anthropicModels
      || route === "/v1/messages/count_tokens"
      || route === "/messages/count_tokens";

    const abortController = new AbortController();
    req.on("aborted", () => abortController.abort(new Error("Client aborted HTTP request")));
    res.on("close", () => {
      if (!res.writableEnded) {
        abortController.abort(new Error("Client closed HTTP connection before response completed"));
      }
    });

    try {
      if (route === "/favicon.ico" && (req.method === "GET" || req.method === "HEAD")) {
        res.writeHead(204);
        res.end();
        return;
      }

      // Claude Code CLI startup connectivity probe (`HEAD /api/hello` / `GET /api/hello`)
      if (route === "/api/hello" && (req.method === "GET" || req.method === "HEAD")) {
        res.writeHead(200, { "content-type": "application/json; charset=utf-8" });
        res.end(req.method === "HEAD" ? undefined : '{"message":"hello"}');
        return;
      }

      // 1. Liveness Probe (`/health` & `/healthz`)
      if ((route === "/health" || route === "/healthz") && (req.method === "GET" || req.method === "HEAD")) {
        const detailed = isDirectLoopbackRequest(req);
        sendJson(res, 200, {
          ok: true,
          ...(detailed
            ? {
              service: "aws-quick2api",
              version: readPackageVersion(),
              uptimeSeconds: Math.floor(process.uptime()),
              enabledKeys: keyPool.enabledKeyCount(),
              ...engine.runtimeStats()
            }
            : {})
        });
        return;
      }

      // 2. Optional Decoupled Web Console & Admin API (`src/web/admin-routes.ts`)
      if (config.enableDashboard) {
        const handledByWeb = await tryHandleWebAdminRoute(req, res, route, abortController.signal, {
          config,
          adminAuth,
          engine,
          keyPool,
          clientKeys,
          modelAccess,
          usageTracker,
          usageLedger,
          traceLogger,
          modelListFetcher: options.modelListFetcher,
          sessionRpcFetcher: options.sessionRpcFetcher,
          onDemandFetcher: options.quotaHttpFetcher,
          selfUpdateFetcher: options.selfUpdateFetcher,
          requestSelfUpdateRestart: options.requestSelfUpdateRestart,
          syncKeyQuotas,
          tapStreamWithTrace,
          extractClientCredential,
          readJsonBody: (r, max) => readJsonBody(r, res, max),
          sendJson,
          sendHtml
        });
        if (handledByWeb) return;
      }

      // 2.5 Credits / Quota Query Endpoint (`GET /v1/credits`, optional `?refresh=1`)
      if ((route === "/v1/credits" || route === "/credits") && req.method === "GET") {
        authenticateProtocolClient(req, { checkQuotaCap: false });
        const queryParams = new URL(req.url || "/", "http://localhost").searchParams;
        const forceRefresh =
          queryParams.get("refresh") === "1" ||
          queryParams.get("refresh") === "true";
        const includeDisabled =
          queryParams.get("include_disabled") === "1" ||
          queryParams.get("include_disabled") === "true";
        const reports = await syncKeyQuotas({
          includeDisabled,
          forceRefresh,
          bypassCooldown: forceRefresh,
        });
        const labelMap = new Map(
          keyPool.allManagedKeys().map((k) => [k.slotId, { label: k.label, enabled: k.enabled }]),
        );
        let totalUsed = 0;
        let totalLimit = 0;
        let totalRemaining = 0;
        const accounts = reports.map((r) => {
          const meta = r.slotId ? labelMap.get(r.slotId) : undefined;
          const used = r.credits?.used ?? 0;
          const limit = r.credits?.limit ?? 0;
          const remaining = r.credits?.remaining ?? Math.max(0, limit - used);
          if (r.status === "ok" && limit > 0) {
            totalUsed += used;
            totalLimit += limit;
            totalRemaining += remaining;
          }
          return {
            slotId: r.slotId || "",
            label: meta?.label || r.identity?.displayName || r.identity?.userEmail || r.maskedKey,
            enabled: meta?.enabled ?? true,
            status: r.status,
            used,
            limit,
            remaining,
            percent: r.credits?.percent ?? (r.quota?.premiumApiPool?.usedPercent ?? 0),
            sessionPercent: r.credits?.sessionPercent ?? (r.quota?.sessionPool?.usedPercent ?? 0),
            resetsAt: r.credits?.resetsAt ?? r.quota?.billingCycleEnd ?? null,
            display: r.quota?.apiDisplayMessage ?? null,
            ...(r.error ? { error: r.error } : {}),
          };
        });
        const totalPct = totalLimit > 0 ? Math.round((totalUsed / totalLimit) * 1000) / 10 : 0;
        sendJson(res, 200, {
          syncedAt: new Date().toISOString(),
          totalAccounts: accounts.length,
          summary: {
            used: totalUsed,
            limit: totalLimit,
            remaining: totalRemaining,
            percent: totalPct,
          },
          accounts,
        });
        return;
      }

      // 3. Standard Protocol Layer: Models Catalog (`GET /v1/models` & `/v1/models/:id`)
      if ((route === "/v1/models" || route === "/models") && req.method === "GET") {
        const clientAuth = authenticateProtocolClient(req, { checkQuotaCap: false });
        const catalogKey =
          keyPool.enabledKeyCount(clientAuth.accountGroup) > 0
            ? keyPool.peekKeyForCatalog(clientAuth.accountGroup)
            : "";
        const models = await listLiveModels(catalogKey, options.modelListFetcher);
        const globallyEnabled = modelAccess.filterOpenAiModels(formatOpenAiModelList(models));
        const permittedForKey = clientKeys.filterModelsForClient(clientAuth, globallyEnabled);
        if (isAnthropicCaller(req)) {
          const data = permittedForKey.map(anthropicModelEntry);
          sendJson(
            res,
            200,
            { data, has_more: false, first_id: data[0]?.id ?? null, last_id: data[data.length - 1]?.id ?? null },
            { allowCors: true }
          );
          return;
        }
        sendJson(res, 200, { object: "list", data: permittedForKey }, { allowCors: true });
        return;
      }

      const modelDetailMatch = /^(?:\/v1)?\/models\/(.+)$/.exec(route);
      if (modelDetailMatch && req.method === "GET") {
        const clientAuth = authenticateProtocolClient(req, { checkQuotaCap: false });
        let targetId: string;
        try {
          targetId = decodeURIComponent(modelDetailMatch[1]!);
        } catch {
          throw new GatewayError("Malformed model identifier.", 400, "invalid_request_error", "model");
        }
        const catalogKey =
          keyPool.enabledKeyCount(clientAuth.accountGroup) > 0
            ? keyPool.peekKeyForCatalog(clientAuth.accountGroup)
            : "";
        const rawModels = await listLiveModels(catalogKey, options.modelListFetcher);
        const canonicalId = resolveKnownModelId(targetId);
        if (!canonicalId) {
          throw new GatewayError(`Model '${targetId}' not found.`, 404, "model_not_found", "model");
        }
        const models = formatOpenAiModelList(rawModels);
        // Variant/alias ids such as `quick-balanced[effort=high]` or `quick/claude-opus-4-6-high` are accepted by POST; accept them here too.
        const found =
          models.find((m) => m.id === targetId) ??
          (() => {
            const base = models.find((m) => m.id === canonicalId);
            return base ? { ...base, id: targetId } : undefined;
          })();
        if (!found) {
          throw new GatewayError(`Model '${targetId}' not found.`, 404, "model_not_found", "model");
        }
        const { selection: detailSelection } = resolveModelSelection(targetId, {});
        const effectiveDetailId = resolveEffectiveCapabilityModelId(detailSelection);
        modelAccess.assertModelAllowed(canonicalId);
        modelAccess.assertModelAllowed(effectiveDetailId);
        clientKeys.assertModelPermitted(clientAuth, canonicalId);
        clientKeys.assertModelPermitted(clientAuth, effectiveDetailId);
        sendJson(res, 200, anthropicModels ? anthropicModelEntry(found) : found, { allowCors: true });
        return;
      }

      // 4. Standard Protocol Layer: Anthropic Token Estimation (`POST /v1/messages/count_tokens`)
      if ((route === "/v1/messages/count_tokens" || route === "/messages/count_tokens") && req.method === "POST") {
        const clientAuth = authenticateProtocolClient(req, { checkQuotaCap: false });
        const body = await readJsonBody(req, res, config.maxBodyBytes);
        const rawCountModel =
          body && typeof body === "object" && "model" in body
            ? (body as { model?: unknown }).model
            : undefined;
        if (typeof rawCountModel === "string" && rawCountModel.trim()) {
          const canonicalModelId = resolveKnownModelId(rawCountModel) ?? rawCountModel;
          await assertModelExists(canonicalModelId, clientAuth.accountGroup);
          const countBodyObj =
            body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
          const { selection: countSelection } = resolveModelSelection(rawCountModel, countBodyObj);
          enforceModelAccessWithAdaptiveFallback(clientAuth, canonicalModelId, countSelection, countBodyObj);
        }
        sendJson(res, 200, { input_tokens: estimateAnthropicTokens(body) }, { allowCors: true });
        return;
      }

      // 5. Standard Protocol Layer: OpenAI Chat, OpenAI Responses & Anthropic Messages
      if (protocolEntry && protocolAdapter && req.method === "POST") {
        const clientAuth = authenticateProtocolClient(req, { checkQuotaCap: true });
        const body = await readJsonBody(req, res, config.maxBodyBytes);
        const turn = protocolAdapter.parse(body, req.headers, abortController.signal);
        const clientKeyId = clientAuth.kind === "gateway_key" ? clientAuth.keyId : undefined;
        turn.scope = clientKeyId ?? "master";
        if (clientAuth.kind === "gateway_key") {
          turn.stripHiddenPromptUsage = clientAuth.stripHiddenPromptUsage;
          turn.targetCacheHitPercent = clientAuth.targetCacheHitPercent;
        }
        if (turn.conversationKey) turn.conversationKey = `${turn.scope}:${turn.conversationKey}`;
        const concurrencyLimit = clientKeyId ? clientKeys.concurrencyLimitFor(clientKeyId, config.clientKeyMaxConcurrent) : 0;
        const perIpConcurrencyLimit = clientKeyId ? clientKeys.perIpConcurrencyLimitFor(clientKeyId) : 0;
        const perIpBucketKey =
          clientKeyId && perIpConcurrencyLimit > 0
            ? `${clientKeyId}\0${clientIpOf(req, config.trustProxy) || "unknown"}`
            : "";

        // Atomic pre-checks before mutating any counter: 1) Per-IP concurrency -> 2) Key-wide concurrency.
        if (perIpBucketKey) {
          const activeIp = activeByClientKeyIp.get(perIpBucketKey) ?? 0;
          if (activeIp >= perIpConcurrencyLimit) {
            throw Object.assign(
              new GatewayError(
                `Too many concurrent requests from your IP for this API key (limit ${perIpConcurrencyLimit} per IP).`,
                429,
                "ip_concurrency_limit_exceeded"
              ),
              { retryAfter: 3 }
            );
          }
        }
        if (clientKeyId && concurrencyLimit > 0) {
          const active = activeByClientKey.get(clientKeyId) ?? 0;
          if (active >= concurrencyLimit) {
            throw Object.assign(
              new GatewayError(
                `Too many concurrent requests for this API key (limit ${concurrencyLimit}).`,
                429,
                "concurrency_limit_exceeded"
              ),
              { retryAfter: 2 }
            );
          }
        }

        // Bail out before mutating concurrency counters if client already disconnected during body read.
        if (res.closed || res.writableEnded || abortController.signal.aborted) {
          return;
        }

        // Both gates passed — increment active counters atomically and guarantee release via BOTH
        // socket lifecycle listeners AND `try ... finally` (eliminating early-disconnect counter leaks).
        const trackKeyConc = Boolean(clientKeyId && concurrencyLimit > 0);
        const trackIpConc = Boolean(perIpBucketKey);
        if (trackKeyConc && clientKeyId) {
          activeByClientKey.set(clientKeyId, (activeByClientKey.get(clientKeyId) ?? 0) + 1);
        }
        if (trackIpConc) {
          activeByClientKeyIp.set(perIpBucketKey, (activeByClientKeyIp.get(perIpBucketKey) ?? 0) + 1);
        }
        let releaseConcurrency: (() => void) | undefined;
        if (trackKeyConc || trackIpConc) {
          let released = false;
          const release = () => {
            if (released) return;
            released = true;
            if (trackKeyConc && clientKeyId) {
              const n = (activeByClientKey.get(clientKeyId) ?? 1) - 1;
              if (n <= 0) activeByClientKey.delete(clientKeyId);
              else activeByClientKey.set(clientKeyId, n);
            }
            if (trackIpConc) {
              const n = (activeByClientKeyIp.get(perIpBucketKey) ?? 1) - 1;
              if (n <= 0) activeByClientKeyIp.delete(perIpBucketKey);
              else activeByClientKeyIp.set(perIpBucketKey, n);
            }
          };
          releaseConcurrency = release;
          res.once("close", release);
          res.once("finish", release);
        }
        try {
          const ua = sanitizeUserAgent(req.headers["user-agent"]);
          const recordedIp = config.recordClientIp !== false ? clientIpOf(req, config.trustProxy) : "";
          const traceId = config.enableDashboard
            ? traceLogger.startTrace(protocolEntry.tag, turn, {
              keyId: clientKeyId,
              keyName: clientAuth.keyName,
              ...(clientAuth.accountGroup ? { accountGroup: clientAuth.accountGroup } : {}),
              clientIp: recordedIp,
              userAgent: ua,
            })
            : null;
          let reqSelection: ResolvedModelSelection;
          try {
            const canonicalModelId = resolveKnownModelId(turn.requestedModel) ?? turn.requestedModel;
            await assertModelExists(canonicalModelId, clientAuth.accountGroup);
            reqSelection = resolveModelSelection(turn.requestedModel, turn.rawBody).selection;
            const { fallbackToBase } = enforceModelAccessWithAdaptiveFallback(
              clientAuth,
              canonicalModelId,
              reqSelection,
              turn.rawBody,
            );
            if (fallbackToBase) {
              const { thinking: _omittedAdaptiveThinking, ...restBody } = turn.rawBody;
              turn.rawBody = restBody;
            }
            clientKeys.tryReserveRequest(clientKeyId);
          } catch (err) {
            const gwErr = mapSdkError(err);
            traceLogger.finishError(traceId, gwErr.status, gwErr.message);
            throw gwErr;
          }
          const ledgerMeta = { account: "", execMode: "", usedProxy: false, startedAt: Date.now() };
          const sanitizeHeaderVal = (v?: string): string | undefined => {
            if (!v) return undefined;
            const clean = v.replace(/[^\x21-\x7e]/g, "").slice(0, 128);
            return clean || undefined;
          };
          const routingHeadersState: { mode?: string; effort?: string; routedModel?: string } = {};
          const buildProtocolResponseHeaders = (): Record<string, string> => {
            const mode = sanitizeHeaderVal(routingHeadersState.mode);
            const effort = sanitizeHeaderVal(routingHeadersState.effort);
            const routedModel = sanitizeHeaderVal(routingHeadersState.routedModel);
            return {
              ...ignoredParamsHeader(turn.rawBody),
              ...(mode ? { "x-quick-mode": mode } : {}),
              ...(effort ? { "x-quick-effort": effort } : {}),
              ...(routedModel ? { "x-quick-routed-model": routedModel } : {}),
            };
          };
          let flushEarlyArmed: boolean | undefined;
          let flushEarlyListener: ((armed: boolean) => void) | null = null;
          const setFlushEarlyArmed = (armed: boolean) => {
            flushEarlyArmed = armed;
            flushEarlyListener?.(armed);
          };
          const flushEarlyController = {
            subscribe(cb: (armed: boolean) => void) {
              flushEarlyListener = cb;
              if (flushEarlyArmed !== undefined) cb(flushEarlyArmed);
              return () => {
                if (flushEarlyListener === cb) flushEarlyListener = null;
              };
            },
          };
          const rawEvents = engine.executeTurnWithPool(
            turn,
            keyPool,
            (meta) => {
              traceLogger.bindExecutionMeta(traceId, meta);
              ledgerMeta.account = meta.accountLabel || meta.maskedKey;
              ledgerMeta.execMode = meta.execMode;
              ledgerMeta.usedProxy = Boolean(meta.usedProxy);
              if (meta.agentMode) routingHeadersState.mode = meta.agentMode;
              if (meta.thinkingEffort) routingHeadersState.effort = meta.thinkingEffort;
              if (meta.flushEarlyReady === false) {
                routingHeadersState.routedModel = undefined;
              }
              if (meta.resolvedModel) {
                routingHeadersState.routedModel = meta.resolvedModel;
              } else if (!routingHeadersState.routedModel && meta.agentMode) {
                const hinted = engine.getObservedModelHint(meta.slotId || "", meta.agentMode);
                if (hinted) routingHeadersState.routedModel = hinted;
              }
              if (meta.flushEarlyReady !== undefined) {
                setFlushEarlyArmed(meta.flushEarlyReady !== false);
              }
            },
            { accountGroup: clientAuth.accountGroup },
          );
          const events = tapStreamWithLedger(
            tapStreamWithTrace(rawEvents, traceId, clientKeyId),
            {
              model: turn.requestedModel,
              key: clientAuth.keyName || "master",
              ip: recordedIp,
              ua,
              protocol: protocolEntry.tag,
              stream: Boolean(turn.stream),
              meta: ledgerMeta
            }
          );

          if (turn.stream) {
            let flushEarly = false;
            if (keyPool.enabledKeyCount(clientAuth.accountGroup) > 0) {
              if (
                (protocolEntry.tag === "anthropic-messages" && turn.tools.length > 0) ||
                turn.images.length > 0 ||
                (turn.files && turn.files.length > 0) ||
                reqSelection.agentMode === "smart" ||
                reqSelection.agentMode === "advanced" ||
                (Boolean(reqSelection.thinkingEffort) && reqSelection.thinkingEffort !== "off")
              ) {
                flushEarly = true;
              } else {
                const transcriptStr = turn.fullTranscriptText || "";
                const sysStr = turn.systemPrompt || "";
                // Fast UTF-16 length lower-bound avoids UTF-8 byte scans and `JSON.stringify(turn.tools)` on large payloads.
                if (transcriptStr.length + sysStr.length > SSE_EARLY_FLUSH_BYTES) {
                  flushEarly = true;
                } else {
                  const textBytes = Buffer.byteLength(transcriptStr, "utf8") + Buffer.byteLength(sysStr, "utf8");
                  if (textBytes > SSE_EARLY_FLUSH_BYTES) {
                    flushEarly = true;
                  } else if (turn.tools.length > 0) {
                    flushEarly = textBytes + Buffer.byteLength(JSON.stringify(turn.tools), "utf8") > SSE_EARLY_FLUSH_BYTES;
                  }
                }
              }
            }
            await pipeSseStream(
              res,
              protocolAdapter.streamSse(events, turn),
              (err) => protocolAdapter.formatSseErrorFrame(err),
              buildProtocolResponseHeaders,
              {
                flushEarly,
                ...(flushEarly
                  ? {
                    flushEarlyController,
                    ...(options.flushEarlyDelayMs !== undefined ? { flushEarlyDelayMs: options.flushEarlyDelayMs } : {}),
                    ...(options.flushEarlyMaxTotalWaitMs !== undefined
                      ? { flushEarlyMaxTotalWaitMs: options.flushEarlyMaxTotalWaitMs }
                      : {}),
                  }
                  : {}),
                ...(protocolEntry.tag === "anthropic-messages"
                  ? { postStartKeepAliveFrame: 'event: ping\ndata: {"type":"ping"}\n\n' }
                  : {}),
              }
            );
          } else {
            const json = await protocolAdapter.collectJson(events, turn);
            sendJson(res, 200, json, { allowCors: true, extraHeaders: buildProtocolResponseHeaders() });
          }
          return;
        } finally {
          releaseConcurrency?.();
        }
      }

      const allow = isModelsRoute
        ? "GET, OPTIONS"
        : protocolEntry || route === "/v1/messages/count_tokens" || route === "/messages/count_tokens"
          ? "POST, OPTIONS"
          : "";
      if (allow) {
        throw Object.assign(new GatewayError(`Method ${req.method} not allowed for ${route}.`, 405, "method_not_allowed"), { allow });
      }
      throw new GatewayError(`Unsupported endpoint: ${req.method} ${route}`, 404, "not_found");
    } catch (err) {
      let gwErr = mapSdkError(err);
      if (adminSurface) {
        gwErr = localizeAdminError(gwErr, resolveAdminLang(req));
      }
      if (res.headersSent) {
        if (!res.writableEnded) res.end();
        return;
      }
      sendJson(
        res,
        gwErr.status,
        useAnthropicError ? formatAnthropicError(gwErr) : formatOpenAiError(gwErr),
        {
          allowCors: !adminSurface,
          extraHeaders: {
            ...(gwErr.status === 429
              ? { "retry-after": String(gwErr.retryAfter ?? (gwErr.code === "api_key_quota_exceeded" ? 3600 : 5)) }
              : gwErr.status === 503 && gwErr.retryAfter
                ? { "retry-after": String(gwErr.retryAfter) }
                : {}),
            ...((gwErr as { allow?: string }).allow ? { allow: (gwErr as { allow?: string }).allow! } : {})
          }
        }
      );
    }
  });

  server.headersTimeout = 30_000;
  server.requestTimeout = Math.max(120_000, config.runMaxTimeoutMs + 30_000);
  server.keepAliveTimeout = 65_000;

  return {
    server,
    engine,
    keyPool,
    clientKeys,
    modelAccess,
    usageTracker,
    usageLedger,
    traceLogger,
    close: async () => {
      closeAllOAuthServers();
      await engine.disposeAll();
      server.closeAllConnections?.();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await keyPool.flushStateAsync().catch(() => { });
      await keyPool.flushEnvMirrorAsync().catch(() => { });
      keyPool.dispose();
      clientKeys.flushStatsToDisk();
      usageLedger.flush();
      await traceLogger.flushAsync().catch(() => { });
      traceLogger.flush();
    }
  };
}

const isMain = (() => {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1]);
  } catch {
    return path.resolve(fileURLToPath(import.meta.url)) === path.resolve(process.argv[1]);
  }
})();
if (isMain) {
  let envFilePath: string | undefined;
  let config: GatewayConfig;
  try {
    envFilePath = loadDotEnv();
    config = loadConfigFromEnv(process.env, envFilePath);
    assertDataDirWritable(config.dataDir);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    console.error(
      JSON.stringify({
        event: "gateway_refused_to_start",
        reason: err instanceof Error ? err.message : String(err),
        ...(code === "EACCES"
          ? { hint: "Permission denied reading/writing .env or data directory. If upgrading Docker to v0.1.16+ (non-root uid 1000), run: chown -R 1000:1000 data .env" }
          : code === "EROFS"
            ? { hint: "Data directory is mounted read-only (EROFS). Remove ':ro' from the /app/data volume mount in Docker or docker-compose.yml." }
            : {}),
      }),
    );
    process.exit(1);
  }
  if (!isDockerDataDirMounted(config.dataDir)) {
    console.warn(
      JSON.stringify({
        event: "data_dir_not_mounted_warning",
        dataDir: config.dataDir,
        note: "Running inside Docker without a persistent volume mounted at DATA_DIR. Structural account edits will best-effort mirror to .env when writable, but sub-keys, usage ledger, and quota state will reset on container recreate. Mount `-v ./data:/app/data` (or use docker-compose.yml).",
      }),
    );
  }
  const insecureIssues = findInsecurePlaceholderConfig(config);
  if (insecureIssues.length > 0) {
    console.error(
      JSON.stringify({
        event: "gateway_refused_to_start",
        reason: "Refusing to start with documented placeholder secrets.",
        issues: insecureIssues
      })
    );
    process.exit(1);
  }
  let instance: ReturnType<typeof createGatewayServer>;
  let selfUpdateRestartScheduled = false;
  const triggerSelfUpdateRestart = () => {
    if (selfUpdateRestartScheduled) return;
    selfUpdateRestartScheduled = true;
    console.log(JSON.stringify({ event: "gateway_self_update_restart" }));
    try {
      process.send?.({ type: "self_update_restart" });
    } catch {
      // ignore if IPC channel closed
    }
    setTimeout(async () => {
      try {
        await instance.close();
      } catch {
        // ensure exit even if close throws
      }
      process.exit(EXIT_CODE_SELF_UPDATE_RESTART);
    }, 250);
  };
  try {
    instance = createGatewayServer({ config, requestSelfUpdateRestart: triggerSelfUpdateRestart });
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    console.error(
      JSON.stringify({
        event: "gateway_refused_to_start",
        reason: err instanceof Error ? err.message : String(err),
        ...(code === "EACCES"
          ? { hint: "Permission denied accessing data directory or .env. If upgrading Docker to v0.1.16+ (non-root uid 1000), run: chown -R 1000:1000 data .env" }
          : {}),
      }),
    );
    process.exit(1);
  }
  const storedPlaceholderKeys = instance.clientKeys
    .listKeys()
    .filter((k) => k.enabled && isPlaceholderSecret(instance.clientKeys.revealKeyToken(k.id)));
  if (storedPlaceholderKeys.length > 0) {
    console.error(
      JSON.stringify({
        event: "gateway_refused_to_start",
        reason: "Refusing to start with an enabled placeholder key still stored in gateway-keys.json.",
        keyNames: storedPlaceholderKeys.map((k) => k.name),
        hint: "Delete or disable the placeholder key in gateway-keys.json (or remove the file to auto-generate a strong random key).",
      }),
    );
    process.exit(1);
  }
  for (const ev of instance.clientKeys.startupEvents) {
    console.log(JSON.stringify(ev));
  }
  if (instance.clientKeys.listKeys().length === 0) {
    if (config.enableDashboard) {
      try {
        instance.clientKeys.createKey({ name: "Default Key (Auto-Generated)" });
      } catch (err) {
        const code = (err as NodeJS.ErrnoException)?.code;
        console.error(
          JSON.stringify({
            event: "gateway_refused_to_start",
            reason: err instanceof Error ? err.message : String(err),
            ...(code === "EACCES"
              ? { hint: "Permission denied writing gateway-keys.json in data directory. If using Docker non-root uid 1000, run: chown -R 1000:1000 data" }
              : {}),
          }),
        );
        process.exit(1);
      }
      console.log(
        JSON.stringify({
          event: "gateway_default_key_generated",
          note: "No GATEWAY_TOKEN set; generated a random sk-aq- key. View/copy it in the Web Console -> Sub-Keys."
        })
      );
    } else {
      console.error(
        JSON.stringify({
          event: "gateway_refused_to_start",
          reason: "No client API key configured (open mode is not supported). Set GATEWAY_TOKEN or ADMIN_PASSWORD in .env first."
        })
      );
      process.exit(1);
    }
  }

  const onListenError = (err: Error) => {
    console.error(
      JSON.stringify({
        event: "gateway_refused_to_start",
        reason: err.message,
      }),
    );
    process.exit(1);
  };
  instance.server.once("error", onListenError);
  instance.server.listen({ port: config.port, host: config.host, backlog: 512 }, () => {
    instance.server.off("error", onListenError);
    try {
      process.send?.({ type: "gateway_ready", version: readPackageVersion() });
    } catch {
      // Not supervised via IPC
    }
    console.log(
      JSON.stringify({
        event: "gateway_listening",
        host: config.host,
        port: config.port,
        baseUrl: `http://${config.host}:${config.port}/v1`,
        dashboardEnabled: config.enableDashboard,
        ...(config.enableDashboard
          ? { dashboardUrl: `http://${config.host}:${config.port}${config.dashboardPath}` }
          : {}),
        enabledKeys: instance.keyPool.enabledKeyCount(),
        lbStrategy: config.lbStrategy
      })
    );
    // Non-blocking staggered standby WS + OAuth token pre-warm + auto-replenishment after listen.
    const standbyStartTimer = setTimeout(() => {
      instance.engine.warmStandbyPool(instance.keyPool);
      instance.engine.startStandbyMaintenance(instance.keyPool);
    }, 1_500);
    standbyStartTimer.unref?.();
  });

  process.on("unhandledRejection", (reason) => {
    const msg = reason instanceof Error ? reason.message : String(reason);
    console.error(JSON.stringify({ event: "unhandled_rejection", message: redactSecrets(msg) }));
  });
  process.on("uncaughtException", (err) => {
    console.error(JSON.stringify({ event: "uncaught_exception", message: redactSecrets(err.message) }));
  });

  const shutdown = async (sig: string) => {
    console.log(JSON.stringify({ event: "gateway_shutdown", signal: sig }));
    await instance.close();
    process.exit(0);
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}
