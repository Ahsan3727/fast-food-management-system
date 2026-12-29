import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type TouchEvent,
} from 'react';
import { Icon } from './Icon';

const MIN_SPIN_MS = 380;
const PULL_THRESHOLD_PX = 58;
const PULL_MAX_PX = 84;
const SKIP_TARGET_SELECTOR =
  '.leaflet-container, canvas, [data-no-ptr="true"], [role="slider"], input, textarea, select';

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function hasScrolledAncestor(target: EventTarget | null, boundary: HTMLElement | null): boolean {
  if (typeof window !== 'undefined' && (window.scrollY > 2 || document.documentElement.scrollTop > 2)) {
    return true;
  }
  let el = target instanceof HTMLElement ? target : null;
  while (el && el !== document.body) {
    const oy = window.getComputedStyle(el).overflowY;
    if ((oy === 'auto' || oy === 'scroll') && el.scrollTop > 2) {
      return true;
    }
    if (el === boundary) break;
    el = el.parentElement;
  }
  return false;
}

export function useRefreshController(onRefresh: () => void | Promise<unknown>) {
  const [refreshing, setRefreshing] = useState(false);
  const [recentlyRefreshed, setRecentlyRefreshed] = useState(false);
  const pendingRef = useRef(false);
  const mountedRef = useRef(true);
  const doneTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onRefreshRef = useRef(onRefresh);
  onRefreshRef.current = onRefresh;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (doneTimerRef.current) clearTimeout(doneTimerRef.current);
    };
  }, []);

  const triggerRefresh = useCallback(async () => {
    if (pendingRef.current) return;
    pendingRef.current = true;
    setRefreshing(true);
    setRecentlyRefreshed(false);
    const minSpin = new Promise((r) => setTimeout(r, MIN_SPIN_MS));
    try {
      await Promise.all([Promise.resolve(onRefreshRef.current()), minSpin]);
      if (!mountedRef.current) return;
      setRecentlyRefreshed(true);
      if (doneTimerRef.current) clearTimeout(doneTimerRef.current);
      doneTimerRef.current = setTimeout(() => {
        if (mountedRef.current) setRecentlyRefreshed(false);
      }, 1000);
    } finally {
      pendingRef.current = false;
      if (mountedRef.current) setRefreshing(false);
    }
  }, []);

  return { refreshing, recentlyRefreshed, triggerRefresh };
}

export interface RefreshButtonProps {
  onRefresh: () => void | Promise<unknown>;
  refreshing?: boolean;
  recentlyRefreshed?: boolean;
  label?: string;
  ariaLabel?: string;
  title?: string;
  size?: 'sm' | 'md';
  className?: string;
  style?: CSSProperties;
}

export function RefreshButton({
  onRefresh,
  refreshing = false,
  recentlyRefreshed = false,
  label,
  ariaLabel = 'Refresh page',
  title = 'Refresh current view',
  size = 'sm',
  className,
  style,
}: RefreshButtonProps) {
  const iconWrapRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    const el = iconWrapRef.current;
    if (!el || !refreshing || typeof el.animate !== 'function' || prefersReducedMotion()) return;
    const anim = el.animate(
      [{ transform: 'rotate(0deg)' }, { transform: 'rotate(360deg)' }],
      { duration: 720, iterations: Infinity, easing: 'linear' },
    );
    return () => anim.cancel();
  }, [refreshing]);

  const dim = size === 'md' ? 40 : 36;
  return (
    <button
      type="button"
      onClick={() => void onRefresh()}
      disabled={refreshing}
      aria-label={refreshing ? 'Refreshing…' : ariaLabel}
      aria-busy={refreshing}
      title={refreshing ? 'Refreshing…' : title}
      className={className}
      style={{
        height: dim,
        minWidth: dim,
        padding: label ? '0 12px' : 0,
        borderRadius: 'var(--r-pill)',
        border: `1px solid ${recentlyRefreshed ? 'var(--ok)' : 'var(--border)'}`,
        background: 'var(--bg-surface)',
        color: recentlyRefreshed ? 'var(--ok)' : refreshing ? 'var(--action-bg)' : 'var(--text)',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        fontSize: 12,
        fontWeight: 700,
        cursor: refreshing ? 'wait' : 'pointer',
        flexShrink: 0,
        boxShadow: 'var(--shadow-1)',
        transition: 'color 160ms ease, border-color 160ms ease, opacity 160ms ease',
        ...style,
      }}
    >
      <span
        ref={iconWrapRef}
        style={{ display: 'inline-grid', placeItems: 'center', lineHeight: 0 }}
        aria-hidden="true"
      >
        <Icon name={recentlyRefreshed && !refreshing ? 'check' : 'refresh'} size={size === 'md' ? 17 : 15} />
      </span>
      {label && <span>{refreshing ? 'Refreshing…' : recentlyRefreshed ? 'Updated' : label}</span>}
    </button>
  );
}

