import { Icon } from '@/components/Icon';
import type { ThemeChoice } from '@fastfood/ui';

interface ProfileThemeMenuCardProps {
  onOpenOrders: () => void;
  themeChoice: ThemeChoice;
  onChangeTheme: (choice: ThemeChoice) => void;
  confirmClear: boolean;
  onSetConfirmClear: (open: boolean) => void;
  onConfirmClear: () => void;
}

export function ProfileThemeMenuCard({
  onOpenOrders,
  themeChoice,
  onChangeTheme,
  confirmClear,
  onSetConfirmClear,
  onConfirmClear,
}: ProfileThemeMenuCardProps) {
  return (
    <div
      style={{
        background: 'var(--bg-surface)',
        border: '1px solid var(--border)',
        borderRadius: 16,
        overflow: 'hidden',
        marginBottom: 20,
      }}
    >
      <button
        onClick={onOpenOrders}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          width: '100%',
          padding: '16px',
          border: 'none',
          background: 'none',
          color: 'var(--text)',
          fontSize: 14,
          fontWeight: 600,
          cursor: 'pointer',
          borderBottom: '1px solid var(--border)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <Icon name="receipt" size={18} style={{ color: 'var(--action-bg)' }} />
          <span>My Orders</span>
        </div>
        <Icon name="right" size={16} style={{ color: 'var(--text-subtle)' }} />
      </button>

      <div style={{ padding: '16px', borderBottom: '1px solid var(--border)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Icon name="sun" size={18} style={{ color: 'var(--text-muted)' }} />
            <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--text)' }}>Theme Appearance</span>
          </div>
          <span style={{ fontSize: 12, color: 'var(--text-subtle)', textTransform: 'capitalize' }}>
            {themeChoice}
          </span>
        </div>

        <div
          role="radiogroup"
          aria-label="Theme selection"
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr 1fr',
            gap: 4,
            padding: 4,
            background: 'var(--bg-sunken)',
            borderRadius: 'var(--radius-md, 10px)',
            border: '1px solid var(--border)',
          }}
        >
          {(['system', 'light', 'dark'] as const).map((choice) => {
            const active = themeChoice === choice;
            return (
              <button
                key={choice}
                role="radio"
                aria-checked={active}
                onClick={() => onChangeTheme(choice)}
                style={{
                  height: 38,
                  borderRadius: 8,
                  border: 'none',
                  background: active ? 'var(--bg-surface)' : 'transparent',
                  color: active ? 'var(--action-bg)' : 'var(--text-muted)',
                  fontSize: 13,
                  fontWeight: active ? 700 : 500,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                  boxShadow: active ? 'var(--shadow-1)' : 'none',
                  transition: 'background var(--dur-fast), color var(--dur-fast)',
                  textTransform: 'capitalize',
                }}
              >
                <Icon
                  name={choice === 'system' ? 'device' : choice === 'light' ? 'sun' : 'moon'}
                  size={15}
                />
                <span>{choice}</span>
              </button>
            );
          })}
        </div>
      </div>

      {!confirmClear ? (
        <button
          onClick={() => onSetConfirmClear(true)}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            width: '100%',
            padding: '16px',
            border: 'none',
            background: 'none',
            color: 'var(--bad)',
            fontSize: 14,
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          <Icon name="trash" size={18} />
          <span>Clear Saved Data</span>
        </button>
      ) : (
        <div style={{ padding: 16, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--bad)' }}>Clear profile & tokens?</span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" onClick={() => onSetConfirmClear(false)} style={{ padding: '6px 12px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg-sunken)', color: 'var(--text)', fontSize: 12, cursor: 'pointer' }}>
              Cancel
            </button>
            <button type="button" onClick={onConfirmClear} style={{ padding: '6px 12px', borderRadius: 8, border: 'none', background: 'var(--bad)', color: '#fff', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>
              Confirm
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
