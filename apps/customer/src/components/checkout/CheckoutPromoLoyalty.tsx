import { formatMoneyCompact } from '@fastfood/utils';
import { Icon } from '@/components/Icon';

interface CheckoutPromoLoyaltyProps {
  promoInput: string;
  onChangePromoInput: (v: string) => void;
  appliedPromo: { code: string; discountPaisa: number; description?: string } | null;
  promoDiscountPaisa: number;
  promoLoading: boolean;
  onApplyPromo: () => void;
  onRemovePromo: () => void;
  loyaltyEnabled: boolean;
  maxRedeemPoints: number;
  pointValuePaisa: number;
  redeemPoints: boolean;
  onToggleRedeem: (v: boolean) => void;
}

export function CheckoutPromoLoyalty({
  promoInput,
  onChangePromoInput,
  appliedPromo,
  promoDiscountPaisa,
  promoLoading,
  onApplyPromo,
  onRemovePromo,
  loyaltyEnabled,
  maxRedeemPoints,
  pointValuePaisa,
  redeemPoints,
  onToggleRedeem,
}: CheckoutPromoLoyaltyProps) {
  return (
    <div style={{ marginBottom: 20 }}>
      <h2 style={{ fontSize: 16, fontWeight: 700, margin: '0 0 10px', color: 'var(--text)' }}>
        Offers & Rewards
      </h2>

      <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
        <input
          type="text"
          value={promoInput}
          onChange={(e) => onChangePromoInput(e.target.value.toUpperCase())}
          placeholder="Enter promo code"
          disabled={Boolean(appliedPromo)}
          style={{
            flex: 1,
            height: 44,
            padding: '0 14px',
            borderRadius: 10,
            border: '1px solid var(--border)',
            background: 'var(--bg-surface)',
            color: 'var(--text)',
            fontSize: 14,
            fontWeight: 600,
          }}
        />
        {appliedPromo ? (
          <button
            type="button"
            onClick={onRemovePromo}
            style={{
              padding: '0 14px',
              borderRadius: 10,
              border: '1px solid var(--bad)',
              background: 'var(--bad-bg)',
              color: 'var(--bad)',
              fontSize: 13,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Remove
          </button>
        ) : (
          <button
            type="button"
            disabled={promoLoading || !promoInput.trim()}
            onClick={onApplyPromo}
            style={{
              padding: '0 16px',
              borderRadius: 10,
              border: 'none',
              background: 'var(--action-bg)',
              color: 'var(--action-fg)',
              fontSize: 13,
              fontWeight: 700,
              cursor: promoLoading ? 'wait' : 'pointer',
              opacity: !promoInput.trim() ? 0.6 : 1,
            }}
          >
            {promoLoading ? 'Checking…' : 'Apply'}
          </button>
        )}
      </div>

      {appliedPromo && (
        <div style={{ fontSize: 12, color: 'var(--ok)', fontWeight: 600, marginBottom: 8 }}>
          {appliedPromo.code} applied — saving {formatMoneyCompact(promoDiscountPaisa)}
          {appliedPromo.description ? ` (${appliedPromo.description})` : ''}
        </div>
      )}

      {loyaltyEnabled && maxRedeemPoints > 0 && (
        <label
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '10px 14px',
            borderRadius: 12,
            border: '1px solid var(--border)',
            background: 'var(--bg-surface)',
            cursor: 'pointer',
            fontSize: 13,
          }}
        >
          <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Icon name="gift" size={16} />
            <span>
              Redeem <strong>{maxRedeemPoints}</strong> points (worth{' '}
              {formatMoneyCompact(maxRedeemPoints * pointValuePaisa)})
            </span>
          </span>
          <input
            type="checkbox"
            checked={redeemPoints}
            onChange={(e) => onToggleRedeem(e.target.checked)}
          />
        </label>
      )}
    </div>
  );
}
