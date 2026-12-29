import { createContext, useCallback, useContext, type CSSProperties, type ReactNode } from 'react';
import * as ReactQuery from '@tanstack/react-query';
import { PullToRefresh, RefreshButton, useRefreshController } from '@fastfood/ui';

const FALLBACK_CTX = createContext<ReactQuery.QueryClient | undefined>(undefined);

function getSafeQueryClientContext() {
  try {
    return (
      (ReactQuery as { QueryClientContext?: typeof FALLBACK_CTX }).QueryClientContext ?? FALLBACK_CTX
    );
  } catch {
    return FALLBACK_CTX;
  }
}

export function useRiderRefresh(extraRefresh?: () => void | Promise<unknown>) {
  const qc = useContext(getSafeQueryClientContext());

  const run = useCallback(async () => {
    window.dispatchEvent(new Event('ff:rider-refresh'));
    await Promise.all([
      qc ? qc.invalidateQueries({ refetchType: 'active' }) : Promise.resolve(),
      extraRefresh ? Promise.resolve(extraRefresh()) : Promise.resolve(),
    ]);
  }, [qc, extraRefresh]);

  return useRefreshController(run);
}

export function RiderRefreshButton({
  extraRefresh,
  size = 'sm',
  style,
}: {
  extraRefresh?: () => void | Promise<unknown>;
  size?: 'sm' | 'md';
  style?: CSSProperties;
}) {
  const { refreshing, recentlyRefreshed, triggerRefresh } = useRiderRefresh(extraRefresh);
  return (
    <RefreshButton
      onRefresh={triggerRefresh}
      refreshing={refreshing}
      recentlyRefreshed={recentlyRefreshed}
      size={size}
      style={style}
    />
  );
}

export function RiderPullToRefresh({ children }: { children: ReactNode }) {
  const { refreshing, triggerRefresh } = useRiderRefresh();
  return (
    <PullToRefresh onRefresh={triggerRefresh} refreshing={refreshing}>
      {children}
    </PullToRefresh>
  );
}
