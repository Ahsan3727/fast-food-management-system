/**
 * Customer device & session identity helpers (`WP-02`).
 * - `sessionId` scopes limited guest sessions and pre-verification orders.
 * - `deviceId` identifies this install for native Keystore trust and abuse telemetry.
 * - `deviceToken` (90-day trust secret) is ONLY ever persisted on native Capacitor Android
 *   inside Keystore-backed SecureStorage, never in web localStorage.
 */
import { v4 as uuidv4 } from 'uuid';
import { isNative } from './platform';

const SESSION_ID_KEY = 'ff:session-id';
const DEVICE_ID_KEY = 'ff:device-id';
const SECURE_DEVICE_TOKEN_KEY = 'ff_trusted_device_token';

interface SecureStorageBridge {
  get(opts: { key: string }): Promise<{ value: string | null }>;
  set(opts: { key: string; value: string }): Promise<void>;
  remove(opts: { key: string }): Promise<void>;
}

let bridgeOverride: SecureStorageBridge | null = null;

/** Test hook to assert secure-storage isolation without Capacitor runtime. */
export function setSecureStorageBridgeForTest(bridge: SecureStorageBridge | null) {
  bridgeOverride = bridge;
}

function getNativeSecureStorage(): SecureStorageBridge | null {
  if (bridgeOverride) return bridgeOverride;
  if (!isNative()) return null;
  const plugins = (window as any)?.Capacitor?.Plugins;
  const plugin = plugins?.SecureStoragePlugin || plugins?.SecureStorage;
  if (!plugin) return null;
  return {
    get: (opts) => plugin.get(opts),
    set: (opts) => plugin.set(opts),
    remove: (opts) => plugin.remove(opts),
  };
}

export function getOrCreateSessionId(): string {
  try {
    const existing = localStorage.getItem(SESSION_ID_KEY);
    if (existing) return existing;
    const next = uuidv4();
    localStorage.setItem(SESSION_ID_KEY, next);
    return next;
  } catch {
    return uuidv4();
  }
}

export function rotateSessionId(): string {
  const next = uuidv4();
  try {
    localStorage.setItem(SESSION_ID_KEY, next);
  } catch {
    // ignore storage failures
  }
  return next;
}

export function getOrCreateDeviceId(): string {
  try {
    const existing = localStorage.getItem(DEVICE_ID_KEY);
    if (existing) return existing;
    const next = uuidv4();
    localStorage.setItem(DEVICE_ID_KEY, next);
    return next;
  } catch {
    return uuidv4();
  }
}

export async function readTrustedDeviceToken(): Promise<string | null> {
  const storage = getNativeSecureStorage();
  if (!storage) return null; // Never store or read device trust tokens on web browsers
  try {
    const res = await storage.get({ key: SECURE_DEVICE_TOKEN_KEY });
    return res?.value || null;
  } catch {
    return null;
  }
}

export async function writeTrustedDeviceToken(token: string): Promise<boolean> {
  const storage = getNativeSecureStorage();
  if (!storage) return false;
  try {
    await storage.set({ key: SECURE_DEVICE_TOKEN_KEY, value: token });
    return true;
  } catch {
    return false;
  }
}

export async function clearTrustedDeviceToken(): Promise<void> {
  const storage = getNativeSecureStorage();
  if (!storage) return;
  try {
    await storage.remove({ key: SECURE_DEVICE_TOKEN_KEY });
  } catch {
    // best-effort cleanup
  }
}
