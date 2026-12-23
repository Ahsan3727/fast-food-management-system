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
      className="pressable"
      style={{
        background: 'var(--bg-surface)',
        border: '1px solid var(--border)',
        borderLeft: isActive ? '4px solid var(--action-bg)' : '1px solid var(--border)',
        borderRadius: 14,
        padding: 16,
        cursor: 'pointer',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        <div>
          <span style={{ fontWeight: 800, fontSize: 15, color: 'var(--text)' }}>
            #{order.orderNumber}
          </span>
          <span style={{ fontSize: 12, color: 'var(--text-subtle)', marginLeft: 8 }}>
            {timeAgo(order.createdAt)}
          </span>
        </div>
        <StatusBadge status={order.status} size="sm" />
      </div>

      <p
        style={{
          fontSize: 13,
          color: 'var(--text-muted)',
          margin: '0 0 10px',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
        }}
      >
        {order.items?.map((i: any) => `${i.quantity}x ${i.name}`).join(', ') || 'No item details'}
      </p>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span style={{ fontWeight: 800, fontSize: 14, color: 'var(--text)' }}>
          {formatMoneyCompact(order.totalPaisa)}
        </span>

        {isActive && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              onTrack();
            }}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '6px 14px',
              borderRadius: 10,
              border: '1px solid var(--border)',
              background: 'var(--bg-sunken)',
              color: 'var(--action-bg)',
              fontWeight: 700,
              fontSize: 12,
              cursor: 'pointer',
            }}
          >
            <Icon name="nav" size={14} />
            Track
          </button>
        )}
      </div>
    </div>
  );
}
