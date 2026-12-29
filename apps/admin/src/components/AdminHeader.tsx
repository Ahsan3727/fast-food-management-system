import { memo, useState, type RefObject } from 'react';
import { useNavigate } from 'react-router-dom';
import { RefreshButton, type ThemeChoice } from '@fastfood/ui';
import { Icon } from '@/components/Icon';

interface AdminHeaderProps {
  title: string;
  searchQuery?: string;
  onSearchChange?: (value: string) => void;
  searchInputRef: RefObject<HTMLInputElement>;
  storeConfig: any;
  connectionState: 'live' | 'connecting' | 'offline';
  placedCount: number;
  soundEnabled: boolean;
  onToggleSound: () => void;
  user: any;
  themeChoice: ThemeChoice;
  onSetThemeChoice: (choice: ThemeChoice) => void;
  onSignOut: () => void;
  onRefresh?: () => void | Promise<unknown>;
  refreshing?: boolean;
  recentlyRefreshed?: boolean;
}

export const AdminHeader = memo(function AdminHeader({
  title,
  searchQuery,
  onSearchChange,
  searchInputRef,
  storeConfig,
  connectionState,
  placedCount,
  soundEnabled,
  onToggleSound,
  user,
  themeChoice,
  onSetThemeChoice,
  onSignOut,
  onRefresh,
  refreshing,
  recentlyRefreshed,
}: AdminHeaderProps) {
  const navigate = useNavigate();
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [internalSearch, setInternalSearch] = useState('');

  const queryValue = searchQuery !== undefined ? searchQuery : internalSearch;
  const setQueryValue = (val: string) => {
    if (onSearchChange) onSearchChange(val);
    else setInternalSearch(val);
  };

  return (
    <header className="admin-header">
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
        <h1 className="admin-header-title">{title}</h1>
      </div>

      <form
        className="admin-header-search"
        onSubmit={(e) => {
          e.preventDefault();
          if (queryValue.trim()) {
            navigate(`/orders?search=${encodeURIComponent(queryValue.trim())}`);
          }
        }}
      >
        <span
          style={{
            position: 'absolute',
            left: 12,
            top: '50%',
            transform: 'translateY(-50%)',
            color: 'var(--text-subtle)',
            pointerEvents: 'none',
            display: 'grid',
            placeItems: 'center',
          }}
        >
          <Icon name="search" size={16} />
        </span>
        <input
          ref={searchInputRef}
          type="search"
          value={queryValue}
          onChange={(e) => setQueryValue(e.target.value)}
          placeholder="Search... (Press /)"
          style={{
            width: '100%',
            height: 38,
            padding: '0 32px 0 34px',
            borderRadius: 'var(--r-md)',
            border: '1px solid var(--border)',
            background: 'var(--bg-sunken)',
            color: 'var(--text)',
            fontSize: 13,
          }}
        />
        <span
          className="admin-header-kbd"
          style={{
            position: 'absolute',
            right: 8,
            top: '50%',
            transform: 'translateY(-50%)',
            pointerEvents: 'none',
          }}
        >
          <kbd>/</kbd>
        </span>
      </form>

      <div className="admin-header-actions">
        {storeConfig && (
          <button
            type="button"
            onClick={() => navigate('/settings')}
            className="btn btn-ghost btn-sm admin-header-store-pill"
            style={{
              borderRadius: 'var(--r-pill)',
              fontSize: 11,
              fontWeight: 700,
              whiteSpace: 'nowrap',
              background:
                storeConfig.acceptingOrders === false
                  ? 'var(--danger-bg)'
                  : storeConfig.busyMode
                    ? 'var(--warning-bg)'
                    : 'var(--success-bg)',
              color:
                storeConfig.acceptingOrders === false
                  ? 'var(--danger)'
                  : storeConfig.busyMode
                    ? 'var(--warning)'
                    : 'var(--success)',
              border: '1px solid currentColor',
              padding: '4px 10px',
            }}
            title="Store hours, open/closed & promo settings"
          >
            {storeConfig.acceptingOrders === false
              ? 'STORE CLOSED'
              : storeConfig.busyMode
                ? 'BUSY MODE'
                : 'OPEN'}
          </button>
        )}

        <div
          className="badge"
          style={{
            background:
              connectionState === 'live'
                ? 'var(--success-bg)'
                : connectionState === 'connecting'
                  ? 'var(--warning-bg)'
                  : 'var(--danger-bg)',
            color:
              connectionState === 'live'
                ? 'var(--success)'
                : connectionState === 'connecting'
                  ? 'var(--warning)'
                  : 'var(--danger)',
            border: '1px solid currentColor',
            padding: '4px 9px',
            fontSize: 11,
            fontWeight: 700,
            letterSpacing: '0.4px',
            borderRadius: 'var(--r-pill)',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            whiteSpace: 'nowrap',
          }}
          role="status"
          aria-label={`Connection status: ${connectionState}`}
        >
          <span
            className={connectionState === 'live' ? 'animate-pulse' : ''}
            style={{ width: 7, height: 7, borderRadius: '50%', background: 'currentColor', flexShrink: 0 }}
          />
          <span className="admin-header-status-label">{connectionState.toUpperCase()}</span>
        </div>

        {onRefresh && (
          <RefreshButton
            onRefresh={onRefresh}
            refreshing={refreshing}
            recentlyRefreshed={recentlyRefreshed}
            size="sm"
          />
        )}

        <button
          type="button"
          onClick={() => navigate('/orders')}
          className="btn btn-ghost"
          style={{ width: 38, height: 38, padding: 0, position: 'relative', flexShrink: 0 }}
          title={`${placedCount} orders pending`}
          aria-label="Order notifications"
        >
          <Icon name="bell" size={18} />
          {placedCount > 0 && (
            <span
              style={{
                position: 'absolute',
                top: 5,
                right: 5,
                minWidth: 16,
                height: 16,
                borderRadius: 'var(--r-pill)',
                background: 'var(--danger-solid)',
                color: 'var(--on-danger)',
                fontSize: 10,
                fontWeight: 800,
                display: 'grid',
                placeItems: 'center',
                padding: '0 3px',
              }}
            >
              {placedCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={onToggleSound}
          className="btn btn-ghost"
          style={{ width: 38, height: 38, padding: 0, flexShrink: 0 }}
          title={soundEnabled ? 'Alert chime active (click to mute)' : 'Alert chime muted'}
          aria-label="Toggle alert chime"
        >
          <Icon name={soundEnabled ? 'volume-2' : 'volume-x'} size={18} />
        </button>

        <div style={{ position: 'relative', flexShrink: 0 }}>
          <button
            type="button"
            onClick={() => setShowUserMenu(!showUserMenu)}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '4px 8px',
              background: 'var(--bg-sunken)',
              borderRadius: 'var(--r-pill)',
              border: '1px solid var(--border)',
              cursor: 'pointer',
              color: 'inherit',
            }}
            aria-label="User profile and theme menu"
            aria-expanded={showUserMenu}
          >
            <div
              style={{
                width: 28,
                height: 28,
                borderRadius: '50%',
                background: 'var(--action-bg)',
                color: 'var(--action-fg)',
                display: 'grid',
                placeItems: 'center',
                fontWeight: 700,
                fontSize: 12,
                flexShrink: 0,
              }}
            >
              {user?.name?.charAt(0) || 'A'}
            </div>
            <div className="admin-header-user-meta" style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.1, textAlign: 'left' }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text)' }}>
                {user?.name?.split(' ')[0] || 'Admin'}
              </span>
              <span style={{ fontSize: 10, color: 'var(--text-muted)', textTransform: 'capitalize' }}>
                {user?.role || 'Staff'}
              </span>
            </div>
            <Icon name="chevron-down" size={14} style={{ color: 'var(--text-subtle)' }} />
          </button>

          {showUserMenu && (
            <>
              <div
                style={{ position: 'fixed', inset: 0, zIndex: 'var(--z-dropdown)' }}
                onClick={() => setShowUserMenu(false)}
              />
              <div
                style={{
                  position: 'absolute',
                  right: 0,
                  top: 'calc(100% + 8px)',
                  width: 220,
                  background: 'var(--bg-raised)',
                  border: '1px solid var(--border)',
                  borderRadius: 'var(--r-lg)',
                  boxShadow: 'var(--shadow-2)',
                  padding: 12,
                  zIndex: 'calc(var(--z-dropdown) + 1)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <div>
                  <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)' }}>
                    {user?.name || 'Administrator'}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text-subtle)', textTransform: 'capitalize' }}>
                    Role: {user?.role || 'Staff'}
                  </div>
                </div>

                <div style={{ height: 1, background: 'var(--border)' }} />

                <div>
                  <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 6 }}>
                    Theme
                  </div>
                  <div
                    role="radiogroup"
                    aria-label="Theme selection"
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '1fr 1fr 1fr',
                      gap: 2,
                      padding: 3,
                      background: 'var(--bg-sunken)',
                      borderRadius: 'var(--r-sm)',
                      border: '1px solid var(--border)',
                    }}
                  >
                    {(['system', 'light', 'dark'] as const).map((choice) => (
                      <button
                        key={choice}
                        role="radio"
                        aria-checked={themeChoice === choice}
                        onClick={() => onSetThemeChoice(choice)}
                        style={{
                          height: 28,
                          borderRadius: 'var(--r-xs)',
                          border: 'none',
                          background: themeChoice === choice ? 'var(--bg-surface)' : 'transparent',
                          color: themeChoice === choice ? 'var(--action-bg)' : 'var(--text-muted)',
                          fontSize: 11,
                          fontWeight: themeChoice === choice ? 700 : 500,
                          cursor: 'pointer',
                          display: 'grid',
                          placeItems: 'center',
                          textTransform: 'capitalize',
                          boxShadow: themeChoice === choice ? 'var(--shadow-1)' : 'none',
                        }}
                      >
                        {choice}
                      </button>
                    ))}
                  </div>
                </div>

                <div style={{ height: 1, background: 'var(--border)' }} />

                <button
                  type="button"
                  onClick={() => {
                    setShowUserMenu(false);
                    onSignOut();
                  }}
                  className="btn btn-ghost btn-sm"
                  style={{
                    justifyContent: 'flex-start',
                    color: 'var(--danger)',
                    gap: 8,
                    padding: '6px 8px',
                  }}
                >
                  <Icon name="out" size={16} />
                  <span>Sign Out</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </header>
  );
});
