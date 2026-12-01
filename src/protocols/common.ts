import { parseToolCallsFromText } from "../core/tool-bridge.js";
import { GatewayError } from "../core/types.js";
import type {
  GatewayStreamEvent,
  NormalizedImage,
  NormalizedToolCall,
  ParsedProtocolTurn,
  TurnTokenMetrics
} from "../core/types.js";

export interface CollectedTurnResult {
  thinking: string;
  text: string;
  toolCalls: NormalizedToolCall[];
  stopReason: "stop" | "tool_calls" | "length" | "stop_sequence";
  stopSequence?: string;
  metrics: TurnTokenMetrics;
}

function upgradeRoutedHeaderExact(thinking: string, actualModel: string): string {
  const exactTag = `routed=${actualModel}`;
  if (/^\[AWS Quick\] [^\n]*routed≈[^\s·\n]+/.test(thinking)) {
    return thinking.replace(/^(\[AWS Quick\] [^\n]*)routed≈[^\s·\n]+/, (_, prefix: string) => `${prefix}${exactTag}`);
  }
  if (thinking.startsWith("[AWS Quick] ") && !/^\[AWS Quick\] [^\n]*routed=/.test(thinking)) {
    const nlIdx = thinking.indexOf("\n");
    const firstLine = nlIdx >= 0 ? thinking.slice(0, nlIdx) : thinking;
    const rest = nlIdx >= 0 ? thinking.slice(nlIdx) : "";
    const updatedFirst = firstLine.includes(" · rephrased")
      ? firstLine.replace(" · rephrased", ` · ${exactTag} · rephrased`)
      : `${firstLine} · ${exactTag}`;
    return `${updatedFirst}${rest}`;
  }
  return thinking;
}

/**
 * Shared non-streaming event accumulator used across OpenAI Chat, OpenAI Responses, and Anthropic Messages.
 */
export async function collectTurnEvents(
  events: AsyncIterable<GatewayStreamEvent>,
  opts?: { allowedToolNames?: Set<string>; customToolNames?: Set<string>; disableParallelToolUse?: boolean },
): Promise<CollectedTurnResult> {
  let thinking = "";
  let text = "";
  let toolCalls: NormalizedToolCall[] = [];
  let stopReason: "stop" | "tool_calls" | "length" | "stop_sequence" = "stop";
  let stopSequence: string | undefined;
  let metrics: TurnTokenMetrics = {
    inputTokens: 1,
    outputTokens: 1,
    cacheReadTokens: 0,
    cacheWriteTokens: 0
  };

  for await (const ev of events) {
    if (ev.type === "reset") {
      thinking = "";
      text = "";
      toolCalls = [];
      stopReason = "stop";
      stopSequence = undefined;
    } else if (ev.type === "thinking") {
      if (ev.lateRoutingCorrection && ev.actualRoutedModel) {
        const upgraded = upgradeRoutedHeaderExact(thinking, ev.actualRoutedModel);
        thinking = upgraded !== thinking ? upgraded : `${thinking}${ev.text}`;
      } else {
        thinking += ev.text;
      }
    } else if (ev.type === "text") text += ev.text;
    else if (ev.type === "tool_call_end") {
      if (!opts?.disableParallelToolUse || toolCalls.length < 1) {
        toolCalls.push(ev.call);
      }
    } else if (ev.type === "tool_calls") {
      toolCalls = opts?.disableParallelToolUse ? ev.calls.slice(0, 1) : ev.calls;
    } else if (ev.type === "usage") {
      metrics = ev.metrics;
      if (ev.metrics.resolvedModel) {
        thinking = upgradeRoutedHeaderExact(thinking, ev.metrics.resolvedModel);
      }
    } else if (ev.type === "done") {
      stopReason = ev.stopReason;
      stopSequence = ev.stopSequence;
    }
  }

  if (toolCalls.length === 0 && opts?.allowedToolNames && opts.allowedToolNames.size > 0 && text) {
    const recovered = parseToolCallsFromText(text, opts.allowedToolNames, opts.customToolNames);
    if (recovered.toolCalls.length > 0) {
      text = recovered.cleanText;
      toolCalls = opts.disableParallelToolUse ? recovered.toolCalls.slice(0, 1) : recovered.toolCalls;
      stopReason = "tool_calls";
      stopSequence = undefined;
    }
  }

  return { thinking, text, toolCalls, stopReason, ...(stopSequence !== undefined ? { stopSequence } : {}), metrics };
}

