import crypto from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import net from "node:net";
import path from "node:path";
import type http from "node:http";
import { persistAdminPasswordToEnvFile } from "../core/config.js";
import { GatewayError, type GatewayConfig, type TrustProxyPolicy } from "../core/types.js";
import { safeStringEquals } from "../utils/hash.js";

const SESSION_COOKIE_NAME = "cgw_admin_session";
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const LOOPBACK_CIDRS = new net.BlockList();
LOOPBACK_CIDRS.addSubnet("127.0.0.0", 8, "ipv4");
LOOPBACK_CIDRS.addAddress("::1", "ipv6");

// Strictly RFC1918 + IPv6 ULA + Loopback for trusted internal reverse-proxy hop peeling under `private`/`cloudflare`/`all`.
// Intentionally excludes CGNAT / Tailscale (`100.64.0.0/10`) and link-local ranges so Tailscale/CGNAT peers are always treated
// as terminal client IPs unless explicitly whitelisted via custom `TRUST_PROXY` CIDRs.
const INTERNAL_PROXY_HOP_CIDRS = new net.BlockList();
for (const [prefix, bits] of [
  ["127.0.0.0", 8],
  ["10.0.0.0", 8],
  ["172.16.0.0", 12],
  ["192.168.0.0", 16],
] as const) {
  INTERNAL_PROXY_HOP_CIDRS.addSubnet(prefix, bits, "ipv4");
}
INTERNAL_PROXY_HOP_CIDRS.addAddress("::1", "ipv6");
INTERNAL_PROXY_HOP_CIDRS.addSubnet("fc00::", 7, "ipv6");

const CLOUDFLARE_CIDRS = new net.BlockList();
for (const [prefix, bits] of [
  ["173.245.48.0", 20],
  ["103.21.244.0", 22],
  ["103.22.200.0", 22],
  ["103.31.4.0", 22],
  ["141.101.64.0", 18],
  ["108.162.192.0", 18],
  ["190.93.240.0", 20],
  ["188.114.96.0", 20],
  ["197.234.240.0", 22],
  ["198.41.128.0", 17],
  ["162.158.0.0", 15],
  ["104.16.0.0", 13],
  ["104.24.0.0", 14],
  ["172.64.0.0", 13],
  ["131.0.72.0", 22],
] as const) {
  CLOUDFLARE_CIDRS.addSubnet(prefix, bits, "ipv4");
}
for (const [prefix, bits] of [
  ["2400:cb00::", 32],
  ["2606:4700::", 32],
  ["2803:f800::", 32],
  ["2405:b500::", 32],
  ["2405:8100::", 32],
  ["2a06:98c0::", 29],
  ["2c0f:f248::", 32],
] as const) {
  CLOUDFLARE_CIDRS.addSubnet(prefix, bits, "ipv6");
}

const customProxyBlockListCache = new Map<string, net.BlockList>();

function getCustomProxyBlockList(spec: string): net.BlockList {
  const hit = customProxyBlockListCache.get(spec);
  if (hit) return hit;
  const bl = new net.BlockList();
  for (const part of spec.split(",")) {
    const item = part.trim();
    if (!item) continue;
    const slash = item.indexOf("/");
    if (slash > 0) {
      const ip = normalizeCandidateIp(item.slice(0, slash));
      const bits = Number.parseInt(item.slice(slash + 1), 10);
      if (!ip || !Number.isInteger(bits)) continue;
      const fam = net.isIPv4(ip) ? "ipv4" : "ipv6";
      const maxBits = fam === "ipv4" ? 32 : 128;
      if (bits >= 0 && bits <= maxBits) {
        try {
          bl.addSubnet(ip, bits, fam);
        } catch {
          // ignore malformed CIDR token
        }
      }
    } else {
      const ip = normalizeCandidateIp(item);
      if (ip) {
        bl.addAddress(ip, net.isIPv4(ip) ? "ipv4" : "ipv6");
      }
    }
  }
  if (customProxyBlockListCache.size >= 32) {
    const oldest = customProxyBlockListCache.keys().next().value;
    if (oldest !== undefined) customProxyBlockListCache.delete(oldest);
  }
  customProxyBlockListCache.set(spec, bl);
  return bl;
}

