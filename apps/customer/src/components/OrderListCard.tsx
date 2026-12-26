import { formatMoneyCompact, timeAgo } from '@fastfood/utils';
import { OrderStatus, STATUS_META } from '@fastfood/shared-types';
import { Icon } from '@/components/Icon';
import { StatusBadge } from '@/components/StatusBadge';

interface OrderListCardProps {
  order: any;
  onOpenDetail: () => void;
  onTrack: () => void;
}

export function OrderListCard({ order, onOpenDetail, onTrack }: OrderListCardProps) {
  const isActive = STATUS_META[order.status as OrderStatus]?.isActive;

  return (
    <div
      onClick={onOpenDetail}
      className="pressable ff-row ff-stagger"
      style={{
        background: 'var(--bg-surface)',
        border: isActive ? '1px solid var(--action-bg)' : '1px solid var(--border)',
        borderLeft: isActive ? '4px solid var(--action-bg)' : '1px solid var(--border)',
        borderRadius: 16,
        padding: 16,
        cursor: 'pointer',
        boxShadow: isActive ? 'var(--shadow-2)' : 'var(--shadow-1)',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {isActive && (
            <span
              className="ff-pulse"
              aria-hidden="true"
              style={{
                width: 8,
                height: 8,
                borderRadius: '50%',
                background: 'var(--success)',
                flexShrink: 0,
              }}
            />
          )}
          <span style={{ fontWeight: 800, fontSize: 15, color: 'var(--text)' }}>
            #{order.orderNumber}
          </span>
          <span style={{ fontSize: 12, color: 'var(--text-subtle)' }}>
            {timeAgo(order.createdAt)}
          </span>
        </div>
        <StatusBadge status={order.status} size="sm" />
      </div>

      <p
        style={{
          fontSize: 13,
          color: 'var(--text-muted)',
          margin: '0 0 12px',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
        }}
      >
        {order.items?.map((i: any) => `${i.quantity}x ${i.name}`).join(', ') || 'No item details'}
      </p>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span style={{ fontWeight: 800, fontSize: 15, color: 'var(--text)' }}>
          {formatMoneyCompact(order.totalPaisa)}
        </span>

        {isActive && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onTrack();
            }}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '7px 14px',
              borderRadius: 'var(--pill-radius, 999px)',
              border: 'none',
              background: 'var(--cta-dark-bg)',
              color: 'var(--cta-dark-fg)',
              fontWeight: 700,
              fontSize: 12,
              cursor: 'pointer',
            }}
          >
            <Icon name="nav" size={13} />
            Track
          </button>
        )}
      </div>
    </div>
  );
}
