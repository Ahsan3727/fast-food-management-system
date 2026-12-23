import { createApiClient, resolveApiEndpoints } from '@fastfood/api-client';
import { useAuthStore } from '@/store/auth.store';

export const { apiOrigin: API_ORIGIN, baseUrl: BASE_URL, socketUrl: SOCKET_URL } =
  resolveApiEndpoints(
    import.meta.env.VITE_API_URL,
    import.meta.env.VITE_SOCKET_URL,
    import.meta.env.PROD,
  );

const client = createApiClient({
  baseUrl: BASE_URL,
  clientHeader: 'mobile',
  channelName: 'ff-customer-refresh',
  getAccessToken: () => useAuthStore.getState().accessToken,
  getRefreshToken: () => useAuthStore.getState().refreshToken,
  setTokens: (accessToken, refreshToken) => useAuthStore.getState().setTokens(accessToken, refreshToken),
  logout: () => useAuthStore.getState().logout(),
  skipRefreshUrls: ['/auth/refresh', '/auth/guest', '/auth/otp/', '/auth/pin/verify'],
});

export const api = client.api;

export async function refreshAccessToken(): Promise<string> {
  const token = await client.refreshAccessToken();
  if (!token) throw new Error('No refresh token available');
  return token;
}

export default api;
