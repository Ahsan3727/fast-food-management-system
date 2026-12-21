import { useEffect, useRef, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { io, Socket } from 'socket.io-client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';

import { SocketEvents } from '@fastfood/shared-types';
import { useAdminStore } from '@/store/admin.store';
import api, { SOCKET_URL, refreshAccessToken } from '@/lib/api';
import { isAudioReady, unlockAudio, playOrderChime } from '@/lib/alerts';
import { queryKeys } from '@/api/queryKeys';
import { Icon } from '@/components/Icon';
import { applyThemeChoice, persistThemeChoice, readThemeChoice, type ThemeChoice } from '@fastfood/ui';
import Sidebar from '@/components/Sidebar';
import MobileNav from '@/components/MobileNav';
import { PageSkeleton } from '@/components/ui/Skeleton';
import { Suspense } from 'react';

export default function AdminLayout() {
  const { user, accessToken, logout } = useAdminStore();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const socketRef = useRef<Socket | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const [connectionState, setConnectionState] = useState<'live' | 'connecting' | 'offline'>('connecting');
  const [announcement, setAnnouncement] = useState<string>('');
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
    return localStorage.getItem('ember_admin_sound') !== 'false';
  });
  const soundEnabledRef = useRef(soundEnabled);
  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);
  const [audioUnlocked, setAudioUnlocked] = useState<boolean>(() => isAudioReady());

  const [themeChoice, setThemeChoice] = useState<ThemeChoice>(() => readThemeChoice('ff-admin-theme', 'dark'));

  const [showUserMenu, setShowUserMenu] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const { data: storeConfig } = useQuery<any>({
    queryKey: ['app-config'],
    queryFn: () => api.get('/app-config').then((r) => r.data),
    staleTime: 60_000,
  });

  // Global '/' keyboard listener for search (design.md A4.4)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Query for placed orders count needing action
  const { data: placedCount = 0 } = useQuery<number>({
    queryKey: ['orders-placed-count'],
    queryFn: async () => {
      try {
        const res = await api.get('/orders?status=PLACED&limit=1');
        if (typeof res.data?.total === 'number') return res.data.total;
        const list = res.data?.items ?? res.data?.orders ?? (Array.isArray(res.data) ? res.data : []);
        return list.length;
      } catch {
        return 0;
      }
    },
    staleTime: 15_000,
  });

  // Synchronize document title with orders needing action (spec A5.3)
  useEffect(() => {
    if (placedCount > 0) {
      document.title = `(${placedCount}) FastFood Admin`;
    } else {
      document.title = 'FastFood Admin';
    }
  }, [placedCount]);

  // Synchronize theme token with matchMedia live listener
  useEffect(() => {
    persistThemeChoice('ff-admin-theme', themeChoice);
    applyThemeChoice(themeChoice);
    if (themeChoice !== 'system') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = () => applyThemeChoice('system');
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, [themeChoice]);

  // Global user click unlock for browser audio autoplay
  useEffect(() => {
    const handleFirstGesture = async () => {
      const ok = await unlockAudio();
      if (ok) setAudioUnlocked(true);
    };
    window.addEventListener('click', handleFirstGesture, { once: true });
    window.addEventListener('keydown', handleFirstGesture, { once: true });
    return () => {
      window.removeEventListener('click', handleFirstGesture);
      window.removeEventListener('keydown', handleFirstGesture);
    };
  }, []);

  // Repeating reminder chime while new PLACED orders await acceptance
  useEffect(() => {
    if (placedCount <= 0 || !soundEnabled) return;
    const timer = setInterval(() => {
      if (soundEnabledRef.current) {
        playOrderChime();
      }
    }, 15_000);
    return () => clearInterval(timer);
  }, [placedCount, soundEnabled]);

  const toggleSound = async () => {
    const ok = await unlockAudio();
    if (ok) setAudioUnlocked(true);
    setSoundEnabled((prev) => {
      const next = !prev;
      localStorage.setItem('ember_admin_sound', String(next));
      if (next) playOrderChime();
      return next;
    });
  };

  const handleSignOut = async () => {
    try {
      socketRef.current?.disconnect();
      await api.post('/auth/logout');
    } catch {
      // ignore
    } finally {
      qc.clear();
      logout();
      navigate('/login');
    }
  };

  // Real-time socket events (do NOT depend on soundEnabled so mute never disconnects)
  useEffect(() => {
    if (!accessToken) return;

    const socket = io(SOCKET_URL, {
      auth: { token: accessToken },
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
    });
    socketRef.current = socket;

    let refreshingJwt = false;
    socket.on('connect', () => {
      setConnectionState('live');
    });

    socket.on('disconnect', () => {
      setConnectionState('offline');
    });

    socket.io.on('reconnect_attempt', () => {
      setConnectionState('connecting');
    });

    socket.io.on('reconnect_error', () => {
      setConnectionState('offline');
    });

    socket.on('connect_error', async (err) => {
      setConnectionState('offline');
      const msg = String(err?.message || '').toLowerCase();
      if (
        !refreshingJwt &&
        (msg.includes('unauthorized') || msg.includes('jwt') || msg.includes('token') || msg.includes('auth'))
      ) {
        refreshingJwt = true;
        try {
          const freshToken = await refreshAccessToken();
          if (freshToken) {
            socket.auth = { token: freshToken };
            socket.connect();
          }
        } finally {
          refreshingJwt = false;
        }
      }
    });

    socket.on(SocketEvents.ORDER_NEW, (order: any) => {
      if (soundEnabledRef.current) {
        playOrderChime();
      }
      const orderNum = order?.orderNumber || 'New';
      const totalFormatted = ((order?.totalPaisa || 0) / 100).toLocaleString('en-PK');
      const msg = `New Order #${orderNum} — Rs. ${totalFormatted}`;

      setAnnouncement(msg);
      toast.success(msg, {
        duration: 6000,
      });

      qc.invalidateQueries({ queryKey: queryKeys.orders.all });
      qc.invalidateQueries({ queryKey: queryKeys.orders.placedCount });
      qc.invalidateQueries({ queryKey: ['today-summary'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      qc.invalidateQueries({ queryKey: ['stats'] });
    });

    socket.on(SocketEvents.ORDER_NO_RIDER, (payload: { orderNumber?: string; message?: string }) => {
      if (soundEnabledRef.current) {
        playOrderChime();
      }
      const msg = payload?.message || `No rider accepted Order #${payload?.orderNumber ?? ''}`;
      setAnnouncement(msg);
      toast.error(msg, { duration: 8000 });
      qc.invalidateQueries({ queryKey: queryKeys.orders.all });
    });

    socket.on(SocketEvents.ORDER_STATUS, () => {
      qc.invalidateQueries({ queryKey: queryKeys.orders.all });
      qc.invalidateQueries({ queryKey: queryKeys.orders.placedCount });
      qc.invalidateQueries({ queryKey: queryKeys.riders.all });
      qc.invalidateQueries({ queryKey: ['today-summary'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      qc.invalidateQueries({ queryKey: ['stats'] });
    });

    socket.on(SocketEvents.RIDER_STATUS_CHANGED, () => {
      qc.invalidateQueries({ queryKey: queryKeys.riders.all });
      qc.invalidateQueries({ queryKey: ['rider-locations'] });
    });

    socket.on(SocketEvents.RIDER_LOCATIONS_UPDATE, (payload: any) => {
      window.dispatchEvent(new CustomEvent('ff:rider-location', { detail: payload }));
    });

    socket.on(SocketEvents.STORE_CONFIG_UPDATED, () => {
      qc.invalidateQueries({ queryKey: ['app-config'] });
    });

    return () => {
      socket.disconnect();
    };
  }, [accessToken, qc]);

  const pageTitles: Record<string, string> = {
    '/': 'Live Operations Board',
    '/orders': 'Order Management',
    '/menu': 'Menu & Inventory',
    '/riders': 'Fleet & Dispatch',
    '/customers': 'Customer Directory',
    '/analytics': 'Performance Analytics',
    '/settings': 'Store Settings & Promos',
  };

  return (
    <div className="admin-layout">
      {/* Skip to Content Link (WCAG 2.4.1) */}
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      {/* Screen Reader Live Region for Announcements (WCAG 4.1.3) */}
      <div aria-live="polite" aria-atomic="true" className="sr-only">
        {announcement}
      </div>

      {/* Desktop & Tablet Sidebar */}
      <Sidebar />

      {/* Main Content Area */}
      <div className="admin-main">
        {/* Top Header */}
        <header className="admin-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <h1
              style={{
                fontSize: 18,
                fontWeight: 700,
                color: 'var(--text)',
                margin: 0,
                whiteSpace: 'nowrap',
              }}
            >
              {pageTitles[location.pathname] || 'Admin Panel'}
            </h1>
          </div>

          {/* Search bar with / keyboard shortcut */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (searchQuery.trim()) {
                navigate(`/orders?search=${encodeURIComponent(searchQuery.trim())}`);
              }
            }}
            style={{
              position: 'relative',
              flex: 1,
              maxWidth: 320,
              margin: '0 auto 0 16px',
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
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search... (Press /)"
              style={{
                width: '100%',
                height: 40,
                padding: '0 36px 0 34px',
                borderRadius: 'var(--r-md)',
                border: '1px solid var(--border)',
                background: 'var(--bg-sunken)',
                color: 'var(--text)',
                fontSize: 13,
              }}
            />
            <span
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

          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginLeft: 'auto' }}>
            {/* Store Open/Busy quick link */}
            {storeConfig && (
              <button
                type="button"
                onClick={() => navigate('/settings')}
                className="btn btn-ghost btn-sm"
                style={{
                  borderRadius: 'var(--r-pill)',
                  fontSize: 11,
                  fontWeight: 700,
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

            {/* Live Connection Pill with 2s pulse */}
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
                padding: '4px 10px',
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: '0.4px',
                borderRadius: 'var(--r-pill)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
              role="status"
              aria-label={`Connection status: ${connectionState}`}
            >
              <span
                className={connectionState === 'live' ? 'animate-pulse' : ''}
                style={{
                  width: 7,
                  height: 7,
                  borderRadius: '50%',
                  background: 'currentColor',
                }}
              />
              <span>{connectionState.toUpperCase()}</span>
            </div>

            {/* Notification Bell with unread placed orders counter */}
            <button
              type="button"
              onClick={() => navigate('/orders')}
              className="btn btn-ghost"
              style={{ width: 40, height: 40, padding: 0, position: 'relative' }}
              title={`${placedCount} orders pending`}
              aria-label="Order notifications"
            >
              <Icon name="bell" size={18} />
              {placedCount > 0 && (
                <span
                  style={{
                    position: 'absolute',
                    top: 6,
                    right: 6,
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

            {/* Sound Alert Toggle */}
            <button
              type="button"
              onClick={toggleSound}
              className="btn btn-ghost"
              style={{ width: 40, height: 40, padding: 0 }}
              title={soundEnabled ? 'Alert chime active (click to mute)' : 'Alert chime muted'}
              aria-label="Toggle alert chime"
            >
              <Icon name={soundEnabled ? 'volume-2' : 'volume-x'} size={18} />
            </button>

            {/* User Avatar Menu Popover Container */}
            <div style={{ position: 'relative' }}>
              <button
                type="button"
                onClick={() => setShowUserMenu(!showUserMenu)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '4px 10px',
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
                  }}
                >
                  {user?.name?.charAt(0) || 'A'}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.1, textAlign: 'left' }}>
                  <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text)' }}>
                    {user?.name?.split(' ')[0] || 'Admin'}
                  </span>
                  <span style={{ fontSize: 10, color: 'var(--text-muted)', textTransform: 'capitalize' }}>
                    {user?.role || 'Staff'}
                  </span>
                </div>
                <Icon name="chevron-down" size={14} style={{ color: 'var(--text-subtle)' }} />
              </button>

              {/* Avatar Popover Menu */}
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

                    {/* 3-Choice Theme Switcher */}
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
                            onClick={() => setThemeChoice(choice)}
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
                        handleSignOut();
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

        {/* Sound Unlock Banner (browser autoplay protection) */}
        {soundEnabled && !audioUnlocked && (
          <div
            style={{
              background: 'var(--info-bg)',
              color: 'var(--info)',
              borderBottom: '1px solid var(--border)',
              padding: '6px 16px',
              fontSize: 12,
              fontWeight: 600,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 10,
            }}
          >
            <span>Click to activate real-time kitchen alert chime in this browser tab.</span>
            <button
              type="button"
              onClick={async () => {
                const ok = await unlockAudio();
                if (ok) {
                  setAudioUnlocked(true);
                  playOrderChime();
                }
              }}
              className="btn btn-ghost btn-sm"
              style={{ border: '1px solid currentColor', padding: '2px 10px', fontWeight: 700 }}
            >
              Enable Sound
            </button>
          </div>
        )}

        {/* Offline Banner if disconnected */}
        {connectionState === 'offline' && (
          <div
            role="status"
            style={{
              background: 'var(--warning-bg)',
              color: 'var(--warning)',
              borderBottom: '1px solid var(--warning)',
              padding: '8px 16px',
              fontSize: 13,
              fontWeight: 600,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
            }}
          >
            <Icon name="wifi-off" size={16} />
            <span>Connection lost. Reconnecting to live server...</span>
          </div>
        )}

        {/* Dynamic Route Content */}
        <main id="main-content" className="admin-content" tabIndex={-1}>
          <Suspense fallback={<PageSkeleton />}>
            <Outlet />
          </Suspense>
        </main>

        {/* Mobile Navigation Bar (< 768px) */}
        <MobileNav
          themeChoice={themeChoice}
          onSetThemeChoice={setThemeChoice}
          soundEnabled={soundEnabled}
          onToggleSound={toggleSound}
        />
      </div>
    </div>
  );
}