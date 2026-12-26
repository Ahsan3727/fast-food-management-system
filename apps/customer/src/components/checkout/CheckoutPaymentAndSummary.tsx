import { formatMoneyCompact } from '@fastfood/utils';
import { Icon } from '@/components/Icon';
import { lineKey } from '@/store/cart.store';

type CheckoutPayMethod = 'cod' | 'easypaisa' | 'jazzcash';

interface CheckoutPaymentAndSummaryProps {
  items: any[];
  appliedPromoCode?: string;
  promoDiscountPaisa: number;
  loyaltyDiscountPaisa: number;
  deliveryPaisa: number;
  totalWithDelivery: number;
  enabledMethods?: CheckoutPayMethod[];
  selectedMethod?: CheckoutPayMethod;
  onSelectMethod?: (method: CheckoutPayMethod) => void;
}

const METHOD_META: Record<CheckoutPayMethod, { label: string; detail: (amt: string) => string }> = {
  cod: {
    label: 'Cash on Delivery (COD)',
    detail: (amt) => `Pay ${amt} in cash upon delivery`,
  },
  easypaisa: {
    label: 'Easypaisa Wallet',
    detail: (amt) => `Digital wallet checkout for ${amt}`,
  },
  jazzcash: {
    label: 'JazzCash Wallet',
    detail: (amt) => `Mobile wallet checkout for ${amt}`,
  },
};

export function CheckoutPaymentAndSummary({
  items,
  appliedPromoCode,
  promoDiscountPaisa,
  loyaltyDiscountPaisa,
  deliveryPaisa,
  totalWithDelivery,
  enabledMethods = ['cod'],
  selectedMethod = 'cod',
  onSelectMethod,
}: CheckoutPaymentAndSummaryProps) {
  const methodList: CheckoutPayMethod[] = enabledMethods.length > 0 ? enabledMethods : ['cod'];
  const formattedTotal = formatMoneyCompact(totalWithDelivery);

  return (
    <>
      <div style={{ marginBottom: 20 }}>
        <h2 style={{ fontSize: 16, fontWeight: 700, margin: '0 0 10px', color: 'var(--text)' }}>
          Payment Method
        </h2>

        <div role="radiogroup" aria-label="Payment method" style={{ display: 'grid', gap: 10 }}>
          {methodList.map((method) => {
            const active = selectedMethod === method;
            const meta = METHOD_META[method] ?? METHOD_META.cod;
            return (
              <button
                key={method}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => onSelectMethod?.(method)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  width: '100%',
                  textAlign: 'left',
                  padding: '14px 16px',
                  borderRadius: 14,
                  border: active ? '2px solid var(--action-bg)' : '1px solid var(--border)',
                  background: active ? 'var(--tint-bg)' : 'var(--bg-surface)',
                  boxShadow: active ? 'var(--shadow-1)' : 'none',
                  transition: 'border-color var(--dur-fast), background var(--dur-fast)',
                  cursor: methodList.length > 1 ? 'pointer' : 'default',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: 10,
                      background: active ? 'var(--action-bg)' : 'var(--bg-sunken)',
                      color: active ? 'var(--action-fg)' : 'var(--text-muted)',
                      display: 'grid',
                      placeItems: 'center',
                    }}
                  >
                    <Icon name="cash" size={20} />
                  </div>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--text)' }}>
                      {meta.label}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-subtle)' }}>
                      {meta.detail(formattedTotal)}
                    </div>
                  </div>
                </div>
                {active && (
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
                )}
              </button>
            );
          })}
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
