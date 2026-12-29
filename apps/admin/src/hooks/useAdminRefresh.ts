import { createContext, useCallback, useContext } from 'react';
import * as ReactQuery from '@tanstack/react-query';
import { useRefreshController } from '@fastfood/ui';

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

export function useAdminRefresh(extraRefresh?: () => void | Promise<unknown>) {
  const qc = useContext(getSafeQueryClientContext());

  const run = useCallback(async () => {
    await Promise.all([
      qc ? qc.invalidateQueries({ refetchType: 'active' }) : Promise.resolve(),
      extraRefresh ? Promise.resolve(extraRefresh()) : Promise.resolve(),
    ]);
  }, [qc, extraRefresh]);

  return useRefreshController(run);
}
