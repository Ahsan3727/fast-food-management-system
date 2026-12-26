import { useEffect, useRef, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';

function routeDepth(pathname: string): number {
  if (pathname === '/') return 0;
  if (pathname === '/menu') return 1;
  if (pathname === '/orders') return 2;
  if (pathname === '/profile') return 3;
  if (pathname === '/search') return 4;
  if (pathname.startsWith('/menu/')) return 5;
  if (pathname === '/cart') return 6;
  if (pathname === '/checkout') return 7;
  if (/^\/orders\/[^/]+\/track$/.test(pathname)) return 9;
  if (pathname.startsWith('/orders/')) return 8;
  return 0;
}

/**
 * Applies directional forward/back slide entrance across routes using WAAPI
 * (`fill: 'none'` ensures no lingering `transform` traps fixed bottom bars or dialogs).
 */
export function RouteStage({ children }: { children: ReactNode }) {
  const location = useLocation();
  const stageRef = useRef<HTMLDivElement>(null);
  const prevDepthRef = useRef<number | null>(null);
  const prevPathRef = useRef<string>(location.pathname);

  useEffect(() => {
    const el = stageRef.current;
    const nextDepth = routeDepth(location.pathname);
    const prevDepth = prevDepthRef.current;
    const changed = prevPathRef.current !== location.pathname;

    prevDepthRef.current = nextDepth;
    prevPathRef.current = location.pathname;

    if (!el || prevDepth === null || !changed) return;
    if (typeof el.animate !== 'function') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

    const dir = nextDepth >= prevDepth ? 1 : -1;
    el.animate(
      [
        { transform: `translateX(${dir * 24}px)`, opacity: 0.72 },
        { transform: 'translateX(0)', opacity: 1 },
      ],
      { duration: 240, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
    );
  }, [location.pathname]);

  return (
    <div ref={stageRef} style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      {children}
    </div>
  );
}
