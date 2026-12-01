import { GatewayError } from "./types.js";

const MAX_STOP_SEQUENCES = 64;
const MAX_STOP_SEQUENCE_LENGTH = 512;

/**
 * Parses and validates OpenAI `stop` (`string | string[]`) or Anthropic `stop_sequences` (`string[]`).
 * Returns `undefined` when not provided or empty so callers pay zero runtime overhead on normal turns.
 */
export function parseStopSequences(
  raw: unknown,
  paramName: "stop" | "stop_sequences",
  opts?: { allowSingleString?: boolean },
): string[] | undefined {
  if (raw === undefined || raw === null) return undefined;
  const allowSingleString = opts?.allowSingleString ?? (paramName === "stop");

  let items: unknown[];
  if (typeof raw === "string") {
    if (!allowSingleString) {
      throw new GatewayError(
        `\`${paramName}\` must be an array of non-empty strings.`,
        400,
        "invalid_request_error",
        paramName,
      );
    }
    if (!raw) return undefined;
    items = [raw];
  } else if (Array.isArray(raw)) {
    items = raw;
  } else {
    throw new GatewayError(
      allowSingleString
        ? `\`${paramName}\` must be a string or an array of strings.`
        : `\`${paramName}\` must be an array of strings.`,
      400,
      "invalid_request_error",
      paramName,
    );
  }

  if (items.length > MAX_STOP_SEQUENCES) {
    throw new GatewayError(
      `\`${paramName}\` supports at most ${MAX_STOP_SEQUENCES} sequences.`,
      400,
      "invalid_request_error",
      paramName,
    );
  }

  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    if (typeof item !== "string") {
      throw new GatewayError(
        `Every element in \`${paramName}\` must be a string.`,
        400,
        "invalid_request_error",
        paramName,
      );
    }
    if (item.length === 0) {
      if (paramName === "stop_sequences") {
        throw new GatewayError(
          "`stop_sequences` entries must be non-empty strings.",
          400,
          "invalid_request_error",
          paramName,
        );
      }
      continue;
    }
    if (item.length > MAX_STOP_SEQUENCE_LENGTH) {
      throw new GatewayError(
        `Each \`${paramName}\` entry must be <= ${MAX_STOP_SEQUENCE_LENGTH} characters.`,
        400,
        "invalid_request_error",
        paramName,
      );
    }
    if (!seen.has(item)) {
      seen.add(item);
      out.push(item);
    }
  }
  return out.length > 0 ? out : undefined;
}

export interface StopSequenceFeedResult {
  /** Safe prefix text guaranteed not to overlap any stop sequence. */
  emit: string;
  /** Matched stop sequence when truncation triggered; `undefined` while stream continues. */
  matched?: string;
}

/**
 * Streaming stop-sequence matcher with minimal prefix-aware tail holdback:
 * - Zero latency overhead on chunks whose trailing characters cannot begin any stop sequence.
 * - Never leaks partial stop tokens split across arbitrary chunk boundaries (including 1-char deltas).
 * - Picks the earliest match start index (breaking ties by caller-specified sequence order).
 * - Operates strictly on assistant prose text (never thinking blocks or `<tool_call>` payloads).
 */
export class StopSequenceMatcher {
  private readonly sequences: string[];
  private readonly maxLen: number;
  private pending = "";
  private matchedSeq: string | undefined;

  constructor(sequences: readonly string[]) {
    const deduped: string[] = [];
    const seen = new Set<string>();
    let maxLen = 0;
    for (const s of sequences) {
      if (s && !seen.has(s)) {
        seen.add(s);
        deduped.push(s);
        if (s.length > maxLen) maxLen = s.length;
      }
    }
    this.sequences = deduped;
    this.maxLen = maxLen;
  }

  hasMatched(): boolean {
    return this.matchedSeq !== undefined;
  }

  getMatched(): string | undefined {
    return this.matchedSeq;
  }

  feed(chunk: string): StopSequenceFeedResult {
    if (this.matchedSeq !== undefined) {
      return { emit: "", matched: this.matchedSeq };
    }
    if (!chunk || this.sequences.length === 0) {
      return { emit: chunk };
    }

    const buf = this.pending + chunk;
    const match = this.findBestMatch(buf);

    if (match) {
      const { idx: bestIdx, seq: bestSeq } = match;
      // Check if an earlier-starting sequence or a longer overlapping sequence at `bestIdx`
      // is currently a strict prefix reaching the end of `buf` and could complete on the next chunk.
      let deferFromIdx = -1;
      for (let start = 0; start <= bestIdx; start += 1) {
        const tail = buf.slice(start);
        const canExtend = this.sequences.some((other) => other.length > tail.length && other.startsWith(tail));
        if (canExtend) {
          deferFromIdx = start;
          break;
        }
      }

      if (deferFromIdx !== -1) {
        const emit = deferFromIdx > 0 ? buf.slice(0, deferFromIdx) : "";
        this.pending = buf.slice(deferFromIdx);
        return { emit };
      }

      this.matchedSeq = bestSeq;
      this.pending = "";
      return {
        emit: bestIdx > 0 ? buf.slice(0, bestIdx) : "",
        matched: bestSeq,
      };
    }

    // Hold back ONLY the longest suffix of `buf` (at most `maxLen - 1` chars) that is a strict prefix
    // of at least one configured stop sequence, so non-matching prose streams with 0ms holdback.
    const maxHold = Math.min(buf.length, this.maxLen - 1);
    let holdLen = 0;
    if (maxHold > 0) {
      outer: for (let len = maxHold; len >= 1; len--) {
        const suffix = buf.slice(buf.length - len);
        for (const seq of this.sequences) {
          if (seq.length > len && seq.startsWith(suffix)) {
            holdLen = len;
            break outer;
          }
        }
      }
    }

    if (holdLen > 0) {
      this.pending = buf.slice(buf.length - holdLen);
      return { emit: buf.slice(0, buf.length - holdLen) };
    }
    this.pending = "";
    return { emit: buf };
  }

  private findBestMatch(buf: string): { idx: number; seq: string } | null {
    let bestIdx = -1;
    let bestSeq: string | undefined;
    for (const seq of this.sequences) {
      const idx = buf.indexOf(seq);
      if (idx === -1) continue;
      if (bestIdx === -1 || idx < bestIdx || (idx === bestIdx && seq.length > bestSeq!.length)) {
        bestIdx = idx;
        bestSeq = seq;
      }
    }
    return bestIdx !== -1 && bestSeq !== undefined ? { idx: bestIdx, seq: bestSeq } : null;
  }

  /**
   * Flushes any held-back tail characters on natural turn completion or before a tool call.
   * If a shorter stop sequence was deferred at chunk end awaiting a longer overlapping sequence
   * (e.g. `"STOP"` vs `"STOP_NOW"`), confirms the shorter stop sequence match immediately.
   */
  flush(): string {
    if (this.matchedSeq !== undefined || !this.pending) {
      this.pending = "";
      return "";
    }
    const rem = this.pending;
    this.pending = "";
    const match = this.findBestMatch(rem);
    if (match) {
      this.matchedSeq = match.seq;
      return match.idx > 0 ? rem.slice(0, match.idx) : "";
    }
    return rem;
  }

  /** Convenience wrapper returning `{ emit, matched }` at end-of-stream. */
  flushResult(): StopSequenceFeedResult {
    const emit = this.flush();
    return this.matchedSeq !== undefined ? { emit, matched: this.matchedSeq } : { emit };
  }
}
