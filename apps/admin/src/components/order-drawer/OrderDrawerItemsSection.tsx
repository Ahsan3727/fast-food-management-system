import { formatMoneyCompact } from '@fastfood/utils';

interface OrderDrawerItemsSectionProps {
  order: any;
  items: any[];
  subtotalPaisa: number;
  deliveryFeePaisa: number;
  totalPaisa: number;
}

export function OrderDrawerItemsSection({
  order,
  items,
  subtotalPaisa,
  deliveryFeePaisa,
  totalPaisa,
}: OrderDrawerItemsSectionProps) {
  return (
    <div className="card" style={{ padding: 'var(--space-4)' }}>
      <div className="card-title" style={{ marginBottom: 12 }}>
        Ordered Items ({items.length})
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {items.map((it: any, idx: number) => {
          const lineTotal = it.lineTotalPaisa ?? it.unitPricePaisa * it.quantity;
          return (
            <div
              key={idx}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
                borderBottom: idx < items.length - 1 ? '1px solid var(--border)' : 'none',
                paddingBottom: idx < items.length - 1 ? 10 : 0,
              }}
            >
              <div style={{ minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontWeight: 800, color: 'var(--action-bg)', fontSize: 13, minWidth: 20 }}>
                    {it.quantity}×
                  </span>
                  <span style={{ fontWeight: 600, fontSize: 14, color: 'var(--text)' }}>
                    {it.nameSnapshot || it.name}
                  </span>
                </div>
                {it.sizeLabel && (
                  <div style={{ fontSize: 12, color: 'var(--text-muted)', marginLeft: 28 }}>
                    Size: {it.sizeLabel}
                  </div>
                )}
                {it.addOns && it.addOns.length > 0 && (
                  <div style={{ fontSize: 11, color: 'var(--text-subtle)', marginLeft: 28, marginTop: 2 }}>
                    + {it.addOns.map((a: any) => (typeof a === 'string' ? a : a?.name || a?.label || '')).filter(Boolean).join(', ')}
                  </div>
                )}
              </div>
              <div style={{ fontWeight: 700, fontSize: 13, color: 'var(--text)', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', flexShrink: 0, marginLeft: 12 }}>
                {formatMoneyCompact(lineTotal)}
              </div>
            </div>
          );
        })}
      </div>

      <div style={{ borderTop: '1px solid var(--border)', marginTop: 14, paddingTop: 12, display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: 'var(--text-muted)' }}>
          <span>Subtotal</span>
          <span>{formatMoneyCompact(subtotalPaisa)}</span>
        </div>
        {(order.discountPaisa ?? 0) > 0 && (
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: 'var(--success)' }}>
            <span>Promo {order.promoCode ? `(${order.promoCode})` : ''}</span>
            <span>-{formatMoneyCompact(order.discountPaisa)}</span>
          </div>
        )}
        {(order.loyaltyDiscountPaisa ?? 0) > 0 && (
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: 'var(--success)' }}>
            <span>Loyalty Points</span>
            <span>-{formatMoneyCompact(order.loyaltyDiscountPaisa)}</span>
          </div>
        )}
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: 'var(--text-muted)' }}>
          <span>Delivery Fee</span>
          <span>{deliveryFeePaisa === 0 ? 'FREE' : formatMoneyCompact(deliveryFeePaisa)}</span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 15, fontWeight: 800, color: 'var(--text)', marginTop: 4 }}>
          <span>Total Amount</span>
          <span style={{ color: 'var(--action-bg)' }}>{formatMoneyCompact(totalPaisa)}</span>
        </div>
      </div>
    </div>
  );
}
