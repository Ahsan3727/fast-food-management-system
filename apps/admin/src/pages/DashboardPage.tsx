import { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import api from '@/lib/api';
import { queryKeys } from '@/api/queryKeys';
import { unwrapList } from '@/api/unwrap';
import { useOrderTransition } from '@/hooks/useOrderTransition';
import { OrderStatus } from '@fastfood/shared-types';
import { formatMoneyCompact } from '@fastfood/utils';
import { OrderDrawer } from '@/components/OrderDrawer';
import { PageHeader } from '@/components/ui/PageHeader';
import { ErrorState } from '@/components/ui/ErrorState';
import { Icon } from '@/components/Icon';
import { DashboardTableView } from '@/components/dashboard/DashboardTableView';
import { DashboardBoardView, type KanbanTab } from '@/components/dashboard/DashboardBoardView';

type ViewMode = 'board' | 'table';

export default function DashboardPage() {
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [mobileTab, setMobileTab] = useState<KanbanTab>('new');
  const [viewMode, setViewMode] = useState<ViewMode>('board');

  const transitionMutation = useOrderTransition();

  const {
    data: rawOrders,
    isError: ordersError,
    refetch: refetchOrders,
  } = useQuery({
    queryKey: queryKeys.orders.list({ board: true }),
    queryFn: async () => {
      const res = await api.get('/orders/active');
      return unwrapList(res.data);
    },
    staleTime: 8_000,
    refetchInterval: 10_000,
  });

  const { data: todaySummary } = useQuery<{
    todayOrdersCount: number;
    todayDeliveredCount: number;
    todayRevenuePaisa: number;
    activeOrdersCount: number;
  }>({
    queryKey: ['today-summary'],
    queryFn: () => api.get('/orders/today-summary').then((r) => r.data),
    staleTime: 15_000,
  });

  const { data: rawRiders } = useQuery({
    queryKey: queryKeys.riders.all,
    queryFn: async () => {
      const res = await api.get('/users?role=rider');
      return unwrapList(res.data);
    },
    staleTime: 30_000,
  });

  const orders: any[] = useMemo(() => unwrapList(rawOrders), [rawOrders]);
  const riders: any[] = useMemo(() => unwrapList(rawRiders), [rawRiders]);
  const onlineRiders = useMemo(() => riders.filter((r) => r.isOnline), [riders]);

  const selectedOrder = useMemo(
    () => orders.find((o) => o._id === selectedOrderId) || null,
    [orders, selectedOrderId],
  );

  const todayStr = useMemo(() => new Date().toDateString(), []);
  const todayOrders = useMemo(
    () => orders.filter((o) => new Date(o.createdAt).toDateString() === todayStr),
    [orders, todayStr],
  );

  const todayRevenue = useMemo(
    () =>
      todaySummary?.todayRevenuePaisa ??
      todayOrders
        .filter((o) => o.status === OrderStatus.DELIVERED)
        .reduce((sum, o) => sum + (o.totalPaisa || 0), 0),
    [todaySummary, todayOrders],
  );
  const todayDeliveredCount =
    todaySummary?.todayDeliveredCount ??
    todayOrders.filter((o) => o.status === OrderStatus.DELIVERED).length;
  const todayTotalCount = todaySummary?.todayOrdersCount ?? todayOrders.length;

  const filteredOrders = useMemo(() => {
    if (!search.trim()) return orders;
    const term = search.toLowerCase();
    return orders.filter(
      (o) =>
        o.orderNumber?.toLowerCase().includes(term) ||
        o.customerName?.toLowerCase().includes(term) ||
        o.customerPhone?.toLowerCase().includes(term),
    );
  }, [orders, search]);

  const { placedOrders, kitchenOrders, readyOrders, transitOrders, exceptionOrders } = useMemo(() => {
    const placed: any[] = [];
    const kitchen: any[] = [];
    const ready: any[] = [];
    const transit: any[] = [];
    const exceptions: any[] = [];

    for (const o of filteredOrders) {
      if (o.status === OrderStatus.PLACED) placed.push(o);
      else if (o.status === OrderStatus.ACCEPTED || o.status === OrderStatus.PREPARING) kitchen.push(o);
      else if (o.status === OrderStatus.READY) ready.push(o);
      else if (o.status === OrderStatus.RIDER_ASSIGNED || o.status === OrderStatus.PICKED_UP) transit.push(o);

      if (o.status === OrderStatus.DELIVERY_FAILED || o.cashException?.status === 'open') {
        exceptions.push(o);
      }
    }

    return {
      placedOrders: placed,
      kitchenOrders: kitchen,
      readyOrders: ready,
      transitOrders: transit,
      exceptionOrders: exceptions,
    };
  }, [filteredOrders]);

  const handleAction = async (orderId: string, status: OrderStatus, note?: string) => {
    await transitionMutation.mutateAsync({ orderId, status, note });
  };

  if (ordersError) {
    return (
      <div className="page">
        <PageHeader title="Live Operations Board" subtitle="Real-time kitchen and fleet dispatch" />
        <ErrorState
          title="Failed to load live board"
          message="Could not retrieve current orders. Please check your connection."
          onRetry={() => refetchOrders()}
        />
      </div>
    );
  }

  return (
    <div className="page">
      <PageHeader
        title="Live Operations Board"
        subtitle="Real-time kitchen management and active fleet dispatch"
        updatedAt="just now"
        actions={
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)', flexWrap: 'wrap' }}>
            <div
              role="radiogroup"
              aria-label="View layout switcher"
              style={{ display: 'inline-flex', background: 'var(--bg-sunken)', borderRadius: 'var(--pill-radius, 999px)', padding: 3, border: '1px solid var(--border)' }}
            >
              {(['board', 'table'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  role="radio"
                  aria-checked={viewMode === mode}
                  onClick={() => setViewMode(mode)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '6px 14px',
                    borderRadius: 'var(--pill-radius, 999px)',
                    border: 'none',
                    background: viewMode === mode ? 'var(--action-bg)' : 'transparent',
                    color: viewMode === mode ? 'var(--action-fg)' : 'var(--text-muted)',
                    fontWeight: viewMode === mode ? 700 : 500,
                    fontSize: 13,
                    cursor: 'pointer',
                    boxShadow: viewMode === mode ? 'var(--shadow-1)' : 'none',
                    transition: 'background var(--dur-fast), color var(--dur-fast), box-shadow var(--dur-fast)',
                  }}
                >
                  <Icon name={mode === 'board' ? 'grid' : 'list'} size={14} />
                  <span>{mode === 'board' ? 'Board' : 'Table'}</span>
                </button>
              ))}
            </div>

            <div style={{ position: 'relative', flex: '1 1 200px', maxWidth: 260, minWidth: 160 }}>
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search orders…"
                className="input"
                style={{ paddingLeft: 34, height: 36, fontSize: 13 }}
              />
              <Icon name="search" size={14} style={{ position: 'absolute', left: 10, top: 11, color: 'var(--text-subtle)' }} />
            </div>
          </div>
        }
      />

      <div className="stat-grid">
        <div className="stat-card">
          <div className="stat-label">Today's Revenue</div>
          <div className="stat-value" style={{ color: 'var(--action-bg)' }}>
            {formatMoneyCompact(todayRevenue)}
          </div>
          <div className="stat-delta delta-up">
            {todayDeliveredCount} delivered of {todayTotalCount} today
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-label">Needs Action</div>
          <div className="stat-value" style={{ color: placedOrders.length > 0 ? 'var(--danger)' : 'var(--text)' }}>
            {placedOrders.length}
          </div>
          <div className="stat-delta" style={{ color: placedOrders.length > 0 ? 'var(--danger)' : 'var(--success)' }}>
            {placedOrders.length > 0 ? 'New orders awaiting accept' : 'All orders accepted'}
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-label">Kitchen In-Progress</div>
          <div className="stat-value">{kitchenOrders.length}</div>
          <div className="stat-delta delta-up">Accepted & preparing</div>
        </div>

        <div className="stat-card">
          <div className="stat-label">Online Fleet</div>
          <div className="stat-value" style={{ color: 'var(--success)' }}>
            {onlineRiders.length}
          </div>
          <div className="stat-delta delta-up">of {riders.length} registered riders</div>
        </div>
      </div>

      {viewMode === 'table' ? (
        <DashboardTableView
          orders={filteredOrders}
          onSelectOrder={setSelectedOrderId}
          onAction={(id, status) => void handleAction(id, status)}
          loading={transitionMutation.isPending}
        />
      ) : (
        <DashboardBoardView
          mobileTab={mobileTab}
          onSelectMobileTab={setMobileTab}
          placedOrders={placedOrders}
          kitchenOrders={kitchenOrders}
          readyOrders={readyOrders}
          transitOrders={transitOrders}
          exceptionOrders={exceptionOrders}
          onSelectOrder={setSelectedOrderId}
          onAction={(id, status) => void handleAction(id, status)}
          loading={transitionMutation.isPending}
        />
      )}

      <OrderDrawer
        order={selectedOrder}
        onClose={() => setSelectedOrderId(null)}
        onTransition={handleAction}
      />
    </div>
  );
}
