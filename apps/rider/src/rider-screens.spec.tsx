// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { OrderStatus } from '@fastfood/shared-types';
import { DashboardDutySection } from './components/DashboardDutySection';
import { SlideToConfirm } from './components/SlideToConfirm';
import { DeliveryRequestSheet } from './components/DeliveryRequestSheet';
import DashboardScreen from './screens/DashboardScreen';
import EarningsScreen from './screens/EarningsScreen';
import LoginScreen from './screens/LoginScreen';
import OrderAssignedScreen from './screens/OrderAssignedScreen';
import ProfileScreen from './screens/ProfileScreen';

vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
}));

vi.mock('./components/ConnectionBanner', () => ({
  ConnectionBanner: () => <div data-testid="rider-conn-banner" />,
}));

vi.mock('./components/RiderBottomNav', () => ({
  default: () => <nav data-testid="rider-bottom-nav" />,
}));

vi.mock('./components/order-assigned/RiderOrderMap', () => ({
  RiderOrderMap: () => <div data-testid="rider-order-map" />,
}));

Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: vi.fn().mockImplementation((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })),
});

let mockOrderStatus: OrderStatus = OrderStatus.PICKED_UP;

vi.mock('@tanstack/react-query', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@tanstack/react-query')>();
  return {
    ...actual,
    useQuery: vi.fn(({ queryKey }: any) => {
      const k = queryKey?.[0];
      if (k === 'rider-dashboard') {
        return {
          data: {
            isOnline: false,
            unsettledCashPaisa: 120000,
            totalDeliveries: 22,
            fixedSalaryPaisa: 3500000,
            ratingAvg: 4.9,
            ratingCount: 15,
          },
        };
      }
      if (k === 'rider-settlement-qr') {
        return { data: { token: 'signed.settlement.qr.token' } };
      }
      if (k === 'rider-available-orders') {
        return { data: [] };
      }
      if (k === 'order') {
        return {
          data: {
            _id: 'ord-1',
            orderNumber: 'FD-500',
            status: mockOrderStatus,
            totalPaisa: 90000,
            customer: { name: 'Sara', phone: '+923001112233' },
            items: [{ quantity: 1, name: 'Burger' }],
            deliveryAddress: { addressLine: 'Street 1, Chiniot', lat: 31.72, lng: 72.98 },
          },
          isLoading: false,
          isError: false,
          refetch: vi.fn(),
        };
      }
      return { data: null };
    }),
  };
});

describe('Rider Screens, Duty Controls, Earnings Ledger & Delivery Flow (WP-12)', () => {
  beforeEach(() => {
    mockOrderStatus = OrderStatus.PICKED_UP;
    cleanup();
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('toggles between Offline CTA and Online active dispatch state cleanly', () => {
    const onToggle = vi.fn();
    const { rerender } = render(
      <DashboardDutySection
        isOnline={false}
        onToggleOnline={onToggle}
        totalDeliveries={14}
        unsettledCash={75000}
      />,
    );

    expect(screen.getByText('14')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Go Online Now/i }));
    expect(onToggle).toHaveBeenCalledTimes(1);

    rerender(
      <DashboardDutySection
        isOnline
        onToggleOnline={onToggle}
        totalDeliveries={14}
        unsettledCash={0}
      />,
    );
    expect(screen.getByText(/Ready for Deliveries/i)).toBeTruthy();
  });

  it('confirms SlideToConfirm via keyboard activation and ignores disabled state', () => {
    const onConfirm = vi.fn();
    const { rerender } = render(<SlideToConfirm label="Slide Pickup" onConfirm={onConfirm} />);
    fireEvent.keyDown(screen.getByRole('slider'), { key: 'Enter' });
    expect(onConfirm).toHaveBeenCalledTimes(1);

    rerender(<SlideToConfirm label="Disabled Slide" onConfirm={onConfirm} disabled />);
    fireEvent.keyDown(screen.getByRole('slider'), { key: ' ' });
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('renders DeliveryRequestSheet with expiresAt countdown and accept/decline buttons', () => {
    const onAccept = vi.fn();
    const onDecline = vi.fn();
    render(
      <DeliveryRequestSheet
        request={{
          orderId: 'o1',
          orderNumber: 'FD-77',
          totalPaisa: 60000,
          expiresAt: new Date(Date.now() + 30_000).toISOString(),
        }}
        onAccept={onAccept}
        onDecline={onDecline}
      />,
    );

    expect(screen.getAllByText(/#FD-77/).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: /Accept/i }));
    expect(onAccept).toHaveBeenCalledTimes(1);
  });

  it('renders Rider LoginScreen, DashboardScreen, EarningsScreen, ProfileScreen, and OrderAssignedScreen', () => {
    const qc = new QueryClient();
    const wrap = (node: React.ReactNode) => (
      <QueryClientProvider client={qc}>
        <MemoryRouter>{node}</MemoryRouter>
      </QueryClientProvider>
    );

    render(wrap(<LoginScreen />));
    expect(screen.getByText('Rider Portal')).toBeTruthy();
    cleanup();

    render(wrap(<DashboardScreen />));
    expect(screen.getAllByText(/You are Offline/i).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Refresh page' })).toBeTruthy();
    cleanup();

    render(wrap(<EarningsScreen />));
    expect(screen.getByText(/Rs\. 1,200/i)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Refresh page' })).toBeTruthy();
    cleanup();

    render(wrap(<ProfileScreen />));
    expect(screen.getByText(/Change Password/i)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Refresh page' })).toBeTruthy();
    cleanup();

    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/order/ord-1']}>
          <Routes>
            <Route path="/order/:id" element={<OrderAssignedScreen />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(screen.getByText(/FD-500/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Refresh page' })).toBeTruthy();
  });

  it('auto-exits OrderAssignedScreen back to Dashboard when active order transitions externally to DELIVERED', () => {
    const qc = new QueryClient();
    let bump!: () => void;
    function ScreenHarness() {
      const [, setTick] = React.useState(0);
      bump = () => setTick((n) => n + 1);
      return <OrderAssignedScreen />;
    }

    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/order/ord-1']}>
          <Routes>
            <Route path="/" element={<div data-testid="rider-home-route">Home</div>} />
            <Route path="/order/:id" element={<ScreenHarness />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(screen.getByText(/FD-500/)).toBeTruthy();

    mockOrderStatus = OrderStatus.DELIVERED;
    act(() => bump());
    expect(screen.getByTestId('rider-home-route')).toBeTruthy();
  });
});
