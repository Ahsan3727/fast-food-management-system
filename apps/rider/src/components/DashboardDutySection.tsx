import { formatMoneyCompact } from '@fastfood/utils';
import { Icon } from '@/components/Icon';

interface DashboardDutySectionProps {
  isOnline: boolean;
  onToggleOnline: () => void;
  totalDeliveries: number;
  unsettledCash: number;
}

export function DashboardDutySection({
  isOnline,
  onToggleOnline,
  totalDeliveries,
  unsettledCash,
}: DashboardDutySectionProps) {
  return (
    <>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '18px 20px',
          borderRadius: 18,
          background: isOnline ? 'var(--hero-grad)' : 'var(--bg-surface)',
          border: `2px solid ${isOnline ? 'var(--ok)' : 'var(--border)'}`,
          marginBottom: 16,
          boxShadow: 'var(--shadow-1)',
          transition: 'background var(--dur-base), border-color var(--dur-base)',
        }}
      >
        <div>
          <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--text)', marginBottom: 2 }}>
            {isOnline ? 'Ready for Deliveries' : 'You are Offline'}
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-subtle)' }}>
            {isOnline
              ? 'System is routing incoming customer orders to you'
              : 'Toggle switch to go online and receive jobs'}
          </div>
        </div>

        <div style={{ position: 'relative' }}>
          {isOnline && (
            <span
              style={{
                position: 'absolute',
                inset: -4,
                borderRadius: 24,
                border: '2px solid var(--ok)',
                opacity: 0.6,
                animation: 'dutyPulse 2s cubic-bezier(0,0,0.2,1) infinite',
                pointerEvents: 'none',
              }}
            />
          )}
          <button
            type="button"
            role="switch"
            aria-checked={isOnline}
            onClick={onToggleOnline}
            style={{
              width: 68,
              height: 40,
              borderRadius: 20,
              background: isOnline ? 'var(--action-bg)' : 'var(--bg-sunken)',
              border: `2px solid ${isOnline ? 'var(--action-bg)' : 'var(--strong)'}`,
              position: 'relative',
              cursor: 'pointer',
              flexShrink: 0,
              padding: 0,
              transition: 'background var(--dur-base) var(--ease)',
            }}
            aria-label="Toggle Online Duty Status"
          >
            <span
              style={{
                position: 'absolute',
                top: 3,
                left: isOnline ? 31 : 3,
                width: 30,
                height: 30,
                borderRadius: '50%',
                background: 'var(--stone-0)',
                boxShadow: '0 2px 6px rgba(0,0,0,0.25)',
                transition: 'left var(--dur-base) var(--ease)',
              }}
            />
          </button>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 16 }}>
        <div
          style={{
            background: 'var(--bg-surface)',
            border: '1px solid var(--border)',
            borderRadius: 14,
            padding: 16,
          }}
        >
          <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-subtle)', letterSpacing: '0.04em' }}>
            Completed Jobs
          </div>
          <div style={{ fontSize: 26, fontWeight: 800, color: 'var(--text)', marginTop: 4 }}>
            {totalDeliveries}
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>Total deliveries</div>
        </div>

        <div
          style={{
            background: 'var(--bg-surface)',
            border: '1px solid var(--border)',
            borderRadius: 14,
            padding: 16,
          }}
        >
          <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-subtle)', letterSpacing: '0.04em' }}>
            Cash in Hand
          </div>
          <div
            style={{
              fontSize: 24,
              fontWeight: 800,
              color: unsettledCash > 0 ? 'var(--warn)' : 'var(--text)',
              marginTop: 4,
            }}
          >
            {formatMoneyCompact(unsettledCash)}
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
            {unsettledCash > 0 ? 'Unsettled COD cash' : 'All cash settled'}
          </div>
        </div>
      </div>

      {isOnline ? (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '40px 20px',
            textAlign: 'center',
            background: 'var(--bg-surface)',
            border: '1px solid var(--border)',
            borderRadius: 16,
            marginBottom: 16,
          }}
        >
          <div
            style={{
              position: 'relative',
              width: 100,
              height: 100,
              display: 'grid',
              placeItems: 'center',
              marginBottom: 16,
            }}
          >
            <span
              style={{
                position: 'absolute',
                inset: 0,
                borderRadius: '50%',
                border: '2px solid var(--action-bg)',
                opacity: 0.3,
                animation: 'ping 2s cubic-bezier(0,0,0.2,1) infinite',
              }}
            />
            <span
              style={{
                position: 'absolute',
                inset: 14,
                borderRadius: '50%',
                border: '2px solid var(--action-bg)',
                opacity: 0.5,
                animation: 'ping 2s cubic-bezier(0,0,0.2,1) infinite 0.6s',
              }}
            />
            <div
              className="ff-float"
              style={{
                width: 52,
                height: 52,
                borderRadius: '50%',
                background: 'var(--action-bg)',
                color: 'var(--action-fg)',
                display: 'grid',
                placeItems: 'center',
                boxShadow: '0 4px 14px rgba(194,65,12,0.4)',
              }}
            >
              <Icon name="bike" size={26} />
            </div>
          </div>

          <h3 style={{ fontSize: 16, fontWeight: 700, margin: '0 0 4px', color: 'var(--text)' }}>
            Looking for orders...
          </h3>
          <p style={{ fontSize: 13, color: 'var(--text-subtle)', margin: 0, maxWidth: 260 }}>
            Stay on this screen. Nearby delivery orders will pop up here with sound.
          </p>
        </div>
      ) : (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '40px 20px',
            textAlign: 'center',
            background: 'var(--bg-surface)',
            border: '1px solid var(--border)',
            borderRadius: 16,
            marginBottom: 16,
          }}
        >
          <div
            style={{
              width: 64,
              height: 64,
              borderRadius: '50%',
              background: 'var(--bg-sunken)',
              color: 'var(--text-subtle)',
              display: 'grid',
              placeItems: 'center',
              marginBottom: 14,
            }}
          >
            <Icon name="ban" size={28} />
          </div>
          <h3 style={{ fontSize: 16, fontWeight: 700, margin: '0 0 4px', color: 'var(--text)' }}>
            You are offline
          </h3>
          <p style={{ fontSize: 13, color: 'var(--text-subtle)', margin: '0 0 16px', maxWidth: 260 }}>
            Turn your switch ON above when you are on your bike and ready for runs.
          </p>
          <button
            onClick={onToggleOnline}
            style={{
              padding: '11px 26px',
              borderRadius: 'var(--pill-radius, 999px)',
              background: 'var(--cta-dark-bg)',
              color: 'var(--cta-dark-fg)',
              fontSize: 13.5,
              fontWeight: 700,
              border: 'none',
              boxShadow: 'var(--shadow-1)',
              cursor: 'pointer',
            }}
          >
            Go Online Now
          </button>
        </div>
      )}
    </>
  );
}
