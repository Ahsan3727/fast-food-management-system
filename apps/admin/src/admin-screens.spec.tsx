// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { OrderStatus } from '@fastfood/shared-types';
import DashboardPage from './pages/DashboardPage';
import OrdersPage from './pages/OrdersPage';
import MenuPage from './pages/MenuPage';
import RidersPage from './pages/RidersPage';
import CustomersPage from './pages/CustomersPage';
import LoginPage from './pages/LoginPage';
import AnalyticsPage from './pages/AnalyticsPage';
import { useAdminStore } from './store/admin.store';

vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
}));

vi.mock('./components/OrderDrawer', () => ({ OrderDrawer: () => null }));
vi.mock('./components/menu/MenuItemFormDrawer', () => ({ MenuItemFormDrawer: () => null }));
vi.mock('./components/riders/FleetMapPanel', () => ({ FleetMapPanel: () => <div /> }));
vi.mock('./components/riders/RiderModals', () => ({
  AddStaffModal: () => null,
  RiderSalaryModal: () => null,
}));
vi.mock('./components/ui/SettleDialog', () => ({ SettleDialog: () => null }));
vi.mock('./components/ui/ScanSettlementDialog', () => ({ ScanSettlementDialog: () => null }));
vi.mock('./components/ui/SuspendDialog', () => ({ SuspendDialog: () => null }));
vi.mock('./components/ui/ConfirmDialog', () => ({ ConfirmDialog: () => null }));
vi.mock('./components/AnalyticsCharts', () => ({ AnalyticsCharts: () => <div data-testid="charts" /> }));
vi.mock('./components/ReconciliationPanel', () => ({ ReconciliationPanel: () => <div /> }));

const mockUseQuery = vi.fn();
vi.mock('@tanstack/react-query', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@tanstack/react-query')>();
  return {
    ...actual,
    useQuery: (...args: any[]) => mockUseQuery(...args),
  };
});

describe('Admin Pages Coverage Suite (WP-12)', () => {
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
    mockUseQuery.mockImplementation(({ queryKey }: any) => {
      const k = String(queryKey?.[0] ?? '');
      if (k === 'today-summary') {
        return {
          data: { todayOrdersCount: 12, todayDeliveredCount: 10, todayRevenuePaisa: 450000, activeOrdersCount: 2 },
        };
      }
      if (k.includes('orders')) {
        if (queryKey?.[1]?.analyticsRange) {
          return {
            data: {
              rangeDays: 30,
              timezone: 'Asia/Karachi',
              summary: { totalRevenuePaisa: 450000, deliveredCount: 10, totalOrdersCount: 12, avgOrderValuePaisa: 45000 },
              revenueTrend: [{ isoDate: '2026-12-23', date: 'Dec 23', revenuePaisa: 450000, orders: 10 }],
              statusBreakdown: [{ status: OrderStatus.DELIVERED, count: 10 }],
              hourlyBreakdown: [{ hour: '20:00', orders: 4 }],
              topItems: [{ menuItemId: 'm1', name: 'Zinger', qty: 8, revenuePaisa: 400000 }],
            },
            isError: false,
            refetch: vi.fn(),
            dataUpdatedAt: Date.now(),
          };
        }
        return {
          data: {
            items: [
              {
                _id: 'o1',
                orderNumber: 'FD-301',
                status: OrderStatus.PLACED,
                customerName: 'Usman',
                totalPaisa: 85000,
                items: [{ quantity: 1, name: 'Zinger' }],
                createdAt: new Date().toISOString(),
              },
            ],
            total: 1,
          },
          isError: false,
          refetch: vi.fn(),
        };
      }
      if (k.includes('riders')) {
        return {
          data: [{ _id: 'r1', name: 'Ali', phone: '+923001112233', isOnline: true, unsettledCashPaisa: 25000, totalDeliveries: 5 }],
          isError: false,
          refetch: vi.fn(),
        };
      }
      if (k.includes('customers')) {
        return {
          data: { items: [{ _id: 'c1', name: 'Sara', phone: '+923009998877', loyaltyPointsBalance: 40 }], total: 1 },
          isError: false,
          refetch: vi.fn(),
        };
      }
      if (k.includes('menu')) {
        return {
          data: [{ _id: 'm1', name: 'Zinger', basePrice: 55000, isAvailable: true, categoryId: 'cat1' }],
          isError: false,
          refetch: vi.fn(),
        };
      }
      return { data: [], isError: false, refetch: vi.fn() };
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('renders DashboardPage, OrdersPage, MenuPage, RidersPage, CustomersPage, AnalyticsPage, and LoginPage', () => {
    const qc = new QueryClient();
    const wrap = (node: React.ReactNode) => (
      <QueryClientProvider client={qc}>
        <MemoryRouter>{node}</MemoryRouter>
      </QueryClientProvider>
    );

    render(wrap(<DashboardPage />));
    expect(screen.getByText(/Live Operations Board/i)).toBeTruthy();
    cleanup();

    render(wrap(<OrdersPage />));
    expect(screen.getByText(/Order Directory/i)).toBeTruthy();
    cleanup();

    render(wrap(<MenuPage />));
    expect(screen.getByText(/Menu & Inventory/i)).toBeTruthy();
    cleanup();

    render(wrap(<RidersPage />));
    expect(screen.getByText(/Fleet & Dispatch/i)).toBeTruthy();
    cleanup();

    render(wrap(<CustomersPage />));
    expect(screen.getByText(/Customer Directory/i)).toBeTruthy();
    cleanup();

    render(wrap(<AnalyticsPage />));
    expect(screen.getByText(/Performance Analytics/i)).toBeTruthy();
    cleanup();

    render(wrap(<LoginPage />));
    fireEvent.click(screen.getByRole('button', { name: /Forgot password/i }));
    expect(screen.getByText('Reset Password')).toBeTruthy();
  });
});
