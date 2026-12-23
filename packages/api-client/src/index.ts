import axios, { type AxiosInstance } from 'axios';
import { createRefreshCoordinator, type RefreshTokenPair } from './refresh-mutex';

export * from './refresh-mutex';
export * from './contracts';

export interface CreateApiClientOptions {
  baseUrl: string;
  clientHeader?: string;
  channelName: string;
  getAccessToken: () => string | null;
  getRefreshToken: () => string | null;
  setTokens: (access: string, refresh: string) => void;
  logout: () => void;
  skipRefreshUrls?: string[];
}

export function createApiClient(opts: CreateApiClientOptions): {
  api: AxiosInstance;
  refreshAccessToken: () => Promise<string | null>;
} {
  const api = axios.create({
    baseURL: opts.baseUrl,
    timeout: 15_000,
    headers: {
      'Content-Type': 'application/json',
      ...(opts.clientHeader ? { 'X-Client': opts.clientHeader } : {}),
    },
  });

  api.interceptors.request.use((config) => {
    const token = opts.getAccessToken();
    if (token) {
      config.headers = config.headers ?? {};
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  });

  const refreshAccessToken = createRefreshCoordinator({
    channelName: opts.channelName,
    storageKey: `ff:refresh-sync:${opts.channelName}`,
    performRefresh: async (): Promise<RefreshTokenPair | null> => {
      const refreshToken = opts.getRefreshToken();
      if (!refreshToken) {
        opts.logout();
        return null;
      }
      try {
        const { data } = await axios.post(`${opts.baseUrl}/auth/refresh`, { refreshToken });
        return { accessToken: data.accessToken, refreshToken: data.refreshToken };
      } catch {
        opts.logout();
        return null;
      }
    },
    onRefreshed: (tokens) => opts.setTokens(tokens.accessToken, tokens.refreshToken),
  });

  const skipUrls = opts.skipRefreshUrls ?? ['/auth/refresh', '/auth/login'];

  api.interceptors.response.use(
    (res) => res,
    async (error) => {
      const original = error.config as (typeof error.config & { _retry?: boolean }) | undefined;
      const url = original?.url ?? '';
      const isAuthRoute = skipUrls.some((p) => url.includes(p));

      if (error.response?.status === 401 && original && !original._retry && !isAuthRoute) {
        original._retry = true;
        const token = await refreshAccessToken();
        if (token) {
          original.headers = original.headers ?? {};
          original.headers.Authorization = `Bearer ${token}`;
          return api(original);
        }
      }
      return Promise.reject(error);
    },
  );

  return { api, refreshAccessToken };
}
