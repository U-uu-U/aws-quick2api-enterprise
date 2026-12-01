import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  evictOAuthTokenCache,
  isAccountSuspendedError,
  isPermanentOAuthRevocationError,
  onOAuthRefreshTokenRotated,
  parseOAuthCredential,
  serializeOAuthCredential,
  syncOAuthTokenCacheFromCredential,
  type QuickAccountCapabilities,
} from "../aws-quick/oauth-client.js";
import { parseWebCurlOrCredential, serializeWebCredential } from "../aws-quick/web-client.js";
import { resolveKnownModelId } from "../services/model-catalog.js";
import type { BotQuotaView, QuickPlanQuotaView } from "../services/quota-service.js";
import { evictQuotaCachesForKey, FORCE_REFRESH_MIN_INTERVAL_MS } from "../services/quota-service.js";
import { normalizeBaseModelId, redactSecrets } from "../utils/hash.js";
import { maskProxyUrl, validateProxyUrl } from "../utils/proxy-agent.js";
import { persistPoolConfigToEnvFile } from "./config.js";
import {
  hashEnvKeyForSeedTracking,
  loadPoolStateFromDisk,
  POOL_STATE_FILENAME,
  POOL_STATE_VERSION,
  PoolStateWriter,
  type PersistedPoolState,
} from "./pool-state-store.js";
import { SessionAffinityTable, type AffinityBindingView } from "./session-affinity.js";
import {
  GatewayError,
  parseRoutedModelThinkingMode,
  parseSanitizeClientSystemPromptMode,
  type AuthFailureCategory,
  type AutoDisabledState,
  type GatewayConfig,
  type LbStrategy,
  type RoutedModelThinkingMode,
  type SanitizeClientSystemPromptMode,
} from "./types.js";

export interface KeyIdentitySummary {
  apiKeyName: string;
  userEmail?: string;
  displayName?: string;
  region?: string;
  userId?: number;
  createdAt: string;
}

export type KeyAuthType = "oauth" | "cookie" | "outpost";

export function detectKeyAuthType(rawKey: string): KeyAuthType {
  const s = rawKey.trim();
  if (s.startsWith("oauth:")) return "oauth";
  if (s.startsWith("web:")) return "cookie";
  return "outpost";
}

export interface KeySlotStatus {
  slotId: string;
  label?: string;
  group?: string;
  authType: KeyAuthType;
  addedAt: number;
  maskedKey: string;
  maskedProxy?: string;
  chatAgentId?: string;
  enabled: boolean;
  healthy: boolean;
  autoDisabledReason?: string;
  autoDisabledKind?: "quota" | "auth";
  /** Distinguishes an AWS-suspended account (`403 sso-oauth:CreateToken`, unrecoverable) from a revocable/re-authable token error (`400 invalid_grant`). */
  authFailureCategory?: AuthFailureCategory;
  /** ISO time the gateway expects to re-enable this key by itself (quota trips only). */
  autoRecoverAt?: string;
  apiPoolExhausted: boolean;
  autoPoolExhausted: boolean;
  activeInflight: number;
  maxInflight: number;
  rpm: number;
  stickySessions: number;
  cooldownRemainingMs: number;
  totalSelected: number;
  affinityHits: number;
  rateLimitHits: number;
  quotaExhaustedHits: number;
  authErrors: number;
  identity?: KeyIdentitySummary;
  region?: string;
  capabilities?: QuickAccountCapabilities;
  quota?: QuickPlanQuotaView;
  bot?: BotQuotaView;
  cloudSessionCount?: number | null;
  tokenRemainingSec?: number | null;
  lastSyncError?: string;
  quotaUpdatedAt?: string;
}

interface InternalKeySlot {
  slotId: string;
  label?: string;
  group?: string;
  authType: KeyAuthType;
  addedAt: number;
  rawKey: string;
  maskedKey: string;
  proxyUrl?: string;
  chatAgentId?: string;
  enabled: boolean;
  autoDisabledReason?: string;
  autoDisabledKind?: "quota" | "auth";
  autoResetAtMs?: number;
  lastRuntimeQuotaTripAt?: number;
  apiPoolExhausted: boolean;
  autoPoolExhausted: boolean;
  activeInflight: number;
  recentRequestTimestamps: number[];
  cooldownUntil: number;
  connLimitCooldownUntil: number;
  consecutiveRateLimits: number;
  selected: number;
  affinityHits: number;
  rateLimits: number;
  quotaExhaustedHits: number;
  authErrors: number;
  consecutiveAuthErrors: number;
  /** True only when OIDC explicitly reported permanent revocation (e.g. `invalid_grant`) or account suspension (`403 sso-oauth:CreateToken`). */
  authPermanentlyRevoked?: boolean;
  authFailureCategory?: AuthFailureCategory;
  identity?: KeyIdentitySummary;
  region?: string;
  capabilities?: QuickAccountCapabilities;
  quota?: QuickPlanQuotaView;
  bot?: BotQuotaView;
  cloudSessionCount?: number | null;
  tokenRemainingSec?: number | null;
  lastSyncError?: string;
  quotaUpdatedAt?: string;
}

export interface KeyLease {
  apiKey: string;
  slotId: string;
  maskedKey: string;
  label?: string;
  group?: string;
  proxyUrl?: string;
  chatAgentId?: string;
  viaAffinity: boolean;
  markSuccess: () => void;
  release: () => void;
}

export interface AccountGroupSummary {
  name: string;
  /** False when the group itself was deleted (no accounts & not registered) but still has bound sub-keys referencing it. */
  defined: boolean;
  totalAccounts: number;
  enabledAccounts: number;
  healthyAccounts: number;
  boundKeys: number;
}

const INVALID_GROUP_CHARS_RE = /[\r\n\t,/\\\x00-\x1f\x7f]/;
const FORBIDDEN_GROUP_NAMES = new Set(["__proto__", "constructor", "prototype", ".", ".."]);

export function normalizeAccountGroup(raw: string | undefined | null): string | undefined {
  if (raw === undefined || raw === null) return undefined;
  const normalized = String(raw).trim().replace(/\s+/g, " ");
  if (!normalized) return undefined;
  if (normalized.length > 48 || INVALID_GROUP_CHARS_RE.test(normalized) || FORBIDDEN_GROUP_NAMES.has(normalized.toLowerCase())) {
    throw new GatewayError(
      "Invalid account group name (1-48 chars; cannot be '.', '..', or contain commas, slashes, or control characters).",
      400,
      "invalid_account_group",
    );
  }
  return normalized;
}

export interface PoolRoutingSettings {
  lbStrategy: LbStrategy;
  sessionAffinityEnabled: boolean;
  sessionAffinityTtlSeconds: number;
  autoDisableExhaustedKeys: boolean;
  incognitoMode: boolean;
  autoEnsureCodingAgent: boolean;
  customAgentPrompt?: string;
  sanitizeClientSystemPrompt: SanitizeClientSystemPromptMode;
  showRoutedModelInThinking: RoutedModelThinkingMode;
  chatAgentId?: string;
}

const CHAT_AGENT_ID_RE = /^[A-Za-z0-9:_./-]{2,256}$/;

export function validateChatAgentId(raw: string | undefined): string | undefined {
  if (raw === undefined) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (!CHAT_AGENT_ID_RE.test(trimmed)) {
    throw new GatewayError(
      "Invalid chat_agent_id (must be 2-256 characters of letters, digits, or : _ . / - with no whitespace).",
      400,
      "invalid_chat_agent_id"
    );
  }
  const slash = trimmed.lastIndexOf("/");
  const normalized = slash >= 0 && slash < trimmed.length - 1 ? trimmed.slice(slash + 1) : trimmed;
  return normalized || undefined;
}

export function maskSecretKey(key: string): string {
  if (key.length <= 12) return "***";
  return `${key.slice(0, 8)}...${key.slice(-4)}`;
}

export function computeKeySlotId(key: string): string {
  return crypto.createHash("sha256").update(key).digest("hex").slice(0, 10);
}

export function classifyModelQuotaPool(requestedModel: string): "auto" | "api" {
  const canonical = requestedModel ? resolveKnownModelId(requestedModel) : null;
  const base = canonical ?? normalizeBaseModelId(requestedModel || "auto");
  if (!base || base === "auto" || base === "default" || base.startsWith("quick-")) {
    return "auto";
  }
  return "api";
}

/**
 * Detect whether an upstream SDK / HTTP error means the account has run out of quota/money
 * (as opposed to a transient per-minute concurrency burst).
 */
export function isQuotaOrBillingExhaustedError(err: GatewayError): boolean {
  if (err.status === 402) return true;
  const hay = `${err.code} ${err.message}`.toLowerCase();
  return (
    hay.includes("insufficient_quota") ||
    hay.includes("out of credits") ||
    hay.includes("usage limit") ||
    hay.includes("spend limit") ||
    hay.includes("monthly limit") ||
    hay.includes("included usage") ||
    hay.includes("billing limit") ||
    hay.includes("payment required") ||
    hay.includes("plan limit")
  );
}

function getRemainingPercentForPool(quota: QuickPlanQuotaView | undefined, pool: "auto" | "api"): number | null {
  if (!quota) return null;
  const sessionRem = quota.sessionPool.remainingPercent;
  const apiRem = quota.premiumApiPool.remainingPercent;
  // Both auto and api requests consume the account's 5-hour short-term burst window.
  // Scoring by the tighter of (monthly remaining, short-term burst remaining) prevents
  // routing traffic onto an account whose monthly balance is high but burst window is ~95%+.
  if (sessionRem !== null && apiRem !== null) {
    return Math.min(sessionRem, apiRem);
  }
  const target = pool === "auto" ? sessionRem : apiRem;
  if (target !== null) return target;
  return quota.overallIncludedPlan.remainingPercent;
}

export const DEFAULT_MAX_INFLIGHT_PER_SLOT = 4;
export const DEFAULT_RATE_LIMIT_COOLDOWN_MAX_MS = 300_000;
export const DEFAULT_CONN_LIMIT_COOLDOWN_MS = 2_500;
export const DEFAULT_CONCURRENCY_WAIT_MS = 4_000;

function normalizeRealEmailForMatch(raw?: string): string | undefined {
  const v = String(raw || "").trim().toLowerCase();
  if (!v || v.includes("*") || /\s/.test(v)) return undefined;
  const at = v.indexOf("@");
  if (at <= 0 || at !== v.lastIndexOf("@")) return undefined;
  const domain = v.slice(at + 1);
  if (!domain || !domain.includes(".") || domain.startsWith(".") || domain.endsWith(".")) return undefined;
  return v;
}

function normalizeAccountIdForMatch(raw?: string): string | undefined {
  const v = String(raw || "").trim();
  if (!v || v.length < 8 || v.includes("*") || /\s/.test(v)) return undefined;
  return v;
}

export class UpstreamKeyPool {
  private readonly slots: InternalKeySlot[] = [];
  private readonly accountGroups = new Set<string>();
  private readonly slotWaiters: Array<{
    wake: () => void;
    canUse: (slot?: InternalKeySlot) => boolean;
    hasRemainingCandidate: () => boolean;
    getRequiredGroup: () => string | undefined;
    onGroupRenamed: (oldName: string, newName: string) => void;
  }> = [];
  private onQuotaExhaustedCallback?: (slotId: string) => void;
  private readonly quotaProbeCooldownBySlot = new Map<string, number>();
  private readonly baseCooldownMs: number;
  private readonly maxInflightPerSlot: number;
  private readonly rateLimitCooldownMaxMs: number;
  private readonly envFilePath?: string;
  private readonly identityFilePath?: string;
  private readonly poolStateWriter?: PoolStateWriter;
  private readonly seenEnvKeyHashes = new Set<string>();
  private readonly slotIdAliases = new Map<string, string>();
  private migratedFromEnvAt?: string;
  private readonly savedIdentities: Record<string, { userEmail?: string; displayName?: string }> = Object.create(null);
  readonly affinityTable = new SessionAffinityTable();

  private lbStrategy: LbStrategy;
  private sessionAffinityEnabled: boolean;
  private sessionAffinityTtlMs: number;
  private autoDisableExhaustedKeys: boolean;
  private incognitoMode: boolean;
  private autoEnsureCodingAgent: boolean;
  private customAgentPrompt?: string;
  private sanitizeClientSystemPrompt: SanitizeClientSystemPromptMode;
  private showRoutedModelInThinking: RoutedModelThinkingMode;
  private chatAgentId?: string;
  private readonly rrIndexByGroup = new Map<string, number>();
  private readonly unsubscribeOAuthRotation: () => void;
  private onSlotInvalidatedCallback?: (slotId: string, opts?: { keepStandby?: boolean }) => void;
  private onSlotRekeyedCallback?: (oldSlotId: string, newSlotId: string, newRawKey?: string) => void;
  private readonly groupRenameListeners = new Set<(oldName: string, newName: string) => void>();

