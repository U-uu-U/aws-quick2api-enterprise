/**
 * Streaming sanitizer for AWS Quick's proprietary interactive UI XML tags
 * (`<decision>`, `<decisions>`, `<artifact>`) that third-party OpenAI/Anthropic
 * clients cannot render natively.
 *
 * Converts them cleanly into standard Markdown while:
 * - Preserving 0-latency streaming for normal text
 * - Never touching tags inside Markdown fenced code blocks (``` or ~~~)
 * - Gracefully flushing incomplete tags at end-of-stream or above a safety buffer cap
 */

const MAX_TAG_BUFFER_CHARS = 32_768;
const MAX_FENCE_LINE_HOLD_CHARS = 256;
const TAG_PREFIXES = ["<decisions", "<decision", "<artifact"] as const;
const HEX_CITATION_RE = /(?:[ \t]*\[@[0-9a-f]{6}(?:\s+@[0-9a-f]{6})*\])+/g;
const PARTIAL_HEX_CITATION_TAIL_RE =
  /[ \t]*\[(?:@(?:[0-9a-f]{0,5}|[0-9a-f]{6}(?:\s+@[0-9a-f]{6})*(?:\s+(?:@[0-9a-f]{0,6})?)?))?$/;
const TRAILING_HORIZONTAL_WS_RE = /[ \t]{1,2}$/;

function decodeBasicXmlEntities(text: string): string {
  return text
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

function parseXmlAttrs(attrText: string): Record<string, string> {
  const attrs: Record<string, string> = Object.create(null);
  const re = /([a-zA-Z_][\w:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(attrText)) !== null) {
    const key = m[1]!.toLowerCase();
    const val = decodeBasicXmlEntities(m[2] ?? m[3] ?? "");
    attrs[key] = val;
  }
  return attrs;
}

function hasCjk(text: string): boolean {
  return /[\u4e00-\u9fff]/.test(text);
}

function renderSingleDecision(attrText: string, innerXml: string): string {
  const attrs = parseXmlAttrs(attrText);
  const question = (attrs.question || "").trim();
  const isMulti = String(attrs.multi || "").toLowerCase() === "true";

  const options: Array<{ label: string; description: string }> = [];
  const optRe = /<option\b([^>]*)>([\s\S]*?)<\/option>/gi;
  let m: RegExpExecArray | null;
  while ((m = optRe.exec(innerXml)) !== null) {
    const oAttrs = parseXmlAttrs(m[1] || "");
    const label = decodeBasicXmlEntities((m[2] || "").replace(/\s+/g, " ").trim());
    const description = (oAttrs.description || "").replace(/\s+/g, " ").trim();
    if (label || description) {
      options.push({ label: label || description, description: label ? description : "" });
    }
  }

  if (!question && options.length === 0) return "";

  const cjk = hasCjk(question) || options.some((o) => hasCjk(o.label) || hasCjk(o.description));
  const lines: string[] = [];
  if (question) {
    const alreadyAnnotated = /(可多选|多选|multi-?select)/i.test(question);
    const multiSuffix = isMulti && !alreadyAnnotated ? (cjk ? "（可多选）" : " (multi-select)") : "";
    lines.push(`**${question}**${multiSuffix}`);
  }
  for (const opt of options) {
    if (opt.description && opt.description !== opt.label) {
      lines.push(`- **${opt.label}** — ${opt.description}`);
    } else {
      lines.push(`- **${opt.label}**`);
    }
  }
  return `\n${lines.join("\n")}\n`;
}

function renderDecisionsBlock(innerXml: string): string {
  const rendered: string[] = [];
  const re = /<decision\b([^>]*)>([\s\S]*?)(?:<\/decision>|<\/invoke>)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(innerXml)) !== null) {
    const block = renderSingleDecision(m[1] || "", m[2] || "").trim();
    if (block) rendered.push(block);
  }
  if (rendered.length === 0) return "";
  return `\n${rendered.join("\n\n")}\n`;
}

function renderArtifactBlock(attrText: string, innerBody: string | null): string {
  const attrs = parseXmlAttrs(attrText);
  const type = (attrs.type || "").toLowerCase();
  const title = (attrs.title || attrs.caption || "").trim();
  const src = (attrs.src || "").trim();

  if (type === "image" && src) {
    return `\n![${title || "image"}](${src})\n`;
  }
  const body = (innerBody || "").trim();
  if (body) {
    return title ? `\n**${title}**\n\n${body}\n` : `\n${body}\n`;
  }
  if (title) {
    return `\n> ${title}\n`;
  }
  return "";
}

