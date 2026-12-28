import React, { memo } from 'react';
import { OrderStatus } from '@fastfood/shared-types';
import { formatMoneyCompact } from '@fastfood/utils';
import { StatusBadge } from './StatusBadge';
import { Icon } from './Icon';

interface OrderTicketProps {
  order: any;
  onOpen: (order: any) => void;
  nextStatus?: OrderStatus;
  nextLabel?: string;
  onAction?: (orderId: string, status: OrderStatus) => void;
  loading?: boolean;
}

function getOrderAgeMinutes(dateStr: string) {
  const diffMs = Date.now() - new Date(dateStr).getTime();
  return Math.max(0, Math.floor(diffMs / 60000));
}

export const OrderTicket = memo(function OrderTicket({
  order,
  onOpen,
  nextStatus,
  nextLabel,
  onAction,
  loading = false,
}: OrderTicketProps) {
  const ageMins = getOrderAgeMinutes(order.createdAt);
  const isRed = ageMins >= 20;
  const isAmber = ageMins >= 10 && ageMins < 20;
  const ageColor = isRed ? 'var(--danger)' : isAmber ? 'var(--warning)' : 'var(--text-muted)';

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onOpen(order);
    }
  };

  const items = order.items ?? [];
  const itemsSummary =
    items.length > 0
      ? `${items.slice(0, 2).map((it: any) => `${it.quantity}× ${it.nameSnapshot || it.name}`).join(', ')}${
          items.length > 2 ? ` +${items.length - 2} more` : ''
        }`
      : 'Standard order';

  return (
    <article
      tabIndex={0}
      role="button"
      aria-label={`Order #${order.orderNumber}, ${order.customerName || 'Customer'}, ${formatMoneyCompact(order.totalPaisa)}`}
      onKeyDown={handleKeyDown}
      onClick={() => onOpen(order)}
      className="card order-ticket animate-ticket-in"
      style={{
        borderLeft: isRed
          ? '3px solid var(--danger)'
          : isAmber
            ? '3px solid var(--warning)'
            : '1px solid var(--border)',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, minWidth: 0 }}>
        <b
          style={{
            fontSize: 15,
            fontWeight: 800,
            color: 'var(--text)',
            fontVariantNumeric: 'tabular-nums',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            minWidth: 0,
          }}
        >
          #{order.orderNumber}
        </b>
        <span
          style={{
            fontSize: 12,
            fontWeight: 700,
            color: ageColor,
            background: isRed ? 'var(--danger-bg)' : isAmber ? 'var(--warning-bg)' : 'transparent',
            padding: isRed || isAmber ? '2px 7px' : 0,
            borderRadius: 'var(--r-pill)',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            fontVariantNumeric: 'tabular-nums',
            whiteSpace: 'nowrap',
            flexShrink: 0,
          }}
        >
          <Icon name="clock" size={12} />
          <span>{ageMins}m</span>
        </span>
      </div>

      <div style={{ fontSize: 13, color: 'var(--text-muted)', minWidth: 0 }}>
        <div
          title={order.customerName || 'Walk-in Customer'}
          style={{
            fontWeight: 700,
            color: 'var(--text)',
            fontSize: 14,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {order.customerName || 'Walk-in Customer'}
        </div>
        <div style={{ marginTop: 3, fontSize: 12, lineHeight: 1.35, color: 'var(--text-subtle)', wordBreak: 'break-word' }}>
          {itemsSummary}
        </div>
        {order.notes && (
          <div
            title={`Note: ${order.notes}`}
            style={{
              marginTop: 5,
              fontSize: 11,
              fontWeight: 600,
              color: 'var(--warning)',
              background: 'var(--warning-bg)',
              padding: '2px 6px',
              borderRadius: 'var(--r-xs)',
              display: 'inline-block',
              maxWidth: '100%',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            Note: {order.notes}
          </div>
        )}
      </div>

      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
          paddingTop: 8,
          borderTop: '1px solid var(--border)',
          minWidth: 0,
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 8,
            flexWrap: 'wrap',
            minWidth: 0,
          }}
        >
          <StatusBadge status={order.status} size="sm" />
          <span
            style={{
              fontSize: 14,
              fontWeight: 800,
              color: 'var(--text)',
              fontVariantNumeric: 'tabular-nums',
              whiteSpace: 'nowrap',
              marginLeft: 'auto',
            }}
          >
            {formatMoneyCompact(order.totalPaisa)}
          </span>
        </div>

        {nextStatus && nextLabel && onAction && (
          <button
            type="button"
            disabled={loading}
            onClick={(e) => {
              e.stopPropagation();
              onAction(order._id, nextStatus);
            }}
            className="btn btn-primary btn-sm"
            style={{
              width: '100%',
              fontWeight: 700,
              minHeight: 36,
              padding: '0 12px',
              borderRadius: 'var(--r-md)',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {nextLabel}
          </button>
        )}
      </div>
    </article>
  );
});
