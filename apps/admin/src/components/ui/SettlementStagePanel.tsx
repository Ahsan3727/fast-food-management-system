import { formatMoneyCompact } from '@fastfood/utils';
import { Icon } from '@/components/Icon';

export interface RiderPreview {
  userId: string;
  name: string;
  phone?: string | null;
  unsettledCashPaisa: number;
  fixedSalaryPaisa: number;
  totalDeliveries: number;
}

export interface SettleResult {
  userId: string;
  settledAmountPaisa: number;
  unsettledCashPaisa: number;
  alreadySettled: boolean;
}

interface SettlementStagePanelProps {
  stage: 'preview' | 'done';
  preview: RiderPreview | null;
  result: SettleResult | null;
  error: string | null;
  busy: boolean;
  onConfirmSettle: () => void;
  onScanAgain: () => void;
  onClose: () => void;
}

export function SettlementStagePanel({
  stage,
  preview,
  result,
  error,
  busy,
  onConfirmSettle,
  onScanAgain,
  onClose,
}: SettlementStagePanelProps) {
  if (stage === 'preview') {
    if (!preview) {
      return (
        <div style={{ padding: '24px 0', textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
          Verifying QR…
        </div>
      );
    }

    return (
      <>
        <div
          style={{
            background: 'var(--bg-sunken)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--r-md)',
            padding: 'var(--space-4)',
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
            <div>
              <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--text)' }}>{preview.name}</div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{preview.phone || 'No phone'}</div>
            </div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', textAlign: 'right' }}>
              {preview.totalDeliveries} deliveries
            </div>
          </div>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'baseline',
              borderTop: '1px solid var(--border)',
              paddingTop: 10,
            }}
          >
            <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>Cash to collect</span>
            <span
              style={{
                fontSize: 24,
                fontWeight: 800,
                color: preview.unsettledCashPaisa > 0 ? 'var(--warning)' : 'var(--text)',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {formatMoneyCompact(preview.unsettledCashPaisa)}
            </span>
          </div>
        </div>

        <div style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.45 }}>
          Confirm the name matches the rider handing over cash. Confirming settles the full
          balance above — no amount entry needed.
        </div>

        {error && <div style={{ fontSize: 13, color: 'var(--danger)', fontWeight: 600 }}>{error}</div>}

        <button
          type="button"
          className="btn btn-primary"
          onClick={onConfirmSettle}
          disabled={busy || preview.unsettledCashPaisa <= 0}
          style={{ fontWeight: 700 }}
        >
          {busy
            ? 'Settling…'
            : preview.unsettledCashPaisa > 0
              ? `Cash received — settle ${formatMoneyCompact(preview.unsettledCashPaisa)}`
              : 'Nothing to collect'}
        </button>
        <button type="button" className="btn btn-ghost" onClick={onScanAgain} disabled={busy}>
          Scan a different rider
        </button>
      </>
    );
  }

  if (!result) return null;

  return (
    <>
      <div style={{ textAlign: 'center', padding: '8px 0' }}>
        <div
          style={{
            width: 56,
            height: 56,
            borderRadius: '50%',
            background: 'var(--success-soft, var(--chip-bg))',
            color: 'var(--success)',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: 10,
          }}
        >
          <Icon name="check" size={28} />
        </div>
        <div style={{ fontSize: 17, fontWeight: 700, color: 'var(--text)' }}>
          {result.alreadySettled ? 'Already settled' : 'Cash settled'}
        </div>
        {!result.alreadySettled && (
          <div
            style={{
              fontSize: 30,
              fontWeight: 800,
              color: 'var(--success)',
              fontVariantNumeric: 'tabular-nums',
              marginTop: 4,
            }}
          >
            {formatMoneyCompact(result.settledAmountPaisa)}
          </div>
        )}
        <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 6, lineHeight: 1.45 }}>
          {result.alreadySettled
            ? `${preview?.name ?? 'This rider'} has no outstanding cash right now.`
            : `${preview?.name ?? 'Rider'} now has ${formatMoneyCompact(result.unsettledCashPaisa)} left in hand.`}
        </div>
      </div>

      <button type="button" className="btn btn-primary" onClick={onScanAgain} style={{ fontWeight: 700 }}>
        Scan next rider
      </button>
      <button type="button" className="btn btn-ghost" onClick={onClose}>
        Done
      </button>
    </>
  );
}