  constructor(config: Pick<
    GatewayConfig,
    | "quickTokens"
    | "disabledQuickTokens"
    | "keyLabels"
    | "keyProxies"
    | "keyAddedAt"
    | "keyAutoDisabled"
    | "keyCooldownMs"
    | "lbStrategy"
    | "sessionAffinityEnabled"
    | "sessionAffinityTtlMs"
    | "autoDisableExhaustedKeys"
    | "incognitoMode"
    | "envFilePath"
    | "dataDir"
  > & Partial<Pick<
    GatewayConfig,
    | "chatAgentId"
    | "keyChatAgentIds"
    | "autoEnsureCodingAgent"
    | "customAgentPrompt"
    | "sanitizeClientSystemPrompt"
    | "showRoutedModelInThinking"
  >> & {
    maxInflightPerSlot?: number;
    rateLimitCooldownMaxMs?: number;
  }) {
    this.baseCooldownMs = config.keyCooldownMs;
    this.maxInflightPerSlot = Math.max(1, config.maxInflightPerSlot ?? DEFAULT_MAX_INFLIGHT_PER_SLOT);
    this.rateLimitCooldownMaxMs = Math.max(
      1_000,
      config.rateLimitCooldownMaxMs ?? DEFAULT_RATE_LIMIT_COOLDOWN_MAX_MS,
    );
    this.lbStrategy = config.lbStrategy;
    this.sessionAffinityEnabled = config.sessionAffinityEnabled;
    this.sessionAffinityTtlMs = config.sessionAffinityTtlMs;
    this.autoDisableExhaustedKeys = config.autoDisableExhaustedKeys;
    this.incognitoMode = config.incognitoMode !== false;
    this.autoEnsureCodingAgent = config.autoEnsureCodingAgent !== false;
    this.customAgentPrompt = config.customAgentPrompt?.trim() || undefined;
    this.sanitizeClientSystemPrompt = parseSanitizeClientSystemPromptMode(config.sanitizeClientSystemPrompt);
    this.showRoutedModelInThinking = parseRoutedModelThinkingMode(config.showRoutedModelInThinking);
    this.chatAgentId = (() => {
      try {
        return validateChatAgentId(config.chatAgentId);
      } catch {
        return config.chatAgentId?.trim() || undefined;
      }
    })();
    this.envFilePath = config.envFilePath;
    let persistedState: PersistedPoolState | null = null;
    if (config.dataDir) {
      this.identityFilePath = path.join(config.dataDir, "account-identities.json");
      this.loadSavedIdentities();
      const statePath = path.join(config.dataDir, POOL_STATE_FILENAME);
      this.poolStateWriter = new PoolStateWriter(statePath, { envFilePath: config.envFilePath });
      persistedState = loadPoolStateFromDisk(statePath);
    }

    const bootNow = Date.now();
    if (persistedState) {
      // Authoritative runtime state from `${dataDir}/pool-state.json`
      this.lbStrategy = persistedState.lbStrategy;
      this.sessionAffinityEnabled = persistedState.sessionAffinityEnabled;
      this.sessionAffinityTtlMs = persistedState.sessionAffinityTtlMs;
      this.autoDisableExhaustedKeys = persistedState.autoDisableExhaustedKeys;
      this.incognitoMode = persistedState.incognitoMode;
      this.autoEnsureCodingAgent = persistedState.autoEnsureCodingAgent;
      this.customAgentPrompt = persistedState.customAgentPrompt.trim() || undefined;
      this.sanitizeClientSystemPrompt = parseSanitizeClientSystemPromptMode(persistedState.sanitizeClientSystemPrompt);
      if (persistedState.showRoutedModelInThinking !== undefined) {
        this.showRoutedModelInThinking = parseRoutedModelThinkingMode(persistedState.showRoutedModelInThinking);
      }
      this.chatAgentId = (() => {
        try {
          return validateChatAgentId(persistedState.chatAgentId);
        } catch {
          return persistedState.chatAgentId.trim() || undefined;
        }
      })();
      this.migratedFromEnvAt = persistedState.migratedFromEnvAt;
      for (const h of persistedState.seenEnvKeyHashes) this.seenEnvKeyHashes.add(h);

      const normalizeLoadedAgent = (raw?: string): string | undefined => {
        if (!raw) return undefined;
        try {
          return validateChatAgentId(raw);
        } catch {
          return raw.trim() || undefined;
        }
      };

      const normalizeLoadedGroup = (raw?: string): string | undefined => {
        if (!raw) return undefined;
        try {
          return normalizeAccountGroup(raw);
        } catch {
          return undefined;
        }
      };
      for (const g of persistedState.accountGroups ?? []) {
        const ng = normalizeLoadedGroup(g);
        if (ng) this.accountGroups.add(ng);
      }

      const totalPersistedKeys = persistedState.activeKeys.length + persistedState.disabledKeys.length;
      let bootIdx = 0;
      for (const k of persistedState.activeKeys) {
        const s = this.upsertInternal(k, true);
        if (persistedState.keyLabels[s.slotId]) s.label = persistedState.keyLabels[s.slotId];
        if (persistedState.keyProxies[s.slotId]) s.proxyUrl = persistedState.keyProxies[s.slotId];
        const grp = normalizeLoadedGroup(persistedState.keyGroups?.[s.slotId]);
        if (grp) {
          s.group = grp;
          this.accountGroups.add(grp);
        }
        if (persistedState.keyChatAgentIds[s.slotId]) {
          s.chatAgentId = normalizeLoadedAgent(persistedState.keyChatAgentIds[s.slotId]);
        }
        s.addedAt = persistedState.keyAddedAt[s.slotId] ?? (bootNow - (totalPersistedKeys - bootIdx) * 1000);
        bootIdx += 1;
      }
      for (const k of persistedState.disabledKeys) {
        if (!this.slots.some((s) => s.rawKey === k)) {
          const s = this.upsertInternal(k, false);
          if (persistedState.keyLabels[s.slotId]) s.label = persistedState.keyLabels[s.slotId];
          if (persistedState.keyProxies[s.slotId]) s.proxyUrl = persistedState.keyProxies[s.slotId];
          const grp = normalizeLoadedGroup(persistedState.keyGroups?.[s.slotId]);
          if (grp) {
            s.group = grp;
            this.accountGroups.add(grp);
          }
          if (persistedState.keyChatAgentIds[s.slotId]) {
            s.chatAgentId = normalizeLoadedAgent(persistedState.keyChatAgentIds[s.slotId]);
          }
          s.addedAt = persistedState.keyAddedAt[s.slotId] ?? (bootNow - (totalPersistedKeys - bootIdx) * 1000);
          bootIdx += 1;
          const saved = persistedState.keyAutoDisabled[s.slotId];
          if (saved) {
            s.autoDisabledKind = saved.kind;
            s.autoDisabledReason = saved.reason || undefined;
            if (saved.resetAtMs) s.autoResetAtMs = saved.resetAtMs;
            const inferredSuspended = isAccountSuspendedError(saved.reason);
            const inferredRevoked = isPermanentOAuthRevocationError(saved.reason);
            if (saved.authFailureCategory) {
              s.authFailureCategory = saved.authFailureCategory;
            } else if (inferredSuspended) {
              s.authFailureCategory = "account_suspended";
            } else if (inferredRevoked) {
              s.authFailureCategory = "token_revoked";
            }
            if (saved.kind === "auth" && Boolean(saved.permanent || inferredSuspended || inferredRevoked)) {
              s.authPermanentlyRevoked = true;
            }
          }
        }
      }

      // Smart `.env` new-key merge: if user manually added a brand-new token to `.env` after migration,
      // import it automatically without re-adding deleted keys or old rotated OAuth refresh tokens.
      let mergedNewEnvKeys = false;
      const hasRealPersistedSlots = this.slots.some((s) => s.rawKey !== "local-outpost");
      const tryImportNewEnvKey = (rawKey: string, enabled: boolean) => {
        if (rawKey === "local-outpost" && hasRealPersistedSlots) return;
        const hash = hashEnvKeyForSeedTracking(rawKey);
        if (this.seenEnvKeyHashes.has(hash)) return;
        this.seenEnvKeyHashes.add(hash);
        if (!this.slots.some((s) => s.rawKey === rawKey)) {
          const s = this.upsertInternal(rawKey, enabled);
          if (config.keyLabels[s.slotId]) s.label = config.keyLabels[s.slotId];
          if (config.keyProxies?.[s.slotId]) s.proxyUrl = config.keyProxies[s.slotId];
          if (config.keyChatAgentIds?.[s.slotId]) s.chatAgentId = config.keyChatAgentIds[s.slotId];
          s.addedAt = config.keyAddedAt?.[s.slotId] ?? Date.now();
          if (!enabled) {
            const saved = config.keyAutoDisabled?.[s.slotId];
            if (saved) {
              s.autoDisabledKind = saved.kind;
              s.autoDisabledReason = saved.reason || undefined;
              if (saved.resetAtMs) s.autoResetAtMs = saved.resetAtMs;
              if (saved.kind === "auth" && Boolean(saved.permanent || isPermanentOAuthRevocationError(saved.reason))) {
                s.authPermanentlyRevoked = true;
              }
            }
          }
          mergedNewEnvKeys = true;
        }
      };
      for (const k of config.quickTokens) tryImportNewEnvKey(k, true);
      for (const k of config.disabledQuickTokens) tryImportNewEnvKey(k, false);
      if (mergedNewEnvKeys) {
        this.persist();
      }
    } else {
      // First boot / seamless migration from `.env`
      const totalBootKeys = config.quickTokens.length + config.disabledQuickTokens.length;
      let bootIdx = 0;
      for (const k of config.quickTokens) {
        this.seenEnvKeyHashes.add(hashEnvKeyForSeedTracking(k));
        const s = this.upsertInternal(k, true);
        if (config.keyLabels[s.slotId]) s.label = config.keyLabels[s.slotId];
        if (config.keyProxies?.[s.slotId]) s.proxyUrl = config.keyProxies[s.slotId];
        if (config.keyChatAgentIds?.[s.slotId]) s.chatAgentId = config.keyChatAgentIds[s.slotId];
        s.addedAt = config.keyAddedAt?.[s.slotId] ?? (bootNow - (totalBootKeys - bootIdx) * 1000);
        bootIdx += 1;
      }
      for (const k of config.disabledQuickTokens) {
        this.seenEnvKeyHashes.add(hashEnvKeyForSeedTracking(k));
        if (!this.slots.some((s) => s.rawKey === k)) {
          const s = this.upsertInternal(k, false);
          if (config.keyLabels[s.slotId]) s.label = config.keyLabels[s.slotId];
          if (config.keyProxies?.[s.slotId]) s.proxyUrl = config.keyProxies[s.slotId];
          if (config.keyChatAgentIds?.[s.slotId]) s.chatAgentId = config.keyChatAgentIds[s.slotId];
          s.addedAt = config.keyAddedAt?.[s.slotId] ?? (bootNow - (totalBootKeys - bootIdx) * 1000);
          bootIdx += 1;
          const saved = config.keyAutoDisabled?.[s.slotId];
          if (saved) {
            s.autoDisabledKind = saved.kind;
            s.autoDisabledReason = saved.reason || undefined;
            if (saved.resetAtMs) s.autoResetAtMs = saved.resetAtMs;
            if (saved.kind === "auth" && Boolean(saved.permanent || isPermanentOAuthRevocationError(saved.reason))) {
              s.authPermanentlyRevoked = true;
            }
          }
        }
      }
      if (this.poolStateWriter) {
        this.migratedFromEnvAt = new Date().toISOString();
        this.poolStateWriter.flushSync(this.buildPersistedState());
      }
    }

    // Automatically restore legacy v0.1.28 auto-masked email labels (e.g. `a***e@example.com`) back to full emails
    // while leaving custom operator aliases (e.g. `quick-wb-8`) untouched.
    let healedMaskedLabels = false;
    for (const s of this.slots) {
      const cur = (s.label || "").trim();
      const realEmail = s.identity?.userEmail?.trim();
      if (
        cur &&
        /^[^\s@]+\*\*\*[^\s@]*@[^\s@]+$/.test(cur) &&
        realEmail &&
        realEmail.includes("@") &&
        !realEmail.includes("***")
      ) {
        s.label = realEmail;
        healedMaskedLabels = true;
      }
    }
    if (healedMaskedLabels) {
      this.persist();
    }

    this.unsubscribeOAuthRotation = onOAuthRefreshTokenRotated((ev) => {
      this.rotateOAuthRefreshToken(ev.clientId, ev.rotatedRefreshToken, ev.accessToken, ev.expiresAt);
    });
  }

  flushStateToDisk(): void {
    if (this.poolStateWriter) {
      this.poolStateWriter.flushSync(this.buildPersistedState());
    }
  }

  async flushStateAsync(): Promise<void> {
    if (this.poolStateWriter) {
      await this.poolStateWriter.flushAsync();
    }
  }

  getPoolStateWriteCount(): number {
    return this.poolStateWriter?.getWriteCount() ?? 0;
  }

  getEnvMirrorWriteCount(): number {
    return this.poolStateWriter?.getEnvMirrorWriteCount() ?? 0;
  }

  getPersistenceError(): string | null {
    return this.poolStateWriter?.getLastError() ?? null;
  }

  async flushEnvMirrorAsync(): Promise<void> {
    if (this.poolStateWriter) {
      await this.poolStateWriter.flushEnvMirrorAsync();
    }
  }

  dispose(): void {
    this.unsubscribeOAuthRotation();
    this.flushStateToDisk();
  }

  private standbyProbe?: (slotId: string) => boolean;

  setOnSlotInvalidated(cb: ((slotId: string, opts?: { keepStandby?: boolean }) => void) | undefined): void {
    this.onSlotInvalidatedCallback = cb;
  }

  setOnSlotRekeyed(cb: ((oldSlotId: string, newSlotId: string, newRawKey?: string) => void) | undefined): void {
    this.onSlotRekeyedCallback = cb;
  }

  setStandbyProbe(probe: ((slotId: string) => boolean) | undefined): void {
    this.standbyProbe = probe;
  }

  private emitSlotInvalidated(slotId: string, opts?: { keepStandby?: boolean }): void {
    if (!slotId || !this.onSlotInvalidatedCallback) return;
    try {
      this.onSlotInvalidatedCallback(slotId, opts);
    } catch {
      // non-fatal
    }
  }

  resolveSlotId(slotId: string): string {
    let cur = slotId;
    const seen = new Set<string>();
    while (this.slotIdAliases.has(cur) && !seen.has(cur)) {
      seen.add(cur);
      cur = this.slotIdAliases.get(cur)!;
    }
    return cur;
  }

  private findSlotByRawKeyOrClientId(rawKey: string): InternalKeySlot | undefined {
    const direct = this.slots.find((s) => s.rawKey === rawKey);
    if (direct) return direct;
    if (rawKey.startsWith("oauth:")) {
      const cid = parseOAuthCredential(rawKey)?.clientId;
      if (cid) {
        return this.slots.find((s) => s.authType === "oauth" && parseOAuthCredential(s.rawKey)?.clientId === cid);
      }
    }
    return undefined;
  }

  private emitSlotRekeyed(oldSlotId: string, newSlotId: string, newRawKey?: string): void {
    if (!oldSlotId || !newSlotId || oldSlotId === newSlotId) return;
    if (this.onSlotRekeyedCallback) {
      try {
        this.onSlotRekeyedCallback(oldSlotId, newSlotId, newRawKey);
      } catch {
        // non-fatal
      }
      return;
    }
    this.emitSlotInvalidated(oldSlotId);
  }

