import { formatMoneyCompact } from '@fastfood/utils';
import { Icon } from '@/components/Icon';

interface CartSummaryFooterProps {
  subtotalPaisa: number;
  deliveryPaisa: number;
  deliveryProgress: number;
  freeThresholdRemaining: number;
  totalWithDelivery: number;
  hasUnavailable: boolean;
  storeClosed: boolean;
  onCheckout: () => void;
}

export function CartSummaryFooter({
  subtotalPaisa,
  deliveryPaisa,
  deliveryProgress,
  freeThresholdRemaining,
  totalWithDelivery,
  hasUnavailable,
  storeClosed,
  onCheckout,
}: CartSummaryFooterProps) {
  return (
    <>
      <div
        style={{
          marginTop: 20,
          background: 'var(--bg-surface)',
          border: '1px solid var(--border)',
          borderRadius: 16,
          padding: 18,
          maxWidth: 688,
          marginLeft: 'auto',
          marginRight: 'auto',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, color: 'var(--text-muted)', marginBottom: 8 }}>
          <span>Subtotal</span>
          <span style={{ color: 'var(--text)', fontWeight: 600 }}>{formatMoneyCompact(subtotalPaisa)}</span>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, color: 'var(--text-muted)', marginBottom: 8 }}>
          <span>Delivery Fee</span>
          <span style={{ color: deliveryPaisa === 0 ? 'var(--ok)' : 'var(--text)', fontWeight: 600 }}>
            {deliveryPaisa === 0 ? 'FREE' : formatMoneyCompact(deliveryPaisa)}
          </span>
        </div>

        {deliveryPaisa > 0 && (
          <div style={{ marginTop: 8, marginBottom: 12 }}>
            <div style={{ height: 6, borderRadius: 999, background: 'var(--bg-sunken)', overflow: 'hidden' }}>
              <div
                style={{
                  height: '100%',
                  width: `${deliveryProgress * 100}%`,
                  background: 'linear-gradient(90deg, var(--action-bg), var(--ember-400))',
                  borderRadius: 999,
                  transition: 'width 0.35s ease',
                }}
              />
            </div>
            <p style={{ fontSize: 12, color: 'var(--text-subtle)', margin: '6px 0 0' }}>
              Add {formatMoneyCompact(freeThresholdRemaining)} more for free delivery
            </p>
          </div>
        )}

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            fontSize: 16,
            fontWeight: 800,
            paddingTop: 12,
            borderTop: '1px solid var(--border)',
            marginTop: 8,
            color: 'var(--text)',
          }}
        >
          <span>Total (est.)</span>
          <span style={{ color: 'var(--action-bg)' }}>{formatMoneyCompact(totalWithDelivery)}</span>
        </div>

        <p style={{ fontSize: 11, color: 'var(--text-subtle)', margin: '8px 0 0', lineHeight: 1.4 }}>
          Final price and delivery confirmed at checkout.
        </p>
      </div>

      <div
        style={{
          padding: '12px 16px calc(12px + env(safe-area-inset-bottom, 0px))',
          background: 'var(--bg-surface)',
          borderTop: '1px solid var(--border)',
          boxShadow: 'var(--shadow-nav)',
          marginTop: 16,
        }}
      >
        <button
          disabled={hasUnavailable || storeClosed}
          onClick={onCheckout}
          style={{
            width: '100%',
            maxWidth: 688,
            margin: '0 auto',
            height: 52,
            borderRadius: 'var(--pill-radius, 999px)',
            background: 'var(--cta-dark-bg)',
            color: 'var(--cta-dark-fg)',
            fontSize: 15,
            fontWeight: 700,
            border: 'none',
            boxShadow: 'var(--shadow-2)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            cursor: hasUnavailable || storeClosed ? 'not-allowed' : 'pointer',
            opacity: hasUnavailable || storeClosed ? 0.6 : 1,
          }}
        >
          <span>
            {storeClosed
              ? 'Store Closed'
              : hasUnavailable
                ? 'Sync Cart Before Checkout'
                : `Proceed to Checkout · ${formatMoneyCompact(totalWithDelivery)}`}
          </span>
          {!storeClosed && !hasUnavailable && <Icon name="right" size={16} />}
        </button>
      </div>
    </>
  );
}
