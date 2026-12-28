import { OrderStatus } from '@fastfood/shared-types';
import { OrderTicket } from '@/components/OrderTicket';

export type KanbanTab = 'new' | 'kitchen' | 'ready' | 'transit' | 'exceptions';

interface DashboardBoardViewProps {
  mobileTab: KanbanTab;
  onSelectMobileTab: (tab: KanbanTab) => void;
  placedOrders: any[];
  kitchenOrders: any[];
  readyOrders: any[];
  transitOrders: any[];
  exceptionOrders: any[];
  onSelectOrder: (orderId: string) => void;
  onAction: (orderId: string, status: OrderStatus) => void;
  loading: boolean;
}

export function DashboardBoardView({
  mobileTab,
  onSelectMobileTab,
  placedOrders,
  kitchenOrders,
  readyOrders,
  transitOrders,
  exceptionOrders,
  onSelectOrder,
  onAction,
  loading,
}: DashboardBoardViewProps) {
  const columns: Array<{
    key: KanbanTab;
    tabLabel: string;
    title: string;
    emptyText: string;
    orders: any[];
    dangerHighlight?: boolean;
  }> = [
    { key: 'new', tabLabel: 'New', title: 'New Orders', emptyText: 'No pending orders', orders: placedOrders },
    { key: 'kitchen', tabLabel: 'Kitchen', title: 'Kitchen Cooking', emptyText: 'Kitchen is clear', orders: kitchenOrders },
    { key: 'ready', tabLabel: 'Ready', title: 'Ready for Pickup', emptyText: 'No orders waiting for pickup', orders: readyOrders },
    { key: 'transit', tabLabel: 'Transit', title: 'On The Way', emptyText: 'No orders in delivery transit', orders: transitOrders },
    { key: 'exceptions', tabLabel: 'Exceptions', title: 'Exceptions', emptyText: 'No failed or cash issues', orders: exceptionOrders, dangerHighlight: true },
  ];

  return (
    <>
      <div className="kanban-mobile-tabs">
        {columns.map((col) => {
          const active = mobileTab === col.key;
          return (
            <button
              key={col.key}
              type="button"
              onClick={() => onSelectMobileTab(col.key)}
              style={{
                flex: '1 0 auto',
                padding: '8px 12px',
                borderRadius: 'var(--r-md)',
                background: col.dangerHighlight && active ? 'var(--danger-bg)' : active ? 'var(--chip-bg)' : 'var(--bg-sunken)',
                color: col.dangerHighlight && active ? 'var(--danger)' : active ? 'var(--chip-fg)' : 'var(--text)',
                border: '1px solid',
                borderColor: col.dangerHighlight && active ? 'var(--danger)' : active ? 'var(--action-bg)' : 'var(--border)',
                fontWeight: 700,
                fontSize: 13,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              {col.tabLabel} ({col.orders.length})
            </button>
          );
        })}
      </div>

      <div className="kanban-grid">
        {columns.map((col) => (
          <section
            key={col.key}
            className={`kanban-col ${mobileTab === col.key ? 'mobile-active' : ''}`}
            style={{
              border: col.dangerHighlight && col.orders.length > 0 ? '1px solid var(--danger)' : '1px solid var(--border)',
              borderTop: `3px solid ${
                col.key === 'new'
                  ? 'var(--action-bg)'
                  : col.key === 'kitchen'
                    ? 'var(--info)'
                    : col.key === 'ready'
                      ? 'var(--success)'
                      : col.key === 'transit'
                        ? 'var(--ember-400)'
                        : 'var(--danger)'
              }`,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, paddingBottom: 4, minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                <h2
                  style={{
                    fontSize: 13,
                    fontWeight: 800,
                    textTransform: 'uppercase',
                    letterSpacing: '0.5px',
                    margin: 0,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    color: col.dangerHighlight && col.orders.length > 0 ? 'var(--danger)' : undefined,
                  }}
                >
                  {col.title}
                </h2>
                {col.key === 'new' && col.orders.some((o) => (Date.now() - new Date(o.createdAt).getTime()) / 60000 >= 20) && (
                  <span className="animate-pulse" style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--danger-solid)', flexShrink: 0 }} title="Contains order waiting over 20m" />
                )}
              </div>
              <span
                style={{
                  fontSize: 12,
                  fontWeight: 800,
                  padding: '2px 8px',
                  borderRadius: 'var(--r-pill)',
                  flexShrink: 0,
                  background: col.orders.length > 0 && (col.key === 'new' || col.dangerHighlight) ? 'var(--danger-bg)' : 'var(--bg-surface)',
                  color: col.orders.length > 0 && (col.key === 'new' || col.dangerHighlight) ? 'var(--danger)' : 'var(--text-muted)',
                }}
              >
                {col.orders.length}
              </span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }}>
              {col.orders.length === 0 ? (
                <div style={{ padding: '32px 16px', textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
                  {col.emptyText}
                </div>
              ) : (
                col.orders.map((order) => (
                  <OrderTicket
                    key={order._id}
                    order={order}
                    onOpen={(o) => onSelectOrder(o._id)}
                    nextStatus={
                      col.key === 'new'
                        ? OrderStatus.ACCEPTED
                        : col.key === 'kitchen'
                          ? order.status === OrderStatus.ACCEPTED
                            ? OrderStatus.PREPARING
                            : OrderStatus.READY
                          : undefined
                    }
                    nextLabel={
                      col.key === 'new'
                        ? 'Accept'
                        : col.key === 'kitchen'
                          ? order.status === OrderStatus.ACCEPTED
                            ? 'Start Cooking'
                            : 'Mark Ready'
                          : undefined
                    }
                    onAction={col.key === 'new' || col.key === 'kitchen' ? (id, st) => onAction(id, st) : undefined}
                    loading={loading}
                  />
                ))
              )}
            </div>
          </section>
        ))}
      </div>
    </>
  );
}
