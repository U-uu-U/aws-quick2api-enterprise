import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export interface VersionCheckResult {
  currentVersion: string;
  latestVersion: string | null;
  hasUpdate: boolean;
  repo: string | null;
  releaseUrl: string | null;
  releaseNotes: string | null;
  checkedAt: string | null;
  /** Official hot-update tarball asset URL (when published with the release). */
  bundleUrl?: string | null;
  /** Official SHA256SUMS.txt asset URL (required for verified self-update). */
  checksumUrl?: string | null;
  /** Expected tarball asset filename (e.g. `aws-quick2api-dist-v0.1.21.tar.gz`). */
  bundleAssetName?: string | null;
}

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));

export function readPackageVersion(explicitAppRoot?: string): string {
  const envReleaseDir = process.env.AWS_QUICK_ACTIVE_RELEASE_DIR?.trim();
  const candidates = [
    explicitAppRoot ? path.join(explicitAppRoot, "package.json") : "",
    envReleaseDir ? path.join(envReleaseDir, "package.json") : "",
    // From `dist/src/services/update-checker.js` -> `<appRoot>/package.json`
    path.resolve(THIS_DIR, "../../..", "package.json"),
    path.resolve(process.cwd(), "package.json"),
    path.resolve(process.cwd(), "../package.json"),
  ].filter(Boolean);
  for (const p of candidates) {
    if (!existsSync(p)) continue;
    try {
      const pkg = JSON.parse(readFileSync(p, "utf8")) as { version?: string };
      if (pkg.version) return pkg.version.trim();
    } catch {}
  }
  return "0.1.0";
}

function parseSemverParts(raw: string): { core: [number, number, number]; pre: string[] } {
  const cleaned = raw.trim().replace(/^v/i, "").split("+", 1)[0] ?? "";
  const dashIdx = cleaned.indexOf("-");
  const coreStr = dashIdx >= 0 ? cleaned.slice(0, dashIdx) : cleaned;
  const preStr = dashIdx >= 0 ? cleaned.slice(dashIdx + 1) : "";
  const nums = coreStr.split(".").map((n) => Number.parseInt(n, 10) || 0);
  const core: [number, number, number] = [nums[0] ?? 0, nums[1] ?? 0, nums[2] ?? 0];
  const pre = preStr ? preStr.split(".").filter((s) => s.length > 0) : [];
  return { core, pre };
}

export function compareSemver(a: string, b: string): number {
  const pa = parseSemverParts(a);
  const pb = parseSemverParts(b);
  for (let i = 0; i < 3; i++) {
    const da = pa.core[i]!;
    const db = pb.core[i]!;
    if (da !== db) return da - db;
  }
  const aHasPre = pa.pre.length > 0;
  const bHasPre = pb.pre.length > 0;
  if (!aHasPre && !bHasPre) return 0;
  if (!aHasPre) return 1;
  if (!bHasPre) return -1;
  const len = Math.max(pa.pre.length, pb.pre.length);
  for (let i = 0; i < len; i++) {
    const ia = pa.pre[i];
    const ib = pb.pre[i];
    if (ia === undefined) return -1;
    if (ib === undefined) return 1;
    if (ia === ib) continue;
    const aNum = /^\d+$/.test(ia);
    const bNum = /^\d+$/.test(ib);
    if (aNum && bNum) {
      const diff = Number.parseInt(ia, 10) - Number.parseInt(ib, 10);
      if (diff !== 0) return diff;
      continue;
    }
    if (aNum !== bNum) return aNum ? -1 : 1;
    return ia < ib ? -1 : 1;
  }
  return 0;
}

export const DEFAULT_UPDATE_CHECK_REPO = "kuk-888/aws-quick2api";
const DISABLED_VALUES = new Set(["off", "false", "none", "0", "disabled"]);
const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
let cachedResult: VersionCheckResult | null = null;
let cachedAtMs = 0;

export async function checkLatestVersion(force = false): Promise<VersionCheckResult> {
  const currentVersion = readPackageVersion();
  const envVal = process.env.UPDATE_CHECK_REPO?.trim();
  const isDisabled = envVal !== undefined && DISABLED_VALUES.has(envVal.toLowerCase());
  const rawRepo = isDisabled ? "" : envVal || DEFAULT_UPDATE_CHECK_REPO;
  const repo = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(rawRepo) ? rawRepo : null;

  if (!repo) {
    return {
      currentVersion,
      latestVersion: null,
      hasUpdate: false,
      repo: null,
      releaseUrl: null,
      releaseNotes: null,
      checkedAt: null,
    };
  }

  const now = Date.now();
  if (!force && cachedResult && cachedResult.repo === repo && now - cachedAtMs < CACHE_TTL_MS) {
    return cachedResult;
  }

  try {
    const resp = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
      headers: {
        Accept: "application/vnd.github+json",
        "User-Agent": `aws-quick2api/${currentVersion}`,
      },
      signal: AbortSignal.timeout(8_000),
    });
    if (!resp.ok) {
      throw new Error(`GitHub API ${resp.status}`);
    }
    const data = (await resp.json()) as {
      tag_name?: string;
      html_url?: string;
      body?: string;
      assets?: Array<{ name?: string; browser_download_url?: string }>;
    };
    const latest = (data.tag_name || "").replace(/^v/i, "").trim() || null;
    const hasUpdate = latest ? compareSemver(latest, currentVersion) > 0 : false;
    const assets = Array.isArray(data.assets) ? data.assets : [];
    const expectedBundleName = latest ? `aws-quick2api-dist-v${latest}.tar.gz` : null;
    const bundleAsset = expectedBundleName
      ? assets.find((a) => a.name === expectedBundleName && typeof a.browser_download_url === "string")
      : undefined;
    const checksumAsset = assets.find(
      (a) =>
        (a.name === "SHA256SUMS.txt" || (expectedBundleName && a.name === `${expectedBundleName}.sha256`)) &&
        typeof a.browser_download_url === "string",
    );
    cachedResult = {
      currentVersion,
      latestVersion: latest,
      hasUpdate,
      repo,
      releaseUrl: data.html_url || `https://github.com/${repo}/releases`,
      releaseNotes: data.body ? data.body.slice(0, 3000) : null,
      checkedAt: new Date(now).toISOString(),
      bundleUrl: bundleAsset?.browser_download_url || null,
      checksumUrl: checksumAsset?.browser_download_url || null,
      bundleAssetName: bundleAsset?.name || expectedBundleName,
    };
    cachedAtMs = now;
    return cachedResult;
  } catch {
    return (
      cachedResult || {
        currentVersion,
        latestVersion: null,
        hasUpdate: false,
        repo,
        releaseUrl: `https://github.com/${repo}/releases`,
        releaseNotes: null,
        checkedAt: new Date(now).toISOString(),
      }
    );
  }
}
