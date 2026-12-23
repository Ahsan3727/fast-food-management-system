import { useState, type FormEvent } from 'react';
import toast from 'react-hot-toast';
import { formatMoneyCompact } from '@fastfood/utils';
import api from '@/lib/api';

interface CashExceptionSheetProps {
  orderId: string;
  orderNumber?: string;
  expectedPaisa: number;
  initialOfferedPaisa: number;
  onSubmitted: () => void;
  onClose: () => void;
}

const PRESET_REASONS = [
  'Customer short of cash at doorstep',
  'Customer disputed an item charge',
  'Large denomination bill — no exact change',
  'Customer asked for partial delivery / adjustment',
];

export function CashExceptionSheet({
  orderId,
  orderNumber,
  expectedPaisa,
  initialOfferedPaisa,
  onSubmitted,
  onClose,
}: CashExceptionSheetProps) {
  const [offeredRs, setOfferedRs] = useState(() => String(Math.round(initialOfferedPaisa / 100)));
  const [reason, setReason] = useState(PRESET_REASONS[0]);
  const [customNote, setCustomNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const offeredPaisa = Math.max(0, Math.round((parseFloat(offeredRs || '0') || 0) * 100));
  const diffPaisa = offeredPaisa - expectedPaisa;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const finalReason = customNote.trim() ? `${reason}: ${customNote.trim()}` : reason;
    if (finalReason.length < 3) {
      toast.error('Please select or enter a reason');
      return;
    }

    setSubmitting(true);
    try {
      await api.post(`/orders/${orderId}/cash-exception`, {
        offeredPaisa,
        reason: finalReason,
      });
      toast.success('Cash issue reported to admin for review');
      onSubmitted();
      onClose();
    } catch (err: any) {
      toast.error(err?.response?.data?.message ?? 'Could not report cash issue');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Report Cash Issue"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 90,
        background: 'rgba(0,0,0,0.65)',
        display: 'grid',
        placeItems: 'end center',
      }}
      onClick={onClose}
    >
      <form
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
        style={{
          width: '100%',
          maxWidth: 480,
          background: 'var(--bg-surface)',
          borderTopLeftRadius: 20,
          borderTopRightRadius: 20,
          padding: 20,
          display: 'grid',
          gap: 12,
        }}
      >
        <div>
          <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800, color: 'var(--bad)' }}>
            Report Cash Shortage {orderNumber ? `· #${orderNumber}` : ''}
          </h3>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--text-muted)' }}>
            Expected COD is {formatMoneyCompact(expectedPaisa)}. Enter what the customer offered so admin can resolve it.
          </p>
        </div>

        <label style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)' }}>
          Cash Offered by Customer (Rs.)
          <input
            type="number"
            min="0"
            step="1"
            className="input"
            style={{ marginTop: 6, width: '100%' }}
            value={offeredRs}
            onChange={(e) => setOfferedRs(e.target.value)}
            required
          />
        </label>

        <div style={{ fontSize: 12, fontWeight: 700, color: diffPaisa < 0 ? 'var(--bad)' : 'var(--ok)' }}>
          Difference: {diffPaisa >= 0 ? `+${formatMoneyCompact(diffPaisa)}` : formatMoneyCompact(diffPaisa)}
        </div>

        <label style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)' }}>
          Reason
          <select
            className="input"
            style={{ marginTop: 6, width: '100%' }}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          >
            {PRESET_REASONS.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </label>

        <input
          type="text"
          className="input"
          placeholder="Optional note for dispatch/admin..."
          value={customNote}
          onChange={(e) => setCustomNote(e.target.value)}
          maxLength={200}
        />

        <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
          <button
            type="button"
            onClick={onClose}
            style={{
              flex: 1,
              height: 44,
              borderRadius: 10,
              border: '1px solid var(--border)',
              background: 'var(--bg-sunken)',
              color: 'var(--text)',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            style={{
              flex: 1,
              height: 44,
              borderRadius: 10,
              border: 'none',
              background: 'var(--bad)',
              color: '#fff',
              fontWeight: 700,
              cursor: submitting ? 'wait' : 'pointer',
            }}
          >
            {submitting ? 'Submitting…' : 'Send to Admin'}
          </button>
        </div>
      </form>
    </div>
  );
}
