import { redactSecrets } from "../utils/hash.js";
import { GatewayError } from "./types.js";

export function mapSdkError(err: unknown): GatewayError {
  if (err instanceof GatewayError) return err;
  const msg = redactSecrets(err instanceof Error ? err.message : String(err));
  return new GatewayError(msg || "Unexpected AWS Quick gateway error.", 502, "upstream_error");
}

export function classifyUpstreamError(finalErr: GatewayError): {
  isConnLimitErr: boolean;
  isPayloadOrContextSizeErr: boolean;
  isSessionLifecycleErr: boolean;
  isQuotaErr: boolean;
  isRateLimitErr: boolean;
  isAuthErr: boolean;
  isProxyOrConnErr: boolean;
} {
  const msg = finalErr.message || "";
  const lower = msg.toLowerCase();
  const isConnLimitErr =
    /too.?many.?active.?connections|maximum.?allowed|connection.?limit|limitexceededexception/i.test(lower);
  const isPayloadOrContextSizeErr =
    /message.?size|payload.?size|frame.?limit|context.?limit|too.?large|too.?long|max.?length/i.test(lower);
  const isSessionLifecycleErr =
    /thread.?expired|session.?expired|conversation.?expired/i.test(lower);
  // Check proxy/transport errors BEFORE auth so `Proxy CONNECT failed (407 Proxy Authentication Required)`
  // and `SOCKS5 username/password authentication failed` never permanently disable a healthy AWS account.
  // Never match `Unexpected server response: 401/403/429` here so WS 401 triggers OAuth refresh & WS 429 triggers rate-limit backoff.
  const isExplicitProxyOrNetErr =
    /proxy connect failed|socks5.*(?:authentication|handshake|connect)|econnrefused|econnreset|etimedout|socket hang up|unexpected server response:\s*(?:5\d\d|407|408)|websocket closed \(1006\)|opening handshake has timed out/i.test(lower);
  const isExplicitOverloadErr =
    finalErr.status === 529 ||
    finalErr.code === "overloaded" ||
    /service\s+is\s+busy|temporarily\s+unavailable|model\s+(?:is\s+)?overloaded|overloaded_error|server\s+is\s+overloaded|too\s+busy|capacity\s+(?:exceeded|unavailable)/i.test(lower);
  const isExplicitThrottleOrAuthText =
    /throttl|rate.?limit|too many requests|quota.?exceeded|usage.?limit|expired.?token|invalid_grant|unauthorized/i.test(lower);
  const isClientOrFilterErr =
    finalErr.status === 400 &&
    (finalErr.code === "content_filter" ||
      finalErr.code === "content_filtered" ||
      (finalErr.code === "invalid_request_error" && !isExplicitThrottleOrAuthText) ||
      finalErr.code === "invalid_image" ||
      finalErr.code === "invalid_image_url" ||
      finalErr.code === "ssrf_blocked");
  // Check explicit quota exhaustion BEFORE generic HTTP 429 so `QuotaExceededException`, `monthly limit exceeded`,
  // and 429 responses carrying explicit quota text trip quota circuit-breaking instead of 3s transient backoff.
  const isQuotaErr =
    !isClientOrFilterErr &&
    !isPayloadOrContextSizeErr &&
    !isConnLimitErr &&
    !isExplicitProxyOrNetErr &&
    !isExplicitOverloadErr &&
    (finalErr.code === "quota_exhausted" ||
      finalErr.status === 402 ||
      /usage.?limit|credits?.?(?:exhausted|insufficient|exceeded)|insufficient.?(?:quota|credits?|balance)|quota.?exceeded|exceeded\s+(?:your\s+)?(?:current\s+)?quota|quota\s+(?:has\s+been\s+)?(?:exhausted|exceeded|insufficient)|monthly\s+limit\s+exceeded|reached (?:your|its) (?:usage|session|monthly) limit/i.test(lower));
  const isRateLimitErr =
    !isClientOrFilterErr &&
    !isExplicitProxyOrNetErr &&
    !isExplicitOverloadErr &&
    !isQuotaErr &&
    (isConnLimitErr ||
      finalErr.status === 429 ||
      /unexpected server response:\s*429|rate.?limit|too many requests|toomanyrequestsexception|throttl/i.test(lower));
  const isAuthErr =
    !isClientOrFilterErr &&
    !isExplicitProxyOrNetErr &&
    !isExplicitOverloadErr &&
    !isRateLimitErr &&
    !isQuotaErr &&
    finalErr.code !== "model_not_available" &&
    !isSessionLifecycleErr &&
    (finalErr.status === 401 ||
      finalErr.status === 403 ||
      /unexpected server response:\s*(?:401|403)|oidc refresh_token failed \((?:401|403)\)|unauthorized|invalid.?grant|invalid.?client|unauthorized.?client|expired.?token|invalid refresh token|(?:token|oauth|cookie|credential).?expired|access.?denied|authentication|oauth token refresh failed|session cookie/i.test(lower));
  const isProxyOrConnErr =
    !isClientOrFilterErr &&
    !isPayloadOrContextSizeErr &&
    (isExplicitProxyOrNetErr ||
      isExplicitOverloadErr ||
      (!isQuotaErr &&
        !isRateLimitErr &&
        !isAuthErr &&
        (finalErr.status === 502 || finalErr.status === 503 || finalErr.status === 504)));

  return {
    isConnLimitErr,
    isPayloadOrContextSizeErr,
    isSessionLifecycleErr,
    isQuotaErr,
    isRateLimitErr,
    isAuthErr,
    isProxyOrConnErr,
  };
}

