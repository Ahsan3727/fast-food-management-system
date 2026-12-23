import { formatMoneyCompact } from '@fastfood/utils';
import { Icon } from '@/components/Icon';
import { lineKey } from '@/store/cart.store';

interface CheckoutPaymentAndSummaryProps {
  items: any[];
  appliedPromoCode?: string;
  promoDiscountPaisa: number;
  loyaltyDiscountPaisa: number;
  deliveryPaisa: number;
  totalWithDelivery: number;
}

export function CheckoutPaymentAndSummary({
  items,
  appliedPromoCode,
  promoDiscountPaisa,
  loyaltyDiscountPaisa,
  deliveryPaisa,
  totalWithDelivery,
}: CheckoutPaymentAndSummaryProps) {
  return (
    <>
      <div style={{ marginBottom: 20 }}>
        <h2 style={{ fontSize: 16, fontWeight: 700, margin: '0 0 10px', color: 'var(--text)' }}>
          Payment Method
        </h2>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '14px 16px',
            borderRadius: 12,
            border: '2px solid var(--action-bg)',
            background: 'var(--bg-sunken)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div
              style={{
                width: 36,
                height: 36,
                borderRadius: 10,
                background: 'var(--action-bg)',
                color: 'var(--action-fg)',
                display: 'grid',
                placeItems: 'center',
              }}
            >
              <Icon name="cash" size={20} />
            </div>
            <div>
              <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--text)' }}>
                Cash on Delivery (COD)
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-subtle)' }}>
                Pay {formatMoneyCompact(totalWithDelivery)} in cash upon delivery
              </div>
            </div>
          </div>
          <div
            style={{
              width: 20,
              height: 20,
              borderRadius: '50%',
              background: 'var(--action-bg)',
              color: 'var(--action-fg)',
              display: 'grid',
              placeItems: 'center',
            }}
          >
            <Icon name="check" size={12} />
          </div>
        </div>
      </div>

      <div
        style={{
          background: 'var(--bg-surface)',
          border: '1px solid var(--border)',
          borderRadius: 14,
          padding: 16,
          marginBottom: 16,
        }}
      >
        <h3 style={{ fontSize: 15, fontWeight: 700, margin: '0 0 12px', color: 'var(--text)' }}>
          Order Breakdown
        </h3>

        {items.map((item) => (
          <div
            key={lineKey(item)}
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: 13,
              color: 'var(--text-muted)',
              marginBottom: 6,
              gap: 8,
            }}
          >
            <span>
              {item.quantity}x {item.name}
              {item.sizeLabel ? ` (${item.sizeLabel})` : ''}
              {item.addOns?.length ? ` · +${item.addOns.join(', ')}` : ''}
            </span>
            <span style={{ fontWeight: 600, color: 'var(--text)', flexShrink: 0 }}>
              {formatMoneyCompact(item.unitPricePaisa * item.quantity)}
            </span>
          </div>
        ))}

        {promoDiscountPaisa > 0 && (
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: 'var(--ok)', marginTop: 6 }}>
            <span>Promo ({appliedPromoCode})</span>
            <span>-{formatMoneyCompact(promoDiscountPaisa)}</span>
          </div>
        )}

        {loyaltyDiscountPaisa > 0 && (
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: 'var(--ok)', marginTop: 6 }}>
            <span>Loyalty Points</span>
            <span>-{formatMoneyCompact(loyaltyDiscountPaisa)}</span>
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: 'var(--text-muted)', marginTop: 8, paddingTop: 8, borderTop: '1px solid var(--border)' }}>
          <span>Delivery Fee</span>
          <span style={{ fontWeight: 600, color: deliveryPaisa === 0 ? 'var(--ok)' : 'var(--text)' }}>
            {deliveryPaisa === 0 ? 'FREE' : formatMoneyCompact(deliveryPaisa)}
          </span>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 16, fontWeight: 800, marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--border)', color: 'var(--text)' }}>
          <span>Total to Pay</span>
          <span style={{ color: 'var(--action-bg)' }}>{formatMoneyCompact(totalWithDelivery)}</span>
        </div>
      </div>
    </>
  );
}
