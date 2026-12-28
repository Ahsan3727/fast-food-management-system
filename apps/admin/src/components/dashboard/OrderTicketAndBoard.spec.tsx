// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor, renderHook, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { OrderStatus } from '@fastfood/shared-types';
import { OrderTicket } from '@/components/OrderTicket';
import { AdminHeader } from '@/components/AdminHeader';
import { useOrderTransition } from '@/hooks/useOrderTransition';
import { queryKeys } from '@/api/queryKeys';
import api from '@/lib/api';

vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
}));

function LocationEcho() {
  const loc = useLocation();
  return <div data-testid="loc">{`${loc.pathname}${loc.search}`}</div>;
}

describe('Admin OrderTicket Layout & Optimistic Speed', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('keeps OrderTicket price non-wrapping and places Accept CTA in a full-width non-overflowing action row', () => {
    const onOpen = vi.fn();
    const onAction = vi.fn();
    const order = {
      _id: 'ord-1004',
      orderNumber: 'FD-1004',
      status: OrderStatus.PLACED,
      customerName: 'ij',
      totalPaisa: 70000,
      createdAt: new Date(Date.now() - 25 * 60_000).toISOString(),
      items: [
        { quantity: 1, nameSnapshot: 'Chocolate Brownie' },
        { quantity: 1, nameSnapshot: 'Zinger Burger' },
      ],
    };

    render(
      <OrderTicket
        order={order}
        onOpen={onOpen}
        nextStatus={OrderStatus.ACCEPTED}
        nextLabel="Accept"
        onAction={onAction}
      />,
    );

    const priceEl = screen.getByText('Rs. 700');
    expect(priceEl.style.whiteSpace).toBe('nowrap');

    const acceptBtn = screen.getByRole('button', { name: 'Accept' }) as HTMLButtonElement;
    expect(acceptBtn.style.width).toBe('100%');
    expect(priceEl.parentElement).not.toBe(acceptBtn.parentElement);

    fireEvent.click(acceptBtn);
    expect(onAction).toHaveBeenCalledWith('ord-1004', OrderStatus.ACCEPTED);
    expect(onOpen).not.toHaveBeenCalled();

    const ticket = screen.getByRole('button', { name: /Order #FD-1004/i });
    fireEvent.click(ticket);
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('optimistically moves board orders on transition and rolls back on failure', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const boardKey = queryKeys.orders.list({ board: true });
    qc.setQueryData(boardKey, [
      { _id: 'o1', orderNumber: 'FD-1', status: OrderStatus.PLACED },
    ]);
    qc.setQueryData(queryKeys.orders.placedCount, 1);

    let rejectPatch!: (err: Error) => void;
    vi.spyOn(api, 'patch').mockImplementation(
      () =>
        new Promise((_resolve, reject) => {
          rejectPatch = reject;
        }) as any,
    );

    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={qc}>{children}</QueryClientProvider>
    );

    const { result } = renderHook(() => useOrderTransition(), { wrapper });

    let pendingPromise!: Promise<any>;
    act(() => {
      pendingPromise = result.current
        .mutateAsync({ orderId: 'o1', status: OrderStatus.ACCEPTED })
        .catch(() => null);
    });

    await waitFor(() => {
      const cached = qc.getQueryData<any[]>(boardKey)!;
      expect(cached[0].status).toBe(OrderStatus.ACCEPTED);
      expect(qc.getQueryData<number>(queryKeys.orders.placedCount)).toBe(0);
    });

    act(() => {
      rejectPatch(new Error('Network down'));
    });
    await pendingPromise;

    await waitFor(() => {
      const rolledBack = qc.getQueryData<any[]>(boardKey)!;
      expect(rolledBack[0].status).toBe(OrderStatus.PLACED);
      expect(qc.getQueryData<number>(queryKeys.orders.placedCount)).toBe(1);
    });
  });

  it('navigates cleanly from self-contained AdminHeader search without parent state', () => {
    const searchRef = { current: null } as any;
    render(
      <MemoryRouter initialEntries={['/']}>
        <AdminHeader
          title="Live Operations Board"
          searchInputRef={searchRef}
          storeConfig={{ isOpen: true }}
          connectionState="live"
          placedCount={1}
          soundEnabled
          onToggleSound={vi.fn()}
          user={{ name: 'Manager', role: 'admin' }}
          themeChoice="dark"
          onSetThemeChoice={vi.fn()}
          onSignOut={vi.fn()}
        />
        <Routes>
          <Route path="*" element={<LocationEcho />} />
        </Routes>
      </MemoryRouter>,
    );

    const input = screen.getByPlaceholderText('Search... (Press /)');
    fireEvent.change(input, { target: { value: 'FD-1004' } });
    fireEvent.submit(input.closest('form')!);
    expect(screen.getByTestId('loc').textContent).toBe('/orders?search=FD-1004');
  });
});
