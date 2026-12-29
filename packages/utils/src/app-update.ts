import { compareSemver } from './semver';

export interface EvaluateAppUpdateInput {
  currentVersion: string;
  activeOtaVersion?: string | null;
  minVersion?: string | null;
  latestVersion?: string | null;
  updateUrl?: string | null;
  otaVersion?: string | null;
  otaUrl?: string | null;
  otaChecksum?: string | null;
}

export interface AppUpdateStatus {
  nativeVersion: string;
  effectiveVersion: string;
  updateRequired: boolean;
  updateAvailable: boolean;
  updateUrl: string | null;
  latestVersion: string | null;
  otaTarget: { version: string; url: string; checksum?: string } | null;
}

export interface OtaBundleSummary {
  id: string;
  version: string;
  status?: string;
}

export interface CapacitorUpdaterLike {
  notifyAppReady: () => Promise<unknown>;
  current: () => Promise<{ bundle?: { version?: string }; native?: string }>;
  list: () => Promise<{ bundles?: OtaBundleSummary[] }>;
  download: (opts: { url: string; version: string; checksum?: string }) => Promise<OtaBundleSummary>;
  next: (opts: { id: string }) => Promise<unknown>;
}

export interface CreateAppUpdaterDeps {
  buildVersion?: string;
  isNative: () => boolean;
  openExternalUrl: (url: string) => Promise<void>;
  loadUpdater: () => Promise<{ CapacitorUpdater: CapacitorUpdaterLike }>;
  loadApp?: () => Promise<{ App: { getInfo: () => Promise<{ version?: string; build?: string }> } }>;
}

export interface OtaSyncResult {
  status: 'skipped' | 'up-to-date' | 'already-staged' | 'staged' | 'error';
  version?: string;
}

const SEMVER_RE = /^v?(\d+(?:\.\d+){0,2})/;

/** Normalize `v1.2.3` or `1.2` tags to strict 3-part semver (`1.2.3` / `1.2.0`). */
export function resolveAppVersion(raw?: string | null, fallback = '1.0.0'): string {
  const value = String(raw || '').trim();
  const match = value.match(SEMVER_RE);
  if (!match) return fallback;
  const parts = match[1].split('.').map((n) => String(parseInt(n, 10) || 0));
  while (parts.length < 3) parts.push('0');
  return parts.slice(0, 3).join('.');
}

