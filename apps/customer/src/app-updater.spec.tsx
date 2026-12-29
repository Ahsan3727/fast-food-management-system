// @vitest-environment jsdom
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createAppUpdaterClient,
  evaluateAppUpdate,
  isSafeUpdateUrl,
  resolveAppVersion,
} from '@fastfood/utils';
import App from './App';

let mockAppConfig: Record<string, unknown> = {
  acceptingOrders: true,
  maintenanceMode: false,
  minVersion: '1.0.0',
};
const openSafeUpdateUrlMock = vi.fn().mockResolvedValue(true);
const initBootHealthMock = vi.fn().mockResolvedValue({ nativeVersion: '1.0.0', activeOtaVersion: null });
const syncOtaUpdateMock = vi.fn().mockResolvedValue({ status: 'skipped' });

vi.mock('@/hooks/useAppConfig', () => ({
  useAppConfig: () => ({ data: mockAppConfig }),
}));
vi.mock('@/lib/app-updater', () => ({
  customerUpdater: {
    getCachedVersions: () => ({ nativeVersion: '1.0.0', activeOtaVersion: null }),
    initBootHealth: (...args: unknown[]) => initBootHealthMock(...args),
    syncOtaUpdate: (...args: unknown[]) => syncOtaUpdateMock(...args),
    openSafeUpdateUrl: (...args: unknown[]) => openSafeUpdateUrlMock(...args),
  },
}));
vi.mock('@/contexts/SocketContext', () => ({
  SocketProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
  useCustomerSocket: () => ({ socket: null, connected: false }),
}));
vi.mock('@/screens/HomeScreen', () => ({ default: () => <div>Home Screen Mock</div> }));
vi.mock('@/screens/MenuScreen', () => ({ default: () => <div>Menu Mock</div> }));

describe('Customer Auto-Update & OTA Sync', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('validates HTTPS update URLs and evaluates semver gating cleanly', () => {
    expect(isSafeUpdateUrl('https://github.com/Ahsan3727/fast-food-management-system/releases/v1.1.0.apk')).toBe(true);
    expect(isSafeUpdateUrl('http://example.com/app.apk')).toBe(false);
    expect(isSafeUpdateUrl('javascript:alert(1)')).toBe(false);
    expect(resolveAppVersion('v1.2')).toBe('1.2.0');

    const status = evaluateAppUpdate({
      currentVersion: '1.0.0',
      activeOtaVersion: '1.1.0',
      minVersion: '1.2.0',
      latestVersion: '1.3.0',
      updateUrl: 'https://example.com/customer.apk',
      otaVersion: '1.2.5',
      otaUrl: 'https://example.com/ota.zip',
      otaChecksum: 'abc123',
    });

    expect(status.effectiveVersion).toBe('1.1.0');
    expect(status.updateRequired).toBe(true);
    expect(status.updateAvailable).toBe(false);
    expect(status.updateUrl).toBe('https://example.com/customer.apk');
    expect(status.otaTarget).toEqual({
      version: '1.2.5',
      url: 'https://example.com/ota.zip',
      checksum: 'abc123',
    });
  });

  it('calls notifyAppReady on boot and stages newer OTA zip bundles once via CapacitorUpdater', async () => {
    const notifyAppReady = vi.fn().mockResolvedValue({ bundle: { id: 'builtin', version: 'builtin' } });
    const current = vi.fn().mockResolvedValue({ bundle: { id: 'builtin', version: 'builtin' }, native: '1.0.0' });
    const list = vi.fn().mockResolvedValue({ bundles: [] });
    const download = vi.fn().mockResolvedValue({ id: 'b-2', version: '1.0.2', status: 'downloaded' });
    const next = vi.fn().mockResolvedValue({ id: 'b-2', version: '1.0.2', status: 'pending' });
    const openExternalUrl = vi.fn().mockResolvedValue(undefined);

    const client = createAppUpdaterClient({
      buildVersion: '1.0.0',
      isNative: () => true,
      openExternalUrl,
      loadUpdater: async () => ({
        CapacitorUpdater: { notifyAppReady, current, list, download, next },
      }),
      loadApp: async () => ({
        App: { getInfo: async () => ({ version: '1.0.0', build: '100' }) },
      }),
    });

    const boot = await client.initBootHealth();
    expect(boot.nativeVersion).toBe('1.0.0');
    expect(notifyAppReady).toHaveBeenCalledTimes(1);

    const res1 = await client.syncOtaUpdate({
      version: '1.0.2',
      url: 'https://example.com/ota-customer-v1.0.2.zip',
      checksum: 'deadbeef',
    });
    expect(res1).toEqual({ status: 'staged', version: '1.0.2' });
    expect(download).toHaveBeenCalledWith({
      url: 'https://example.com/ota-customer-v1.0.2.zip',
      version: '1.0.2',
      checksum: 'deadbeef',
    });
    expect(next).toHaveBeenCalledWith({ id: 'b-2' });

    const res2 = await client.syncOtaUpdate({
      version: '1.0.2',
      url: 'https://example.com/ota-customer-v1.0.2.zip',
    });
    expect(res2.status).toBe('already-staged');
    expect(download).toHaveBeenCalledTimes(1);
  });

  it('shows Update Now button when required and dismissible banner for optional APK releases', async () => {
    mockAppConfig = {
      acceptingOrders: true,
      maintenanceMode: false,
      minVersion: '2.0.0',
      customerUpdateUrl: 'https://github.com/Ahsan3727/releases/v2.0.0.apk',
    };
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/']}>
          <App />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    const updateBtn = await screen.findByRole('button', { name: /Update Now/i });
    fireEvent.click(updateBtn);
    expect(openSafeUpdateUrlMock).toHaveBeenCalledWith('https://github.com/Ahsan3727/releases/v2.0.0.apk');
    cleanup();

    mockAppConfig = {
      acceptingOrders: true,
      maintenanceMode: false,
      minVersion: '1.0.0',
      customerLatestVersion: '1.2.0',
      customerUpdateUrl: 'https://github.com/Ahsan3727/releases/v1.2.0.apk',
      customerOtaVersion: '1.1.0',
      customerOtaUrl: 'https://github.com/Ahsan3727/releases/ota-v1.1.0.zip',
    };

    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/']}>
          <App />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(await screen.findByText('Home Screen Mock')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain('v1.2.0');
    await waitFor(() => {
      expect(syncOtaUpdateMock).toHaveBeenCalledWith({
        version: '1.1.0',
        url: 'https://github.com/Ahsan3727/releases/ota-v1.1.0.zip',
      });
    });

    fireEvent.click(screen.getByRole('button', { name: /Dismiss update notice/i }));
    expect(screen.queryByRole('status')).toBeNull();
  });
});
