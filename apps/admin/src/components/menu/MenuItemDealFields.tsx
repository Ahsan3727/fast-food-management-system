import type { UseFormRegister, UseFormWatch } from 'react-hook-form';
import { computeDealSavings, formatMoneyCompact } from '@fastfood/utils';

interface MenuItemDealFieldsProps {
  register: UseFormRegister<any>;
  watch: UseFormWatch<any>;
}

export function MenuItemDealFields({ register, watch }: MenuItemDealFieldsProps) {
  const isDeal = Boolean(watch('isDeal'));
  const baseVal = parseFloat(watch('basePrice') || '0');
  const origVal = parseFloat(watch('originalPrice') || '0');
  const basePaisa = Number.isFinite(baseVal) && baseVal > 0 ? Math.round(baseVal * 100) : 0;
  const origPaisa = Number.isFinite(origVal) && origVal > 0 ? Math.round(origVal * 100) : null;
  const savings = computeDealSavings(basePaisa, origPaisa);
  const invalidCompareAt = origPaisa !== null && origPaisa <= basePaisa;

  return (
    <div
      style={{
        padding: '12px 14px',
        borderRadius: 'var(--r-md)',
        background: isDeal ? 'var(--action-tint)' : 'var(--bg-sunken)',
        border: `1px solid ${isDeal ? 'var(--action-bg)' : 'var(--border)'}`,
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
      }}
    >
      <label
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          cursor: 'pointer',
        }}
      >
        <div>
          <div style={{ fontWeight: 700, fontSize: 13, color: 'var(--text)' }}>
            Show in Customer Deals Section
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
            Promotes this item or combo in the Home screen Deals grid
          </div>
        </div>
        <input
          type="checkbox"
          aria-label="Show in Customer Deals Section"
          {...register('isDeal')}
          style={{ width: 18, height: 18, accentColor: 'var(--action-bg)', flexShrink: 0 }}
        />
      </label>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <div className="input-group" style={{ margin: 0 }}>
          <label className="label" htmlFor="item-original-price">
            Original Price (PKR)
          </label>
          <input
            id="item-original-price"
            type="number"
            step="0.01"
            min="0"
            className="input"
            placeholder="Optional (crossed out)"
            {...register('originalPrice')}
          />
        </div>

        <div className="input-group" style={{ margin: 0 }}>
          <label className="label" htmlFor="item-deal-badge">
            Deal Tag (optional)
          </label>
          <input
            id="item-deal-badge"
            type="text"
            maxLength={30}
            className="input"
            placeholder="e.g. Best Value"
            {...register('dealBadge')}
          />
        </div>
      </div>

      {invalidCompareAt && (
        <p style={{ margin: 0, fontSize: 11.5, fontWeight: 600, color: 'var(--danger)' }}>
          Original price must be higher than the deal price ({formatMoneyCompact(basePaisa)}).
        </p>
      )}
      {savings && (
        <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--success)' }}>
          Customer saves {formatMoneyCompact(savings.savingsPaisa)}
          {savings.discountPercent >= 1 ? ` (${savings.discountPercent}% OFF)` : ''}
        </div>
      )}
    </div>
  );
}
