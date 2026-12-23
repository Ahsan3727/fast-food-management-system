import { createApiClient, resolveApiEndpoints } from '@fastfood/api-client';
import { useRiderAuthStore } from '@/store/auth.store';

export const { apiOrigin: API_ORIGIN, baseUrl: BASE_URL, socketUrl: SOCKET_URL } =
  resolveApiEndpoints(
    import.meta.env.VITE_API_URL,
    import.meta.env.VITE_SOCKET_URL,
    import.meta.env.PROD,
  );

const client = createApiClient({
  baseUrl: BASE_URL,
  clientHeader: 'rider',
  channelName: 'ff-rider-refresh',
  getAccessToken: () => useRiderAuthStore.getState().accessToken,
  getRefreshToken: () => useRiderAuthStore.getState().refreshToken,
  setTokens: (accessToken, refreshToken) => useRiderAuthStore.getState().setTokens(accessToken, refreshToken),
  logout: () => useRiderAuthStore.getState().logout(),
  skipRefreshUrls: ['/auth/login', '/auth/refresh'],
});

export const api = client.api;

export async function refreshAccessToken(): Promise<string> {
  const token = await client.refreshAccessToken();
  if (!token) throw new Error('No refresh token available');
  return token;
}

export default api;