  private rekeySlotCredential(slot: InternalKeySlot, newRawKey: string, preserveWarmSessions = false): void {
    const oldRawKey = slot.rawKey;
    const oldSlotId = slot.slotId;
    if (oldRawKey === newRawKey) return;
    if (this.seenEnvKeyHashes.size >= 2048) {
      const oldestHash = this.seenEnvKeyHashes.values().next().value;
      if (oldestHash !== undefined) this.seenEnvKeyHashes.delete(oldestHash);
    }
    this.seenEnvKeyHashes.add(hashEnvKeyForSeedTracking(oldRawKey));
    const newSlotId = computeKeySlotId(newRawKey);
    const newMaskedKey = maskSecretKey(newRawKey);
    slot.rawKey = newRawKey;
    slot.slotId = newSlotId;
    slot.maskedKey = newMaskedKey;
    if (oldSlotId !== newSlotId) {
      this.slotIdAliases.delete(newSlotId);
      for (const [k, v] of this.slotIdAliases.entries()) {
        if (v === oldSlotId) {
          if (k === newSlotId) this.slotIdAliases.delete(k);
          else this.slotIdAliases.set(k, newSlotId);
        }
      }
      if (this.slotIdAliases.size >= 2048) {
        const oldestAlias = this.slotIdAliases.keys().next().value;
        if (oldestAlias !== undefined) this.slotIdAliases.delete(oldestAlias);
      }
      this.slotIdAliases.set(oldSlotId, newSlotId);
      if (this.savedIdentities[oldSlotId]) {
        this.savedIdentities[newSlotId] = this.savedIdentities[oldSlotId]!;
        delete this.savedIdentities[oldSlotId];
        this.persistSavedIdentities();
      }
      const prevProbeAt = this.quotaProbeCooldownBySlot.get(oldSlotId);
      if (prevProbeAt !== undefined) {
        this.quotaProbeCooldownBySlot.delete(oldSlotId);
        this.quotaProbeCooldownBySlot.set(newSlotId, prevProbeAt);
      }
      const prevRateEscAt = this.lastRateLimitEscalatedBySlot.get(oldSlotId);
      if (prevRateEscAt !== undefined) {
        this.lastRateLimitEscalatedBySlot.delete(oldSlotId);
        this.lastRateLimitEscalatedBySlot.set(newSlotId, prevRateEscAt);
      }
      const prevAuthFailAt = this.lastAuthFailureBySlot.get(oldSlotId);
      if (prevAuthFailAt !== undefined) {
        this.lastAuthFailureBySlot.delete(oldSlotId);
        this.lastAuthFailureBySlot.set(newSlotId, prevAuthFailAt);
      }
      if (preserveWarmSessions) {
        this.emitSlotRekeyed(oldSlotId, newSlotId, newRawKey);
      } else {
        this.emitSlotInvalidated(oldSlotId);
      }
    }
    this.affinityTable.rekeyEntries(oldRawKey, newRawKey, newSlotId, newMaskedKey);
    evictQuotaCachesForKey(oldRawKey);
  }

  /**
   * Persists a rotated AWS OIDC `refreshToken` back onto the matching OAuth slot and `.env`
   * so process restarts never fall back to an invalidated single-use refresh token.
   */
  rotateOAuthRefreshToken(
    clientId: string,
    rotatedRefreshToken: string,
    accessToken?: string,
    expiresAt?: number,
  ): boolean {
    if (!clientId || !rotatedRefreshToken) return false;
    for (const slot of this.slots) {
      if (slot.authType !== "oauth") continue;
      const parsed = parseOAuthCredential(slot.rawKey);
      if (!parsed || parsed.clientId !== clientId) continue;
      if (parsed.refreshToken === rotatedRefreshToken) return false;
      const updatedRawKey = serializeOAuthCredential({
        ...parsed,
        refreshToken: rotatedRefreshToken,
        ...(accessToken ? { accessToken } : {}),
        ...(typeof expiresAt === "number" && Number.isFinite(expiresAt) ? { expiresAt } : {}),
      });
      this.rekeySlotCredential(slot, updatedRawKey, true);
      this.persist();
      return true;
    }
    return false;
  }

  private upsertInternal(rawKey: string, enabled: boolean, label?: string): InternalKeySlot {
    const trimmed = rawKey.trim();
    const existing = this.slots.find((s) => s.rawKey === trimmed);
    if (existing) {
      existing.enabled = enabled;
      if (enabled) {
        existing.autoDisabledReason = undefined;
        existing.autoDisabledKind = undefined;
      }
      if (label !== undefined) existing.label = label.trim() || undefined;
      return existing;
    }
    const slotId = computeKeySlotId(trimmed);
    const authType = detectKeyAuthType(trimmed);
    let initialIdentity: KeyIdentitySummary | undefined;
    const savedId = this.savedIdentities[slotId];
    if (authType === "oauth") {
      const parsedOAuth = parseOAuthCredential(trimmed);
      if (parsedOAuth?.email || parsedOAuth?.name || savedId?.userEmail || savedId?.displayName) {
        initialIdentity = {
          apiKeyName: "oauth-pkce (90d)",
          ...(parsedOAuth?.email || savedId?.userEmail ? { userEmail: parsedOAuth?.email || savedId?.userEmail } : {}),
          ...(parsedOAuth?.name || savedId?.displayName ? { displayName: parsedOAuth?.name || savedId?.displayName } : {}),
          createdAt: new Date().toISOString(),
        };
      }
    } else if (savedId?.userEmail || savedId?.displayName) {
      initialIdentity = {
        apiKeyName: authType === "cookie" ? "web-cookie" : "local-outpost",
        ...(savedId.userEmail ? { userEmail: savedId.userEmail } : {}),
        ...(savedId.displayName ? { displayName: savedId.displayName } : {}),
        createdAt: new Date().toISOString(),
      };
    }
    const rawTrimmedLabel = label?.trim() || "";
    const isLegacyMaskedEmailLabel = /^[^\s@]+\*\*\*[^\s@]*@[^\s@]+$/.test(rawTrimmedLabel);
    const healedEmail = initialIdentity?.userEmail?.trim();
    const effectiveLabel =
      isLegacyMaskedEmailLabel && healedEmail && healedEmail.includes("@") && !healedEmail.includes("***")
        ? healedEmail
        : rawTrimmedLabel;
    const slot: InternalKeySlot = {
      slotId,
      ...(effectiveLabel ? { label: effectiveLabel } : {}),
      authType,
      addedAt: Date.now(),
      rawKey: trimmed,
      maskedKey: maskSecretKey(trimmed),
      enabled,
      apiPoolExhausted: false,
      autoPoolExhausted: false,
      activeInflight: 0,
      recentRequestTimestamps: [],
      cooldownUntil: 0,
      connLimitCooldownUntil: 0,
      consecutiveRateLimits: 0,
      selected: 0,
      affinityHits: 0,
      rateLimits: 0,
      quotaExhaustedHits: 0,
      authErrors: 0,
      consecutiveAuthErrors: 0,
      ...(initialIdentity ? { identity: initialIdentity } : {}),
    };
    this.slots.push(slot);
    return slot;
  }

