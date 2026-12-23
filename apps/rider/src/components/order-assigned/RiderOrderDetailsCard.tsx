import { formatMoneyCompact } from '@fastfood/utils';
import { Icon } from '@/components/Icon';
import { DeliveryOtpInput } from '@/components/DeliveryOtpInput';

interface RiderOrderDetailsCardProps {
  order: any;
  isPickedUp: boolean;
  restName: string;
  restAddress: string;
  otpInput: string;
  onChangeOtp: (val: string) => void;
  otpError: string | null;
  delivering: boolean;
  cashCollected: string;
  onChangeCash: (val: string) => void;
  cashMismatch: boolean;
}

export function RiderOrderDetailsCard({
  order,
  isPickedUp,
  restName,
  restAddress,
  otpInput,
  onChangeOtp,
  otpError,
  delivering,
  cashCollected,
  onChangeCash,
  cashMismatch,
}: RiderOrderDetailsCardProps) {
  return (
    <>
      {order.notes && (
        <div
          style={{
            padding: '10px 14px',
            borderRadius: 12,
            background: 'var(--warn-bg)',
            border: '1px solid var(--warn)',
            color: 'var(--warn)',
            fontSize: 13,
            fontWeight: 600,
            marginBottom: 16,
          }}
        >
          Note: {order.notes}
        </div>
      )}

      {!isPickedUp && (
        <div
          style={{
            background: 'var(--bg-surface)',
            border: '1px solid var(--border)',
            borderRadius: 16,
            padding: 16,
            marginBottom: 16,
          }}
        >
          <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: 'var(--action-bg)', letterSpacing: '0.04em' }}>
            Pickup Location
          </div>
          <h2 style={{ fontSize: 16, fontWeight: 800, margin: '4px 0 2px', color: 'var(--text)' }}>
            {restName}
          </h2>
          <p style={{ fontSize: 13, color: 'var(--text-muted)', margin: '0 0 12px' }}>
            {restAddress}
          </p>

          <div style={{ borderTop: '1px solid var(--border)', paddingTop: 10 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-subtle)', marginBottom: 6 }}>
              Items to Pick Up ({order.items?.length || 0}):
            </div>
            {order.items?.map((item: any, i: number) => (
              <div key={i} style={{ padding: '4px 0' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: 'var(--text)' }}>
                  <span style={{ fontWeight: 600 }}>
                    {item.quantity}x {item.nameSnapshot || item.name}
                  </span>
                  <span style={{ color: 'var(--text-muted)' }}>
                    {item.sizeLabel ? `(${item.sizeLabel})` : ''}
                  </span>
                </div>
                {Array.isArray(item.addOns) && item.addOns.length > 0 && (
                  <div style={{ fontSize: 11, color: 'var(--text-subtle)', paddingLeft: 14 }}>
                    + {item.addOns.map((a: any) => (typeof a === 'string' ? a : a?.label || a?.name || '')).filter(Boolean).join(', ')}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {isPickedUp && (
        <>
          <div
            style={{
              background: 'var(--action-bg)',
              color: 'var(--action-fg)',
              borderRadius: 16,
              padding: 18,
              marginBottom: 16,
              boxShadow: '0 4px 16px rgba(194,65,12,0.3)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              <Icon name="cash" size={18} />
              <span>Cash to Collect</span>
            </div>
            <div style={{ fontSize: 32, fontWeight: 800, marginTop: 4, letterSpacing: '-0.02em' }}>
              {formatMoneyCompact(order.totalPaisa)}
            </div>
            <div style={{ fontSize: 12, opacity: 0.9, marginTop: 2 }}>
              Collect exact cash from customer before handing over the food package.
            </div>
          </div>

          <div
            style={{
              background: 'var(--bg-surface)',
              border: '1px solid var(--border)',
              borderRadius: 16,
              padding: 16,
              marginBottom: 16,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-subtle)', letterSpacing: '0.04em' }}>
                  Customer Destination
                </div>
                <h3 style={{ fontSize: 15, fontWeight: 700, margin: '4px 0 2px', color: 'var(--text)' }}>
                  {order.customer?.name || 'Customer'}
                </h3>
                <p style={{ fontSize: 13, color: 'var(--text-muted)', margin: 0 }}>
                  {order.deliveryAddress?.addressLine}
                </p>
                {order.deliveryAddress?.landmark && (
                  <p style={{ fontSize: 12, color: 'var(--text-subtle)', marginTop: 2 }}>
                    Landmark: {order.deliveryAddress.landmark}
                  </p>
                )}
              </div>

              {order.customer?.phone && (
                <a
                  href={`tel:${order.customer.phone}`}
                  style={{
                    padding: '8px 12px',
                    borderRadius: 10,
                    background: 'var(--bg-sunken)',
                    border: '1px solid var(--border)',
                    color: 'var(--text)',
                    fontSize: 12,
                    fontWeight: 600,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    textDecoration: 'none',
                  }}
                >
                  <Icon name="phone" size={14} /> Call
                </a>
              )}
            </div>
          </div>

          <div
            style={{
              background: 'var(--bg-surface)',
              border: '1px solid var(--border)',
              borderRadius: 16,
              padding: 18,
              marginBottom: 16,
            }}
          >
            <DeliveryOtpInput
              value={otpInput}
              onChange={onChangeOtp}
              error={otpError}
              disabled={delivering}
            />

            <div style={{ marginTop: 16, paddingTop: 14, borderTop: '1px solid var(--border)' }}>
              <label
                htmlFor="cash-collected-input"
                style={{ display: 'block', fontSize: 13, fontWeight: 700, color: 'var(--text)', marginBottom: 4 }}
              >
                Cash Amount Collected (Rs.)
              </label>
              <p style={{ fontSize: 12, color: 'var(--text-subtle)', margin: '0 0 8px' }}>
                Expected COD cash: {formatMoneyCompact(order.totalPaisa)}
              </p>
              <input
                id="cash-collected-input"
                type="number"
                value={cashCollected}
                onChange={(e) => onChangeCash(e.target.value)}
                disabled={delivering}
                style={{
                  width: '100%',
                  height: 48,
                  borderRadius: 10,
                  border: `1.5px solid ${cashMismatch ? 'var(--warn)' : 'var(--border-strong)'}`,
                  background: 'var(--bg-surface)',
                  color: 'var(--text)',
                  fontSize: 16,
                  fontWeight: 700,
                  padding: '0 14px',
                }}
              />
              {cashMismatch && (
                <p style={{ fontSize: 12, color: 'var(--warn)', fontWeight: 600, margin: '6px 0 0' }}>
                  Differs from expected {formatMoneyCompact(order.totalPaisa)} — discrepancy will be logged.
                </p>
              )}
            </div>
          </div>
        </>
      )}
    </>
  );
}
