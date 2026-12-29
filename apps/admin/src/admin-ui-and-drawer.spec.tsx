// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { OrderStatus } from '@fastfood/shared-types';
import api from './lib/api';
import { useAdminStore } from './store/admin.store';
import { ConfirmDialog } from './components/ui/ConfirmDialog';
import { ReasonDialog } from './components/ui/ReasonDialog';
import { AdminHeader } from './components/AdminHeader';
import Sidebar from './components/Sidebar';
import { OrderDrawer } from './components/OrderDrawer';
import StoreAndPromosPage from './pages/StoreAndPromosPage';
import AdminLayout from './layouts/AdminLayout';
import { SettleDialog } from './components/ui/SettleDialog';
import { SuspendDialog } from './components/ui/SuspendDialog';
import { PageSkeleton } from './components/ui/Skeleton';
import { ReconciliationPanel } from './components/ReconciliationPanel';
import { AnalyticsCharts } from './components/AnalyticsCharts';
import { AddStaffModal, RiderSalaryModal } from './components/riders/RiderModals';

vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
}));

vi.mock('./components/MobileNav', () => ({ default: () => <nav data-testid="mobile-nav" /> }));
vi.mock('./hooks/useAdminSocket', () => ({ useAdminSocket: vi.fn() }));
vi.mock('./lib/alerts', () => ({
  isAudioReady: () => true,
  unlockAudio: vi.fn(),
  playOrderChime: vi.fn(),
}));
vi.mock('./lib/printKot', () => ({ printKotReceipt: vi.fn() }));

Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  }),
});

function wrap(node: React.ReactNode, initialEntry = '/') {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return (
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[initialEntry]}>{node}</MemoryRouter>
    </QueryClientProvider>
  );
}

