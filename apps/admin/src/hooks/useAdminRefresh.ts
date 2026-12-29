import { createContext, useCallback, useContext } from 'react';
import * as ReactQuery from '@tanstack/react-query';
import { useRefreshController } from '@fastfood/ui';

const FALLBACK_CTX = createContext<ReactQuery.QueryClient | undefined>(undefined);

export function useAdminRefresh(extraRefresh?: () => void | Promise<unknown>) {
  const ctx = (
    ReactQuery as { QueryClientContext?: React.Context<ReactQuery.QueryClient | undefined> }
  ).QueryClientContext;
  const qc = useContext(ctx ?? FALLBACK_CTX);

  const run = useCallback(async () => {
    await Promise.all([
      qc ? qc.invalidateQueries({ refetchType: 'active' }) : Promise.resolve(),
      extraRefresh ? Promise.resolve(extraRefresh()) : Promise.resolve(),
    ]);
  }, [qc, extraRefresh]);

  return useRefreshController(run);
}
