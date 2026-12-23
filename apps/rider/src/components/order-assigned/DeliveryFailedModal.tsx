export const FAILED_REASONS = [
  'Customer unreachable / Phone switched off',
  'Incorrect / Incomplete delivery address',
  'Customer refused to accept order',
  'Customer refused to pay cash on delivery',
  'Customer cancelled at doorstep',
  'Other delivery issue',
];

interface DeliveryFailedModalProps {
  isOpen: boolean;
  failedReason: string;
  onSelectReason: (reason: string) => void;
  onClose: () => void;
  onConfirm: () => void;
}

export function DeliveryFailedModal({
  isOpen,
  failedReason,
  onSelectReason,
  onClose,
  onConfirm,
}: DeliveryFailedModalProps) {
  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="fail-dialog-title"
      style={{
        position: 'fixed',
        inset: 0,
        background: 'var(--bg-overlay, rgba(0,0,0,0.7))',
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: 'center',
        zIndex: 'var(--z-sheet)',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 480,
          background: 'var(--raised)',
          borderTopLeftRadius: 24,
          borderTopRightRadius: 24,
          padding: 24,
          boxShadow: 'var(--shadow-3)',
        }}
      >
        <h2 id="fail-dialog-title" style={{ fontSize: 18, fontWeight: 800, margin: '0 0 6px', color: 'var(--text)' }}>
          Report Delivery Issue
        </h2>
        <p style={{ fontSize: 13, color: 'var(--text-subtle)', margin: '0 0 16px' }}>
          Select the exact reason why this order could not be handed over.
        </p>

        <div style={{ display: 'grid', gap: 8, marginBottom: 20 }}>
          {FAILED_REASONS.map((r) => (
            <button
              key={r}
              onClick={() => onSelectReason(r)}
              style={{
                padding: '12px 14px',
                borderRadius: 10,
                border: `1px solid ${failedReason === r ? 'var(--bad)' : 'var(--border)'}`,
                background: failedReason === r ? 'var(--bad-bg)' : 'transparent',
                color: 'var(--text)',
                fontSize: 13,
                fontWeight: failedReason === r ? 700 : 500,
                textAlign: 'left',
                cursor: 'pointer',
              }}
            >
              {r}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', gap: 10 }}>
          <button
            onClick={onClose}
            style={{
              flex: 1,
              height: 48,
              borderRadius: 12,
              border: '1px solid var(--border)',
              background: 'transparent',
              color: 'var(--text-muted)',
              fontSize: 14,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Back to Order
          </button>
          <button
            onClick={onConfirm}
            style={{
              flex: 1,
              height: 48,
              borderRadius: 12,
              border: 'none',
              background: 'var(--bad)',
              color: 'var(--on-danger)',
              fontSize: 14,
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            Confirm Failure
          </button>
        </div>
      </div>
    </div>
  );
}
