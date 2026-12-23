interface TrackCancelModalProps {
  isOpen: boolean;
  cancelReason: string;
  onSelectReason: (reason: string) => void;
  onClose: () => void;
  onConfirm: () => void;
  isPending: boolean;
}

const CANCEL_REASONS = [
  'Changed my mind',
  'Ordered by mistake',
  'Taking too long',
  'Other',
];

export function TrackCancelModal({
  isOpen,
  cancelReason,
  onSelectReason,
  onClose,
  onConfirm,
  isPending,
}: TrackCancelModalProps) {
  if (!isOpen) return null;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'var(--bg-overlay)',
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: 'center',
        zIndex: 'var(--z-scrim)',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 480,
          background: 'var(--raised)',
          borderTopLeftRadius: 20,
          borderTopRightRadius: 20,
          padding: 24,
          boxShadow: 'var(--shadow-3)',
        }}
      >
        <h3 style={{ fontSize: 17, fontWeight: 700, margin: '0 0 12px', color: 'var(--text)' }}>
          Why do you want to cancel?
        </h3>
        <div style={{ display: 'grid', gap: 8, marginBottom: 20 }}>
          {CANCEL_REASONS.map((r) => (
            <button
              key={r}
              onClick={() => onSelectReason(r)}
              style={{
                padding: '12px 16px',
                borderRadius: 10,
                border: `1px solid ${cancelReason === r ? 'var(--action-bg)' : 'var(--border)'}`,
                background: cancelReason === r ? 'var(--bg-sunken)' : 'transparent',
                color: 'var(--text)',
                fontSize: 14,
                fontWeight: cancelReason === r ? 700 : 500,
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
              padding: 12,
              borderRadius: 10,
              border: '1px solid var(--border)',
              background: 'transparent',
              color: 'var(--text-muted)',
              fontWeight: 600,
              fontSize: 14,
              cursor: 'pointer',
            }}
          >
            Keep Order
          </button>
          <button
            onClick={onConfirm}
            disabled={isPending}
            style={{
              flex: 1,
              padding: 12,
              borderRadius: 10,
              border: 'none',
              background: 'var(--bad)',
              color: 'var(--on-danger)',
              fontWeight: 700,
              fontSize: 14,
              cursor: 'pointer',
            }}
          >
            {isPending ? 'Cancelling...' : 'Confirm Cancel'}
          </button>
        </div>
      </div>
    </div>
  );
}