  private loadSavedIdentities(): void {
    if (!this.identityFilePath) return;
    try {
      const raw = fs.readFileSync(this.identityFilePath, "utf8");
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        for (const [k, v] of Object.entries(parsed)) {
          if (k === "__proto__" || k === "constructor" || k === "prototype") continue;
          if (v && typeof v === "object") {
            const rec = v as Record<string, unknown>;
            this.savedIdentities[k] = {
              ...(typeof rec.userEmail === "string" && rec.userEmail.trim() ? { userEmail: rec.userEmail.trim() } : {}),
              ...(typeof rec.displayName === "string" && rec.displayName.trim() ? { displayName: rec.displayName.trim() } : {}),
            };
          }
        }
      }
    } catch {
      // File may not exist on first boot
    }
  }

  private persistSavedIdentities(): void {
    if (!this.identityFilePath) return;
    try {
      const dir = path.dirname(this.identityFilePath);
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      const tmp = `${this.identityFilePath}.tmp.${process.pid}`;
      fs.writeFileSync(tmp, JSON.stringify(this.savedIdentities, null, 2), { encoding: "utf8", mode: 0o600 });
      fs.renameSync(tmp, this.identityFilePath);
    } catch {
      // Non-fatal persistence failure
    }
  }

  private buildPersistedState(): PersistedPoolState {
    const keyLabels: Record<string, string> = {};
    const keyProxies: Record<string, string> = {};
    const keyGroups: Record<string, string> = {};
    const keyChatAgentIds: Record<string, string> = {};
    const keyAddedAt: Record<string, number> = {};
    const groupSet = new Set<string>(this.accountGroups);
    for (const s of this.slots) {
      if (s.label) keyLabels[s.slotId] = s.label;
      if (s.proxyUrl) keyProxies[s.slotId] = s.proxyUrl;
      if (s.group) {
        keyGroups[s.slotId] = s.group;
        groupSet.add(s.group);
      }
      if (s.chatAgentId) keyChatAgentIds[s.slotId] = s.chatAgentId;
      if (s.addedAt) keyAddedAt[s.slotId] = s.addedAt;
    }
    const keyAutoDisabled: Record<string, AutoDisabledState> = {};
    for (const s of this.slots) {
      if (!s.enabled && s.autoDisabledKind && s.autoDisabledReason) {
        keyAutoDisabled[s.slotId] = {
          kind: s.autoDisabledKind,
          reason: s.autoDisabledReason,
          ...(s.autoResetAtMs ? { resetAtMs: s.autoResetAtMs } : {}),
          ...(s.authPermanentlyRevoked ? { permanent: true } : {}),
          ...(s.authFailureCategory ? { authFailureCategory: s.authFailureCategory } : {}),
        };
      }
    }
    return {
      version: POOL_STATE_VERSION,
      updatedAt: new Date().toISOString(),
      ...(this.migratedFromEnvAt ? { migratedFromEnvAt: this.migratedFromEnvAt } : {}),
      seenEnvKeyHashes: Array.from(this.seenEnvKeyHashes),
      activeKeys: this.slots.filter((s) => s.enabled).map((s) => s.rawKey),
      disabledKeys: this.slots.filter((s) => !s.enabled).map((s) => s.rawKey),
      keyLabels,
      keyProxies,
      accountGroups: Array.from(groupSet).sort((a, b) => a.localeCompare(b)),
      keyGroups,
      chatAgentId: this.chatAgentId ?? "",
      keyChatAgentIds,
      keyAddedAt,
      keyAutoDisabled,
      lbStrategy: this.lbStrategy,
      sessionAffinityEnabled: this.sessionAffinityEnabled,
      sessionAffinityTtlMs: this.sessionAffinityTtlMs,
      autoDisableExhaustedKeys: this.autoDisableExhaustedKeys,
      incognitoMode: this.incognitoMode,
      autoEnsureCodingAgent: this.autoEnsureCodingAgent,
      customAgentPrompt: this.customAgentPrompt ?? "",
      sanitizeClientSystemPrompt: this.sanitizeClientSystemPrompt,
      showRoutedModelInThinking: this.showRoutedModelInThinking,
    };
  }

  private persist(opts?: { mirrorToEnv?: boolean }): void {
    const state = this.buildPersistedState();
    if (this.poolStateWriter) {
      this.poolStateWriter.schedule(state, { mirrorToEnv: opts?.mirrorToEnv !== false });
      return;
    }
    persistPoolConfigToEnvFile(this.envFilePath, state);
  }

  getSettings(): PoolRoutingSettings {
    return {
      lbStrategy: this.lbStrategy,
      sessionAffinityEnabled: this.sessionAffinityEnabled,
      sessionAffinityTtlSeconds: Math.round(this.sessionAffinityTtlMs / 1000),
      autoDisableExhaustedKeys: this.autoDisableExhaustedKeys,
      incognitoMode: this.incognitoMode,
      autoEnsureCodingAgent: this.autoEnsureCodingAgent,
      ...(this.customAgentPrompt ? { customAgentPrompt: this.customAgentPrompt } : {}),
      sanitizeClientSystemPrompt: this.sanitizeClientSystemPrompt,
      showRoutedModelInThinking: this.showRoutedModelInThinking,
      ...(this.chatAgentId ? { chatAgentId: this.chatAgentId } : {})
    };
  }

  updateSettings(patch: Partial<PoolRoutingSettings>): void {
    if (patch.lbStrategy) this.lbStrategy = patch.lbStrategy;
    if (typeof patch.sessionAffinityEnabled === "boolean") {
      this.sessionAffinityEnabled = patch.sessionAffinityEnabled;
      if (!patch.sessionAffinityEnabled) this.affinityTable.clearAll();
    }
    if (typeof patch.sessionAffinityTtlSeconds === "number" && patch.sessionAffinityTtlSeconds >= 10) {
      this.sessionAffinityTtlMs = patch.sessionAffinityTtlSeconds * 1000;
    }
    if (typeof patch.autoDisableExhaustedKeys === "boolean") {
      this.autoDisableExhaustedKeys = patch.autoDisableExhaustedKeys;
    }
    if (typeof patch.incognitoMode === "boolean") {
      this.incognitoMode = patch.incognitoMode;
    }
    if (typeof patch.autoEnsureCodingAgent === "boolean") {
      this.autoEnsureCodingAgent = patch.autoEnsureCodingAgent;
    }
    if (typeof patch.customAgentPrompt === "string") {
      this.customAgentPrompt = patch.customAgentPrompt.trim().slice(0, 4000) || undefined;
    }
    if (patch.sanitizeClientSystemPrompt !== undefined) {
      this.sanitizeClientSystemPrompt = parseSanitizeClientSystemPromptMode(patch.sanitizeClientSystemPrompt);
    }
    if (patch.showRoutedModelInThinking !== undefined) {
      this.showRoutedModelInThinking = parseRoutedModelThinkingMode(patch.showRoutedModelInThinking);
    }
    if (typeof patch.chatAgentId === "string") {
      this.chatAgentId = validateChatAgentId(patch.chatAgentId);
    }
    this.persist();
  }

  allManagedKeys(): Array<{ slotId: string; rawKey: string; enabled: boolean; label?: string; group?: string; proxyUrl?: string; chatAgentId?: string }> {
    this.reviveCycleResetAccounts();
    return this.slots.map((s) => ({
      slotId: s.slotId,
      rawKey: s.rawKey,
      enabled: s.enabled,
      ...(s.label ? { label: s.label } : {}),
      ...(s.group ? { group: s.group } : {}),
      ...(s.proxyUrl ? { proxyUrl: s.proxyUrl } : {}),
      ...(s.chatAgentId ? { chatAgentId: s.chatAgentId } : {}),
    }));
  }

  proxyUrlForKey(rawKey: string): string | undefined {
    return this.slots.find((s) => s.rawKey === rawKey)?.proxyUrl;
  }

  enabledKeyCount(accountGroup?: string | null): number {
    this.reviveCycleResetAccounts();
    const requiredGroup = accountGroup ? accountGroup.trim() || undefined : undefined;
    return this.slots.filter((s) => s.enabled && (!requiredGroup || s.group === requiredGroup)).length;
  }

  listGroupNames(): string[] {
    const names = new Set<string>(this.accountGroups);
    for (const s of this.slots) {
      if (s.group) names.add(s.group);
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }

  listGroupSummaries(boundKeyCounts?: ReadonlyMap<string, number>): AccountGroupSummary[] {
    this.reviveCycleResetAccounts();
    const now = Date.now();
    const names = new Set<string>(this.listGroupNames());
    if (boundKeyCounts) {
      for (const k of boundKeyCounts.keys()) {
        if (k) names.add(k);
      }
    }
    return Array.from(names)
      .sort((a, b) => a.localeCompare(b))
      .map((name) => {
        const members = this.slots.filter((s) => s.group === name);
        const enabled = members.filter((s) => s.enabled);
        const healthy = enabled.filter(
          (s) => s.cooldownUntil <= now && !s.autoPoolExhausted && !s.apiPoolExhausted,
        );
        return {
          name,
          defined: this.accountGroups.has(name) || members.length > 0,
          totalAccounts: members.length,
          enabledAccounts: enabled.length,
          healthyAccounts: healthy.length,
          boundKeys: boundKeyCounts?.get(name) ?? 0,
        };
      });
  }

  createGroup(rawName: string): string {
    const name = normalizeAccountGroup(rawName);
    if (!name) {
      throw new GatewayError("Account group name is required.", 400, "invalid_account_group");
    }
    if (!this.accountGroups.has(name)) {
      this.accountGroups.add(name);
      this.persist({ mirrorToEnv: false });
    }
    return name;
  }

  subscribeGroupRename(listener: (oldName: string, newName: string) => void): () => void {
    this.groupRenameListeners.add(listener);
    return () => {
      this.groupRenameListeners.delete(listener);
    };
  }

  renameGroup(
    oldRaw: string,
    newRaw: string,
    extraReservedNames?: ReadonlySet<string>,
  ): { oldName: string; newName: string; movedSlots: number } {
    const oldName = normalizeAccountGroup(oldRaw);
    const newName = normalizeAccountGroup(newRaw);
    if (!oldName || !newName) {
      throw new GatewayError("Both current and new group names are required.", 400, "invalid_account_group");
    }
    if (!this.accountGroups.has(oldName) && !this.slots.some((s) => s.group === oldName)) {
      throw new GatewayError(`Account group '${oldName}' not found.`, 404, "not_found");
    }
    if (oldName === newName) return { oldName, newName, movedSlots: 0 };
    if (
      this.accountGroups.has(newName) ||
      this.slots.some((s) => s.group === newName) ||
      extraReservedNames?.has(newName)
    ) {
      throw new GatewayError(`Account group '${newName}' already exists.`, 409, "duplicate_account_group");
    }
    this.accountGroups.delete(oldName);
    this.accountGroups.add(newName);
    const oldRr = this.rrIndexByGroup.get(oldName);
    if (oldRr !== undefined) {
      this.rrIndexByGroup.delete(oldName);
      this.rrIndexByGroup.set(newName, oldRr);
    }
    let movedSlots = 0;
    for (const s of this.slots) {
      if (s.group === oldName) {
        s.group = newName;
        movedSlots += 1;
      }
    }
    for (const w of this.slotWaiters) {
      w.onGroupRenamed(oldName, newName);
    }
    for (const listener of this.groupRenameListeners) {
      try {
        listener(oldName, newName);
      } catch {
        // ignore listener failure
      }
    }
    this.persist({ mirrorToEnv: false });
    return { oldName, newName, movedSlots };
  }

  deleteGroup(rawName: string): { name: string; ungroupedSlots: number } {
    const name = normalizeAccountGroup(rawName);
    if (!name) {
      throw new GatewayError("Account group name is required.", 400, "invalid_account_group");
    }
    const existed = this.accountGroups.delete(name);
    this.rrIndexByGroup.delete(name);
    let ungroupedSlots = 0;
    for (const s of this.slots) {
      if (s.group === name) {
        s.group = undefined;
        ungroupedSlots += 1;
        this.affinityTable.evictAllForKey(s.rawKey);
        this.emitSlotInvalidated(s.slotId);
      }
    }
    if (!existed && ungroupedSlots === 0) {
      throw new GatewayError(`Account group '${name}' not found.`, 404, "not_found");
    }
    this.persist({ mirrorToEnv: false });
    this.wakeWaitersIfPoolDepleted();
    return { name, ungroupedSlots };
  }

  activeInflightForSlot(slotId: string): number {
    return this.slots.find((s) => s.slotId === slotId)?.activeInflight ?? 0;
  }

  setOnQuotaExhausted(cb: ((slotId: string) => void) | undefined): void {
    this.onQuotaExhaustedCallback = cb;
  }

  private reviveCycleResetAccounts(): void {
    const now = Date.now();
    let changed = false;
    const revived: InternalKeySlot[] = [];
    for (const s of this.slots) {
      // Self-heal quota-tripped accounts once their 5h burst or monthly reset timestamp arrives
      // (both auto-disabled slots and enabled slots with autoDisableExhaustedKeys=false).
      const isQuotaAutoDisabled = !s.enabled && s.autoDisabledKind === "quota";
      const isEnabledExhausted = s.enabled && (s.autoPoolExhausted || s.apiPoolExhausted);
      if ((isQuotaAutoDisabled || isEnabledExhausted) && s.autoResetAtMs && now >= s.autoResetAtMs) {
        s.enabled = true;
        s.autoDisabledReason = undefined;
        s.autoDisabledKind = undefined;
        s.autoResetAtMs = undefined;
        s.lastRuntimeQuotaTripAt = undefined;
        s.apiPoolExhausted = false;
        s.autoPoolExhausted = false;
        s.cooldownUntil = 0;
        s.connLimitCooldownUntil = 0;
        s.consecutiveRateLimits = 0;
        // Clear stale 0% quota snapshot so `quota-aware` does not starve the freshly revived slot.
        if (s.quota && (s.quota.sessionPool.remainingPercent === 0 || s.quota.premiumApiPool.remainingPercent === 0)) {
          s.quota = undefined;
        }
        changed = true;
        revived.push(s);
      }
    }
    if (changed) {
      try {
        this.persist({ mirrorToEnv: false });
      } catch (err) {
        // Never brick all inference/admin endpoints if `.env` is temporarily read-only (e.g. Docker root-owned bind mount).
        console.warn("[key-pool] Failed to persist cycle-reset revival to .env:", err instanceof Error ? err.message : String(err));
      }
      for (const s of revived) {
        this.notifySlotAvailable(s, this.maxInflightPerSlot);
      }
    }
  }

  private isSlotPoolExhausted(slot: InternalKeySlot, targetPool: "auto" | "api"): boolean {
    const flagged = targetPool === "auto" ? slot.autoPoolExhausted : slot.apiPoolExhausted;
    return flagged && !slot.quota?.onDemandSpend.enabled;
  }

  private isSlotEligibleForPool(slot: InternalKeySlot, targetPool: "auto" | "api", now: number): boolean {
    if (!slot.enabled) return false;
    if (slot.cooldownUntil > now) return false;
    if (this.isSlotPoolExhausted(slot, targetPool)) return false;
    return true;
  }

  isKeyUsable(rawKey: string, requestedModel = "auto"): boolean {
    this.reviveCycleResetAccounts();
    const slot = this.slots.find((s) => s.rawKey === rawKey);
    if (!slot) return true;
    const pool = classifyModelQuotaPool(requestedModel);
    return this.isSlotEligibleForPool(slot, pool, Date.now());
  }

  leaseSpecificKey(rawKey: string, viaAffinity = false): KeyLease {
    const slot = this.slots.find((s) => s.rawKey === rawKey);
    if (slot) {
      const nowMs = Date.now();
      slot.selected += 1;
      if (viaAffinity) slot.affinityHits += 1;
      slot.activeInflight += 1;
      slot.recentRequestTimestamps.push(nowMs);
      const cutoff = nowMs - 60_000;
      while (slot.recentRequestTimestamps.length > 0 && slot.recentRequestTimestamps[0]! < cutoff) {
        slot.recentRequestTimestamps.shift();
      }
    }
    let released = false;
    const lease: KeyLease = {
      get apiKey() {
        return slot ? slot.rawKey : rawKey;
      },
      get slotId() {
        return slot ? slot.slotId : "direct";
      },
      get maskedKey() {
        return slot ? slot.maskedKey : maskSecretKey(rawKey);
      },
      get label() {
        return slot?.label;
      },
      get group() {
        return slot?.group;
      },
      get proxyUrl() {
        return slot?.proxyUrl;
      },
      get chatAgentId() {
        return slot?.chatAgentId;
      },
      viaAffinity,
      markSuccess: () => {
        if (slot) {
          slot.consecutiveRateLimits = 0;
          slot.consecutiveAuthErrors = 0;
          slot.authPermanentlyRevoked = false;
          this.lastAuthFailureBySlot.delete(slot.slotId);
        }
      },
      release: () => {
        if (released) return;
        released = true;
        if (slot && slot.activeInflight > 0) slot.activeInflight -= 1;
        this.notifySlotAvailable(slot);
      }
    };
    return lease;
  }

  private notifySlotAvailable(releasedSlot?: InternalKeySlot, maxWake = 1): void {
    let woken = 0;
    for (let i = 0; i < this.slotWaiters.length && woken < maxWake;) {
      const w = this.slotWaiters[i]!;
      if (w.canUse(releasedSlot)) {
        this.slotWaiters.splice(i, 1);
        w.wake();
        woken += 1;
      } else {
        i += 1;
      }
    }
  }

  /**
   * Immediately wakes queued waiters whose scoped pool (global or bound account group) has no
   * enabled/non-exhausted slots left, preventing waiters from hanging for the full 15s wait budget.
   */
  private wakeWaitersIfPoolDepleted(): void {
    if (this.slotWaiters.length === 0) return;
    for (let i = 0; i < this.slotWaiters.length;) {
      const w = this.slotWaiters[i]!;
      if (!w.hasRemainingCandidate()) {
        this.slotWaiters.splice(i, 1);
        w.wake();
      } else {
        i += 1;
      }
    }
  }

  /**
   * Read-only pick of one enabled upstream key for catalog lookups (`/v1/models`, admin model list).
   * Unlike `leaseKey` it does not count as a selection, bind affinity, occupy a concurrency slot,
   * or fail with a quota error just because the pool is busy.
   */
  peekKeyForCatalog(accountGroup?: string | null): string {
    this.reviveCycleResetAccounts();
    const requiredGroup = accountGroup ? accountGroup.trim() || undefined : undefined;
    const slot = this.slots.find((x) => x.enabled && (!requiredGroup || x.group === requiredGroup));
    if (!slot) {
      throw new GatewayError(
        requiredGroup
          ? `No enabled upstream AWS Quick credentials available in group '${requiredGroup}'.`
          : "No enabled upstream AWS Quick credentials available.",
        503,
        requiredGroup ? "group_no_enabled_keys" : "no_enabled_keys",
      );
    }
    return slot.rawKey;
  }

  /**
   * Lease an optimal upstream AWS Quick credential after client authentication has already succeeded.
   * Always selects from the managed pool (1h sticky affinity); caller tokens are never used upstream.
   */
  leaseKey(
    requestedModel = "auto",
    excludeKeys?: ReadonlySet<string>,
    conversationKey?: string,
    accountGroup?: string | null,
  ): KeyLease {
    this.reviveCycleResetAccounts();

    // Never use caller tokens upstream; always pick from the managed credential pool.
    if (this.slots.length === 0) {
      const grp = accountGroup?.trim();
      throw new GatewayError(
        grp
          ? `No enabled upstream AWS Quick credentials available in group '${grp}'.`
          : "All upstream AWS Quick accounts are currently disabled or unconfigured.",
        503,
        grp ? "group_no_enabled_keys" : "no_enabled_keys",
      );
    }
    return this.pickFromPool(requestedModel, excludeKeys, conversationKey, accountGroup);
  }

  /**
   * Async concurrency-aware lease: prefers accounts below `maxInflightPerSlot` (4, leaving 1 WS
   * headroom below AWS Quick's 5-connection hard limit). If every usable account is currently full,
   * performs a bounded soft-wait (default 4s, bounded queue) for a slot to free up instead of firing
   * a doomed 5th/6th WebSocket that triggers LimitExceededException / ThrottlingException.
   * When `opts.accountGroup` is set, strictly confines scheduling to that group (never crosses groups
   * and never falls back to the global pool).
   */
  async leaseKeyWithWait(
    requestedModel = "auto",
    excludeKeys?: ReadonlySet<string>,
    conversationKey?: string,
    opts?: { maxWaitMs?: number; signal?: AbortSignal; accountGroup?: string | null },
  ): Promise<KeyLease> {
    this.reviveCycleResetAccounts();
    let activeGroup = opts?.accountGroup ? opts.accountGroup.trim() || undefined : undefined;
    if (this.slots.length === 0) {
      throw new GatewayError(
        activeGroup
          ? `No enabled upstream AWS Quick credentials available in group '${activeGroup}'.`
          : "All upstream AWS Quick accounts are currently disabled or unconfigured.",
        503,
        activeGroup ? "group_no_enabled_keys" : "no_enabled_keys",
      );
    }

    const maxWaitMs = Math.max(0, opts?.maxWaitMs ?? DEFAULT_CONCURRENCY_WAIT_MS);
    const deadline = Date.now() + maxWaitMs;
    const targetPool = classifyModelQuotaPool(requestedModel);
    let hasWaited = false;

    while (true) {
      if (opts?.signal?.aborted) {
        throw new GatewayError("Request aborted while waiting for an upstream slot.", 499, "client_aborted");
      }
      const now = Date.now();
      for (const s of this.slots) {
        if (s.cooldownUntil > 0 && s.cooldownUntil <= now) s.cooldownUntil = 0;
        if (s.connLimitCooldownUntil > 0 && s.connLimitCooldownUntil <= now) s.connLimitCooldownUntil = 0;
      }
      const scopedSlots = activeGroup ? this.slots.filter((s) => s.group === activeGroup) : this.slots;
      const enabledSlots = scopedSlots.filter((s) => s.enabled && !excludeKeys?.has(s.rawKey));
      if (enabledSlots.length === 0) {
        const soonestResetSec = this.computeSoonestAutoResetSec(now, scopedSlots);
        throw new GatewayError(
          activeGroup
            ? `No enabled upstream AWS Quick credentials available in group '${activeGroup}'.`
            : "No enabled upstream AWS Quick credentials available.",
          503,
          activeGroup ? "group_no_enabled_keys" : "no_enabled_keys",
          undefined,
          soonestResetSec,
        );
      }
      const usableSlots = enabledSlots.filter((s) => !this.isSlotPoolExhausted(s, targetPool));
      if (usableSlots.length === 0) {
        const soonestResetSec = this.computeSoonestAutoResetSec(now, enabledSlots);
        throw new GatewayError(
          activeGroup
            ? `All enabled AWS Quick accounts in group '${activeGroup}' have exhausted their '${targetPool}' quota.`
            : `All enabled AWS Quick accounts have exhausted their '${targetPool}' quota.`,
          429,
          "quota_exhausted",
          undefined,
          soonestResetSec ?? 300,
        );
      }

      const hasCapacity = usableSlots.some(
        (s) => s.cooldownUntil === 0 && s.activeInflight < this.maxInflightPerSlot,
      );
      if (hasCapacity) {
        return this.pickFromPool(requestedModel, excludeKeys, conversationKey, activeGroup);
      }

      // If no account has inflight capacity (or all are briefly cooling down), check wait budget.
      const remainingMs = deadline - Date.now();
      const maxQueue = Math.max(4, usableSlots.length * this.maxInflightPerSlot);
      const scopedWaitersCount = activeGroup
        ? this.slotWaiters.filter((w) => w.getRequiredGroup() === activeGroup).length
        : this.slotWaiters.filter((w) => !w.getRequiredGroup()).length;
      // Use minimum cooldown across ALL usable slots (including currently full ones) when deciding
      // whether to fast-fail 429: a full slot with a brief 2.5s connLimit can release before deadline.
      const soonestAnyCooldownMs = usableSlots.reduce((min, s) => {
        if (s.cooldownUntil > now) {
          return Math.min(min, s.cooldownUntil - now);
        }
        return min;
      }, Number.POSITIVE_INFINITY);
      const soonestCooldownMs = usableSlots.reduce((min, s) => {
        if (s.cooldownUntil > now && s.activeInflight < this.maxInflightPerSlot) {
          return Math.min(min, s.cooldownUntil - now);
        }
        return min;
      }, Number.POSITIVE_INFINITY);
      const allCoolingBeyondBudget =
        usableSlots.every((s) => s.cooldownUntil > now) && soonestAnyCooldownMs > Math.max(0, remainingMs);

      if (remainingMs <= 0 || allCoolingBeyondBudget || (!hasWaited && scopedWaitersCount >= maxQueue)) {
        const retryAfterSec =
          Number.isFinite(soonestAnyCooldownMs) && soonestAnyCooldownMs > 0
            ? Math.min(3600, Math.max(1, Math.ceil(soonestAnyCooldownMs / 1000)))
            : 5;
        throw new GatewayError(
          activeGroup
            ? `All upstream AWS Quick accounts in group '${activeGroup}' are currently rate-limited or at capacity. Please retry in a few seconds.`
            : "All upstream AWS Quick accounts are currently rate-limited or at capacity. Please retry in a few seconds.",
          429,
          "rate_limit_exceeded",
          undefined,
          retryAfterSec,
        );
      }

      // Wait until a compatible lease is released, a short cooldown expires, or the wait budget runs out.
      const stepWaitMs = Math.max(25, Math.min(remainingMs, soonestCooldownMs));

      await new Promise<void>((resolve) => {
        let settled = false;
        const entry = {
          getRequiredGroup: () => activeGroup,
          onGroupRenamed: (oldName: string, newName: string) => {
            if (activeGroup === oldName) activeGroup = newName;
          },
          wake: () => finish(),
          hasRemainingCandidate: () =>
            this.slots.some(
              (s) =>
                s.enabled &&
                (!activeGroup || s.group === activeGroup) &&
                !excludeKeys?.has(s.rawKey) &&
                !this.isSlotPoolExhausted(s, targetPool),
            ),
          canUse: (releasedSlot?: InternalKeySlot) => {
            if (!releasedSlot) return true;
            if (!releasedSlot.enabled || excludeKeys?.has(releasedSlot.rawKey)) return false;
            if (activeGroup && releasedSlot.group !== activeGroup) return false;
            return !this.isSlotPoolExhausted(releasedSlot, targetPool);
          },
        };
        const finish = () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          opts?.signal?.removeEventListener("abort", onAbort);
          const idx = this.slotWaiters.indexOf(entry);
          if (idx >= 0) this.slotWaiters.splice(idx, 1);
          resolve();
        };
        const onAbort = () => finish();
        const timer = setTimeout(finish, stepWaitMs);
        // Do NOT unref: this timer is the only thing that guarantees the bounded soft-wait
        // settles. Unref'ing it lets the event loop drain while the caller still awaits the
        // promise (surfaces as "Promise resolution is still pending but the event loop has
        // already resolved" — node 22: release workflow tests 23/24/25 fail, no image built).
        if (hasWaited) {
          this.slotWaiters.unshift(entry);
        } else {
          this.slotWaiters.push(entry);
        }
        hasWaited = true;
        opts?.signal?.addEventListener("abort", onAbort, { once: true });
      });
    }
  }

  private pickFromPool(
    requestedModel: string,
    excludeKeys?: ReadonlySet<string>,
    conversationKey?: string,
    accountGroup?: string | null,
  ): KeyLease {
    const now = Date.now();
    const targetPool = classifyModelQuotaPool(requestedModel);
    const requiredGroup = accountGroup ? accountGroup.trim() || undefined : undefined;
    const scopedSlots = requiredGroup ? this.slots.filter((s) => s.group === requiredGroup) : this.slots;

    // Clear expired cooldowns
    for (const s of scopedSlots) {
      if (s.cooldownUntil > 0 && s.cooldownUntil <= now) s.cooldownUntil = 0;
      if (s.connLimitCooldownUntil > 0 && s.connLimitCooldownUntil <= now) s.connLimitCooldownUntil = 0;
    }

    // Step 1: Check Sticky Session Affinity first!
    // Strictly enforce group membership: if the sticky slot no longer belongs to `requiredGroup`,
    // evict affinity immediately so cross-group fallback is impossible.
    if (this.sessionAffinityEnabled && conversationKey) {
      const stickyRawKey = this.affinityTable.lookup(conversationKey, this.sessionAffinityTtlMs);
      if (stickyRawKey && !excludeKeys?.has(stickyRawKey)) {
        const stickySlot = scopedSlots.find((s) => s.rawKey === stickyRawKey);
        const onlyBriefConnBackoff =
          stickySlot !== undefined &&
          stickySlot.enabled &&
          !this.isSlotPoolExhausted(stickySlot, targetPool) &&
          stickySlot.cooldownUntil > now &&
          stickySlot.connLimitCooldownUntil >= stickySlot.cooldownUntil;

        if (stickySlot && this.isSlotEligibleForPool(stickySlot, targetPool, now)) {
          if (stickySlot.activeInflight < this.maxInflightPerSlot) {
            return this.leaseSpecificKey(stickySlot.rawKey, true);
          }
          const spareCandidates = scopedSlots.filter(
            (s) =>
              s !== stickySlot &&
              !excludeKeys?.has(s.rawKey) &&
              this.isSlotEligibleForPool(s, targetPool, now) &&
              s.activeInflight < this.maxInflightPerSlot,
          );
          if (spareCandidates.length > 0) {
            const borrowed = this.pickBestCandidate(spareCandidates, targetPool, requiredGroup);
            return this.bindAndLease(borrowed, conversationKey);
          }
          return this.leaseSpecificKey(stickySlot.rawKey, true);
        } else if (onlyBriefConnBackoff && stickySlot) {
          const spareCandidates = scopedSlots.filter(
            (s) =>
              s !== stickySlot &&
              !excludeKeys?.has(s.rawKey) &&
              this.isSlotEligibleForPool(s, targetPool, now) &&
              s.activeInflight < this.maxInflightPerSlot,
          );
          if (spareCandidates.length > 0) {
            const borrowed = this.pickBestCandidate(spareCandidates, targetPool, requiredGroup);
            return this.bindAndLease(borrowed, conversationKey);
          }
          // Fall through without evicting sticky affinity
        } else {
          // Bound account is exhausted, in long rate-limit cooldown, disabled, or moved out of group -> break affinity cleanly!
          this.affinityTable.evictConversation(conversationKey);
        }
      }
    }

    const enabledSlots = scopedSlots.filter((s) => s.enabled && !excludeKeys?.has(s.rawKey));
    if (enabledSlots.length === 0) {
      throw new GatewayError(
        requiredGroup
          ? `No enabled upstream AWS Quick credentials available in group '${requiredGroup}'.`
          : "No enabled upstream AWS Quick credentials available.",
        503,
        requiredGroup ? "group_no_enabled_keys" : "no_enabled_keys",
      );
    }

    // Filter out accounts whose target pool is exhausted before checking cooldowns
    const nonExhausted = enabledSlots.filter((s) => !this.isSlotPoolExhausted(s, targetPool));
    if (nonExhausted.length === 0) {
      throw new GatewayError(
        requiredGroup
          ? `All enabled AWS Quick accounts in group '${requiredGroup}' have exhausted their '${targetPool}' quota.`
          : `All enabled AWS Quick accounts have exhausted their '${targetPool}' quota.`,
        429,
        "quota_exhausted"
      );
    }

    let candidates = nonExhausted.filter((s) => s.cooldownUntil === 0);
    if (candidates.length === 0) {
      throw new GatewayError(
        requiredGroup
          ? `All upstream AWS Quick accounts in group '${requiredGroup}' are currently cooling down. Please retry shortly.`
          : "All upstream AWS Quick accounts are currently cooling down. Please retry shortly.",
        429,
        "rate_limit_exceeded",
      );
    }

    const underCap = candidates.filter((s) => s.activeInflight < this.maxInflightPerSlot);
    if (underCap.length > 0) {
      candidates = underCap;
    }

    const picked = this.pickBestCandidate(candidates, targetPool, requiredGroup);
    return this.bindAndLease(picked, conversationKey);
  }

  private pickBestCandidate(
    candidates: InternalKeySlot[],
    targetPool: "auto" | "api",
    scopeGroup?: string,
  ): InternalKeySlot {
    const scopeKey = scopeGroup || "__global__";
    if (this.lbStrategy === "round-robin") {
      return this.nextRoundRobin(candidates, scopeKey);
    }

    let pool = candidates;
    if (this.lbStrategy === "quota-aware") {
      const withIncluded = pool.filter((s) => {
        const rem = getRemainingPercentForPool(s.quota, targetPool);
        const flagged = targetPool === "auto" ? s.autoPoolExhausted : s.apiPoolExhausted;
        return !flagged && (rem === null || rem > 0);
      });
      if (withIncluded.length > 0) pool = withIncluded;
    }

    const n = this.slots.length;
    const startIdx = (this.rrIndexByGroup.get(scopeKey) ?? 0) % Math.max(1, n);
    // Only apply standby-aware tiebreaking when total eligible candidates fit within the global
    // standby pool cap (16) so slots beyond index 16 can never starve.
    const useStandbyTiebreak =
      this.lbStrategy === "quota-aware" && Boolean(this.standbyProbe) && pool.length <= 16;

    const sorted = [...pool].sort((a, b) => {
      if (this.lbStrategy === "quota-aware") {
        const remA = getRemainingPercentForPool(a.quota, targetPool);
        const remB = getRemainingPercentForPool(b.quota, targetPool);
        // 1) Protect ONLY endangered low-quota (<15%, e.g. just-recovered 1% 5h-window) slots ahead of
        //    `activeInflight` so concurrent bursts never slam a 1% slot while safe slots have capacity.
        const endangeredA = remA !== null && remA < 15 ? 1 : 0;
        const endangeredB = remB !== null && remB < 15 ? 1 : 0;
        if (endangeredA !== endangeredB) return endangeredA - endangeredB;
        // 2) Among safe slots (>=15% or newly added unsynced `null`), spread active concurrency first
        //    so a single >=40% slot never saturates to 4 inflight and evicts parked incognito warm WS
        //    while unsynced or 38% accounts sit idle at 0.
        if (a.activeInflight !== b.activeInflight) return a.activeInflight - b.activeInflight;
        // 3) When concurrency is tied (e.g. both idle), prefer healthy >=40% top tier over 15-39%/null.
        const tierA = remA !== null && remA >= 40 ? 2 : 1;
        const tierB = remB !== null && remB >= 40 ? 2 : 1;
        if (tierA !== tierB) return tierB - tierA;
        // 4) Among equally-healthy, equally-loaded slots, prefer one with an open pre-warmed standby WS
        //    for instant 0ms cold-turn dispatch (saves ~1.9s direct / ~7.1s residential proxy dial).
        if (useStandbyTiebreak) {
          const warmA = this.standbyProbe!(a.slotId) ? 1 : 0;
          const warmB = this.standbyProbe!(b.slotId) ? 1 : 0;
          if (warmA !== warmB) return warmB - warmA;
        }
      } else if (a.activeInflight !== b.activeInflight) {
        return a.activeInflight - b.activeInflight;
      }
      const idxA = (this.slots.indexOf(a) - startIdx + n) % n;
      const idxB = (this.slots.indexOf(b) - startIdx + n) % n;
      return idxA - idxB;
    });

    const chosen = sorted[0]!;
    const chosenIdx = this.slots.indexOf(chosen);
    this.rrIndexByGroup.set(
      scopeKey,
      chosenIdx >= 0 ? (chosenIdx + 1) % Math.max(1, n) : (startIdx + 1) % Math.max(1, n),
    );
    return chosen;
  }

  private bindAndLease(slot: InternalKeySlot, conversationKey?: string): KeyLease {
    if (this.sessionAffinityEnabled && conversationKey) {
      this.affinityTable.bind({
        conversationKey,
        rawKey: slot.rawKey,
        slotId: slot.slotId,
        maskedKey: slot.maskedKey,
        ttlMs: this.sessionAffinityTtlMs
      });
    }
    return this.leaseSpecificKey(slot.rawKey, false);
  }

  private nextRoundRobin(candidates: InternalKeySlot[], scopeKey = "__global__"): InternalKeySlot {
    const n = this.slots.length;
    const curRr = (this.rrIndexByGroup.get(scopeKey) ?? 0) % Math.max(1, n);
    for (let offset = 0; offset < n; offset += 1) {
      const slot = this.slots[(curRr + offset) % n]!;
      if (candidates.includes(slot)) {
        this.rrIndexByGroup.set(scopeKey, (curRr + offset + 1) % n);
        return slot;
      }
    }
    return candidates[0]!;
  }

  /**
   * Brief non-escalating backoff for AWS Quick's per-account 5-WS concurrency ceiling
   * (`LimitExceededException: Too many active connections. Maximum allowed: 5`).
   * Does NOT escalate exponential cooldown (60s-300s) and does NOT evict sticky affinity.
   */
  reportConnLimit(rawKey: string, backoffMs = DEFAULT_CONN_LIMIT_COOLDOWN_MS): void {
    const slot = this.findSlotByRawKeyOrClientId(rawKey);
    if (!slot) return;
    slot.rateLimits += 1;
    const until = Date.now() + Math.max(500, backoffMs);
    if (until > slot.connLimitCooldownUntil) slot.connLimitCooldownUntil = until;
    if (until > slot.cooldownUntil) slot.cooldownUntil = until;
  }

  /**
   * Brief non-escalating jittered backoff for transient upstream 502/503 or residential-proxy
   * TCP/TLS hiccups. Does NOT escalate to 30s-300s rate-limit penalty and does NOT wipe all
   * sticky sessions on the account (elastic sticky borrowing handles failover cleanly).
   */
  reportTransientError(rawKey: string, baseBackoffMs = DEFAULT_CONN_LIMIT_COOLDOWN_MS): void {
    const slot = this.findSlotByRawKeyOrClientId(rawKey);
    if (!slot) return;
    const jitterMs = Math.floor(Math.random() * 2_000);
    const until = Date.now() + Math.max(500, baseBackoffMs) + jitterMs;
    if (until > slot.connLimitCooldownUntil) slot.connLimitCooldownUntil = until;
    if (until > slot.cooldownUntil) slot.cooldownUntil = until;
  }

  private computeSoonestAutoResetSec(now: number, subset?: InternalKeySlot[]): number | undefined {
    const list = subset ?? this.slots;
    let minMs = Number.POSITIVE_INFINITY;
    for (const s of list) {
      if (s.autoResetAtMs && s.autoResetAtMs > now) {
        minMs = Math.min(minMs, s.autoResetAtMs - now);
      }
    }
    if (!Number.isFinite(minMs)) return undefined;
    return Math.min(3600, Math.max(5, Math.ceil(minMs / 1000)));
  }

  private readonly lastRateLimitEscalatedBySlot = new Map<string, number>();
  private readonly lastAuthFailureBySlot = new Map<string, number>();

  /**
   * Exponential backoff cooldown with ±15% jitter for transient 429 burst errors
   * (30s -> 60s -> 120s -> max 300s). Honors upstream `Retry-After` when supplied.
   * Deduplicates simultaneous burst 429s on the same slot within a 3s window so 4
   * concurrent requests hitting 1 burst do not escalate `consecutiveRateLimits` 4x.
   */
  reportRateLimit(rawKey: string, retryAfterMs?: number): void {
    const slot = this.findSlotByRawKeyOrClientId(rawKey);
    if (!slot) return;
    const now = Date.now();
    slot.rateLimits += 1;
    const lastEsc = this.lastRateLimitEscalatedBySlot.get(slot.slotId) || 0;
    if (now - lastEsc >= 3_000 || slot.consecutiveRateLimits === 0) {
      slot.consecutiveRateLimits += 1;
      this.lastRateLimitEscalatedBySlot.set(slot.slotId, now);
    }
    const ceilingMs = this.rateLimitCooldownMaxMs;
    const multiplier = Math.min(10, 2 ** (slot.consecutiveRateLimits - 1));
    const baseBackoff = Math.min(ceilingMs, this.baseCooldownMs * multiplier);
    const jittered = Math.round(baseBackoff * (0.85 + Math.random() * 0.3));
    const effectiveBackoff =
      typeof retryAfterMs === "number" && Number.isFinite(retryAfterMs) && retryAfterMs > 0
        ? Math.min(ceilingMs, Math.max(1_000, Math.round(retryAfterMs)))
        : Math.min(ceilingMs, Math.max(1_000, jittered));
    const until = now + effectiveBackoff;
    if (until > slot.cooldownUntil) slot.cooldownUntil = until;
    this.affinityTable.evictAllForKey(slot.rawKey);
  }

  /**
   * Circuit breaker when an account runs out of money/quota mid-flight!
   * Evicts sticky sessions from Account A so they seamlessly rebind to Account B,
   * marks the affected pool exhausted, and auto-disables Account A if configured!
   */
  reportQuotaExhausted(rawKey: string, _requestedModel: string, reasonDetail?: string): void {
    const slot = this.findSlotByRawKeyOrClientId(rawKey);
    if (!slot) return;
    slot.quotaExhaustedHits += 1;
    this.affinityTable.evictAllForKey(slot.rawKey);

    // On AWS Quick, hitting the 5h burst window or monthly 10h pool blocks ALL models on the account.
    // Mark both pools exhausted and set a provisional 5h recovery window unless monthly is already known 0%,
    // then trigger a single debounced background quota fetch to replace it with AWS's exact resume_in_minutes.
    const monthlyAlreadyZero = slot.quota?.premiumApiPool.remainingPercent === 0;
    const now = Date.now();
    slot.lastRuntimeQuotaTripAt = now;
    slot.autoPoolExhausted = true;
    slot.apiPoolExhausted = true;
    if (!monthlyAlreadyZero) {
      const provisional5h = now + 5 * 60 * 60 * 1000;
      if (!slot.autoResetAtMs || slot.autoResetAtMs > provisional5h || slot.autoResetAtMs <= now) {
        slot.autoResetAtMs = provisional5h;
      }
    }

    if (this.autoDisableExhaustedKeys) {
      slot.enabled = false;
      slot.autoDisabledKind = "quota";
      slot.autoDisabledReason = reasonDetail
        ? `Auto-disabled (quota exhausted): ${redactSecrets(reasonDetail).slice(0, 60)}`
        : "Auto-disabled: quota exhausted";
      this.persist({ mirrorToEnv: false });
      this.emitSlotInvalidated(slot.slotId);
    }
    this.wakeWaitersIfPoolDepleted();

    if (this.onQuotaExhaustedCallback) {
      const lastProbe = this.quotaProbeCooldownBySlot.get(slot.slotId) || 0;
      if (now - lastProbe > 60_000) {
        this.quotaProbeCooldownBySlot.set(slot.slotId, now);
        try {
          this.onQuotaExhaustedCallback(slot.slotId);
        } catch {
          // non-fatal
        }
      }
    }
  }

  reportAuthFailure(
    rawKey: string,
    reasonDetail?: string,
    opts?: { softCooldownFirst?: boolean; permanent?: boolean; fromQuotaSync?: boolean; bypassBurstDedup?: boolean },
  ): void {
    const slot = this.findSlotByRawKeyOrClientId(rawKey);
    if (!slot) return;

    const now = Date.now();
    const isAccountSuspended = isAccountSuspendedError(reasonDetail);
    const isTokenRevoked = !isAccountSuspended && isPermanentOAuthRevocationError(reasonDetail);
    const isPermanentRevocation =
      opts?.permanent === true || isAccountSuspended || isTokenRevoked;
    const is403Forbidden = isAccountSuspended || /\b403\b|forbidden|access_denied/i.test(reasonDetail || "");

    // Never mutate `autoDisabledKind` on an operator manually-disabled slot (`!slot.enabled && !slot.autoDisabledKind`),
    // otherwise a subsequent healthy quota sync could auto-enable a slot the admin intentionally turned off.
    if (!slot.enabled && !slot.autoDisabledKind) {
      slot.authErrors += 1;
      if (isAccountSuspended) {
        slot.authFailureCategory = "account_suspended";
        slot.authPermanentlyRevoked = true;
      } else if (isTokenRevoked) {
        slot.authFailureCategory = "token_revoked";
        slot.authPermanentlyRevoked = true;
      } else if (isPermanentRevocation) {
        slot.authPermanentlyRevoked = true;
      }
      this.affinityTable.evictAllForKey(slot.rawKey);
      evictQuotaCachesForKey(slot.rawKey, { preserveRecentErrorMs: FORCE_REFRESH_MIN_INTERVAL_MS });
      return;
    }

    // Deduplicate concurrent in-flight 401 bursts on the same slot (<5s window while already in 60s soft cooldown)
    // so parallel requests hitting a single transient QBS edge blip do not immediately jump to permanent disable.
    if (
      opts?.softCooldownFirst === true &&
      opts?.bypassBurstDedup !== true &&
      slot.authType === "oauth" &&
      !isPermanentRevocation &&
      !is403Forbidden &&
      slot.enabled &&
      slot.consecutiveAuthErrors === 1 &&
      slot.cooldownUntil > now
    ) {
      const lastSoftAt = this.lastAuthFailureBySlot.get(slot.slotId) || 0;
      if (now - lastSoftAt < 5_000) {
        return;
      }
    }

    slot.authErrors += 1;
    this.affinityTable.evictAllForKey(slot.rawKey);

    // Tiered auth circuit-breaker: for OAuth accounts where OIDC refresh still works (not a
    // permanent `invalid_grant` revocation and not an explicit 403 account ban), absorb a single
    // transient QBS edge 401 via a 60s soft cooldown + warm WS eviction before escalating to
    // permanent auto-disable on the 2nd consecutive auth error.
    if (
      opts?.softCooldownFirst === true &&
      slot.authType === "oauth" &&
      !isPermanentRevocation &&
      !is403Forbidden &&
      slot.consecutiveAuthErrors === 0
    ) {
      slot.consecutiveAuthErrors = 1;
      slot.cooldownUntil = Math.max(slot.cooldownUntil, now + 60_000);
      this.lastAuthFailureBySlot.set(slot.slotId, now);
      this.emitSlotInvalidated(slot.slotId);
      console.warn(
        JSON.stringify({
          event: "oauth_auth_soft_cooldown",
          slotId: slot.slotId,
          cooldownSec: 60,
        }),
      );
      return;
    }

    slot.consecutiveAuthErrors += 1;
    if (isAccountSuspended) {
      slot.authFailureCategory = "account_suspended";
      slot.authPermanentlyRevoked = true;
    } else if (isTokenRevoked) {
      slot.authFailureCategory = "token_revoked";
      slot.authPermanentlyRevoked = true;
    } else if (isPermanentRevocation) {
      slot.authPermanentlyRevoked = true;
    }
    // Clear any stale pre-failure `ok` quota cache so an immediate admin rescue click probes
    // upstream once, while preserving a fresh `error` cooldown cache to prevent spam loops.
    evictQuotaCachesForKey(slot.rawKey, { preserveRecentErrorMs: FORCE_REFRESH_MIN_INTERVAL_MS });

    if (this.autoDisableExhaustedKeys) {
      slot.enabled = false;
      slot.autoDisabledKind = "auth";
      slot.autoDisabledReason = isAccountSuspended
        ? `Auto-disabled (account suspended / on hold): ${redactSecrets(reasonDetail || "403 sso-oauth:CreateToken").slice(0, 80)}`
        : reasonDetail
          ? `Auto-disabled (auth failed): ${redactSecrets(reasonDetail).slice(0, 80)}`
          : "Auto-disabled: authentication failed (401 Unauthorized)";
      this.persist({ mirrorToEnv: false });
      this.emitSlotInvalidated(slot.slotId);
    } else {
      slot.cooldownUntil = Date.now() + this.baseCooldownMs * 10;
    }
    this.wakeWaitersIfPoolDepleted();
  }

  /**
   * Update live quota telemetry from `/auth/usage-summary` and proactively trip/reset exhaustion flags!
   */
  updateSlotQuotaCache(
    rawKey: string,
    identity?: KeyIdentitySummary,
    quota?: QuickPlanQuotaView,
    bot?: BotQuotaView,
    extra?: {
      cloudSessionCount?: number | null;
      tokenRemainingSec?: number | null;
      capabilities?: QuickAccountCapabilities;
      syncError?: string | null;
    },
  ): void {
    const slot = this.findSlotByRawKeyOrClientId(rawKey);
    if (!slot) return;
    if (extra?.syncError !== undefined) {
      slot.lastSyncError = extra.syncError ? extra.syncError.slice(0, 220) : undefined;
      if (extra.syncError) {
        if (isAccountSuspendedError(extra.syncError)) {
          slot.authFailureCategory = "account_suspended";
        } else if (isPermanentOAuthRevocationError(extra.syncError)) {
          slot.authFailureCategory = "token_revoked";
        }
      } else {
        slot.authFailureCategory = undefined;
      }
    }
    if (identity) {
      slot.identity = identity;
      if (identity.region) slot.region = identity.region;
      const email = identity.userEmail && identity.userEmail.includes("@") ? identity.userEmail : undefined;
      const dname = identity.displayName || undefined;
      const prev = this.savedIdentities[slot.slotId];
      if ((email || dname) && (prev?.userEmail !== email || prev?.displayName !== dname)) {
        this.savedIdentities[slot.slotId] = {
          ...(email ? { userEmail: email } : prev?.userEmail ? { userEmail: prev.userEmail } : {}),
          ...(dname ? { displayName: dname } : prev?.displayName ? { displayName: prev.displayName } : {}),
        };
        this.persistSavedIdentities();
      }
      const validEmail =
        email && !email.includes("***") && /^[^\s@]+@[^\s@]+$/.test(email.trim())
          ? email.trim()
          : undefined;
      if (validEmail && slot.label && /^[^\s@]+\*\*\*[^\s@]*@[^\s@]+$/.test(slot.label.trim())) {
        slot.label = validEmail;
        this.persist({ mirrorToEnv: false });
      }
    }
    if (extra?.cloudSessionCount !== undefined) slot.cloudSessionCount = extra.cloudSessionCount;
    if (extra?.tokenRemainingSec !== undefined) slot.tokenRemainingSec = extra.tokenRemainingSec;
    if (extra?.capabilities !== undefined) slot.capabilities = extra.capabilities;
    if (bot) slot.bot = bot;
    if (!quota) return;

    slot.quota = quota;
    slot.quotaUpdatedAt = new Date().toISOString();

    const now = Date.now();
    const prevResetMs = slot.autoResetAtMs;
    const autoRem = quota.sessionPool.remainingPercent;
    const apiRem = quota.premiumApiPool.remainingPercent;
    const inRuntimeTripGrace = Boolean(
      slot.lastRuntimeQuotaTripAt && now - slot.lastRuntimeQuotaTripAt < 5 * 60_000,
    );

    const rawAutoExhausted = autoRem !== null && autoRem <= 0;
    const rawApiExhausted = apiRem !== null && apiRem <= 0;
    // Guard against upstream `/auth/usage-summary` eventual-consistency lag right after a runtime
    // WS usage-limit trip: within 5 minutes of a live trip, never clear exhaustion or re-enable
    // from a stale >0% summary (still allow refining `autoResetAtMs` from `resume_in_minutes`).
    if (inRuntimeTripGrace && !rawAutoExhausted && !rawApiExhausted) {
      const rawSessionResumeMs = quota.sessionPool.resumeAt
        ? Date.parse(quota.sessionPool.resumeAt)
        : typeof quota.sessionPool.resumeInMinutes === "number" && quota.sessionPool.resumeInMinutes > 0
          ? now + Math.ceil(quota.sessionPool.resumeInMinutes) * 60_000
          : Number.NaN;
      if (Number.isFinite(rawSessionResumeMs) && rawSessionResumeMs > now) {
        slot.autoResetAtMs = rawSessionResumeMs;
        if (slot.autoResetAtMs !== prevResetMs) this.persist({ mirrorToEnv: false });
      }
      return;
    }

    slot.autoPoolExhausted = rawAutoExhausted;
    slot.apiPoolExhausted = rawApiExhausted;
    const exhausted = slot.autoPoolExhausted || slot.apiPoolExhausted;

    const billingEndMs = quota.billingCycleEnd ? Date.parse(quota.billingCycleEnd) : Number.NaN;
    const rawSessionResumeMs = quota.sessionPool.resumeAt
      ? Date.parse(quota.sessionPool.resumeAt)
      : typeof quota.sessionPool.resumeInMinutes === "number" && quota.sessionPool.resumeInMinutes > 0
        ? now + Math.ceil(quota.sessionPool.resumeInMinutes) * 60_000
        : Number.NaN;

    // If ONLY the 5h session burst pool is exhausted (monthly 10h pool still has quota),
    // schedule auto-recovery using AWS Quick's exact `resume_in_minutes` (or a 5h fallback) instead of next month!
    if (slot.autoPoolExhausted && !slot.apiPoolExhausted) {
      slot.autoResetAtMs =
        Number.isFinite(rawSessionResumeMs) && rawSessionResumeMs > now
          ? rawSessionResumeMs
          : now + 5 * 60 * 60 * 1000;
    } else if (Number.isFinite(billingEndMs)) {
      slot.autoResetAtMs = billingEndMs;
    }

    // Proactive auto-disable if either Session burst pool or Monthly 10h pool hits 0% (unless on-demand spend is enabled).
    if (this.autoDisableExhaustedKeys && slot.enabled && exhausted && !quota.onDemandSpend.enabled) {
      slot.enabled = false;
      slot.autoDisabledKind = "quota";
      slot.autoDisabledReason = slot.apiPoolExhausted
        ? "Auto-disabled: Monthly 10h pool reached 0%"
        : "Auto-disabled: Session burst pool reached 0%";
      this.affinityTable.evictAllForKey(slot.rawKey);
      this.emitSlotInvalidated(slot.slotId);
      this.persist({ mirrorToEnv: false });
      this.wakeWaitersIfPoolDepleted();
      return;
    }

    // Healthy quota sync proves credentials are valid right now; clear transient auth streak.
    if (!extra?.syncError) {
      slot.consecutiveAuthErrors = 0;
      slot.authPermanentlyRevoked = false;
      slot.authFailureCategory = undefined;
      this.lastAuthFailureBySlot.delete(slot.slotId);
    }

    // Recovery: a gateway-disabled key (`quota` or `auth`, NEVER a manually disabled key whose
    // `autoDisabledKind` is undefined) that fresh telemetry proves healthy & non-exhausted is re-enabled.
    if (!slot.enabled && (slot.autoDisabledKind === "quota" || slot.autoDisabledKind === "auth")) {
      if (!exhausted) {
        const wasAuthDisabled = slot.autoDisabledKind === "auth";
        slot.enabled = true;
        slot.autoDisabledReason = undefined;
        slot.autoDisabledKind = undefined;
        slot.autoResetAtMs = undefined;
        slot.cooldownUntil = 0;
        slot.connLimitCooldownUntil = 0;
        slot.consecutiveRateLimits = 0;
        slot.consecutiveAuthErrors = 0;
        slot.authPermanentlyRevoked = false;
        this.lastAuthFailureBySlot.delete(slot.slotId);
        if (wasAuthDisabled) slot.authErrors = 0;
        this.persist({ mirrorToEnv: false });
        this.notifySlotAvailable(slot, this.maxInflightPerSlot);
        return;
      }
      if (slot.autoResetAtMs !== prevResetMs) this.persist({ mirrorToEnv: false });
    }
  }

  /**
   * Gateway-tripped keys eligible for recovery probing (never manually disabled keys).
   * When `includeRescuableAuth` is true (explicit admin Refresh Quota), also includes non-revoked
   * OAuth `auth`-tripped slots so mis-disabled accounts can self-heal without spamming permanently
   * revoked (`invalid_grant`) accounts.
   */
  recoveryProbeKeys(opts?: { includeRescuableAuth?: boolean }): string[] {
    return this.slots
      .filter(
        (s) =>
          !s.enabled &&
          (s.autoDisabledKind === "quota" ||
            (opts?.includeRescuableAuth === true &&
              s.autoDisabledKind === "auth" &&
              s.authType === "oauth" &&
              !s.authPermanentlyRevoked)),
      )
      .map((s) => s.rawKey);
  }

  /** Clear an automatic trip so the key is used again; the next request or sync re-trips it if still bad. */
  recheckSlot(rawSlotId: string): void {
    const resolvedId = this.resolveSlotId(rawSlotId);
    const slot = this.slots.find((s) => s.slotId === resolvedId);
    if (!slot) throw new GatewayError(`Key slot '${rawSlotId}' not found.`, 404, "not_found");
    if (!slot.enabled && slot.autoDisabledKind) {
      const wasAuthDisabled = slot.autoDisabledKind === "auth";
      slot.enabled = true;
      slot.autoDisabledReason = undefined;
      slot.autoDisabledKind = undefined;
      slot.autoResetAtMs = undefined;
      slot.lastRuntimeQuotaTripAt = undefined;
      slot.apiPoolExhausted = false;
      slot.autoPoolExhausted = false;
      slot.cooldownUntil = 0;
      slot.connLimitCooldownUntil = 0;
      slot.consecutiveRateLimits = 0;
      slot.consecutiveAuthErrors = 0;
      slot.authPermanentlyRevoked = false;
      slot.authFailureCategory = undefined;
      this.lastAuthFailureBySlot.delete(slot.slotId);
      if (wasAuthDisabled) slot.authErrors = 0;
      this.persist();
      this.notifySlotAvailable(slot, this.maxInflightPerSlot);
    }
  }

  private extractOAuthAccountIdentity(slot: InternalKeySlot): {
    clientId?: string;
    accountId?: string;
    email?: string;
  } {
    if (slot.authType !== "oauth") return {};
    const parsed = parseOAuthCredential(slot.rawKey);
    return {
      clientId: parsed?.clientId || undefined,
      accountId: normalizeAccountIdForMatch(parsed?.accountId),
      email:
        normalizeRealEmailForMatch(slot.identity?.userEmail) ||
        normalizeRealEmailForMatch(parsed?.email) ||
        normalizeRealEmailForMatch(slot.label),
    };
  }

  private findMatchingOAuthSlot(
    clientId?: string,
    accountId?: string,
    email?: string,
  ): InternalKeySlot | undefined {
    // 1. Exact OIDC clientId match (same client registration token renewal)
    if (clientId) {
      const byClient = this.slots.find(
        (s) => s.authType === "oauth" && parseOAuthCredential(s.rawKey)?.clientId === clientId,
      );
      if (byClient) return byClient;
    }
    // 2. Exact AWS accountId match (re-authorized OAuth with new clientId for same AWS account)
    const normAccountId = normalizeAccountIdForMatch(accountId);
    if (normAccountId) {
      const byAccount = this.slots.find(
        (s) => s.authType === "oauth" && this.extractOAuthAccountIdentity(s).accountId === normAccountId,
      );
      if (byAccount) return byAccount;
    }
    // 3. Exact real email match (case-insensitive; ignores masked/region placeholders)
    const normEmail = normalizeRealEmailForMatch(email);
    if (normEmail) {
      const candidates = this.slots.filter(
        (s) => s.authType === "oauth" && this.extractOAuthAccountIdentity(s).email === normEmail,
      );
      if (candidates.length === 1) return candidates[0];
      if (candidates.length > 1) {
        return (
          candidates.find((s) => !s.enabled || Boolean(s.autoDisabledKind)) ||
          candidates.sort((a, b) => b.addedAt - a.addedAt)[0]
        );
      }
    }
    return undefined;
  }

  addKey(
    rawKey: string,
    enabled = true,
    label?: string,
    proxyUrl?: string,
    chatAgentId?: string,
    group?: string | null,
    emailHint?: string,
  ): KeySlotStatus {
    return this.addOrUpdateKey(rawKey, enabled, label, proxyUrl, chatAgentId, group, emailHint).slot;
  }

  addOrUpdateKey(
    rawKey: string,
    enabled = true,
    label?: string,
    proxyUrl?: string,
    chatAgentId?: string,
    group?: string | null,
    emailHint?: string,
  ): { slot: KeySlotStatus; replaced: boolean; previousSlotId?: string } {
    let validProxy: string | undefined;
    try {
      validProxy = validateProxyUrl(proxyUrl);
    } catch (err) {
      throw new GatewayError(err instanceof Error ? err.message : "Invalid proxy URL.", 400, "invalid_proxy_url");
    }
    const validChatAgentId = validateChatAgentId(chatAgentId);
    const validGroup = normalizeAccountGroup(group);
    let normalized = rawKey.trim();
    const webCred = parseWebCurlOrCredential(normalized);
    if (!webCred && (!normalized || normalized.length < 4 || /[,\r\n]/.test(normalized))) {
      throw new GatewayError(
        "Invalid AWS Quick credential (commas/newlines are not allowed; use `local-outpost`, `id_token`, or pasted `Copy as cURL` from quick.aws.com).",
        400,
        "invalid_api_key",
      );
    }
    if (validGroup) this.accountGroups.add(validGroup);
    if (webCred) {
      normalized = serializeWebCredential(webCred);
      // Manual renewal: if a web credential for the same AWS account already exists, refresh it in place
      // and migrate its slotId + metadata atomically so restarts never orphan labels/proxies/agents.
      const prefix = `web:${webCred.accountId}|`;
      const existing = this.slots.find((s) => s.rawKey.startsWith(prefix));
      if (existing) {
        const previousSlotId = existing.slotId;
        const prevProxy = existing.proxyUrl || "";
        const prevAgent = existing.chatAgentId || "";
        const prevGroup = existing.group || "";
        this.rekeySlotCredential(existing, normalized);
        existing.enabled = enabled;
        existing.autoDisabledKind = undefined;
        existing.autoDisabledReason = undefined;
        existing.lastSyncError = undefined;
        existing.cooldownUntil = 0;
        existing.connLimitCooldownUntil = 0;
        if (label?.trim()) existing.label = label.trim();
        if (proxyUrl !== undefined) existing.proxyUrl = validProxy;
        if (chatAgentId !== undefined) existing.chatAgentId = validChatAgentId;
        if (group !== undefined) existing.group = validGroup;
        const groupChanged = (existing.group || "") !== prevGroup;
        if (
          !enabled ||
          (existing.proxyUrl || "") !== prevProxy ||
          (existing.chatAgentId || "") !== prevAgent ||
          groupChanged
        ) {
          if (groupChanged || !enabled) this.affinityTable.evictAllForKey(existing.rawKey);
          this.emitSlotInvalidated(existing.slotId);
        }
        this.persist();
        if (enabled) this.notifySlotAvailable(existing, this.maxInflightPerSlot);
        if (groupChanged || !enabled) this.wakeWaitersIfPoolDepleted();
        return { slot: this.toSlotStatus(existing, this.affinityTable.countBySlot()), replaced: true, previousSlotId };
      }
    } else if (normalized.startsWith("oauth:")) {
      const oauthCred = parseOAuthCredential(normalized);
      if (oauthCred) {
        evictOAuthTokenCache(oauthCred.clientId);
        syncOAuthTokenCacheFromCredential(oauthCred);
        const matchEmail =
          normalizeRealEmailForMatch(oauthCred.email) ||
          normalizeRealEmailForMatch(emailHint) ||
          normalizeRealEmailForMatch(label);
        // Account-level renewal: match by clientId -> accountId -> real email so re-authorized OAuth
        // overwrites the existing account slot in place while preserving group/proxy/agent metadata.
        const existing = this.findMatchingOAuthSlot(oauthCred.clientId, oauthCred.accountId, matchEmail);
        if (existing) {
          const previousSlotId = existing.slotId;
          const prevClientId = parseOAuthCredential(existing.rawKey)?.clientId;
          if (prevClientId && prevClientId !== oauthCred.clientId) {
            evictOAuthTokenCache(prevClientId);
          }
          const prevProxy = existing.proxyUrl || "";
          const prevAgent = existing.chatAgentId || "";
          const prevGroup = existing.group || "";
          this.rekeySlotCredential(existing, normalized);
          existing.enabled = enabled;
          existing.autoDisabledKind = undefined;
          existing.autoDisabledReason = undefined;
          existing.lastSyncError = undefined;
          existing.apiPoolExhausted = false;
          existing.autoPoolExhausted = false;
          existing.cooldownUntil = 0;
          existing.connLimitCooldownUntil = 0;
          existing.consecutiveAuthErrors = 0;
          existing.authPermanentlyRevoked = false;
          existing.authFailureCategory = undefined;
          this.lastAuthFailureBySlot.delete(existing.slotId);
          if (label?.trim()) existing.label = label.trim();
          if (proxyUrl !== undefined) existing.proxyUrl = validProxy;
          if (chatAgentId !== undefined) existing.chatAgentId = validChatAgentId;
          if (group !== undefined) existing.group = validGroup;
          if (matchEmail || oauthCred.name) {
            existing.identity = {
              apiKeyName: existing.identity?.apiKeyName || "oauth-pkce (90d)",
              ...(matchEmail
                ? { userEmail: matchEmail }
                : existing.identity?.userEmail
                  ? { userEmail: existing.identity.userEmail }
                  : {}),
              ...(oauthCred.name
                ? { displayName: oauthCred.name }
                : existing.identity?.displayName
                  ? { displayName: existing.identity.displayName }
                  : {}),
              createdAt: existing.identity?.createdAt || new Date().toISOString(),
            };
          }
          const groupChanged = (existing.group || "") !== prevGroup;
          if (
            !enabled ||
            (existing.proxyUrl || "") !== prevProxy ||
            (existing.chatAgentId || "") !== prevAgent ||
            groupChanged
          ) {
            if (groupChanged || !enabled) this.affinityTable.evictAllForKey(existing.rawKey);
            this.emitSlotInvalidated(existing.slotId);
          }
          this.persist();
          if (enabled) this.notifySlotAvailable(existing, this.maxInflightPerSlot);
          if (groupChanged || !enabled) this.wakeWaitersIfPoolDepleted();
          return { slot: this.toSlotStatus(existing, this.affinityTable.countBySlot()), replaced: true, previousSlotId };
        }
      }
    }
    const existingDirect = this.slots.find((s) => s.rawKey === normalized);
    const previousDirectId = existingDirect?.slotId;
    const prevProxy = existingDirect?.proxyUrl || "";
    const prevAgent = existingDirect?.chatAgentId || "";
    const prevGroup = existingDirect?.group || "";
    const autoWebLabel = webCred
      ? (webCred.email?.trim() || `AWS #${webCred.accountId.slice(-4)}`)
      : undefined;
    const slot = this.upsertInternal(normalized, enabled, label || autoWebLabel);
    const hintedEmail = normalizeRealEmailForMatch(emailHint);
    if (slot.authType === "oauth" && hintedEmail && !normalizeRealEmailForMatch(slot.identity?.userEmail)) {
      slot.identity = {
        apiKeyName: slot.identity?.apiKeyName || "oauth-pkce (90d)",
        userEmail: hintedEmail,
        ...(slot.identity?.displayName ? { displayName: slot.identity.displayName } : {}),
        createdAt: slot.identity?.createdAt || new Date().toISOString(),
      };
    }
    if (proxyUrl !== undefined) slot.proxyUrl = validProxy;
    if (chatAgentId !== undefined) slot.chatAgentId = validChatAgentId;
    if (group !== undefined) slot.group = validGroup;
    const directGroupChanged = Boolean(existingDirect) && (slot.group || "") !== prevGroup;
    if (
      existingDirect &&
      (!enabled ||
        (slot.proxyUrl || "") !== prevProxy ||
        (slot.chatAgentId || "") !== prevAgent ||
        directGroupChanged)
    ) {
      if (directGroupChanged || !enabled) this.affinityTable.evictAllForKey(slot.rawKey);
      this.emitSlotInvalidated(slot.slotId);
    }
    this.persist();
    if (enabled) this.notifySlotAvailable(slot, this.maxInflightPerSlot);
    if (existingDirect && (directGroupChanged || !enabled)) this.wakeWaitersIfPoolDepleted();
    return {
      slot: this.toSlotStatus(slot, this.affinityTable.countBySlot()),
      replaced: Boolean(existingDirect),
      ...(previousDirectId ? { previousSlotId: previousDirectId } : {}),
    };
  }

  /**
   * Post-sync deduplication for bare OAuth imports whose JSON omitted email/label and only discovered
   * real account identity after `syncKeyQuotas`. Safely merges older idle duplicate OAuth slots for
   * the same accountId / verified email into the newly imported healthy slot, inheriting group/proxy/agent.
   */
  dedupeImportedOAuthSlots(candidateSlotIds: string[]): { mergedCount: number; survivingSlotIds: string[] } {
    const resolvedCandidates = new Set(candidateSlotIds.map((id) => this.resolveSlotId(id)));
    let mergedCount = 0;
    let mutated = false;

    for (const candId of [...resolvedCandidates]) {
      const newSlot = this.slots.find((s) => s.slotId === this.resolveSlotId(candId));
      if (!newSlot || newSlot.authType !== "oauth" || !newSlot.enabled || newSlot.lastSyncError) continue;
      const newId = this.extractOAuthAccountIdentity(newSlot);
      if (!newId.email && !newId.accountId) continue;

      const duplicates = this.slots.filter((s) => {
        if (s.slotId === newSlot.slotId || s.authType !== "oauth") return false;
        if (s.activeInflight > 0) return false;
        const otherId = this.extractOAuthAccountIdentity(s);
        if (newId.accountId && otherId.accountId && newId.accountId === otherId.accountId) return true;
        if (newId.email && otherId.email && newId.email === otherId.email) return true;
        return false;
      });

      for (const oldSlot of duplicates) {
        if (!newSlot.group && oldSlot.group) newSlot.group = oldSlot.group;
        if (!newSlot.proxyUrl && oldSlot.proxyUrl) newSlot.proxyUrl = oldSlot.proxyUrl;
        if (!newSlot.chatAgentId && oldSlot.chatAgentId) newSlot.chatAgentId = oldSlot.chatAgentId;
        if (!newSlot.label && oldSlot.label) newSlot.label = oldSlot.label;

        const idx = this.slots.findIndex((s) => s.slotId === oldSlot.slotId);
        if (idx >= 0) {
          this.slots.splice(idx, 1);
          oldSlot.enabled = false;
          this.seenEnvKeyHashes.add(hashEnvKeyForSeedTracking(oldSlot.rawKey));
          const oldCid = parseOAuthCredential(oldSlot.rawKey)?.clientId;
          if (oldCid && oldCid !== newId.clientId) evictOAuthTokenCache(oldCid);
          this.affinityTable.rekeyEntries(oldSlot.rawKey, newSlot.rawKey, newSlot.slotId, newSlot.maskedKey);
          this.quotaProbeCooldownBySlot.delete(oldSlot.slotId);
          this.lastAuthFailureBySlot.delete(oldSlot.slotId);
          this.lastRateLimitEscalatedBySlot.delete(oldSlot.slotId);
          delete this.savedIdentities[oldSlot.slotId];
          evictQuotaCachesForKey(oldSlot.rawKey);
          for (const [k, v] of this.slotIdAliases.entries()) {
            if (v === oldSlot.slotId) {
              if (k === newSlot.slotId) this.slotIdAliases.delete(k);
              else this.slotIdAliases.set(k, newSlot.slotId);
            }
          }
          this.slotIdAliases.set(oldSlot.slotId, newSlot.slotId);
          this.emitSlotInvalidated(oldSlot.slotId);
          resolvedCandidates.delete(oldSlot.slotId);
          mergedCount += 1;
          mutated = true;
        }
      }
    }

    if (mutated) {
      this.persistSavedIdentities();
      this.persist();
      this.wakeWaitersIfPoolDepleted();
    }
    const survivingSlotIds = [...resolvedCandidates]
      .map((id) => this.resolveSlotId(id))
      .filter((id) => this.slots.some((s) => s.slotId === id));
    return { mergedCount, survivingSlotIds };
  }

  updateSlotMeta(
    rawSlotId: string,
    patch: { enabled?: boolean; label?: string; group?: string | null; proxyUrl?: string; chatAgentId?: string; clearCooldown?: boolean }
  ): KeySlotStatus {
    const resolvedId = this.resolveSlotId(rawSlotId);
    const slot = this.slots.find((s) => s.slotId === resolvedId);
    if (!slot) throw new GatewayError(`Key slot '${rawSlotId}' not found.`, 404, "not_found");

    // Validate all mutable fields upfront before mutating slot or pool state.
    const nextGroup = patch.group !== undefined ? normalizeAccountGroup(patch.group) : slot.group;
    let nextProxy = slot.proxyUrl;
    if (patch.proxyUrl !== undefined) {
      try {
        nextProxy = validateProxyUrl(patch.proxyUrl);
      } catch (err) {
        throw new GatewayError(err instanceof Error ? err.message : "Invalid proxy URL.", 400, "invalid_proxy_url");
      }
    }
    const nextChatAgentId =
      patch.chatAgentId !== undefined ? validateChatAgentId(patch.chatAgentId) : slot.chatAgentId;

    if (patch.clearCooldown) {
      slot.cooldownUntil = 0;
      slot.connLimitCooldownUntil = 0;
      slot.consecutiveRateLimits = 0;
      slot.consecutiveAuthErrors = 0;
      this.lastAuthFailureBySlot.delete(slot.slotId);
      this.lastRateLimitEscalatedBySlot.delete(slot.slotId);
    }
    if (patch.label !== undefined) {
      slot.label = patch.label.trim() || undefined;
    }
    let shouldInvalidateSlot = false;
    let mustDropStandby = false;
    let groupChanged = false;
    if (patch.group !== undefined) {
      if (nextGroup) this.accountGroups.add(nextGroup);
      if ((slot.group || "") !== (nextGroup || "")) {
        slot.group = nextGroup;
        groupChanged = true;
        this.affinityTable.evictAllForKey(slot.rawKey);
        shouldInvalidateSlot = true;
      }
    }
    if (patch.proxyUrl !== undefined && (slot.proxyUrl || "") !== (nextProxy || "")) {
      slot.proxyUrl = nextProxy;
      evictQuotaCachesForKey(slot.rawKey);
      shouldInvalidateSlot = true;
      mustDropStandby = true;
    }
    if (patch.chatAgentId !== undefined && (slot.chatAgentId || "") !== (nextChatAgentId || "")) {
      slot.chatAgentId = nextChatAgentId;
      shouldInvalidateSlot = true;
    }
    if (typeof patch.enabled === "boolean") {
      slot.enabled = patch.enabled;
      if (patch.enabled) {
        slot.cooldownUntil = 0;
        slot.connLimitCooldownUntil = 0;
        slot.consecutiveRateLimits = 0;
        slot.consecutiveAuthErrors = 0;
        slot.authPermanentlyRevoked = false;
        this.lastAuthFailureBySlot.delete(slot.slotId);
        this.lastRateLimitEscalatedBySlot.delete(slot.slotId);
        slot.apiPoolExhausted = false;
        slot.autoPoolExhausted = false;
        slot.lastRuntimeQuotaTripAt = undefined;
        slot.autoDisabledReason = undefined;
        slot.autoDisabledKind = undefined;
        evictQuotaCachesForKey(slot.rawKey);
      } else {
        slot.autoDisabledReason = undefined;
        slot.autoDisabledKind = undefined;
        this.affinityTable.evictAllForKey(slot.rawKey);
        shouldInvalidateSlot = true;
        mustDropStandby = true;
      }
    }
    if (shouldInvalidateSlot) {
      this.emitSlotInvalidated(slot.slotId, mustDropStandby ? undefined : { keepStandby: true });
    }
    this.persist();
    if (slot.enabled && (patch.enabled === true || patch.clearCooldown || groupChanged)) {
      this.notifySlotAvailable(slot, this.maxInflightPerSlot);
    }
    if (groupChanged || patch.enabled === false) {
      this.wakeWaitersIfPoolDepleted();
    }
    return this.toSlotStatus(slot, this.affinityTable.countBySlot());
  }

  removeKey(rawSlotId: string): void {
    const resolvedId = this.resolveSlotId(rawSlotId);
    const idx = this.slots.findIndex((s) => s.slotId === resolvedId);
    if (idx < 0) throw new GatewayError(`Key slot '${rawSlotId}' not found.`, 404, "not_found");
    const [removed] = this.slots.splice(idx, 1);
    if (removed) {
      removed.enabled = false;
      this.seenEnvKeyHashes.add(hashEnvKeyForSeedTracking(removed.rawKey));
      if (removed.authType === "oauth") {
        const cid = parseOAuthCredential(removed.rawKey)?.clientId;
        if (cid) evictOAuthTokenCache(cid);
      }
      this.affinityTable.evictAllForKey(removed.rawKey);
      this.quotaProbeCooldownBySlot.delete(removed.slotId);
      this.lastAuthFailureBySlot.delete(removed.slotId);
      this.lastRateLimitEscalatedBySlot.delete(removed.slotId);
      delete this.savedIdentities[removed.slotId];
      evictQuotaCachesForKey(removed.rawKey);
      this.emitSlotInvalidated(removed.slotId);
    }
    this.persist();
    this.wakeWaitersIfPoolDepleted();
  }

  affinitySnapshot(limit = 50): AffinityBindingView[] {
    return this.affinityTable.snapshot(limit);
  }

  clearAffinity(): void {
    this.affinityTable.clearAll();
  }

  private toSlotStatus(slot: InternalKeySlot, stickyCounts: Map<string, number>): KeySlotStatus {
    const rem = Math.max(0, slot.cooldownUntil - Date.now());
    const resolvedRegion =
      slot.region ||
      slot.identity?.region ||
      (slot.authType === "oauth" ? parseOAuthCredential(slot.rawKey)?.region : undefined);
    const errProbeText = `${slot.lastSyncError || ""} ${slot.autoDisabledReason || ""}`;
    const resolvedAuthFailureCategory: AuthFailureCategory | undefined =
      slot.authFailureCategory ||
      (isAccountSuspendedError(errProbeText)
        ? "account_suspended"
        : isPermanentOAuthRevocationError(errProbeText)
          ? "token_revoked"
          : undefined);
    return {
      slotId: slot.slotId,
      ...(slot.label ? { label: slot.label } : {}),
      ...(slot.group ? { group: slot.group } : {}),
      authType: slot.authType,
      addedAt: slot.addedAt,
      maskedKey: slot.maskedKey,
      ...(slot.proxyUrl ? { maskedProxy: maskProxyUrl(slot.proxyUrl) } : {}),
      ...(slot.chatAgentId ? { chatAgentId: slot.chatAgentId } : {}),
      enabled: slot.enabled,
      healthy: slot.enabled && rem === 0 && !slot.autoPoolExhausted && !slot.apiPoolExhausted,
      ...(slot.autoDisabledReason ? { autoDisabledReason: slot.autoDisabledReason } : {}),
      ...(slot.autoDisabledKind && !slot.enabled ? { autoDisabledKind: slot.autoDisabledKind } : {}),
      ...(resolvedAuthFailureCategory ? { authFailureCategory: resolvedAuthFailureCategory } : {}),
      ...(slot.autoDisabledKind === "quota" && !slot.enabled && slot.autoResetAtMs ? { autoRecoverAt: new Date(slot.autoResetAtMs).toISOString() } : {}),
      apiPoolExhausted: slot.apiPoolExhausted,
      autoPoolExhausted: slot.autoPoolExhausted,
      activeInflight: slot.activeInflight,
      maxInflight: this.maxInflightPerSlot,
      rpm: (() => {
        const cutoff = Date.now() - 60_000;
        while (slot.recentRequestTimestamps.length > 0 && slot.recentRequestTimestamps[0]! < cutoff) {
          slot.recentRequestTimestamps.shift();
        }
        return slot.recentRequestTimestamps.length;
      })(),
      stickySessions: stickyCounts.get(slot.slotId) ?? 0,
      cooldownRemainingMs: rem,
      totalSelected: slot.selected,
      affinityHits: slot.affinityHits,
      rateLimitHits: slot.rateLimits,
      quotaExhaustedHits: slot.quotaExhaustedHits,
      authErrors: slot.authErrors,
      ...(slot.identity ? { identity: slot.identity } : {}),
      ...(resolvedRegion ? { region: resolvedRegion } : {}),
      ...(slot.capabilities ? { capabilities: slot.capabilities } : {}),
      ...(slot.quota ? { quota: slot.quota } : {}),
      ...(slot.bot ? { bot: slot.bot } : {}),
      ...(slot.cloudSessionCount !== undefined ? { cloudSessionCount: slot.cloudSessionCount } : {}),
      ...(slot.tokenRemainingSec !== undefined ? { tokenRemainingSec: slot.tokenRemainingSec } : {}),
      ...(slot.lastSyncError ? { lastSyncError: slot.lastSyncError } : {}),
      ...(slot.quotaUpdatedAt ? { quotaUpdatedAt: slot.quotaUpdatedAt } : {})
    };
  }

  statusSnapshot(): KeySlotStatus[] {
    this.reviveCycleResetAccounts();
    const stickyCounts = this.affinityTable.countBySlot();
    return this.slots.map((s) => this.toSlotStatus(s, stickyCounts));
  }
}