/**
 * Extracts active client tool whitelists for non-streaming bare-fence recovery,
 * honoring forced `tool_choice: { type: "tool", name }`, custom `wireName`s, and parallel caps.
 */
export function toolRecoverySetsForTurn(
  turn: Pick<ParsedProtocolTurn, "tools" | "toolChoice" | "rawBody">,
): { allowedToolNames?: Set<string>; customToolNames?: Set<string>; disableParallelToolUse?: boolean } {
  if (!turn.tools.length || turn.toolChoice === "none") return {};
  const rawTc =
    turn.rawBody?.tool_choice && typeof turn.rawBody.tool_choice === "object"
      ? (turn.rawBody.tool_choice as { disable_parallel_tool_use?: unknown })
      : undefined;
  const disableParallelToolUse =
    turn.rawBody?.parallel_tool_calls === false || rawTc?.disable_parallel_tool_use === true;
  const forcedToolName =
    typeof turn.toolChoice === "object" && turn.toolChoice.type === "tool" && turn.toolChoice.name
      ? turn.toolChoice.name.trim()
      : "";
  const allowedToolNames = new Set<string>();
  const customToolNames = new Set<string>();
  for (const t of turn.tools) {
    const matchesForced = !forcedToolName || t.name === forcedToolName || t.wireName === forcedToolName;
    if (matchesForced) {
      if (t.name) allowedToolNames.add(t.name);
      if (t.wireName) allowedToolNames.add(t.wireName);
    }
    if (t.toolKind === "custom") {
      if (t.name) customToolNames.add(t.name);
      if (t.wireName) customToolNames.add(t.wireName);
    }
  }
  if (forcedToolName && allowedToolNames.size === 0) {
    allowedToolNames.add(forcedToolName);
  }
  return {
    allowedToolNames,
    ...(customToolNames.size > 0 ? { customToolNames } : {}),
    ...(disableParallelToolUse ? { disableParallelToolUse: true } : {}),
  };
}

/**
 * Flat per-image input-token estimate. Real vision cost depends on pixel dimensions (roughly
 * 1.1-1.6k tokens for a typical large image), never on the base64 byte length, so the payload
 * must not be counted as text. Upstream usage replaces this estimate whenever it is reported.
 */
export const IMAGE_TOKEN_ESTIMATE = 1200;

export function estimateImageTokens(imageCount: number): number {
  return Math.max(0, imageCount) * IMAGE_TOKEN_ESTIMATE;
}

export function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/**
 * Soft-bridges OpenAI `response_format` / Responses `text.format` / Anthropic `output_config.format`
 * (`json_object` and `json_schema`) into a strict JSON output system instruction so clients like
 * OpenWebUI, LangChain, Cherry Studio, and OpenAI SDK `.parse()` work cleanly instead of failing 400.
 * Still throws `400 unsupported_parameter` for genuinely unknown/unsupported format types.
 */
export function buildStructuredOutputBridgePrompt(
  fmt: unknown,
  paramName: "response_format" | "text.format" | "output_config.format",
): string | null {
  if (!isRecord(fmt) || fmt.type === undefined || fmt.type === "text") return null;
  const kind = typeof fmt.type === "string" ? fmt.type : typeof fmt.type;
  if (kind === "json_object") {
    return [
      "## Structured JSON Output Requirement",
      "Output a single valid JSON object directly as plain text without markdown code fences or surrounding commentary.",
    ].join("\n");
  }
  if (kind === "json_schema") {
    const nested = isRecord(fmt.json_schema) ? fmt.json_schema : fmt;
    const schemaName = typeof nested.name === "string" && nested.name.trim() ? nested.name.trim() : undefined;
    const schemaObj = isRecord(nested.schema) ? nested.schema : undefined;
    let schemaStr = "";
    if (schemaObj) {
      try {
        const raw = JSON.stringify(schemaObj);
        schemaStr = raw.length > 16_000 ? `${raw.slice(0, 16_000)}...` : raw;
      } catch {
        schemaStr = "";
      }
    }
    return [
      `## Structured JSON Schema Output Requirement${schemaName ? ` (${schemaName})` : ""}`,
      "Output a single valid raw JSON value conforming to the JSON Schema below directly as plain text without markdown code fences or surrounding prose.",
      ...(schemaStr ? [`JSON Schema:\n${schemaStr}`] : []),
    ].join("\n");
  }
  throw new GatewayError(
    `\`${paramName}\` of type '${kind}' is not supported. Supported types are 'text', 'json_object', and 'json_schema'.`,
    400,
    "unsupported_parameter",
    paramName,
  );
}

