import { OrderStatus } from '@fastfood/shared-types';
import { formatMoneyCompact } from '@fastfood/utils';
import { Icon } from '@/components/Icon';
import { StatusBadge } from '@/components/StatusBadge';

function getOrderAgeMinutes(dateStr: string) {
  const diffMs = Date.now() - new Date(dateStr).getTime();
  return Math.max(0, Math.floor(diffMs / 60000));
}

interface DashboardTableViewProps {
  orders: any[];
  onSelectOrder: (orderId: string) => void;
  onAction: (orderId: string, status: OrderStatus) => void;
  loading: boolean;
}

export function DashboardTableView({
  orders,
  onSelectOrder,
  onAction,
  loading,
}: DashboardTableViewProps) {
  return (
    <div
      className="card"
      style={{
        padding: 0,
        overflowX: 'auto',
        border: '1px solid var(--border)',
        borderRadius: 'var(--r-lg)',
      }}
    >
      <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: 13 }}>
        <thead>
          <tr
            style={{
              background: 'var(--bg-sunken)',
              borderBottom: '1px solid var(--border)',
              color: 'var(--text-subtle)',
              fontSize: 11,
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '0.04em',
              height: 40,
            }}
          >
            <th style={{ padding: '8px 16px' }}>Order #</th>
            <th style={{ padding: '8px 16px' }}>Customer</th>
            <th style={{ padding: '8px 16px' }}>Items</th>
            <th style={{ padding: '8px 16px' }}>Age</th>
            <th style={{ padding: '8px 16px' }}>Total</th>
            <th style={{ padding: '8px 16px' }}>Status</th>
            <th style={{ padding: '8px 16px', textAlign: 'right' }}>Action</th>
          </tr>
        </thead>
        <tbody>
          {orders.length === 0 ? (
            <tr>
              <td colSpan={7} style={{ textAlign: 'center', padding: '48px 16px', color: 'var(--text-muted)', fontSize: 14 }}>
                No orders matching search
              </td>
            </tr>
          ) : (
            orders.map((order) => {
              const ageMins = getOrderAgeMinutes(order.createdAt);
              const isRed = ageMins >= 20;
              const isAmber = ageMins >= 10 && ageMins < 20;
              const ageColor = isRed ? 'var(--danger)' : isAmber ? 'var(--warning)' : 'var(--text-muted)';

              const items = order.items ?? [];
              const itemsSummary =
                items.length > 0
                  ? `${items.slice(0, 2).map((it: any) => `${it.quantity}× ${it.nameSnapshot || it.name}`).join(', ')}${
                      items.length > 2 ? ` +${items.length - 2} more` : ''
                    }`
                  : 'Standard order';

              let nextStatus: OrderStatus | undefined;
              let nextLabel: string | undefined;
              if (order.status === OrderStatus.PLACED) {
                nextStatus = OrderStatus.ACCEPTED;
                nextLabel = 'Accept';
              } else if (order.status === OrderStatus.ACCEPTED) {
                nextStatus = OrderStatus.PREPARING;
                nextLabel = 'Start Cooking';
              } else if (order.status === OrderStatus.PREPARING) {
                nextStatus = OrderStatus.READY;
                nextLabel = 'Mark Ready';
              }

              return (
                <tr
                  key={order._id}
                  onClick={() => onSelectOrder(order._id)}
                  style={{ borderBottom: '1px solid var(--border)', cursor: 'pointer', transition: 'background var(--dur-fast)', height: 48 }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.background = 'var(--bg-sunken)';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = 'transparent';
                  }}
                >
                  <td style={{ padding: '10px 16px', fontWeight: 800, fontVariantNumeric: 'tabular-nums', color: 'var(--text)', whiteSpace: 'nowrap' }}>
                    #{order.orderNumber}
                  </td>
                  <td style={{ padding: '10px 16px' }}>
                    <div style={{ fontWeight: 600, color: 'var(--text)' }}>{order.customerName || 'Walk-in Customer'}</div>
                    {order.customerPhone && (
                      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{order.customerPhone}</div>
                    )}
                  </td>
                  <td style={{ padding: '10px 16px', maxWidth: 260 }}>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {itemsSummary}
                    </div>
                  </td>
                  <td style={{ padding: '10px 16px' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontWeight: 700, fontSize: 12, color: ageColor, fontVariantNumeric: 'tabular-nums' }}>
                      <Icon name="clock" size={13} />
                      <span>{ageMins}m</span>
                    </span>
                  </td>
                  <td style={{ padding: '10px 16px', fontWeight: 800, fontVariantNumeric: 'tabular-nums', color: 'var(--text)', whiteSpace: 'nowrap' }}>
                    {formatMoneyCompact(order.totalPaisa)}
                  </td>
                  <td style={{ padding: '10px 16px', whiteSpace: 'nowrap' }}>
                    <StatusBadge status={order.status} size="sm" />
                  </td>
                  <td style={{ padding: '10px 16px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                    {nextStatus && nextLabel ? (
                      <button
                        type="button"
                        disabled={loading}
                        onClick={(e) => {
                          e.stopPropagation();
                          onAction(order._id, nextStatus!);
                        }}
                        className="btn btn-primary btn-sm"
                        style={{ fontWeight: 700, minHeight: 30, padding: '0 12px' }}
                      >
                        {nextLabel}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectOrder(order._id);
                        }}
                        className="btn btn-ghost btn-sm"
                        style={{ minHeight: 30, padding: '0 10px', fontSize: 12 }}
                      >
                        View
                      </button>
                    )}
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
}
