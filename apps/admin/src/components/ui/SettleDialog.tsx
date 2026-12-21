import { useState, useEffect } from 'react';
import { formatMoneyCompact } from '@fastfood/utils';
import { Icon } from '@/components/Icon';

interface SettlementRecord {
  amountPaisa: number;
  settledBy: string;
  settledByName?: string | null;
  note?: string;
  settledAt?: string | null;
}

interface SettleDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (amountPaisa: number, note?: string) => void;
  riderName: string;
  unsettledPaisa: number;
  loading?: boolean;
  history?: SettlementRecord[];
  historyLoading?: boolean;
}

export function SettleDialog({
  isOpen,
  onClose,
  onConfirm,
  riderName,
  unsettledPaisa,
  loading = false,
  history = [],
  historyLoading = false,
}: SettleDialogProps) {
  const [amountRupees, setAmountRupees] = useState<string>(
    String(Math.round(unsettledPaisa / 100)),
  );
  const [note, setNote] = useState('');

  useEffect(() => {
    if (isOpen) {
      setAmountRupees(String(Math.round(unsettledPaisa / 100)));
      setNote('');
    }
  }, [isOpen, unsettledPaisa]);

  if (!isOpen) return null;

  const maxRupees = Math.round(unsettledPaisa / 100);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const rupees = parseFloat(amountRupees);
    if (isNaN(rupees) || rupees <= 0) return;
    const paisa = Math.min(unsettledPaisa, Math.round(rupees * 100));
    onConfirm(paisa, note.trim() || undefined);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      style={{
        position: 'fixed',
        inset: 0,
        background: 'var(--bg-overlay)',
        zIndex: 'var(--z-dialog)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 'var(--space-4)',
      }}
      onClick={onClose}
    >
      <div
        className="animate-fade-in"
        style={{
          background: 'var(--bg-surface)',
          border: '1px solid var(--border)',
          borderRadius: 'var(--r-xl)',
          width: '100%',
          maxWidth: 400,
          boxShadow: 'var(--shadow-3)',
          padding: 'var(--space-6)',
          display: 'flex',
          flexDirection: 'column',
          gap: 'var(--space-4)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div
            style={{
              width: 40,
              height: 40,
              borderRadius: 'var(--r-md)',
              background: 'var(--chip-bg)',
              color: 'var(--action-bg)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Icon name="cash" size={22} />
          </div>
          <div>
            <h2 style={{ fontSize: 17, fontWeight: 700, margin: 0, color: 'var(--text)' }}>
              Cash &amp; Settlement History
            </h2>
            <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>{riderName}</div>
          </div>
        </div>

        <div
          style={{
            background: 'var(--bg-sunken)',
            padding: '12px 16px',
            borderRadius: 'var(--r-md)',
            border: '1px solid var(--border)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>Unsettled Cash in Hand:</span>
          <span style={{ fontSize: 16, fontWeight: 800, color: 'var(--warning)', fontVariantNumeric: 'tabular-nums' }}>
            {formatMoneyCompact(unsettledPaisa)}
          </span>
        </div>

        <div style={{ marginBottom: 4, border: '1px solid var(--border)', borderRadius: 10, overflow: 'hidden' }}>
          <div style={{ padding: '10px 12px', background: 'var(--bg-surface)', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)' }}>Settlement history</span>
            <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{history.length} record{history.length === 1 ? '' : 's'}</span>
          </div>
          {historyLoading ? (
            <div style={{ padding: 12, fontSize: 13, color: 'var(--text-muted)' }}>Loading history…</div>
          ) : history.length === 0 ? (
            <div style={{ padding: 12, fontSize: 13, color: 'var(--text-muted)' }}>No settlements recorded yet.</div>
          ) : (
            <div style={{ maxHeight: 180, overflowY: 'auto' }}>
              {history.map((s, idx) => (
                <div key={`${s.settledAt ?? 't'}-${idx}`} style={{ padding: '10px 12px', borderBottom: idx === history.length - 1 ? 'none' : '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)' }}>{formatMoneyCompact(s.amountPaisa)}</div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                      {s.settledAt ? new Date(s.settledAt).toLocaleString() : '—'}{s.settledByName ? ` · by ${s.settledByName}` : ''}
                    </div>
                    {s.note ? <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4, whiteSpace: 'pre-wrap' }}>{s.note}</div> : null}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {unsettledPaisa > 0 ? (
          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
            <div className="input-group">
              <label className="label" htmlFor="settle-amount">
                Settlement Amount (PKR)
              </label>
              <input
                id="settle-amount"
                type="number"
                step="1"
                min="1"
                max={Math.max(1, maxRupees)}
                value={amountRupees}
                onChange={(e) => setAmountRupees(e.target.value)}
                className="input"
                required
              />
            </div>

            <div className="input-group">
              <label className="label" htmlFor="settle-note">
                Note (optional)
              </label>
              <input
                id="settle-note"
                type="text"
                maxLength={200}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g. Evening cash drawer reconciliation"
                className="input"
              />
            </div>

            <div style={{ display: 'flex', gap: 10, marginTop: 'var(--space-2)' }}>
              <button type="button" className="btn btn-ghost" onClick={onClose} style={{ flex: 1 }}>
                Cancel
              </button>
              <button
                type="submit"
                disabled={loading}
                className="btn btn-primary"
                style={{ flex: 1.2, fontWeight: 700 }}
              >
                {loading ? 'Processing…' : 'Confirm Settlement'}
              </button>
            </div>
          </form>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
            <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
              All COD cash from this rider is settled. There is nothing to collect right now.
            </div>
            <button type="button" className="btn btn-ghost" onClick={onClose} style={{ width: '100%' }}>
              Close
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
