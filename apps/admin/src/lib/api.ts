import { createApiClient, resolveApiEndpoints } from '@fastfood/api-client';
import { useAdminStore } from '@/store/admin.store';

export const { apiOrigin: API_ORIGIN, baseUrl: BASE, socketUrl: SOCKET_URL } =
  resolveApiEndpoints(
    import.meta.env.VITE_API_URL,
    import.meta.env.VITE_SOCKET_URL,
    import.meta.env.PROD,
  );

const client = createApiClient({
  baseUrl: BASE,
  channelName: 'ff-admin-refresh',
  getAccessToken: () => useAdminStore.getState().accessToken,
  getRefreshToken: () => useAdminStore.getState().refreshToken,
  setTokens: (accessToken, refreshToken) => useAdminStore.getState().setTokens(accessToken, refreshToken),
  logout: () => useAdminStore.getState().logout(),
  skipRefreshUrls: ['/auth/login', '/auth/refresh'],
});

export const api = client.api;
export const refreshAccessToken = client.refreshAccessToken;

export default api;
