import { formatMoneyCompact } from '@fastfood/utils';

interface CheckoutSubmitBarProps {
  loading: boolean;
  storeClosed: boolean;
  belowMinOrder: boolean;
  outOfRadius: boolean;
  totalWithDelivery: number;
}

export function CheckoutSubmitBar({
  loading,
  storeClosed,
  belowMinOrder,
  outOfRadius,
  totalWithDelivery,
}: CheckoutSubmitBarProps) {
  const disabled = loading || storeClosed || belowMinOrder || outOfRadius;
  return (
    <div
      style={{
        padding: '12px 16px calc(12px + env(safe-area-inset-bottom, 0px))',
        background: 'var(--bg-surface)',
        borderTop: '1px solid var(--border)',
        boxShadow: 'var(--shadow-nav)',
      }}
    >
      <button
        type="submit"
        disabled={disabled}
        style={{
          width: '100%',
          maxWidth: 688,
          margin: '0 auto',
          height: 52,
          borderRadius: 12,
          background: 'var(--action-bg)',
          color: 'var(--action-fg)',
          fontSize: 15,
          fontWeight: 700,
          border: 'none',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
          cursor: disabled ? 'not-allowed' : 'pointer',
          opacity: disabled ? 0.65 : 1,
        }}
      >
        {loading
          ? 'Placing order...'
          : storeClosed
            ? 'Store Closed'
            : outOfRadius
              ? 'Outside Delivery Area'
              : `Place Order · ${formatMoneyCompact(totalWithDelivery)}`}
      </button>
    </div>
  );
}
