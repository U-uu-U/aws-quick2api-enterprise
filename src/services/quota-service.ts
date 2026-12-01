import {
  fetchOAuthAccountSettings,
  fetchOAuthProfileUsage,
  fetchOAuthUserIdentity,
  getCachedOAuthTokenExpiry,
  getCachedOAuthUserIdentity,
  listOAuthCloudSessions,
  resolveOAuthAccessToken,
  type QuickAccountCapabilities,
} from "../aws-quick/oauth-client.js";
import { parseQuickCredential, withSharedOutpostLock } from "../aws-quick/outpost-singleton.js";
import { fetchWebProfileUsage, listWebCloudSessions } from "../aws-quick/web-client.js";
import { maskSecretKey } from "../core/key-pool.js";
import { redactSecrets } from "../utils/hash.js";

export interface QuickPlanQuotaView {
  membershipType: string;
  billingCycleStart?: string;
  billingCycleEnd?: string;
  daysRemainingInCycle?: number;
  trialExpiresAt?: string;
  trialDaysRemaining?: number;
  autoDisplayMessage?: string;
  apiDisplayMessage?: string;
  /** AWS Quick Session usage pool (5h rolling burst window) */
  sessionPool: {
    usedPercent: number | null;
    remainingPercent: number | null;
    /** Minutes until AWS Quick restores usable session burst capacity (null/undefined when not throttled). */
    resumeInMinutes?: number | null;
    /** Estimated ISO timestamp when session burst capacity resumes (`now + resumeInMinutes * 60s`). */
    resumeAt?: string;
  };
  /** AWS Quick Monthly usage pool (minutes) */
  premiumApiPool: {
    usedPercent: number | null;
    remainingPercent: number | null;
  };
  overallIncludedPlan: {
    usedPercent: number | null;
    remainingPercent: number | null;
    allowanceUsd: number | null;
    breakdownUsd?: {
      includedUsd: number;
      bonusUsd: number;
      totalUsd: number;
    };
  };
  onDemandSpend: {
    enabled: boolean;
    usedUsd: number;
    limitUsd: number | null;
    remainingUsd: number | null;
  };
}

export interface BotQuotaView {
  hasLimit: boolean;
  usedPercent: number | null;
  remainingPercent: number | null;
  hasAvailableUsage: boolean;
  periodStart?: string;
  resetAt?: string;
}

export interface AccountQuotaReport {
  /** Resolved slot identifier populated by `syncKeyQuotas` so batch/single rechecks never collide on `maskedKey`. */
  slotId?: string;
  maskedKey: string;
  status: "ok" | "error";
  bot?: BotQuotaView;
  cloudSessionCount?: number | null;
  tokenRemainingSec?: number | null;
  identity?: {
    apiKeyName: string;
    userEmail?: string;
    displayName?: string;
    region?: string;
    userId?: number;
    createdAt: string;
  };
  capabilities?: QuickAccountCapabilities;
  quota?: QuickPlanQuotaView;
  credits?: {
    used: number;
    limit: number;
    remaining: number;
    percent: number;
    sessionPercent: number;
    resetsAt?: string;
  };
  error?: string;
}

interface CachedQuotaEntry {
  report: AccountQuotaReport;
  expiresAtMs: number;
  fetchedAtMs: number;
}

const summaryCache = new Map<string, CachedQuotaEntry>();
const inFlightQuotaFetch = new Map<string, Promise<AccountQuotaReport>>();
const SUMMARY_CACHE_TTL_MS = 30_000;
/**
 * Anti-risk-control floor: even explicit `forceRefresh` clicks (top-bar sync or batch recheck)
 * reuse any fresh per-account probe result fetched within the last 15s, preventing repeated button
 * clicks or polling loops from hammering AWS OIDC / QBS endpoints.
 */
export const FORCE_REFRESH_MIN_INTERVAL_MS = 15_000;

