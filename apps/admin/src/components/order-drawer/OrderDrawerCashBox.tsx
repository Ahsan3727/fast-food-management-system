import { formatMoneyCompact } from '@fastfood/utils';

interface OrderDrawerCashBoxProps {
  cashException: {
    status?: string;
    offeredPaisa?: number;
    expectedPaisa?: number;
    reason?: string;
  };
  exceptionNote: string;
  onChangeNote: (val: string) => void;
  loading: boolean;
  onResolve: (resolution: 'accept_shortage' | 'charge_rider' | 'customer_receivable' | 'reverse_cash') => void;
}

export function OrderDrawerCashBox({
  cashException,
  exceptionNote,
  onChangeNote,
  loading,
  onResolve,
}: OrderDrawerCashBoxProps) {
  if (cashException?.status !== 'open') return null;

  return (
    <div style={{ marginTop: 10, padding: 12, borderRadius: 'var(--r-md)', background: 'var(--bg-sunken)', border: '1px solid var(--danger)', display: 'grid', gap: 8 }}>
      <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--danger)' }}>
        Open Cash Exception ({formatMoneyCompact(cashException.offeredPaisa ?? 0)} offered / {formatMoneyCompact(cashException.expectedPaisa ?? 0)} expected)
      </div>
      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
        Reason: {cashException.reason}
      </div>
      <input
        type="text"
        className="input"
        placeholder="Resolution note (optional)"
        value={exceptionNote}
        onChange={(e) => onChangeNote(e.target.value)}
      />
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
        <button type="button" disabled={loading} onClick={() => onResolve('accept_shortage')} className="btn btn-primary btn-sm">
          Accept Shortage
        </button>
        <button type="button" disabled={loading} onClick={() => onResolve('charge_rider')} className="btn btn-secondary btn-sm">
          Charge Rider
        </button>
        <button type="button" disabled={loading} onClick={() => onResolve('customer_receivable')} className="btn btn-secondary btn-sm">
          Customer Receivable
        </button>
        <button type="button" disabled={loading} onClick={() => onResolve('reverse_cash')} className="btn btn-danger btn-sm">
          Reverse & Cancel
        </button>
      </div>
    </div>
  );
}
