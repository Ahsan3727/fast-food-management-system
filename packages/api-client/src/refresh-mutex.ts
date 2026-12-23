export interface RefreshTokenPair {
  accessToken: string;
  refreshToken: string;
}

export interface RefreshCoordinatorOptions {
  channelName: string;
  storageKey: string;
  performRefresh: () => Promise<RefreshTokenPair | null>;
  onRefreshed: (tokens: RefreshTokenPair) => void;
}

/**
 * Coordinates single-flight refresh token rotation across concurrent requests AND
 * sibling browser tabs using BroadcastChannel + Web Locks fallback (`CQ-13`, `CQ-19`).
 * Prevents one tab from invalidating another tab's rotating refresh family.
 */
export function createRefreshCoordinator(opts: RefreshCoordinatorOptions) {
  let inFlight: Promise<string | null> | null = null;

  const broadcastTokens = (tokens: RefreshTokenPair) => {
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        const ch = new BroadcastChannel(opts.channelName);
        ch.postMessage({ type: 'refreshed', ...tokens, at: Date.now() });
        ch.close();
      }
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(opts.storageKey, JSON.stringify({ ...tokens, at: Date.now() }));
      }
    } catch {
      // ignore cross-tab broadcast failures in restricted contexts
    }
  };

  const execute = async (): Promise<string | null> => {
    const run = async (): Promise<string | null> => {
      const tokens = await opts.performRefresh();
      if (!tokens) return null;
      opts.onRefreshed(tokens);
      broadcastTokens(tokens);
      return tokens.accessToken;
    };

    const locks = typeof navigator !== 'undefined' ? (navigator as any).locks : undefined;
    if (locks && typeof locks.request === 'function') {
      return locks.request(`ff-refresh-${opts.channelName}`, async () => run());
    }
    return run();
  };

  return async function refreshAccessToken(): Promise<string | null> {
    if (inFlight) return inFlight;
    inFlight = execute().finally(() => {
      inFlight = null;
    });
    return inFlight;
  };
}