export function stableQuotaCacheKey(apiKey: string): string {
  const trimmed = apiKey.trim();
  if (!trimmed) return "";
  try {
    const cred = parseQuickCredential(trimmed);
    if (cred.mode === "oauth" && cred.oauth?.clientId) {
      return `oauth:${cred.oauth.clientId}`;
    }
    if (cred.mode === "web" && cred.web?.accountId) {
      const uid = cred.web.email || cred.web.mbtc.slice(0, 16);
      return `web:${cred.web.accountId}:${uid}`;
    }
  } catch {
    // Fall back to trimmed raw key
  }
  return trimmed;
}

export function evictQuotaCachesForKey(
  apiKey: string,
  opts?: { preserveRecentErrorMs?: number },
): void {
  const cacheKey = stableQuotaCacheKey(apiKey);
  if (!cacheKey) return;
  if (opts?.preserveRecentErrorMs && opts.preserveRecentErrorMs > 0) {
    const existing = summaryCache.get(cacheKey);
    if (
      existing &&
      existing.report.status === "error" &&
      Date.now() - existing.fetchedAtMs < opts.preserveRecentErrorMs
    ) {
      return;
    }
  }
  summaryCache.delete(cacheKey);
}

function formatMinutesAsHours(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = Math.round(mins % 60);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

async function fetchSingleAwsQuickQuota(
  apiKey: string,
  force = false,
  proxyUrl?: string,
  bypassCooldown = false,
): Promise<AccountQuotaReport> {
  const cacheKey = stableQuotaCacheKey(apiKey);
  const maskedKey = maskSecretKey(apiKey);
  const withCurrentMaskedKey = (rep: AccountQuotaReport): AccountQuotaReport =>
    rep.maskedKey === maskedKey ? rep : { ...rep, maskedKey };

  const now = Date.now();
  const cached = summaryCache.get(cacheKey);
  if (cached && !bypassCooldown) {
    if (!force && cached.expiresAtMs > now) {
      return withCurrentMaskedKey(cached.report);
    }
    if (force && now - cached.fetchedAtMs < FORCE_REFRESH_MIN_INTERVAL_MS) {
      return withCurrentMaskedKey(cached.report);
    }
  }

  const existingInFlight = inFlightQuotaFetch.get(cacheKey);
  if (existingInFlight) {
    return existingInFlight.then(withCurrentMaskedKey);
  }

  const run = (async (): Promise<AccountQuotaReport> => {
    try {
      const cred = parseQuickCredential(apiKey);
      let usage;
      let cloudSessions;
      let accountId: string | undefined;
      let region: string | undefined = "us-east-1";
      let tokenRemainingSec: number | null = null;
      let apiKeyName = "local-outpost";

      let userEmail: string | undefined;
      let displayName: string | undefined;
      let capabilities: QuickAccountCapabilities | undefined;

      if (cred.mode === "oauth" && cred.oauth) {
        apiKeyName = "oauth-pkce (90d)";
        region = cred.oauth.region || "us-east-1";
        accountId = cred.oauth.accountId || cred.oauth.clientId.slice(0, 12);
        const cachedId = getCachedOAuthUserIdentity(cred.oauth.clientId);
        const needIdentityProbe = (!cred.oauth.email && !cachedId?.email) || (!cred.oauth.name && !cachedId?.name);
        // Never force-refresh OIDC on quota sync/recheck when the cached 1h accessToken is still valid:
        // avoids gratuitous OIDC `/token` calls & refreshToken churn on repeated clicks. If the cached
        // accessToken was revoked early upstream, `callOAuthQbsEvent` inside the QBS RPCs below
        // automatically force-refreshes once on HTTP 401 (deduped via `inFlightRefresh`).
        const tok = await resolveOAuthAccessToken(cred.oauth, false, proxyUrl);
        const [u, cs, probedId, probedCaps] = await Promise.all([
          fetchOAuthProfileUsage(cred.oauth, proxyUrl),
          listOAuthCloudSessions(cred.oauth, 100, proxyUrl).catch(() => null),
          needIdentityProbe ? fetchOAuthUserIdentity(cred.oauth, proxyUrl).catch(() => null) : Promise.resolve(null),
          fetchOAuthAccountSettings(cred.oauth, proxyUrl).catch(() => null),
        ]);
        usage = u;
        cloudSessions = cs;
        if (probedCaps) capabilities = probedCaps;
        const effectiveExpiry = getCachedOAuthTokenExpiry(cred.oauth.clientId) ?? tok.expiresAt;
        tokenRemainingSec = Math.max(0, Math.floor((effectiveExpiry - Date.now()) / 1000));
        const resolvedId = probedId || cachedId;
        userEmail = cred.oauth.email || resolvedId?.email;
        displayName = cred.oauth.name || resolvedId?.name;
        if (resolvedId?.accountId) accountId = resolvedId.accountId;
      } else if (cred.mode === "web" && cred.web) {
        apiKeyName = "web-cookie";
        accountId = cred.web.accountId;
        const [u, cs] = await Promise.all([
          fetchWebProfileUsage(cred.web, proxyUrl),
          listWebCloudSessions(cred.web, 100, proxyUrl).catch(() => null),
        ]);
        usage = u;
        cloudSessions = cs;
      } else {
        apiKeyName = cred.mode === "outpost" ? "local-outpost" : "imported-token";
        const [session, u, cs] = await withSharedOutpostLock(async (outpost) => {
          if (cred.mode === "token" && cred.jwt) {
            outpost.setImportedToken({ jwt: cred.jwt, wsHost: cred.wsHost, outpostId: cred.outpostId });
          } else {
            outpost.setImportedToken(null);
          }
          return Promise.all([
            outpost.getSncsSession(force),
            outpost.getProfileUsage(),
            outpost.listCloudSessions(100).catch(() => null),
          ]);
        });
        usage = u;
        cloudSessions = cs;
        accountId = session.accountId;
        region = session.region || "us-east-1";
        tokenRemainingSec = session.usableUntil
          ? Math.max(0, Math.floor(session.usableUntil - now / 1000))
          : null;
      }

      const sessUsed = Number(usage.session?.used ?? 0);
      const sessLimit = Number(usage.session?.limit ?? 100);
      const sessPct = sessLimit > 0 ? Math.min(100, Math.round((sessUsed / sessLimit) * 1000) / 10) : 0;
      const rawSessResumeMin = usage.session?.resume_in_minutes;
      const rawSessResetsAt = typeof usage.session?.resets_at === "number" && Number.isFinite(usage.session.resets_at)
        ? usage.session.resets_at * 1000
        : Number.NaN;
      const sessResumeMin =
        typeof rawSessResumeMin === "number" && Number.isFinite(rawSessResumeMin) && rawSessResumeMin > 0
          ? Math.ceil(rawSessResumeMin)
          : Number.isFinite(rawSessResetsAt) && rawSessResetsAt > now
            ? Math.max(1, Math.ceil((rawSessResetsAt - now) / 60_000))
            : null;
      const sessResumeAt = sessResumeMin
        ? new Date(Number.isFinite(rawSessResetsAt) && rawSessResetsAt > now && !(typeof rawSessResumeMin === "number" && rawSessResumeMin > 0) ? rawSessResetsAt : now + sessResumeMin * 60_000).toISOString()
        : undefined;

      const monUsed = Number(usage.monthly?.used ?? 0);
      const monLimit = Number(usage.monthly?.limit ?? 600);
      const monPct = monLimit > 0 ? Math.min(100, Math.round((monUsed / monLimit) * 1000) / 10) : 0;

      const resetEpoch = typeof usage.monthly?.resets_at === "number" ? usage.monthly.resets_at : undefined;
      const billingCycleEnd = resetEpoch ? new Date(resetEpoch * 1000).toISOString() : undefined;
      const daysRemainingInCycle = resetEpoch
        ? Math.max(0, Math.ceil((resetEpoch * 1000 - now) / 86_400_000))
        : undefined;

      const trialEpoch = typeof usage.subscription?.free_trial_metadata?.expiry_date === "number"
        ? usage.subscription.free_trial_metadata.expiry_date
        : undefined;
      const trialExpiresAt = trialEpoch ? new Date(trialEpoch * 1000).toISOString() : undefined;
      const trialDaysRemaining = trialEpoch
        ? Math.max(0, Math.ceil((trialEpoch * 1000 - now) / 86_400_000))
        : undefined;

      const subType = usage.subscription?.subscription_type || "AWS_QUICK";

      const report: AccountQuotaReport = {
        maskedKey,
        status: "ok",
        cloudSessionCount: cloudSessions ? cloudSessions.length : null,
        tokenRemainingSec,
        identity: {
          apiKeyName,
          userEmail: userEmail || (accountId ? `aws:${accountId} (${region})` : region),
          ...(displayName ? { displayName } : {}),
          ...(region ? { region } : {}),
          createdAt: new Date(now).toISOString(),
        },
        ...(capabilities ? { capabilities } : {}),
        credits: {
          used: monUsed,
          limit: monLimit,
          remaining: Math.max(0, monLimit - monUsed),
          percent: monPct,
          sessionPercent: sessPct,
          ...(billingCycleEnd ? { resetsAt: billingCycleEnd } : {}),
        },
        quota: {
          membershipType: subType,
          billingCycleEnd,
          daysRemainingInCycle,
          ...(trialExpiresAt ? { trialExpiresAt } : {}),
          ...(trialDaysRemaining !== undefined ? { trialDaysRemaining } : {}),
          autoDisplayMessage: `Session ${sessUsed}/${sessLimit}`,
          apiDisplayMessage: `Monthly ${formatMinutesAsHours(monUsed)} / ${formatMinutesAsHours(monLimit)}`,
          sessionPool: {
            usedPercent: sessPct,
            remainingPercent: Math.max(0, Math.round((100 - sessPct) * 10) / 10),
            ...(sessResumeMin !== null ? { resumeInMinutes: sessResumeMin } : {}),
            ...(sessResumeAt ? { resumeAt: sessResumeAt } : {}),
          },
          premiumApiPool: {
            usedPercent: monPct,
            remainingPercent: Math.max(0, Math.round((100 - monPct) * 10) / 10),
          },
          overallIncludedPlan: {
            usedPercent: monPct,
            remainingPercent: Math.max(0, Math.round((100 - monPct) * 10) / 10),
            allowanceUsd: null,
          },
          onDemandSpend: {
            enabled: false,
            usedUsd: 0,
            limitUsd: null,
            remainingUsd: null,
          },
        },
      };

      const doneAt = Date.now();
      summaryCache.set(cacheKey, {
        report,
        expiresAtMs: doneAt + SUMMARY_CACHE_TTL_MS,
        fetchedAtMs: doneAt,
      });
      return report;
    } catch (err) {
      const doneAt = Date.now();
      const errReport: AccountQuotaReport = {
        maskedKey,
        status: "error",
        error: redactSecrets(err instanceof Error ? err.message : String(err)),
      };
      // Cache error results for `FORCE_REFRESH_MIN_INTERVAL_MS` too so spamming Check/Refresh
      // on a broken or revoked account cannot hammer AWS OIDC / QBS.
      summaryCache.set(cacheKey, {
        report: errReport,
        expiresAtMs: doneAt + FORCE_REFRESH_MIN_INTERVAL_MS,
        fetchedAtMs: doneAt,
      });
      return errReport;
    }
  })().finally(() => {
    inFlightQuotaFetch.delete(cacheKey);
  });

  inFlightQuotaFetch.set(cacheKey, run);
  return run;
}

export async function fetchAllAccountQuotas(
  apiKeys: string[],
  options?: {
    force?: boolean;
    forceRefresh?: boolean;
    bypassCooldown?: boolean;
    meFetcher?: unknown;
    fetchImpl?: unknown;
    fetcher?: unknown;
    proxyByKey?: (apiKey: string) => string | undefined;
  },
): Promise<AccountQuotaReport[]> {
  const results = new Array<AccountQuotaReport>(apiKeys.length);
  const force = Boolean(options?.force || options?.forceRefresh);
  const bypassCooldown = Boolean(options?.bypassCooldown);
  const concurrency = Math.min(4, Math.max(1, apiKeys.length));
  let cursor = 0;
  const worker = async () => {
    while (cursor < apiKeys.length) {
      const idx = cursor++;
      const key = apiKeys[idx]!;
      results[idx] = await fetchSingleAwsQuickQuota(key, force, options?.proxyByKey?.(key), bypassCooldown);
    }
  };
  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  return results;
}