export interface PullToRefreshProps {
  onRefresh: () => void | Promise<unknown>;
  refreshing?: boolean;
  disabled?: boolean;
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
}

export function PullToRefresh({
  onRefresh,
  refreshing = false,
  disabled = false,
  children,
  className,
  style,
}: PullToRefreshProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const spinRef = useRef<HTMLSpanElement | null>(null);
  const startRef = useRef<{ x: number; y: number } | null>(null);
  const [pullPx, setPullPx] = useState(0);

  useEffect(() => {
    const el = spinRef.current;
    if (!el || !refreshing || typeof el.animate !== 'function' || prefersReducedMotion()) return;
    const anim = el.animate(
      [{ transform: 'rotate(0deg)' }, { transform: 'rotate(360deg)' }],
      { duration: 720, iterations: Infinity, easing: 'linear' },
    );
    return () => anim.cancel();
  }, [refreshing]);

  const handleTouchStart = useCallback(
    (e: TouchEvent<HTMLDivElement>) => {
      if (disabled || refreshing || e.touches.length !== 1) return;
      const target = e.target;
      if (target instanceof HTMLElement && target.closest(SKIP_TARGET_SELECTOR)) return;
      if (hasScrolledAncestor(target, rootRef.current)) return;
      const t = e.touches[0];
      startRef.current = { x: t.clientX, y: t.clientY };
    },
    [disabled, refreshing],
  );

  const handleTouchMove = useCallback(
    (e: TouchEvent<HTMLDivElement>) => {
      if (!startRef.current || disabled || refreshing || e.touches.length !== 1) return;
      const t = e.touches[0];
      const dx = t.clientX - startRef.current.x;
      const dy = t.clientY - startRef.current.y;
      if (dy <= 6 || Math.abs(dx) * 1.25 > dy) {
        if (Math.abs(dx) > 12 || dy < -4) startRef.current = null;
        return;
      }
      if (hasScrolledAncestor(e.target, rootRef.current)) {
        startRef.current = null;
        setPullPx(0);
        return;
      }
      const damped = Math.min(PULL_MAX_PX, Math.round(dy * 0.5));
      setPullPx(damped);
    },
    [disabled, refreshing],
  );

  const handleTouchEnd = useCallback(() => {
    const reached = pullPx >= PULL_THRESHOLD_PX;
    startRef.current = null;
    setPullPx(0);
    if (reached && !disabled && !refreshing) {
      void onRefresh();
    }
  }, [pullPx, disabled, refreshing, onRefresh]);

  const activeOffset = refreshing ? 54 : pullPx;
  const ready = pullPx >= PULL_THRESHOLD_PX;

  return (
    <div
      ref={rootRef}
      className={className}
      style={{ position: 'relative', flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0, ...style }}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
    >
      {activeOffset > 10 && (
        <div
          role="status"
          aria-live="polite"
          data-testid="pull-refresh-pill"
          style={{
            position: 'fixed',
            top: `calc(env(safe-area-inset-top, 0px) + ${Math.min(72, Math.max(12, activeOffset - 6))}px)`,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 250,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            padding: '7px 14px',
            borderRadius: 'var(--r-pill)',
            background: ready || refreshing ? 'var(--action-bg)' : 'var(--bg-surface)',
            color: ready || refreshing ? 'var(--action-fg)' : 'var(--text)',
            border: `1px solid ${ready || refreshing ? 'var(--action-bg)' : 'var(--border)'}`,
            boxShadow: 'var(--shadow-2)',
            fontSize: 12,
            fontWeight: 700,
            pointerEvents: 'none',
          }}
        >
          <span
            ref={spinRef}
            style={{
              display: 'inline-grid',
              placeItems: 'center',
              lineHeight: 0,
              transform: !refreshing ? `rotate(${Math.min(240, pullPx * 3)}deg)` : undefined,
            }}
            aria-hidden="true"
          >
            <Icon name="refresh" size={14} />
          </span>
          <span>{refreshing ? 'Refreshing…' : ready ? 'Release to refresh' : 'Pull to refresh'}</span>
        </div>
      )}
      {children}
    </div>
  );
}
