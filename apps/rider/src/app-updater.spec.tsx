// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import App from './App';

let mockRiderConfig: Record<string, unknown> | null = null;
const openSafeUpdateUrlMock = vi.fn().mockResolvedValue(true);
const syncOtaUpdateMock = vi.fn().mockResolvedValue({ status: 'staged', version: '1.1.0' });

vi.mock('@/hooks/useAppConfig', () => ({
  useRiderAppConfig: () => ({ data: mockRiderConfig }),
}));
vi.mock('@/lib/app-updater', () => ({
  riderUpdater: {
    getCachedVersions: () => ({ nativeVersion: '1.0.0', activeOtaVersion: null }),
    initBootHealth: () => Promise.resolve({ nativeVersion: '1.0.0', activeOtaVersion: null }),
    syncOtaUpdate: (...args: unknown[]) => syncOtaUpdateMock(...args),
    openSafeUpdateUrl: (...args: unknown[]) => openSafeUpdateUrlMock(...args),
  },
}));
vi.mock('@/store/auth.store', () => ({
  useRiderAuthStore: () => ({
    isAuthenticated: true,
    bootStatus: 'ready',
    refreshToken: null,
    accessToken: null,
    setRider: vi.fn(),
    setBootStatus: vi.fn(),
    logout: vi.fn(),
  }),
}));
vi.mock('@/screens/DashboardScreen', () => ({ default: () => <div>Rider Dashboard Mock</div> }));
vi.mock('@/screens/OrderAssignedScreen', () => ({ default: () => <div>Rider Active Order Mock</div> }));

describe('Rider Auto-Update Gate & Active Delivery Protection', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('blocks / with Update Required and Update Now button when riderMinVersion is newer', async () => {
    mockRiderConfig = {
      riderMinVersion: '2.0.0',
      riderUpdateUrl: 'https://github.com/Ahsan3727/releases/rider-v2.0.0.apk',
    };
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/']}>
          <App />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(screen.getByText('Update Required')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Update Now/i }));
    expect(openSafeUpdateUrlMock).toHaveBeenCalledWith('https://github.com/Ahsan3727/releases/rider-v2.0.0.apk');
  });

  it('keeps /order/:id live during forced update with a top banner and stages OTA zips', async () => {
    mockRiderConfig = {
      riderMinVersion: '2.0.0',
      riderUpdateUrl: 'https://github.com/Ahsan3727/releases/rider-v2.0.0.apk',
      riderOtaVersion: '1.1.0',
      riderOtaUrl: 'https://github.com/Ahsan3727/releases/ota-rider-v1.1.0.zip',
    };
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/order/ord-42']}>
          <App />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(await screen.findByText('Rider Active Order Mock')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain('required rider app update is available');
    await waitFor(() => {
      expect(syncOtaUpdateMock).toHaveBeenCalledWith({
        version: '1.1.0',
        url: 'https://github.com/Ahsan3727/releases/ota-rider-v1.1.0.zip',
      });
    });
  });
});
