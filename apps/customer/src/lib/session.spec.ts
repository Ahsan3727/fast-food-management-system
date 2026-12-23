// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  clearTrustedDeviceToken,
  getOrCreateDeviceId,
  getOrCreateSessionId,
  readTrustedDeviceToken,
  rotateSessionId,
  setSecureStorageBridgeForTest,
  writeTrustedDeviceToken,
} from './session';

describe('Device trust & Keystore isolation (WP-02)', () => {
  afterEach(() => {
    setSecureStorageBridgeForTest(null);
    window.localStorage.clear();
  });

  it('never uses browser storage for Keystore device tokens outside native Android bridge', async () => {
    const written = await writeTrustedDeviceToken('secret-device-tok');
    expect(written).toBe(false);
    expect(await readTrustedDeviceToken()).toBeNull();
    expect(window.localStorage.getItem('ff_trusted_device_token')).toBeNull();
  });

  it('uses native SecureStorage bridge when present on device without touching localStorage', async () => {
    const backing = new Map<string, string>();
    const mockBridge = {
      set: vi.fn(async ({ key, value }: { key: string; value: string }) => {
        backing.set(key, value);
      }),
      get: vi.fn(async ({ key }: { key: string }) => ({ value: backing.get(key) ?? null })),
      remove: vi.fn(async ({ key }: { key: string }) => {
        backing.delete(key);
      }),
    };
    setSecureStorageBridgeForTest(mockBridge);

    expect(await writeTrustedDeviceToken('native-tok-123')).toBe(true);
    expect(mockBridge.set).toHaveBeenCalledWith({
      key: 'ff_trusted_device_token',
      value: 'native-tok-123',
    });
    expect(await readTrustedDeviceToken()).toBe('native-tok-123');
    expect(window.localStorage.getItem('ff_trusted_device_token')).toBeNull();

    await clearTrustedDeviceToken();
    expect(mockBridge.remove).toHaveBeenCalledWith({ key: 'ff_trusted_device_token' });
    expect(await readTrustedDeviceToken()).toBeNull();
  });

  it('generates stable deviceId and supports explicit sessionId rotation', () => {
    const id1 = getOrCreateDeviceId();
    const id2 = getOrCreateDeviceId();
    expect(id1.length).toBeGreaterThanOrEqual(8);
    expect(id1).toBe(id2);

    const s1 = getOrCreateSessionId();
    expect(getOrCreateSessionId()).toBe(s1);
    const s2 = rotateSessionId();
    expect(s2.length).toBeGreaterThanOrEqual(8);
    expect(s2).not.toBe(s1);
  });
});