/**
 * Checks if `tail` ends with a partial opening prefix of any watched tag (e.g. `<`, `<d`, `<dec`, `<art`).
 * Returns the index in `tail` where that potential prefix starts, or -1 if none.
 */
function findTrailingTagPrefixStart(text: string): number {
  const lower = text.toLowerCase();
  const maxCheck = Math.min(lower.length, 11); // longest prefix is "<decisions" (10 chars)
  for (let len = maxCheck; len >= 1; len--) {
    const slice = lower.slice(lower.length - len);
    if (!slice.startsWith("<")) continue;
    for (const prefix of TAG_PREFIXES) {
      if (prefix.startsWith(slice)) {
        return lower.length - len;
      }
    }
  }
  return -1;
}

function findLeadingWatchedTag(buf: string): "decisions" | "decision" | "artifact" | null {
  if (buf[0] !== "<") return null;
  const head = buf.slice(0, 14).toLowerCase();
  if (/^<decisions(?:\s|>)/.test(head)) return "decisions";
  if (/^<decision(?:\s|>)/.test(head)) return "decision";
  if (/^<artifact\s/.test(head)) return "artifact";
  return null;
}

export class StreamingUiTagSanitizer {
  private buf = "";
  private inFence = false;
  private fenceChar = "";
  private fenceLen = 0;
  private atLineStart = true;
  private inlineCodeTicks = 0;
  private inlineEndedWithNl = false;

  private updateLineStartState(text: string): void {
    if (!text) return;
    this.atLineStart = text.endsWith("\n");
  }

  private sanitizePlainProse(text: string): string {
    if (!text) return "";
    const cleaned = text.includes("[@") ? text.replace(HEX_CITATION_RE, "") : text;
    if (cleaned) {
      this.updateLineStartState(cleaned);
    } else if (text.includes("\n")) {
      this.updateLineStartState(text);
    }
    return cleaned;
  }

  private emitRenderedMarkdown(rendered: string): string {
    if (!rendered) return "";
    const cleaned = rendered.includes("[@") ? rendered.replace(HEX_CITATION_RE, "") : rendered;
    this.updateLineStartState(cleaned);
    return cleaned;
  }