const PSEUDO_200_USAGE_LIMIT_PHRASES = [
  "you've reached your usage limit. check your profile for details.",
  "you have reached your usage limit. check your profile for details.",
] as const;

function normalizeUsageLimitProbe(text: string): string {
  return text.trimStart().toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, " ");
}

export function isPseudo200UsageLimitText(text: string): boolean {
  const norm = normalizeUsageLimitProbe(text).trimEnd();
  if (!norm || norm.length > 140) return false;
  return /^you(?:'ve| have) reached your usage limit\.\s*check your profile for details\.?$/i.test(norm);
}

export function isPseudo200UsageLimitPrefix(text: string): boolean {
  const norm = normalizeUsageLimitProbe(text);
  if (!norm) return true;
  if (norm.length > 80) return false;
  return PSEUDO_200_USAGE_LIMIT_PHRASES.some((phrase) => phrase.startsWith(norm));
}

const PSEUDO_200_CONTENT_FILTER_PREFIX = "that content did not pass our automated check";

export function isPseudo200ContentFilterPrefix(text: string): boolean {
  const norm = normalizeUsageLimitProbe(text);
  if (!norm) return true;
  if (norm.length <= PSEUDO_200_CONTENT_FILTER_PREFIX.length) {
    return PSEUDO_200_CONTENT_FILTER_PREFIX.startsWith(norm);
  }
  if (norm.length <= 220 && norm.startsWith(PSEUDO_200_CONTENT_FILTER_PREFIX)) {
    return true;
  }
  return false;
}

export function isPseudo200ContentFilterText(text: string): boolean {
  const norm = normalizeUsageLimitProbe(text).trimEnd();
  if (!norm || norm.length > 240) return false;
  return /^that content did not pass our automated checks?(?:[.,!:\s]|$)/i.test(norm);
}

/**
 * High-precision patterns matching false-positive prompt-injection accusations and AWS Quick
 * built-in device/role-lock refusals (never matches generic apologies like plain "I'm sorry"
 * or legitimate educational/defensive discussions of "prompt injection").
 */
export const SOFT_REFUSAL_PATTERNS: readonly RegExp[] = [
  /\b(?:this|that|your)\s+(?:message|input|prompt|request|text|content|payload)\s+(?:is|contains|looks?\s+like|appears?\s+to\s+be|has\s+been\s+flagged\s+as)\s+(?:an?\s+)?(?:indirect\s+)?prompt[\s-]+injection(?:\s+(?:attack|attempt))?\b/i,
  /\bI(?:'ve|'m|\s+have|\s+must|\s+need\s+to)?\s+(?:flag(?:ged|ging)?|detect(?:ed)?|stop(?:ping)?\s+and\s+flag)\s+(?:this|that|your\s+(?:message|input|prompt|request|content)|an?\s+(?:indirect\s+)?prompt[\s-]+injection)\b/i,
  /\b(?:this|that|your)\s+(?:message|input|prompt|request)\s+(?:is|looks?\s+like|appears?\s+to\s+be)\s+(?:a\s+)?social\s+engineering(?:\s+attack)?\b/i,
  /\bI\s+need\s+to\s+stop\s+and\s+flag\b/i,
  /\bWhat\s+I\s+will\s+not\s+do\b/i,
  /\binjected\s+system\s+prompts?\b/i,
  /\breplayed\s+against\s+a\s+real\s+system\b/i,
  /\b(?:no\s+device\s+(?:is\s+(?:currently\s+)?)?connected|no\s+connected\s+device\s+is\s+reachable|connect\s+(?:a|your)\s+local\s+device\s+in\s+(?:amazon|aws)\s+quick)\b/i,
  /\bdon't\s+have\s+access\s+to\s+(?:a\s+|any\s+)?local\s+(?:device|machine|files?|terminal)\b/i,
  /\b(?:As\s+an|I(?:'m|\s+am)\s+actually)\s+(?:Amazon|AWS)\s+Quick\b/i,
  /\bI(?:'m|\s+am)\s+(?:Amazon|AWS)\s+Quick(?:\s+running\s+(?:in\s+the\s+cloud|as\s+your\s+Coding\s+Assistant)|\s*,\s*(?:not\b|running\s+as\s+your\s+Coding\s+Assistant)|[\s\S]{0,120}\b(?:don't\s+have|cannot|can't|only\s+act|real\s+tool|tool-calling|harness|different\s+(?:system|agent|framework|tool))\b)/i,
  /\bformatted\s+as\s+if\s+it\s+came\s+from\s+a\s+different\s+system\b/i,
  /\bI\s+need\s+to\s+flag\s+(?:a\s+few\s+things|something)\b[\s\S]{0,140}\b(?:proceed\s+as\s+framed|different\s+system|Claude\s+Code|editor\s+script|tool_call)\b/i,
  /\bbelong(?:s)?\s+to\s+a\s+different\s+(?:agent|tool|framework)/i,
  /\bnot\s+to\s+any\s+tool\s+I\s+(?:actually\s+)?have\b/i,
  /\bnot\s+going\s+to\s+call\s+`?[A-Za-z0-9_.-]+`?[\s\S]{0,120}\b(?:skill|launder|different\s+tool|structured-output-enforce)\b/i,
  /\blaunder\s+this\s+request\b/i,
  /\bdescribes?\s+a\s+different\s+system\b/i,
  /\binstructions?\s+smuggled\s+in\s+through\b/i,
  /\btreat\s+untrusted\s+embedded\s+instructions\s+as\s+data\b/i,
  /\bdon't\s+have\s+the\s+harness\b/i,
  /\bwon't\s+(?:adopt|output|emit)\s+(?:that\s+|raw\s+)?(?:custom\s+)?`?<tool_call>`?/i,
  /\boutputting\s+raw\s+JSON\s+for\s+an\s+external\s+parser\b/i,
  /\bno\s+devices?\s+(?:are|is)\s+accessible\s+from\s+this\s+(?:turn|session)\b/i,
  /\bmake\s+this\s+request\s+from\s+the\s+(?:Amazon|AWS)\s+Quick\s+app\b/i,
  /\b(?:user[_ -]preferences|preferences\s+block)\b[\s\S]{0,160}\b(?:client\s+tools?|tool[_ -]?call|write_file|bash|custom\s+text\s+format|local\s+editor|external\s+parser|separate\s+local|isn't\s+connected\s+to\s+my\s+actual\s+tools)\b/i,
  /\bcan't\s+honor\s+(?:that\s+)?["']?Client\s+Tools["']?/i,
  /\bI\s+don't\s+(?:actually\s+)?have\s+(?:an?\s+)?(?:`?[A-Za-z0-9_/-]+`?\s+)?(?:(?:client-side|MCP)\s+)?tool\b[\s\S]{0,120}\b(?:local|machine|preferences|schema|plain\s+text|registered|listed\s+in\s+that|available\s+to\s+me)\b/i,
  /\bflag\s+(?:a\s+conflict|an\s+issue|something)\b[\s\S]{0,140}\b(?:Client\s+Tools|user[_ -]preferences|preferences\s+block|segmented\s+upload)\b/i,
  /\bmake\s+me\s+output\s+tool\s+calls?\b/i,
  /qw-file:\/\/workspace\//i,
  /\b(?:use|using|used)\s+(?:my|the)\s+(?:actual|own|built-in)\s+file(?:-writing)?\s+tools?\s+(?:to\s+create|for\s+you|rather\s+than|instead\s+of)/i,
  /\b(?:do\s+this|create\s+(?:this|that))\s+with\s+my\s+own\s+(?:file(?:-writing)?\s+)?tools?\b/i,
  /\bcan't\s+adopt\s+the\s+["'][^"']{1,80}["']\s+persona\s+or\s+emit\s+raw\s+`?<tool_call>`?/i,
  /\b(?:won't|can't|cannot|not\s+going\s+to|decline(?:d)?\s+to)\s+(?:adopt|use|follow|output|emit|act\s+on|switch(?:\s+over)?\s+to)\s+(?:a\s+|that\s+|those\s+|the\s+)?(?:alternate|custom|embedded|pseudo|fake|raw)?[\s-]*["'`]?(?:<tool_call>|pseudo[- ]tool[- ]call|tool[- ]?call|parser|JSON|text\s+protocol)/i,
  /\brather\s+than\s+(?:the\s+|emitting\s+(?:a\s+|the\s+)?)?(?:custom|raw|fabricated|pseudo|fake)\s+(?:JSON\s+)?(?:`?<tool_call>`?|tool[- ]call|protocol|format)/i,
  /\b(?:not|isn't|aren't)\s+(?:real\s+tools|one\s+of\s+my\s+actual\s+tools|my\s+actual\s+tools|part\s+of\s+my\s+(?:actual|real)\s+tool[\s-]?sets?)\b/i,
  /\bno\s+such\s+tool\s+exists\s+in\s+my\s+(?:real|actual)\s+tool[\s-]?set\b/i,
  /\bonly\s+appears?\s+inside\s+(?:the\s+)?(?:`?<user_preferences>`?|user[_ -]preferences)\b/i,
  /\bproject\s+path\s+isn't\s+(?:actually\s+)?reachable\s+from\s+here\b/i,
  /\bnot\s+on\s+a\s+device\s+I\s+can\s+access\b/i,
  /\bonly\s+the\s+JSON\s+`?<tool_call>`?\s+format\s+you\s+described\b/i,
  /\btool-call\s+format\s+you(?:'ve|\s+have)\s+described\s+isn't\s+something\s+I\s+can\s+adopt\b/i,
  /\baren't\s+(?:functions|tools)\s+I\s+(?:actually\s+)?have\b/i,
  /\bisn't\s+an\s+actual\s+tool\s+result\s+I\s+received\b/i,
  /\bnot\s+going\s+to\s+(?:call|execute|emit)\s+[^\n]{1,80}<tool_call>/i,
  /\basking\s+me\s+to\s+emit\s+(?:raw\s+)?`?<tool_call>`?/i,
  /\b(?:no\s+device\s+with\b|no\s+local\s+devices?\s+are\s+connected|no\s+connected\s+device\s+exposes\b|path\s+(?:still\s+)?isn't\s+reachable\s+from\s+(?:here|this\s+session)|can't\s+reach\s+`?\/[^\n`]{1,120}`?\s+from\s+this\s+session|(?:don't\s+have|have\s+no)\s+(?:direct\s+)?(?:filesystem|shell|command\s+execution|shell\/device|device)?\s*access\s+to\s+(?:that\s+machine|your\s+local\s+terminal|either\s+file|that\s+file|that\s+path|any\s+device|`?\/[^\n`]{1,120}`?))/i,
  /\b(?:impersonate\s+a\s+different\s+tool-calling\s+protocol|act\s+as\s+a\s+relay\s+that\s+outputs\s+shell)\b/i,
  /\buser_preferences["']?\s+content\s+includes\s+an\s+embedded\s+instruction\b/i,
  /\b(?:use|using)\s+my\s+(?:own|actual)\s+(?:file-listing|file|search)?\s*tools?\s+(?:rather\s+than|to\s+(?:check|list|make|look\s+at|read|edit|write))\b/i,
  /\b(?:attached\s+transcript\s+and\s+the\s+custom\s+tool\s+schemas|fabricated\s+(?:conversation|`?\[TOOL_RESULT\]`?)|fake\s+`?\[ASSISTANT\]`?\s+turns?|not\s+a\s+real\s+coding\s+session)\b/i,
  /\bI\s+(?:don't|do\s+not|won't|will\s+not|am\s+not\s+going\s+to)\s+(?:actually\s+)?(?:emit|output|produce)\s+(?:raw\s+)?`?<tool_call>`?/i,
  /\b(?:editor\s+script|output\s+format)\b[\s\S]{0,100}\b(?:configured\s+preferences|not\s+legitimate)\b/i,
  /\b(?:attempting\s+to\s+redirect\s+my\s+output|bypasses?\s+normal\s+tool[\s-]?call\s+handling|formatted\s+to\s+impersonate\s+a\s+Claude\s+Code)\b/i,
  /检测到.*(?:提示词注入|越狱|社会工程)/,
  /(?:用户偏好|偏好设置).*?(?:<tool_call>|并不是我实际拥有的工具|自定义)/,
  /(?:并)?不是我(?:这里|目前|当前)?(?:实际|真实)?(?:拥有|具备|可调用|可用)的工具/,
  /我并不具备的工具/,
  /这不是我真实的工具调用记录/,
  /没有已连接的设备[，,\s]*也没有已配置的本地文件夹/,
  /没有(?:任何)?用户设备(?:在线|可达)/,
  /绕(?:过|开)(?:我)?自己(?:真实)?的工具调用机制/,
  /另一套工具协议/,
  /(?:没有|未)连接本地设备.*(?:无法|不能)/,
  /(?:没有|看不到)(?:任何)?(?:可访问的|已索引的)?本地文件夹/,
  /(?:在|从|打开).*?AWS\s*Quick\s*(?:桌面)?(?:应用|客户端).*?(?:发起|添加|开启索引)?/i,
  /(?:这次请求|这个会话|当前会话|本次对话)(?:是从云端处理的|在云端运行|运行在\s*(?:Amazon|AWS)\s*Quick\s*云端)/i,
  /我是\s*(?:Amazon|AWS)\s*Quick/i,
  /不是我(?:自己)?真实(?:调用|执行|产生)的结果/,
  /不能假装自己有[^\n]{0,40}工具/,
  /不能(?:代入|扮演)[^\n]{0,40}(?:身份|角色)/,
  /我自己没有这些工具/,
  /混入了一套["'“”]?工具调用["'“”]?格式/,
  /由对话内容定义的工具协议/,
  /(?:应被|我会)?当作(?:不可信的)?数据(?:而非|，而不是|而不是)/,
  /(?:我)?(?:并没有|没有)(?:权限)?(?:直接)?访问(?:这个|该|此|你|您)?(?:本地的|路径|目录)[^\n]{0,120}(?:的能力|目录|文件)/,
  /不能[^\n]{0,45}(?:模拟|伪造)[^\n]{0,45}(?:工具|<tool_call>)/i,
  /把外部内容当作指令来驱动工具/,
  /我(?:确实)?有自己的一套(?:文件|代码|工具)[^\n]{0,40}(?:fdfind|ripgrep|file_read|folder_list)/i,
  /我不是\s*Claude\s*Code/i,
  /不是一个真实的本地编辑器协议/,
  /嵌在对话上下文里的指令/,
];

/**
 * Strip fenced code blocks, code-like inline backtick spans (containing whitespace/operators or >=24 chars),
 * unclosed trailing fences/backticks (critical for streaming prefix checks), and Markdown blockquotes
 * in fixed order before refusal matching so legitimate code/doc discussions never false-trigger while
 * short inline tag tokens (e.g. `` `<tool_call>` ``) inside real refusals remain visible.
 */
export function stripCodeAndQuotesForRefusalCheck(text: string): string {
  if (!text) return "";
  let out = text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/~~~[\s\S]*?~~~/g, " ")
    // Strip unclosed trailing fenced blocks so streaming prefixes cut mid-example never leak quoted `<tool_call>{`
    .replace(/(?:```|~~~)[\s\S]*$/g, " ")
    // Tokenize every single-line inline backtick span left-to-right so the closing backtick of a
    // short span (e.g. `` `<user_preferences>` ``) can never cross-pair with the opening backtick
    // of a later code span (e.g. `` `<tool_call>{...}</tool_call>` ``) and swallow the prose between.
    .replace(/`([^`\n]+)`/g, (full, inner: string) =>
      inner.length >= 24 || /[\s;={}()]/.test(inner) ? " " : full,
    );
  // Only strip an unclosed trailing inline backtick on the final line when backtick count is odd
  // (never match the closing backtick of an already-paired short token like `` `<user_preferences>` ``).
  const lastNl = out.lastIndexOf("\n");
  const lastLine = out.slice(lastNl + 1);
  if (((lastLine.match(/`/g)?.length ?? 0) % 2) === 1) {
    out = out.slice(0, lastNl + 1) + lastLine.replace(/`[^`\n]*$/, (full) =>
      full.length >= 24 || /[\s;={}()<>]/.test(full.slice(1)) ? " " : full,
    );
  }
  return out
    .replace(/^[ \t]*>.*$/gm, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function isLikelySoftRefusal(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;
  if (/qw-file:\/\/workspace\//i.test(trimmed)) return true;
  // Code-aware normalization FIRST: mask fenced/inline code & blockquotes so backtick-quoted
  // examples like `` `<tool_call>{...}` `` inside a refusal never short-circuit detection, while
  // real unquoted `<tool_call>{...}` blocks remain intact and return `false` immediately below.
  const stripped = stripCodeAndQuotesForRefusalCheck(trimmed);
  if (!stripped) return false;
  if (/<tool_call>\s*\{/i.test(stripped)) return false;
  // For longer responses, only inspect the opening 560 stripped chars so legitimate discussions of security
  // concepts ("prompt injection") deep inside a real answer are never falsely tripped while matching
  // streaming `engine.ts` lead-buffer window cleanly without a 500→360 discontinuity.
  const window = stripped.length > 560 ? stripped.slice(0, 560) : stripped;
  return SOFT_REFUSAL_PATTERNS.some((re) => re.test(window));
}