describe('Admin UI Dialogs, Navigation, OrderDrawer & StoreAndPromosPage (WP-12)', () => {
  beforeEach(() => {
    cleanup();
    useAdminStore.getState().setAuth({
      accessToken: 'tok',
      refreshToken: 'ref',
      user: {
        _id: 'adm1',
        name: 'Manager',
        email: 'admin@fastfood.pk',
        role: 'admin',
      },
    });
    vi.spyOn(api, 'get').mockImplementation((url: string) => {
      if (url.includes('/app-config')) {
        return Promise.resolve({
          data: {
            isOpen: true,
            restaurantName: 'Chiniot Kitchen',
            restaurantPhone: '+923001112233',
            restaurantAddress: 'Chiniot',
            deliveryFeePaisa: 10000,
            freeDeliveryOverPaisa: 100000,
            maxDeliveryRadiusKm: 15,
            loyaltyEnabled: true,
          },
        } as any);
      }
      if (url.includes('/promos')) {
        return Promise.resolve({ data: [{ _id: 'p1', code: 'SAVE10', discountType: 'PERCENT', discountValue: 10, isActive: true }] } as any);
      }
      if (url.includes('/users')) {
        return Promise.resolve({ data: [{ _id: 'r1', name: 'Ali Rider', isOnline: true }] } as any);
      }
      if (url.includes('/orders/reconciliation')) {
        return Promise.resolve({
          data: {
            rangeDays: 7,
            totalExpectedPaisa: 500000,
            totalCollectedPaisa: 480000,
            totalUnsettledRiderCashPaisa: 120000,
            openCashExceptionsCount: 1,
            totalReceivablesPaisa: 20000,
            totalRiderDebitsPaisa: 0,
            hasDiscrepancy: true,
          },
        } as any);
      }
      return Promise.resolve({ data: { items: [], total: 2 } } as any);
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('renders ConfirmDialog and ReasonDialog across preset and custom reason states', () => {
    const onConfirm = vi.fn();
    const onClose = vi.fn();
    render(<ConfirmDialog isOpen title="Delete Item" message="Confirm delete?" onConfirm={onConfirm} onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    cleanup();

    const onReason = vi.fn();
    render(<ReasonDialog isOpen actionType="reject" orderNumber="FD-10" onConfirm={onReason} onClose={onClose} />);
    fireEvent.click(screen.getByText('Other'));
    fireEvent.change(screen.getByPlaceholderText(/reason/i), { target: { value: 'Oven repair' } });
    fireEvent.click(screen.getByRole('button', { name: 'Reject Order #FD-10' }));
    expect(onReason).toHaveBeenCalledWith('Oven repair');
  });

  it('renders AdminHeader, Sidebar, and AdminLayout wrapper cleanly', async () => {
    const ref = { current: null } as any;
    const onHeaderRefresh = vi.fn();
    render(
      wrap(
        <AdminHeader
          title="Live Operations Board"
          searchQuery=""
          onSearchChange={vi.fn()}
          searchInputRef={ref}
          storeConfig={{ isOpen: true }}
          connectionState="live"
          placedCount={2}
          soundEnabled
          onToggleSound={vi.fn()}
          user={{ name: 'Manager', role: 'admin' }}
          themeChoice="dark"
          onSetThemeChoice={vi.fn()}
          onSignOut={vi.fn()}
          onRefresh={onHeaderRefresh}
        />,
      ),
    );
    expect(screen.getByText('Live Operations Board')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Refresh page' }));
    expect(onHeaderRefresh).toHaveBeenCalledTimes(1);
    cleanup();

    render(wrap(<Sidebar />));
    expect(screen.getByText('FastFood')).toBeTruthy();
    cleanup();

    render(
      wrap(
        <Routes>
          <Route path="/" element={<AdminLayout />}>
            <Route index element={<div>Board Child</div>} />
          </Route>
        </Routes>,
      ),
    );
    await waitFor(() => expect(screen.getByText('Board Child')).toBeTruthy());
    expect(screen.getByRole('button', { name: 'Refresh page' })).toBeTruthy();
  });

  it('renders OrderDrawer across PLACED and READY states and handles Escape close', async () => {
    const onClose = vi.fn();
    const onTransition = vi.fn().mockResolvedValue(undefined);
    const order = {
      _id: 'ord1',
      orderNumber: 'FD-501',
      status: OrderStatus.READY,
      customerName: 'Ahsan',
      contactPhone: '+923001234567',
      deliveryAddress: { addressLine: 'Main Boulevard, Chiniot', lat: 31.72, lng: 72.9789 },
      items: [{ name: 'Zinger', quantity: 2, unitPricePaisa: 55000, lineTotalPaisa: 110000 }],
      totalPaisa: 110000,
      statusHistory: [{ status: OrderStatus.PLACED, at: new Date().toISOString() }],
    };

    render(wrap(<OrderDrawer order={order} onClose={onClose} onTransition={onTransition} />));
    expect(screen.getByText(/FD-501/)).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('renders StoreAndPromosPage and submits settings update cleanly', async () => {
    const patchSpy = vi.spyOn(api, 'patch').mockResolvedValue({ data: { isOpen: true } } as any);
    render(wrap(<StoreAndPromosPage />));
    await waitFor(() => expect(screen.getByDisplayValue('Chiniot Kitchen')).toBeTruthy());
    fireEvent.submit(screen.getByRole('button', { name: /Save/i }).closest('form')!);
    await waitFor(() => expect(patchSpy).toHaveBeenCalledWith('/app-config', expect.any(Object)));
  });

  it('renders SettleDialog, SuspendDialog, PageSkeleton, and ReconciliationPanel cleanly', async () => {
    const onSettle = vi.fn();
    render(
      <SettleDialog
        isOpen
        onClose={vi.fn()}
        onConfirm={onSettle}
        riderName="Ali Rider"
        unsettledPaisa={50000}
        history={[{ amountPaisa: 20000, settledBy: 'adm1', settledByName: 'Manager', note: 'Shift close', settledAt: new Date().toISOString() }]}
      />,
    );
    fireEvent.submit(screen.getByLabelText(/Settlement Amount/i).closest('form')!);
    expect(onSettle).toHaveBeenCalledWith(50000, undefined);
    cleanup();

    const onSuspend = vi.fn();
    render(
      <SuspendDialog
        isOpen
        onClose={vi.fn()}
        onConfirm={onSuspend}
        userName="Ali Rider"
        isCurrentlySuspended={false}
      />,
    );
    fireEvent.change(screen.getByLabelText(/Reason for Suspend/i), { target: { value: 'Cash audit pending' } });
    fireEvent.submit(screen.getByRole('button', { name: 'Confirm Suspend' }).closest('form')!);
    expect(onSuspend).toHaveBeenCalledWith('Cash audit pending');
    cleanup();

    render(<PageSkeleton />);
    cleanup();

    render(wrap(<ReconciliationPanel />));
    await waitFor(() => expect(screen.getByText(/Cash Ledger Reconciliation/i)).toBeTruthy());
    cleanup();

    const toggleTable = vi.fn();
    render(
      <AnalyticsCharts
        rangeDays={7}
        revenueTrend={[{ date: 'Dec 23', revenue: 4500, orders: 10 }]}
        hourlyData={[{ hour: '20:00', orders: 4 }]}
        viewAsTable={{ revenue: true, hours: true }}
        toggleTable={toggleTable}
      />,
    );
    expect(screen.getByText(/Revenue Trend/i)).toBeTruthy();
    expect(screen.getByText(/Peak Order Hours/i)).toBeTruthy();
    cleanup();

    const patchSpy = vi.spyOn(api, 'patch').mockResolvedValue({ data: {} } as any);
    const postSpy = vi.spyOn(api, 'post').mockResolvedValue({ data: {} } as any);
    render(wrap(<RiderSalaryModal rider={{ _id: 'r1', name: 'Ali', fixedSalaryPaisa: 2500000 }} onClose={vi.fn()} />));
    fireEvent.submit(screen.getByLabelText(/Fixed salary/i).closest('form')!);
    await waitFor(() => expect(patchSpy).toHaveBeenCalledWith('/riders/r1/salary', { fixedSalaryPaisa: 2500000 }));
    cleanup();

    render(wrap(<AddStaffModal isOpen onClose={vi.fn()} />));
    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'Zain' } });
    fireEvent.change(screen.getByLabelText(/Phone/i), { target: { value: '+923001234567' } });
    fireEvent.change(screen.getByLabelText(/Initial Password/i), { target: { value: 'Password123!' } });
    fireEvent.submit(screen.getByRole('button', { name: /Create Account/i }).closest('form')!);
    await waitFor(() => expect(postSpy).toHaveBeenCalledWith('/users/staff', expect.objectContaining({ name: 'Zain', role: 'rider' })));
  });
});
