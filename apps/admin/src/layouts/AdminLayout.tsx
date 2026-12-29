import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { applyThemeChoice, persistThemeChoice, PullToRefresh, readThemeChoice, type ThemeChoice } from '@fastfood/ui';
import { useAdminStore } from '@/store/admin.store';
import api from '@/lib/api';
import { queryKeys } from '@/api/queryKeys';
import { isAudioReady, unlockAudio, playOrderChime } from '@/lib/alerts';
import { scheduleIdleRoutePrefetch } from '@/lib/routePrefetch';
import { Icon } from '@/components/Icon';
import Sidebar from '@/components/Sidebar';
import MobileNav from '@/components/MobileNav';
import { AdminHeader } from '@/components/AdminHeader';
import { PageSkeleton } from '@/components/ui/Skeleton';
import { useAdminSocket } from '@/hooks/useAdminSocket';
import { useAdminRefresh } from '@/hooks/useAdminRefresh';

const PAGE_TITLES: Record<string, string> = {
  '/': 'Live Operations Board',
  '/orders': 'Order Management',
  '/menu': 'Menu & Inventory',
  '/riders': 'Fleet & Dispatch',
  '/customers': 'Customer Directory',
  '/analytics': 'Performance Analytics',
  '/settings': 'Store Settings & Promos',
};

export default function AdminLayout() {
  const { user, accessToken, logout } = useAdminStore();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const liveRegionRef = useRef<HTMLDivElement | null>(null);
  const { refreshing, recentlyRefreshed, triggerRefresh } = useAdminRefresh();

  const [connectionState, setConnectionState] = useState<'live' | 'connecting' | 'offline'>('connecting');
  const [soundEnabled, setSoundEnabled] = useState<boolean>(
    () => localStorage.getItem('ember_admin_sound') !== 'false',
  );
  const soundEnabledRef = useRef(soundEnabled);
  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);
  const [audioUnlocked, setAudioUnlocked] = useState<boolean>(() => isAudioReady());
  const [themeChoice, setThemeChoice] = useState<ThemeChoice>(
    () => readThemeChoice('ff-admin-theme', 'dark'),
  );

  const announce = useCallback((msg: string) => {
    if (liveRegionRef.current) {
      liveRegionRef.current.textContent = msg;
    }
  }, []);

  useEffect(() => {
    if (!accessToken) return;
    return scheduleIdleRoutePrefetch();
  }, [accessToken]);

  const { data: storeConfig } = useQuery<any>({
    queryKey: ['app-config'],
    queryFn: () => api.get('/app-config').then((r) => r.data),
    staleTime: 60_000,
  });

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

  const { data: placedCount = 0 } = useQuery<number>({
    queryKey: queryKeys.orders.placedCount,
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

  useEffect(() => {
    document.title = placedCount > 0 ? `(${placedCount}) FastFood Admin` : 'FastFood Admin';
  }, [placedCount]);

  useEffect(() => {
    persistThemeChoice('ff-admin-theme', themeChoice);
    applyThemeChoice(themeChoice);
    if (themeChoice !== 'system') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = () => applyThemeChoice('system');
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, [themeChoice]);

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

  useEffect(() => {
    if (placedCount <= 0 || !soundEnabled) return;
    const timer = setInterval(() => {
      if (soundEnabledRef.current) {
        playOrderChime();
      }
    }, 15_000);
    return () => clearInterval(timer);
  }, [placedCount, soundEnabled]);

  const socketRef = useAdminSocket({
    accessToken,
    soundEnabled,
    onConnectionStateChange: setConnectionState,
    onAnnouncement: announce,
  });

  const toggleSound = useCallback(async () => {
    const ok = await unlockAudio();
    if (ok) setAudioUnlocked(true);
    setSoundEnabled((prev) => {
      const next = !prev;
      localStorage.setItem('ember_admin_sound', String(next));
      if (next) playOrderChime();
      return next;
    });
  }, []);

  const handleSignOut = useCallback(async () => {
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
  }, [qc, logout, navigate, socketRef]);

  return (
    <div className="admin-layout">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      <div ref={liveRegionRef} aria-live="polite" aria-atomic="true" className="sr-only" />

      <Sidebar />

      <div className="admin-main">
        <AdminHeader
          title={
            PAGE_TITLES[location.pathname] ||
            (location.pathname.startsWith('/orders/') ? 'Order Management' : 'Admin Panel')
          }
          searchInputRef={searchInputRef}
          storeConfig={storeConfig}
          connectionState={connectionState}
          placedCount={placedCount}
          soundEnabled={soundEnabled}
          onToggleSound={toggleSound}
          user={user}
          themeChoice={themeChoice}
          onSetThemeChoice={setThemeChoice}
          onSignOut={handleSignOut}
          onRefresh={triggerRefresh}
          refreshing={refreshing}
          recentlyRefreshed={recentlyRefreshed}
        />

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

        <main id="main-content" className="admin-content" tabIndex={-1}>
          <PullToRefresh onRefresh={triggerRefresh} refreshing={refreshing}>
            <Suspense fallback={<PageSkeleton />}>
              <Outlet />
            </Suspense>
          </PullToRefresh>
        </main>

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