function normalizeCandidateIp(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  let val = raw.trim().slice(0, 64);
  if (!val) return undefined;
  if (val.startsWith("[")) {
    const closeIdx = val.indexOf("]");
    if (closeIdx > 1) val = val.slice(1, closeIdx);
  } else {
    const colonCount = (val.match(/:/g) || []).length;
    if (colonCount === 1 && /^\d+\.\d+\.\d+\.\d+:\d+$/.test(val)) {
      val = val.slice(0, val.indexOf(":"));
    }
  }
  const lower = val.toLowerCase();
  if (lower.startsWith("::ffff:")) {
    const tail = lower.slice(7);
    if (net.isIPv4(tail)) return tail;
    const hexMatch = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(tail);
    if (hexMatch && net.isIPv6(lower)) {
      const hi = Number.parseInt(hexMatch[1]!, 16);
      const lo = Number.parseInt(hexMatch[2]!, 16);
      return `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
    }
  }
  const family = net.isIP(val);
  if (family === 4) return val;
  if (family === 6) return lower;
  return undefined;
}

function checkBlockList(bl: net.BlockList, normIp: string | undefined): boolean {
  if (!normIp) return false;
  return bl.check(normIp, net.isIPv4(normIp) ? "ipv4" : "ipv6");
}

/**
 * Multi-hop, spoof-resistant client IP resolver.
 *
 * Security invariants:
 * 1. `trustProxy === "off"`: never trusts any forwarded header; returns normalized socket peer IP.
 * 2. `trustProxy === "loopback"` (default): only trusts proxy headers when socket peer is loopback (`127.0.0.0/8`, `::1`).
 * 3. `trustProxy === "private"`: trusts proxy headers when socket peer is loopback or RFC1918/Docker/CGNAT/ULA private IP.
 * 4. `trustProxy === "cloudflare"`: trusts `CF-Connecting-IP` when socket peer is Cloudflare (or behind local/private reverse proxies whose external edge hop is Cloudflare).
 * 5. `trustProxy === "all"` (`TRUST_PROXY=true|all`): trusts local/Docker/LAN private reverse proxies AND direct Cloudflare edge peers,
 *    while NEVER trusting a direct public non-Cloudflare internet client (`peer`) to forge `X-Forwarded-For` or `CF-Connecting-IP`.
 *    (For remote public-IP reverse proxies outside Cloudflare, specify explicit proxy IP/CIDRs in `TRUST_PROXY`, e.g. `203.0.113.10,10.0.0.0/8`.)
 * 6. Right-to-left multi-hop peeling: behind `Cloudflare -> Internal LB/Docker -> Local Nginx -> Node`, peels trusted internal proxy hops
 *    from right to left until the first external edge hop; honors `CF-Connecting-IP` ONLY if that external edge hop belongs to Cloudflare CIDRs.
 */
export function clientIpOf(
  req: http.IncomingMessage,
  trustProxy: TrustProxyPolicy = "loopback"
): string {
  const rawPeer = req.socket?.remoteAddress || "unknown";
  const normPeer = normalizeCandidateIp(rawPeer);
  const fallbackPeer = normPeer || rawPeer;

  const rawPolicy = (trustProxy || "loopback").trim();
  const policy = rawPolicy.toLowerCase();
  if (policy === "off" || policy === "false" || policy === "0" || policy === "none" || !normPeer) {
    return fallbackPeer;
  }

  const peerIsLoopback = checkBlockList(LOOPBACK_CIDRS, normPeer);
  const peerIsInternal = peerIsLoopback || checkBlockList(INTERNAL_PROXY_HOP_CIDRS, normPeer);
  const peerIsCloudflare = checkBlockList(CLOUDFLARE_CIDRS, normPeer);

  const isKnownPreset =
    policy === "loopback" || policy === "private" || policy === "cloudflare" || policy === "all" || policy === "true" || policy === "1";
  const customBl = !isKnownPreset ? getCustomProxyBlockList(rawPolicy) : undefined;
  const peerIsCustomTrusted = customBl ? checkBlockList(customBl, normPeer) : false;

  // Direct Cloudflare edge socket (e.g. Cloudflare Tunnel / Spectrum / direct origin port 443):
  // trust `CF-Connecting-IP` directly without allowing client-supplied pre-Cloudflare XFF hops to spoof it.
  if (
    peerIsCloudflare &&
    (policy === "all" || policy === "true" || policy === "1" || policy === "cloudflare" || peerIsCustomTrusted)
  ) {
    const cfIp = req.headers["cf-connecting-ip"];
    const cfRaw = Array.isArray(cfIp) ? cfIp[0] : cfIp;
    const validCf = normalizeCandidateIp(cfRaw);
    if (validCf) return validCf;
    return fallbackPeer;
  }

  // Determine whether the immediate socket peer is an authorized local/private/custom reverse proxy.
  // CRITICAL: Under `TRUST_PROXY=all`, a direct public non-Cloudflare internet peer (or Tailscale 100.64/10 peer) is an end client, NOT a proxy!
  const peerTrustedAsProxy =
    policy === "loopback"
      ? peerIsLoopback
      : policy === "private" || policy === "cloudflare" || policy === "all" || policy === "true" || policy === "1"
        ? peerIsInternal
        : peerIsLoopback || peerIsCustomTrusted;

  if (!peerTrustedAsProxy) {
    return fallbackPeer;
  }

  // Under `loopback`, ONLY peel additional loopback hops (`127.0.0.0/8`, `::1`) so a LAN (`10.x`/`192.168.x`)
  // or Tailscale (`100.64.x`) client behind local Nginx (`peer=127.0.0.1`) cannot forge XFF + `CF-Connecting-IP`.
  const isTrustedInternalHop = (ip: string): boolean => {
    if (policy === "loopback") return checkBlockList(LOOPBACK_CIDRS, ip);
    if (customBl) return checkBlockList(LOOPBACK_CIDRS, ip) || checkBlockList(customBl, ip);
    return checkBlockList(INTERNAL_PROXY_HOP_CIDRS, ip);
  };

  const readValidCfHeader = (): string | undefined => {
    const cfIp = req.headers["cf-connecting-ip"];
    const cfRaw = Array.isArray(cfIp) ? cfIp[0] : cfIp;
    return normalizeCandidateIp(cfRaw);
  };

  const xff = req.headers["x-forwarded-for"];
  const rawXff = Array.isArray(xff) ? xff.join(",") : xff;
  const rawTokens = rawXff ? rawXff.split(",").map((s) => s.trim()).filter(Boolean) : [];

  if (rawTokens.length > 0) {
    // Peel right-to-left across trusted internal proxy hops (e.g. Docker bridge / internal ingress LB).
    // Stop at the first non-internal (external edge) hop; abort XFF trust if the rightmost hop is malformed.
    const parsedRightToLeft: string[] = [];
    let externalEdgeHop: string | undefined;
    for (let i = rawTokens.length - 1; i >= 0; i -= 1) {
      const parsed = normalizeCandidateIp(rawTokens[i]);
      if (!parsed) {
        // If even the immediate proxy-appended rightmost hop is invalid, fall through to X-Real-IP / peer.
        if (parsedRightToLeft.length === 0) break;
        // An earlier client-injected hop was garbage, while a downstream internal hop was valid: use the outermost valid internal hop.
        externalEdgeHop = parsedRightToLeft[parsedRightToLeft.length - 1];
        break;
      }
      parsedRightToLeft.push(parsed);
      if (!isTrustedInternalHop(parsed)) {
        externalEdgeHop = parsed;
        break;
      }
    }

    if (externalEdgeHop) {
      if (checkBlockList(CLOUDFLARE_CIDRS, externalEdgeHop)) {
        const validCf = readValidCfHeader();
        if (validCf) return validCf;
        // If `CF-Connecting-IP` was stripped by an intermediate proxy, check the hop right before Cloudflare in XFF.
        const cfIdx = rawTokens.length - parsedRightToLeft.length;
        if (cfIdx > 0) {
          const clientBeforeCf = normalizeCandidateIp(rawTokens[cfIdx - 1]);
          if (clientBeforeCf) return clientBeforeCf;
        }
      }
      return policy === "cloudflare" ? fallbackPeer : externalEdgeHop;
    }

    if (parsedRightToLeft.length > 0) {
      // Every hop in X-Forwarded-For was a private/LAN IP (pure intranet deployment): outermost hop is the real LAN client.
      return policy === "cloudflare" ? fallbackPeer : parsedRightToLeft[parsedRightToLeft.length - 1]!;
    }
  }

  const realIp = req.headers["x-real-ip"];
  const realRaw = Array.isArray(realIp) ? realIp[0] : realIp;
  const validReal = normalizeCandidateIp(realRaw);
  if (validReal) {
    if (checkBlockList(CLOUDFLARE_CIDRS, validReal)) {
      const validCf = readValidCfHeader();
      if (validCf) return validCf;
    }
    if (policy !== "cloudflare") return validReal;
  }

  return fallbackPeer;
}

/** Sliding-window failure throttle for admin credentials, per IP. */
export class AuthFailureThrottle {
  private readonly perIp = new Map<string, number[]>();
  constructor(
    private readonly maxPerIp = 8,
    private readonly windowMs = 15 * 60 * 1000
  ) { }

  private prune(list: number[], now: number): number[] {
    const cutoff = now - this.windowMs;
    let i = 0;
    while (i < list.length && list[i]! < cutoff) i++;
    return i ? list.slice(i) : list;
  }

  /** Throws 429 when this IP is over its failure budget. One attacker can never lock out other IPs. */
  assertAllowed(ip: string, now = Date.now()): void {
    const mine = this.prune(this.perIp.get(ip) ?? [], now);
    if (mine.length) this.perIp.set(ip, mine); else this.perIp.delete(ip);
    if (mine.length >= this.maxPerIp) {
      const retry = Math.max(1, Math.ceil((mine[0]! + this.windowMs - now) / 1000));
      const err = new GatewayError("Too many failed attempts. Try again later.", 429, "rate_limit_exceeded");
      (err as GatewayError & { retryAfter?: number }).retryAfter = retry;
      throw err;
    }
  }

  recordFailure(ip: string, now = Date.now()): void {
    const mine = this.prune(this.perIp.get(ip) ?? [], now);
    mine.push(now);
    // Re-insert so Map order tracks recency; evict only the single stalest IP when full
    // (never clear the whole map: an attacker spraying spoofed IPs must not reset their own counter).
    this.perIp.delete(ip);
    this.perIp.set(ip, mine);
    if (this.perIp.size > 5000) {
      const oldest = this.perIp.keys().next().value;
      if (oldest !== undefined) this.perIp.delete(oldest);
    }
  }

  recordSuccess(ip: string): void {
    this.perIp.delete(ip);
  }
}

const FORWARDED_PROXY_HEADERS = [
  "x-forwarded-for",
  "x-real-ip",
  "forwarded",
  "cf-connecting-ip",
  "true-client-ip",
  "x-forwarded-host",
  "x-forwarded-proto",
] as const;

export function isDirectLoopbackRequest(req: http.IncomingMessage): boolean {
  for (const h of FORWARDED_PROXY_HEADERS) {
    if (req.headers[h]) return false;
  }
  const hostHeader = typeof req.headers.host === "string" ? req.headers.host.trim().toLowerCase() : "";
  if (hostHeader) {
    const hostWithoutPort = hostHeader.startsWith("[")
      ? hostHeader.slice(1, hostHeader.indexOf("]") > 0 ? hostHeader.indexOf("]") : undefined)
      : hostHeader.split(":")[0]!;
    if (hostWithoutPort !== "127.0.0.1" && hostWithoutPort !== "localhost" && hostWithoutPort !== "::1") {
      return false;
    }
  }
  const normPeer = normalizeCandidateIp(req.socket?.remoteAddress);
  return Boolean(normPeer && checkBlockList(LOOPBACK_CIDRS, normPeer));
}

function isSocketPeerTrustedForForwardedProto(req: http.IncomingMessage, trustProxy: TrustProxyPolicy): boolean {
  const normPeer = normalizeCandidateIp(req.socket?.remoteAddress);
  if (!normPeer) return false;
  const rawPolicy = (trustProxy || "loopback").trim();
  const policy = rawPolicy.toLowerCase();
  if (policy === "off" || policy === "false" || policy === "0" || policy === "none") return false;
  const peerIsLoopback = checkBlockList(LOOPBACK_CIDRS, normPeer);
  if (policy === "loopback") return peerIsLoopback;
  const peerIsInternal = peerIsLoopback || checkBlockList(INTERNAL_PROXY_HOP_CIDRS, normPeer);
  if (policy === "private") return peerIsInternal;
  const peerIsCloudflare = checkBlockList(CLOUDFLARE_CIDRS, normPeer);
  if (policy === "cloudflare" || policy === "all" || policy === "true" || policy === "1") {
    return peerIsInternal || peerIsCloudflare;
  }
  const customBl = getCustomProxyBlockList(rawPolicy);
  return peerIsLoopback || Boolean(customBl && checkBlockList(customBl, normPeer));
}

/** Secure cookies only for TLS sockets or an authorized reverse proxy (`trustProxy` + forwarded IP). Client-forged `x-forwarded-proto` on a direct HTTP socket is ignored. */
export function requestIsHttps(
  req: http.IncomingMessage,
  trustProxy: TrustProxyPolicy = "loopback"
): boolean {
  const sock = req.socket as { encrypted?: boolean } | undefined;
  if (sock?.encrypted) return true;
  if (!isSocketPeerTrustedForForwardedProto(req, trustProxy)) return false;
  const proto = req.headers["x-forwarded-proto"];
  const protoVal = (Array.isArray(proto) ? proto[0] : proto)?.split(",")[0]?.trim().toLowerCase();
  if (protoVal !== "https") return false;
  return Boolean(req.headers["x-forwarded-for"] || req.headers["x-real-ip"] || req.headers["cf-connecting-ip"]);
}

/**
 * Lightweight, pure HMAC session authenticator for the optional Web Console (`src/web/`).
 * Per-IP login failure throttling lives here; coarse network limits belong to the proxy (Caddy / fail2ban).
 */
export class AdminAuthManager {
  private signingSecret: Buffer;
  private adminPassword?: string;
  private readonly envFilePath?: string;
  private readonly envBootstrapPasswordHash: string;
  private readonly passwordFilePath?: string;
  private readonly trustProxy: TrustProxyPolicy;
  readonly throttle = new AuthFailureThrottle();
  /** Bearer attempts against admin routes are counted apart from the login form, so API-client probing cannot lock the admin out. */
  readonly bearerThrottle = new AuthFailureThrottle();

  constructor(
    config: Pick<GatewayConfig, "adminPassword" | "envFilePath"> &
      Partial<Pick<GatewayConfig, "gatewayTokens" | "dataDir" | "trustProxy">>
  ) {
    this.adminPassword = config.adminPassword;
    this.envBootstrapPasswordHash = config.adminPassword
      ? crypto.createHash("sha256").update(config.adminPassword).digest("hex")
      : "";
    this.envFilePath = config.envFilePath;
    this.trustProxy = config.trustProxy ?? "loopback";
    const stateDir = config.dataDir ?? (this.envFilePath ? path.dirname(this.envFilePath) : undefined);
    // Random secret (never derived from the password) persisted beside state files so sessions survive restarts.
    this.secretFilePath = stateDir ? path.join(stateDir, "admin-session.key") : undefined;
    this.passwordFilePath = stateDir ? path.join(stateDir, "admin-password.json") : undefined;
    this.loadPersistedPasswordIfCurrent();
    this.signingSecret = this.loadOrCreateSecret();
  }

  private readonly secretFilePath?: string;

  private loadPersistedPasswordIfCurrent(): void {
    if (!this.passwordFilePath || !existsSync(this.passwordFilePath)) return;
    try {
      const parsed = JSON.parse(readFileSync(this.passwordFilePath, "utf8")) as {
        password?: unknown;
        envBootstrapPasswordHash?: unknown;
      };
      if (typeof parsed?.password !== "string" || !parsed.password.trim()) return;
      const savedEnvHash = typeof parsed.envBootstrapPasswordHash === "string" ? parsed.envBootstrapPasswordHash : "";
      // If operator explicitly changed ADMIN_PASSWORD in `.env` for emergency reset, `.env` takes precedence.
      if (this.envBootstrapPasswordHash && this.envBootstrapPasswordHash !== savedEnvHash) return;
      this.adminPassword = parsed.password.trim();
    } catch {
      // Fall back to env password
    }
  }

  private loadOrCreateSecret(): Buffer {
    if (this.secretFilePath && existsSync(this.secretFilePath)) {
      try {
        const buf = Buffer.from(readFileSync(this.secretFilePath, "utf8").trim(), "hex");
        if (buf.length === 32) return buf;
      } catch {
        // fall through and regenerate
      }
    }
    return this.rotateSecret();
  }

  /** Generate (and persist when possible) a fresh signing secret; invalidates every existing session. */
  private rotateSecret(): Buffer {
    const secret = crypto.randomBytes(32);
    if (this.secretFilePath) {
      try {
        mkdirSync(path.dirname(this.secretFilePath), { recursive: true });
        writeFileSync(this.secretFilePath, secret.toString("hex") + "\n", { mode: 0o600 });
        chmodSync(this.secretFilePath, 0o600);
      } catch {
        // read-only dir: sessions simply won't survive a restart
      }
    }
    return secret;
  }

  isPasswordConfigured(): boolean {
    return Boolean(this.adminPassword);
  }

  verifyPasswordAndIssueSession(candidatePassword: string, ip = "unknown"): {
    token: string;
    maxAgeSeconds: number;
  } {
    if (!this.adminPassword) {
      throw new GatewayError(
        "Admin console is disabled: set ADMIN_PASSWORD in .env and restart.",
        503,
        "admin_disabled"
      );
    }
    this.throttle.assertAllowed(ip);
    const trimmed = candidatePassword.trim();
    if (!trimmed) {
      throw new GatewayError("Please enter the admin password.", 401, "invalid_password");
    }

    const matched = safeStringEquals(trimmed, this.adminPassword);

    if (!matched) {
      this.throttle.recordFailure(ip);
      throw new GatewayError("Invalid admin password.", 401, "invalid_password");
    }

    this.throttle.recordSuccess(ip);
    return this.issueSessionToken();
  }

  private issueSessionToken(): { token: string; maxAgeSeconds: number } {
    const expMs = Date.now() + SESSION_TTL_MS;
    const nonce = crypto.randomBytes(8).toString("hex");
    const payload = `v1.${expMs}.${nonce}`;
    const sig = crypto.createHmac("sha256", this.signingSecret).update(payload).digest("base64url");
    return {
      token: `adm_${payload}.${sig}`,
      maxAgeSeconds: Math.floor(SESSION_TTL_MS / 1000)
    };
  }

  updatePassword(newPassword: string): { token: string; maxAgeSeconds: number } {
    const trimmed = newPassword.trim();
    if (trimmed.length < 8) {
      throw new GatewayError("New admin password must be at least 8 characters.", 400, "invalid_password");
    }
    if (/[\x00-\x1f\x7f]/.test(trimmed) || trimmed.length > 128) {
      throw new GatewayError("New admin password must be 128 chars or fewer with no control characters.", 400, "invalid_password");
    }
    let persistedInDataDir = false;
    if (this.passwordFilePath) {
      const dir = path.dirname(this.passwordFilePath);
      const tmp = `${this.passwordFilePath}.${process.pid}.tmp`;
      try {
        mkdirSync(dir, { recursive: true, mode: 0o700 });
        writeFileSync(
          tmp,
          `${JSON.stringify({ version: 1, password: trimmed, envBootstrapPasswordHash: this.envBootstrapPasswordHash, updatedAt: new Date().toISOString() }, null, 2)}\n`,
          { mode: 0o600 },
        );
        try { chmodSync(tmp, 0o600); } catch { }
        renameSync(tmp, this.passwordFilePath);
        persistedInDataDir = true;
      } catch {
        try { unlinkSync(tmp); } catch { }
      }
    }
    try {
      persistAdminPasswordToEnvFile(this.envFilePath, trimmed);
    } catch (err) {
      if (!persistedInDataDir) throw err;
      // `.env` may be mounted read-only in Docker; password is safely stored in `${dataDir}/admin-password.json`.
    }
    this.adminPassword = trimmed;
    this.signingSecret = this.rotateSecret();
    return this.issueSessionToken();
  }

  setupInitialPassword(newPassword: string): { token: string; maxAgeSeconds: number } {
    if (this.isPasswordConfigured()) {
      throw new GatewayError("Initial setup has already been completed.", 403, "setup_already_completed");
    }
    return this.updatePassword(newPassword);
  }

  verifySignedSessionToken(token: string): boolean {
    if (!token.startsWith("adm_")) return false;
    const body = token.slice(4);
    const lastDot = body.lastIndexOf(".");
    if (lastDot <= 0) return false;
    const payload = body.slice(0, lastDot);
    const sig = body.slice(lastDot + 1);
    const expectedSig = crypto.createHmac("sha256", this.signingSecret).update(payload).digest("base64url");
    if (!safeStringEquals(sig, expectedSig)) return false;

    const parts = payload.split(".");
    const expMs = Number(parts[1]);
    return Number.isFinite(expMs) && expMs > Date.now();
  }

  extractSessionFromCookie(req: http.IncomingMessage): string {
    const rawCookie = req.headers.cookie;
    if (typeof rawCookie !== "string" || !rawCookie) return "";
    for (const pair of rawCookie.split(";")) {
      const eq = pair.indexOf("=");
      if (eq <= 0) continue;
      const k = pair.slice(0, eq).trim();
      if (k === SESSION_COOKIE_NAME) {
        try {
          return decodeURIComponent(pair.slice(eq + 1).trim());
        } catch {
          return "";
        }
      }
    }
    return "";
  }

  hasSessionCookie(req: http.IncomingMessage): boolean {
    return Boolean(this.extractSessionFromCookie(req));
  }

  buildSetCookieHeader(req: http.IncomingMessage, sessionToken: string, maxAgeSeconds: number): string {
    const isHttps = requestIsHttps(req, this.trustProxy);
    return [
      `${SESSION_COOKIE_NAME}=${encodeURIComponent(sessionToken)}`,
      "Path=/",
      "HttpOnly",
      "SameSite=Strict",
      `Max-Age=${maxAgeSeconds}`,
      ...(isHttps ? ["Secure"] : [])
    ].join("; ");
  }

  buildClearCookieHeader(req: http.IncomingMessage): string {
    const isHttps = requestIsHttps(req, this.trustProxy);
    return [
      `${SESSION_COOKIE_NAME}=`,
      "Path=/",
      "HttpOnly",
      "SameSite=Strict",
      "Max-Age=0",
      ...(isHttps ? ["Secure"] : [])
    ].join("; ");
  }

  requireAdminAuth(req: http.IncomingMessage, extractedToken: string, ip = clientIpOf(req, this.trustProxy)): void {
    if (!this.isPasswordConfigured()) {
      throw new GatewayError("Admin console is disabled: set ADMIN_PASSWORD in .env and restart.", 401, "authentication_error");
    }

    const hasExplicitHeaderCred = Boolean(req.headers.authorization || req.headers["x-api-key"]);
    if (!hasExplicitHeaderCred) {
      const cookieTok = this.extractSessionFromCookie(req);
      if (cookieTok && this.verifySignedSessionToken(cookieTok)) {
        if (req.method !== "GET" && req.method !== "HEAD" && req.headers["x-console-csrf"] !== "1") {
          throw new GatewayError("Missing CSRF header.", 403, "csrf_required");
        }
        return;
      }
    }

    if (extractedToken && this.verifySignedSessionToken(extractedToken)) return;

    if (extractedToken) this.bearerThrottle.assertAllowed(ip);

    if (extractedToken && safeStringEquals(extractedToken, this.adminPassword!)) return;
    if (extractedToken) this.bearerThrottle.recordFailure(ip);
    throw new GatewayError("Unauthorized: administrator credentials required.", 401, "authentication_error");
  }
}
