const prefetched = new Set<string>();

const ROUTE_LOADERS: Record<string, () => Promise<unknown>> = {
  '/': () => import('@/pages/DashboardPage'),
  '/orders': () => import('@/pages/OrdersPage'),
  '/menu': () => import('@/pages/MenuPage'),
  '/riders': () => import('@/pages/RidersPage'),
  '/customers': () => import('@/pages/CustomersPage'),
  '/analytics': () => import('@/pages/AnalyticsPage'),
  '/settings': () => import('@/pages/StoreAndPromosPage'),
};

export function prefetchAdminRoute(path: string): void {
  const loader = ROUTE_LOADERS[path];
  if (!loader || prefetched.has(path)) return;
  prefetched.add(path);
  void loader().catch(() => {
    prefetched.delete(path);
  });
}

export function scheduleIdleRoutePrefetch(): () => void {
  if (typeof window === 'undefined') return () => {};
  const coreRoutes = ['/orders', '/menu', '/riders'];
  const ric = (window as any).requestIdleCallback as
    | ((cb: () => void, opts?: { timeout: number }) => number)
    | undefined;

  if (typeof ric === 'function') {
    const id = ric(() => coreRoutes.forEach(prefetchAdminRoute), { timeout: 2500 });
    return () => (window as any).cancelIdleCallback?.(id);
  }

  const timer = window.setTimeout(() => coreRoutes.forEach(prefetchAdminRoute), 1200);
  return () => window.clearTimeout(timer);
}
