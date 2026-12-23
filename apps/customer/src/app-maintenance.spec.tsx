// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import App from './App';

let mockAppConfig: any = {
  acceptingOrders: true,
  maintenanceMode: true,
  minVersion: '1.0.0',
  restaurantPhone: '+923001112233',
};

vi.mock('@/hooks/useAppConfig', () => ({
  useAppConfig: () => ({ data: mockAppConfig }),
}));
vi.mock('@/contexts/SocketContext', () => ({
  SocketProvider: ({ children }: any) => <>{children}</>,
  useCustomerSocket: () => ({ socket: null, connected: false }),
}));
vi.mock('@/screens/HomeScreen', () => ({ default: () => <div>Home Mock</div> }));
vi.mock('@/screens/MenuScreen', () => ({ default: () => <div>Menu Mock</div> }));
vi.mock('@/screens/TrackOrderScreen', () => ({ default: () => <div>Live Tracking Mock</div> }));

describe('App maintenance & force-update tracking invariant (§3.0)', () => {
  afterEach(() => {
    cleanup();
  });

  it('blocks / during maintenanceMode but keeps /orders/:id/track live with banner and Call Restaurant link', async () => {
    mockAppConfig = {
      acceptingOrders: true,
      maintenanceMode: true,
      minVersion: '1.0.0',
      restaurantPhone: '+923001112233',
    };
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/']}>
          <App />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(screen.getByText('Under Maintenance')).toBeTruthy();
    cleanup();

    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/orders/ord-9/track']}>
          <App />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(await screen.findByText('Live Tracking Mock')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain('Scheduled maintenance is underway');
    expect(screen.getByRole('link', { name: 'Call Restaurant' }).getAttribute('href')).toBe(
      'tel:+923001112233',
    );
    cleanup();

    mockAppConfig = {
      acceptingOrders: true,
      maintenanceMode: false,
      minVersion: '2.0.0',
      restaurantPhone: '+923001112233',
    };
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/orders/ord-9/track']}>
          <App />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(await screen.findByText('Live Tracking Mock')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain('app update is available');
  });
});
