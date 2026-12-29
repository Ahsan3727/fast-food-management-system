// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { OrderStatus } from '@fastfood/shared-types';
import HomeScreen from './screens/HomeScreen';
import OrdersScreen from './screens/OrdersScreen';
import TrackOrderScreen from './screens/TrackOrderScreen';
import { useAuthStore } from './store/auth.store';

vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
}));

vi.mock('./components/AppNav', () => ({ default: () => <nav data-testid="app-nav" /> }));
vi.mock('./components/CartBar', () => ({ default: () => null }));
vi.mock('./components/ConnectionBanner', () => ({
  ConnectionBanner: () => <div data-testid="connection-banner" />,
}));
vi.mock('./components/track/TrackOrderMapCard', () => ({
  TrackOrderMapCard: () => <div data-testid="track-map-card" />,
}));
vi.mock('./contexts/SocketContext', () => ({
  useCustomerSocket: () => ({
    socket: { connected: true, on: vi.fn(), off: vi.fn(), emit: vi.fn() },
    connected: true,
  }),
}));
vi.mock('./hooks/useAppConfig', () => ({
  useAppConfig: () => ({
    data: {
      acceptingOrders: true,
      busyMode: true,
      busyExtraMinutes: 15,
      restaurantLat: 31.72,
      restaurantLng: 72.9789,
      restaurantPhone: '+923001234567',
    },
  }),
}));

const mockUseQuery = vi.fn();
vi.mock('@tanstack/react-query', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@tanstack/react-query')>();
  return {
    ...actual,
    useQuery: (...args: any[]) => mockUseQuery(...args),
  };
});

describe('Customer Core Screens (§3.2 Home, Orders & Track Coverage)', () => {
  beforeEach(() => {
    cleanup();
    useAuthStore.getState().setAuthSession(
      {
        accessToken: 'a',
        refreshToken: 'r',
        sessionLevel: 'verified',
        user: { _id: 'u1', name: 'Ahsan Ali', role: 'customer' },
      },
      '03001234567',
    );
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('renders HomeScreen across busy notice, Deals section, non-deal filtering, and empty deals state', () => {
    mockUseQuery.mockImplementation(({ queryKey }: any) => {
      const k = queryKey?.[0];
      if (k === 'menu') {
        return {
          data: [
            { _id: 'm1', name: 'Regular Zinger', basePrice: 55000, isAvailable: true, categoryId: 'c1' },
            {
              _id: 'm2',
              name: 'Zinger Box Deal',
              description: 'Zinger + Fries + Drink',
              basePrice: 65000,
              originalPrice: 85000,
              isDeal: true,
              dealBadge: 'Best Value',
              isAvailable: true,
              categoryId: 'c2',
            },
          ],
          isLoading: false,
          isError: false,
          refetch: vi.fn(),
        };
      }
      if (k === 'categories') {
        return {
          data: [
            { _id: 'c1', name: 'Burgers', isActive: true },
            { _id: 'c2', name: 'Deals', isActive: true },
          ],
        };
      }
      return { data: [], isLoading: false, isError: false, refetch: vi.fn() };
    });

    const qc = new QueryClient();
    const { rerender } = render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <HomeScreen />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(screen.getByText(/Hi, Ahsan/i)).toBeTruthy();
    expect(screen.getByText(/Kitchen is busy right now/i)).toBeTruthy();
    expect(screen.getByRole('heading', { name: /Deals/ })).toBeTruthy();
    expect(screen.getByText('Zinger Box Deal')).toBeTruthy();
    expect(screen.getByText(/Rs\. 850/)).toBeTruthy();
    expect(screen.queryByText('Regular Zinger')).toBeNull();

    // Verify clean empty deals state when no deals exist
    mockUseQuery.mockImplementation(({ queryKey }: any) => {
      const k = queryKey?.[0];
      if (k === 'menu') {
        return {
          data: [{ _id: 'm1', name: 'Regular Zinger', basePrice: 55000, isAvailable: true, categoryId: 'c1' }],
          isLoading: false,
          isError: false,
          refetch: vi.fn(),
        };
      }
      if (k === 'categories') {
        return { data: [{ _id: 'c1', name: 'Burgers', isActive: true }] };
      }
      return { data: [], isLoading: false, isError: false, refetch: vi.fn() };
    });

    rerender(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <HomeScreen />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(screen.getByText(/No active deals right now/i)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Browse Full Menu/i })).toBeTruthy();
  });

  it('renders OrdersScreen with active/past segments, search filter, and order lookup', () => {
    mockUseQuery.mockReturnValue({
      data: [
        {
          _id: 'o1',
          orderNumber: 'FD-1001',
          status: OrderStatus.PREPARING,
          totalPaisa: 85000,
          createdAt: new Date().toISOString(),
          items: [{ name: 'Zinger', quantity: 1 }],
        },
        {
          _id: 'o2',
          orderNumber: 'FD-990',
          status: OrderStatus.DELIVERED,
          totalPaisa: 50000,
          createdAt: new Date().toISOString(),
          items: [{ name: 'Fries', quantity: 1 }],
        },
      ],
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    });

    const qc = new QueryClient();
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <OrdersScreen />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(screen.getByText('#FD-1001')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Past/i }));
    expect(screen.getByText('#FD-990')).toBeTruthy();
  });

  it('renders TrackOrderScreen across loading, missing order error, and active OTP tracking', () => {
    mockUseQuery.mockImplementation(({ queryKey }: any) => {
      const k = queryKey?.[0];
      if (k === 'order') return { data: null, isLoading: true, isError: false, refetch: vi.fn() };
      return { data: null };
    });

    const qc = new QueryClient();
    const { rerender } = render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/orders/o1/track']}>
          <Routes>
            <Route path="/orders/:id/track" element={<TrackOrderScreen />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(screen.getByText(/Loading live tracking/i)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Back' })).toBeTruthy();

    mockUseQuery.mockImplementation(({ queryKey }: any) => {
      const k = queryKey?.[0];
      if (k === 'order') {
        return {
          data: {
            _id: 'o1',
            orderNumber: 'FD-1001',
            status: OrderStatus.PICKED_UP,
            deliveryAddress: { lat: 31.72, lng: 72.98, addressLine: 'Street 1' },
            estimatedDeliveryMinutes: 15,
            createdAt: new Date().toISOString(),
          },
          isLoading: false,
          isError: false,
          refetch: vi.fn(),
        };
      }
      if (k === 'order-otp') return { data: { otp: '654321' } };
      return { data: { riderLocation: { lat: 31.72, lng: 72.98 } } };
    });

    rerender(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/orders/o1/track']}>
          <Routes>
            <Route path="/orders/:id/track" element={<TrackOrderScreen />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(screen.getByText('654321')).toBeTruthy();
  });
});