  feed(chunk: string): string {
    if (!chunk) return "";
    // Zero-allocation O(1) fast-path for ordinary mid-line text deltas with no tags, backticks, brackets, or trailing spaces.
    if (
      this.buf.length === 0 &&
      !this.inFence &&
      this.inlineCodeTicks === 0 &&
      !this.atLineStart &&
      !chunk.includes("<") &&
      !chunk.includes("`") &&
      !chunk.includes("[") &&
      !chunk.includes("\n") &&
      !TRAILING_HORIZONTAL_WS_RE.test(chunk)
    ) {
      return chunk;
    }

    let prevBufLen = this.buf.length;
    this.buf += chunk;
    let out = "";

    while (this.buf.length > 0) {
      // 1. Inside a Markdown fenced code block (``` or ~~~): pass through verbatim without touching tags or citations.
      if (this.inFence) {
        const nl = this.buf.indexOf("\n");
        if (nl === -1) {
          if (
            this.atLineStart &&
            this.buf.length <= MAX_FENCE_LINE_HOLD_CHARS &&
            /^[ \t]*[`~]*[ \t]*\r?$/.test(this.buf)
          ) {
            break;
          }
          out += this.buf;
          this.atLineStart = false;
          this.buf = "";
          prevBufLen = 0;
          break;
        }
        const line = this.buf.slice(0, nl + 1);
        if (this.atLineStart) {
          const closeMatch = /^[ \t]*(`{3,}|~{3,})[ \t]*\r?\n$/.exec(line);
          if (
            closeMatch &&
            closeMatch[1]![0] === this.fenceChar &&
            closeMatch[1]!.length >= this.fenceLen
          ) {
            this.inFence = false;
            this.fenceChar = "";
            this.fenceLen = 0;
          }
        }
        this.atLineStart = true;
        out += line;
        this.buf = this.buf.slice(nl + 1);
        prevBufLen = 0;
        continue;
      }

      // 2. Inside an inline backtick code span (`...` or ``...``): pass through verbatim;
      //    reset on double newline (`\n\n`) so an unclosed stray backtick never locks subsequent paragraphs.
      if (this.inlineCodeTicks > 0) {
        let i = 0;
        let closedOrReset = false;
        while (i < this.buf.length) {
          const ch = this.buf[i]!;
          if (ch === "\r") {
            i += 1;
            continue;
          }
          if (ch === "\n") {
            if (this.inlineEndedWithNl) {
              const emit = this.buf.slice(0, i + 1);
              out += emit;
              this.inlineCodeTicks = 0;
              this.inlineEndedWithNl = false;
              this.atLineStart = true;
              this.buf = this.buf.slice(i + 1);
              prevBufLen = 0;
              closedOrReset = true;
              break;
            }
            this.inlineEndedWithNl = true;
            i += 1;
            continue;
          }
          this.inlineEndedWithNl = false;

          if (ch === "`") {
            let k = 1;
            while (i + k < this.buf.length && this.buf[i + k] === "`") k += 1;
            if (i + k === this.buf.length && this.buf.length <= MAX_TAG_BUFFER_CHARS) {
              // Backtick run touches chunk boundary; emit preceding inline code and wait to finalize run length.
              if (i > 0) {
                const pre = this.buf.slice(0, i);
                out += pre;
                this.updateLineStartState(pre);
                this.buf = this.buf.slice(i);
                prevBufLen = 0;
              }
              closedOrReset = true;
              i = -1;
              break;
            }
            if (k === this.inlineCodeTicks) {
              const emit = this.buf.slice(0, i + k);
              out += emit;
              this.inlineCodeTicks = 0;
              this.inlineEndedWithNl = false;
              this.atLineStart = false;
              this.buf = this.buf.slice(i + k);
              prevBufLen = 0;
              closedOrReset = true;
              break;
            }
            i += k;
            continue;
          }
          i += 1;
        }

        if (closedOrReset) {
          if (i === -1) break;
          continue;
        }
        out += this.buf;
        this.updateLineStartState(this.buf);
        this.buf = "";
        prevBufLen = 0;
        break;
      }

      // 3. At start of a line: check for potential or complete opening code fence (` ``` ` or ` ~~~ `).
      if (this.atLineStart) {
        if (
          this.buf.length <= 16 &&
          (/^[ \t]+$/.test(this.buf) || /^[ \t]*(?:`+|~{1,2})$/.test(this.buf))
        ) {
          break;
        }
        const openFenceMatch = /^[ \t]*(`{3,}|~{3,})([^\n]*)/.exec(this.buf);
        if (openFenceMatch) {
          const marker = openFenceMatch[1]!;
          const rest = openFenceMatch[2] ?? "";
          const nl = this.buf.indexOf("\n");
          if (nl === -1 && this.buf.length <= MAX_FENCE_LINE_HOLD_CHARS) {
            // Wait for newline to distinguish single-line ```inline``` code spans from fenced code blocks.
            break;
          }
          const isBacktickInlineSpan = marker[0] === "`" && rest.includes("`");
          if (!isBacktickInlineSpan) {
            this.inFence = true;
            this.fenceChar = marker[0]!;
            this.fenceLen = marker.length;
            if (nl === -1) {
              out += this.buf;
              this.atLineStart = false;
              this.buf = "";
              prevBufLen = 0;
              break;
            }
            const line = this.buf.slice(0, nl + 1);
            out += line;
            this.atLineStart = true;
            this.buf = this.buf.slice(nl + 1);
            prevBufLen = 0;
            continue;
          }
        }
      }

      // 4. O(1) fast check when `this.buf` is already buffering an active watched tag at index 0.
      let matchIdx = -1;
      let matchKind: "decisions" | "decision" | "artifact" | null = findLeadingWatchedTag(this.buf);
      if (matchKind !== null) {
        matchIdx = 0;
      } else if (this.buf.includes("<")) {
        const lower = this.buf.toLowerCase();
        const reDecisions = /<decisions(?:\s|>)/.exec(lower);
        if (reDecisions) {
          matchIdx = reDecisions.index;
          matchKind = "decisions";
        }
        const reDecision = /<decision(?:\s|>)/.exec(lower);
        if (reDecision && (matchIdx === -1 || reDecision.index < matchIdx)) {
          matchIdx = reDecision.index;
          matchKind = "decision";
        }
        const reArtifact = /<artifact\s/.exec(lower);
        if (reArtifact && (matchIdx === -1 || reArtifact.index < matchIdx)) {
          matchIdx = reArtifact.index;
          matchKind = "artifact";
        }
      }

      // Check if an inline backtick span or a `~~~` fenced block starts BEFORE `matchIdx`.
      if (matchIdx !== 0) {
        const btIdx = this.buf.indexOf("`");
        const tildeMatch = this.buf.includes("~~~") ? /(?:^|\n)[ \t]*~{3,}/.exec(this.buf) : null;
        const tildeIdx = tildeMatch
          ? tildeMatch.index + (tildeMatch[0].startsWith("\n") ? 1 : 0)
          : -1;

        let earliestCodeIdx = -1;
        let codeKind: "backtick" | "tilde_fence" | null = null;
        if (btIdx !== -1 && (matchIdx === -1 || btIdx < matchIdx)) {
          earliestCodeIdx = btIdx;
          codeKind = "backtick";
        }
        if (
          tildeIdx !== -1 &&
          (matchIdx === -1 || tildeIdx < matchIdx) &&
          (earliestCodeIdx === -1 || tildeIdx < earliestCodeIdx)
        ) {
          earliestCodeIdx = tildeIdx;
          codeKind = "tilde_fence";
        }

        if (codeKind === "tilde_fence" && earliestCodeIdx > 0) {
          out += this.sanitizePlainProse(this.buf.slice(0, earliestCodeIdx));
          this.buf = this.buf.slice(earliestCodeIdx);
          prevBufLen = 0;
          continue;
        }

        if (codeKind === "backtick") {
          const lineStart = this.buf.lastIndexOf("\n", earliestCodeIdx - 1) + 1;
          const isAtFreshLine = lineStart > 0 || this.atLineStart;
          const indentOnlyBeforeTick =
            isAtFreshLine && /^[ \t]*$/.test(this.buf.slice(lineStart, earliestCodeIdx));

          if (indentOnlyBeforeTick && lineStart > 0) {
            // Flush preceding lines so next iteration handles potential line-start ``` fence cleanly at index 0.
            out += this.sanitizePlainProse(this.buf.slice(0, lineStart));
            this.buf = this.buf.slice(lineStart);
            prevBufLen = 0;
            continue;
          }

          if (earliestCodeIdx > 0 && !indentOnlyBeforeTick) {
            out += this.sanitizePlainProse(this.buf.slice(0, earliestCodeIdx));
            this.buf = this.buf.slice(earliestCodeIdx);
            prevBufLen = 0;
            continue;
          }

          // `earliestCodeIdx` is at index 0 (or preceded only by line-start spaces/tabs when `lineStart === 0`).
          let k = 1;
          while (earliestCodeIdx + k < this.buf.length && this.buf[earliestCodeIdx + k] === "`") {
            k += 1;
          }
          if (earliestCodeIdx + k === this.buf.length && this.buf.length <= MAX_TAG_BUFFER_CHARS) {
            break;
          }
          if (earliestCodeIdx > 0) {
            out += this.buf.slice(0, earliestCodeIdx);
          }
          out += this.buf.slice(earliestCodeIdx, earliestCodeIdx + k);
          this.inlineCodeTicks = k;
          this.inlineEndedWithNl = false;
          this.atLineStart = false;
          this.buf = this.buf.slice(earliestCodeIdx + k);
          prevBufLen = 0;
          continue;
        }
      }

      if (matchIdx === -1) {
        // Pure prose with no backticks and no complete watched tags: check trailing holdbacks.
        const partialTagIdx = this.buf.includes("<") ? findTrailingTagPrefixStart(this.buf) : -1;
        const nlLast = this.buf.lastIndexOf("\n");
        const tailAfterNl = nlLast === -1 ? this.buf : this.buf.slice(nlLast + 1);
        const partialFenceIdx =
          /^[ \t]*~{1,2}$/.test(tailAfterNl) ||
          ((nlLast !== -1 || this.atLineStart) && tailAfterNl.length <= 16 && /^[ \t]+$/.test(tailAfterNl))
            ? nlLast === -1
              ? 0
              : nlLast + 1
            : -1;

        let partialCitIdx = -1;
        const citTail = PARTIAL_HEX_CITATION_TAIL_RE.exec(this.buf);
        if (citTail) {
          partialCitIdx = citTail.index;
        } else {
          const wsTail = TRAILING_HORIZONTAL_WS_RE.exec(this.buf);
          if (wsTail) partialCitIdx = wsTail.index;
        }

        let holdIdx = -1;
        for (const cand of [partialTagIdx, partialFenceIdx, partialCitIdx]) {
          if (cand !== -1 && (holdIdx === -1 || cand < holdIdx)) {
            holdIdx = cand;
          }
        }

        if (holdIdx === -1) {
          out += this.sanitizePlainProse(this.buf);
          this.buf = "";
          prevBufLen = 0;
        } else if (holdIdx > 0) {
          out += this.sanitizePlainProse(this.buf.slice(0, holdIdx));
          this.buf = this.buf.slice(holdIdx);
          prevBufLen = 0;
        }
        break;
      }

      // Emit normal prose preceding the watched tag and reset `prevBufLen` so remaining buffer scans cleanly.
      if (matchIdx > 0) {
        out += this.sanitizePlainProse(this.buf.slice(0, matchIdx));
        this.buf = this.buf.slice(matchIdx);
        prevBufLen = 0;
        continue;
      }

      // `this.buf` starts right at the watched tag! Wait for its closing tag.
      // O(1) tail pre-check prevents O(N^2) regex rescans while buffering large (up to 32KB) blocks;
      // `prevBufLen` is always reset to 0 whenever `this.buf` shrinks so subsequent text never freezes!
      const tailSlice = prevBufLen > 0 ? this.buf.slice(Math.max(0, prevBufLen - 16)) : this.buf;
      if (matchKind === "decisions") {
        const m = tailSlice.includes("</")
          ? /^<decisions\b(?:"[^"]*"|'[^']*'|[^>"'])*>([\s\S]*?)<\/decisions>/i.exec(this.buf)
          : null;
        if (!m) {
          if (this.buf.length > MAX_TAG_BUFFER_CHARS) {
            out += this.sanitizePlainProse(this.buf);
            this.buf = "";
            prevBufLen = 0;
          }
          break;
        }
        out += this.emitRenderedMarkdown(renderDecisionsBlock(m[1] || ""));
        this.buf = this.buf.slice(m[0].length);
        prevBufLen = 0;
        continue;
      }

      if (matchKind === "decision") {
        const m = tailSlice.includes("</")
          ? /^<decision\b((?:"[^"]*"|'[^']*'|[^>"'])*)>([\s\S]*?)(?:<\/decision>|<\/invoke>)/i.exec(this.buf)
          : null;
        if (!m) {
          if (this.buf.length > MAX_TAG_BUFFER_CHARS) {
            out += this.sanitizePlainProse(this.buf);
            this.buf = "";
            prevBufLen = 0;
          }
          break;
        }
        out += this.emitRenderedMarkdown(renderSingleDecision(m[1] || "", m[2] || ""));
        this.buf = this.buf.slice(m[0].length);
        prevBufLen = 0;
        continue;
      }

      if (matchKind === "artifact") {
        const selfClose = tailSlice.includes("/>")
          ? /^<artifact\b((?:"[^"]*"|'[^']*'|[^>"'])*)\/>/i.exec(this.buf)
          : null;
        if (selfClose) {
          out += this.emitRenderedMarkdown(renderArtifactBlock(selfClose[1] || "", null));
          this.buf = this.buf.slice(selfClose[0].length);
          prevBufLen = 0;
          continue;
        }
        const paired = tailSlice.includes("</")
          ? /^<artifact\b((?:"[^"]*"|'[^']*'|[^>"'])*)>([\s\S]*?)<\/artifact>/i.exec(this.buf)
          : null;
        if (paired) {
          out += this.emitRenderedMarkdown(renderArtifactBlock(paired[1] || "", paired[2] || ""));
          this.buf = this.buf.slice(paired[0].length);
          prevBufLen = 0;
          continue;
        }
        if (this.buf.length > MAX_TAG_BUFFER_CHARS) {
          out += this.sanitizePlainProse(this.buf);
          this.buf = "";
          prevBufLen = 0;
        }
        break;
      }
    }

    return out;
  }

  flush(): string {
    if (!this.buf) return "";
    const rem = this.buf;
    this.buf = "";
    if (this.inFence || this.inlineCodeTicks > 0) {
      this.updateLineStartState(rem);
      return rem;
    }
    return this.sanitizePlainProse(rem);
  }
}