export function parseDataUrlOrRemoteImage(rawUrl: string): NormalizedImage | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new GatewayError("Empty or invalid media/file payload.", 400, "invalid_image");
  }
  if (/^data:/i.test(trimmed)) {
    const dataMatch = /^data:([^;,]+)(?:;[^,]*)?;base64,([\s\S]*)$/i.exec(trimmed);
    if (!dataMatch) {
      throw new GatewayError("Empty or invalid media/file payload.", 400, "invalid_image");
    }
    const mimeType = (dataMatch[1] || "").trim().toLowerCase();
    if (!mimeType.startsWith("image/")) {
      throw new GatewayError("Image data URL must have an image/* MIME type.", 400, "invalid_image");
    }
    const clean = (dataMatch[2] || "").replace(/\s+/g, "");
    if (!clean || Buffer.from(clean, "base64").byteLength === 0) {
      throw new GatewayError("Empty or invalid media/file payload.", 400, "invalid_image");
    }
    return {
      mimeType,
      data: clean,
    };
  }
  let parsed: URL | null = null;
  try {
    parsed = new URL(trimmed);
  } catch {
    parsed = null;
  }
  if (!parsed || (parsed.protocol !== "http:" && parsed.protocol !== "https:")) {
    throw new GatewayError(
      "Image URL must be a base64 data URL or an http(s) URL.",
      400,
      "invalid_request_error",
      "image_url"
    );
  }
  return { url: trimmed };
}

/**
 * Unified contract implemented by every LLM protocol adapter (OpenAI Chat, OpenAI Responses, Anthropic Messages).
 * Eliminates route boilerplate and double-parsing in `server.ts`.
 */
export interface ProtocolAdapter {
  readonly errorFormat: "openai" | "anthropic";
  parse(body: unknown, headers: Record<string, string | string[] | undefined>, signal?: AbortSignal): ParsedProtocolTurn;
  collectJson(events: AsyncIterable<GatewayStreamEvent>, turn: ParsedProtocolTurn): Promise<Record<string, unknown>>;
  streamSse(events: AsyncIterable<GatewayStreamEvent>, turn: ParsedProtocolTurn): AsyncGenerator<string, void, unknown>;
  formatSseErrorFrame(err: GatewayError): string;
}

/** Maps internal error codes onto the `type` vocabulary of the official OpenAI / Anthropic APIs (the precise code stays in `code`). */
export function officialErrorType(err: { status: number; code: string }, flavor: "openai" | "anthropic"): string {
  const s = err.status;
  if (s === 400 || s === 405 || s === 415 || s === 422) return "invalid_request_error";
  if (s === 401) return "authentication_error";
  if (s === 403) return "permission_error";
  if (s === 404) return flavor === "anthropic" ? "not_found_error" : "invalid_request_error";
  if (s === 413) return flavor === "anthropic" ? "request_too_large" : "invalid_request_error";
  if (s === 429) return "rate_limit_error";
  if (s === 529 || err.code === "overloaded") return flavor === "anthropic" ? "overloaded_error" : "server_error";
  return flavor === "anthropic" ? "api_error" : "server_error";
}

export function requireModelField(body: Record<string, unknown>): string {
  if (typeof body.model !== "string" || !body.model.trim()) {
    throw new GatewayError("`model` is required.", 400, "invalid_request_error", "model");
  }
  return body.model.trim();
}