/** Strict HTTPS check to prevent javascript:/http: MITM redirects for APK or OTA bundles. */
export function sanitizeUpdateUrl(raw?: string | null): string | null {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export function isSafeUpdateUrl(raw?: string | null): boolean {
  return sanitizeUpdateUrl(raw) !== null;
}

export function evaluateAppUpdate(input: EvaluateAppUpdateInput): AppUpdateStatus {
  const nativeVersion = resolveAppVersion(input.currentVersion);
  const otaRaw = String(input.activeOtaVersion || '').trim();
  const hasActiveOta = Boolean(otaRaw && otaRaw.toLowerCase() !== 'builtin');
  const parsedOta = hasActiveOta ? resolveAppVersion(otaRaw, nativeVersion) : nativeVersion;
  const effectiveVersion =
    compareSemver(parsedOta, nativeVersion) > 0 ? parsedOta : nativeVersion;

  const minVersion = input.minVersion ? resolveAppVersion(input.minVersion, '') : '';
  const latestRaw = input.latestVersion ? resolveAppVersion(input.latestVersion, '') : '';
  const updateUrl = sanitizeUpdateUrl(input.updateUrl);

  const updateRequired = Boolean(minVersion && compareSemver(effectiveVersion, minVersion) < 0);
  const updateAvailable = Boolean(
    !updateRequired && latestRaw && compareSemver(effectiveVersion, latestRaw) < 0,
  );

  const otaVersion = input.otaVersion ? resolveAppVersion(input.otaVersion, '') : '';
  const otaUrl = sanitizeUpdateUrl(input.otaUrl);
  const checksum = String(input.otaChecksum || '').trim();
  const otaTarget =
    otaVersion && otaUrl && compareSemver(effectiveVersion, otaVersion) < 0
      ? { version: otaVersion, url: otaUrl, ...(checksum ? { checksum } : {}) }
      : null;

  return {
    nativeVersion,
    effectiveVersion,
    updateRequired,
    updateAvailable,
    updateUrl,
    latestVersion: latestRaw || null,
    otaTarget,
  };
}

/** Shared native Capacitor OTA + safe APK upgrade controller used by Customer and Rider apps. */
export function createAppUpdaterClient(deps: CreateAppUpdaterDeps) {
  let bootReadyCalled = false;
  let cachedNativeVersion = resolveAppVersion(deps.buildVersion);
  let cachedOtaVersion: string | null = null;
  let inFlightVersion: string | null = null;
  let stagedVersion: string | null = null;

  async function initBootHealth(): Promise<{ nativeVersion: string; activeOtaVersion: string | null }> {
    if (!deps.isNative()) {
      return { nativeVersion: cachedNativeVersion, activeOtaVersion: cachedOtaVersion };
    }

    if (deps.loadApp) {
      try {
        const { App } = await deps.loadApp();
        const info = await App.getInfo();
        if (info?.version) {
          cachedNativeVersion = resolveAppVersion(info.version, cachedNativeVersion);
        }
      } catch {
        // Keep Vite build-time version fallback
      }
    }

    try {
      const { CapacitorUpdater } = await deps.loadUpdater();
      if (!bootReadyCalled) {
        bootReadyCalled = true;
        await CapacitorUpdater.notifyAppReady();
      }
      const cur = await CapacitorUpdater.current();
      if (cur?.native) {
        cachedNativeVersion = resolveAppVersion(cur.native, cachedNativeVersion);
      }
      const rawBundleVer = String(cur?.bundle?.version || '').trim();
      cachedOtaVersion =
        rawBundleVer && rawBundleVer.toLowerCase() !== 'builtin'
          ? resolveAppVersion(rawBundleVer, '')
          : null;
    } catch {
      // Safe no-op when plugin unavailable in unit tests or older shells
    }

    return { nativeVersion: cachedNativeVersion, activeOtaVersion: cachedOtaVersion };
  }

  async function syncOtaUpdate(target: {
    version?: string | null;
    url?: string | null;
    checksum?: string | null;
  } | null): Promise<OtaSyncResult> {
    if (!deps.isNative() || !target) return { status: 'skipped' };
    const version = target.version ? resolveAppVersion(target.version, '') : '';
    const url = sanitizeUpdateUrl(target.url);
    if (!version || !url) return { status: 'skipped' };

    const active = cachedOtaVersion && compareSemver(cachedOtaVersion, cachedNativeVersion) > 0
      ? cachedOtaVersion
      : cachedNativeVersion;
    if (compareSemver(active, version) >= 0) {
      return { status: 'up-to-date', version: active };
    }
    if (stagedVersion === version || inFlightVersion === version) {
      return { status: 'already-staged', version };
    }

    inFlightVersion = version;
    try {
      const { CapacitorUpdater } = await deps.loadUpdater();
      const listed = await CapacitorUpdater.list();
      const existing = listed?.bundles?.find(
        (b) =>
          b.version === version &&
          (b.status === 'success' || b.status === 'pending' || b.status === 'downloaded'),
      );
      if (existing) {
        await CapacitorUpdater.next({ id: existing.id });
        stagedVersion = version;
        return { status: 'already-staged', version };
      }

      const checksum = String(target.checksum || '').trim();
      const downloaded = await CapacitorUpdater.download({
        url,
        version,
        ...(checksum ? { checksum } : {}),
      });
      await CapacitorUpdater.next({ id: downloaded.id });
      stagedVersion = version;
      return { status: 'staged', version };
    } catch {
      return { status: 'error', version };
    } finally {
      if (inFlightVersion === version) inFlightVersion = null;
    }
  }

  async function openSafeUpdateUrl(url?: string | null): Promise<boolean> {
    const safeUrl = sanitizeUpdateUrl(url);
    if (!safeUrl) return false;
    await deps.openExternalUrl(safeUrl);
    return true;
  }

  return {
    getCachedVersions: () => ({
      nativeVersion: cachedNativeVersion,
      activeOtaVersion: cachedOtaVersion,
    }),
    initBootHealth,
    syncOtaUpdate,
    openSafeUpdateUrl,
  };
}
