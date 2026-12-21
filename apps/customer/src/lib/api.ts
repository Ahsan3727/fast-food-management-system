import axios from 'axios';
import { useAuthStore } from '@/store/auth.store';

const envUrl = import.meta.env.VITE_API_URL;
const isDeadHyperlift = envUrl && envUrl.includes('hyperlift.io');
const RAW_URL =
  !envUrl || isDeadHyperlift
    ? import.meta.env.PROD
      ? 'https://fast-food-management-system.onrender.com/v1'
      : 'http://localhost:5000/v1'
    : envUrl;
export const API_ORIGIN = RAW_URL.replace(/\/v1\/?$/, '');
export const BASE_URL = RAW_URL.endsWith('/v1') ? RAW_URL : `${RAW_URL.replace(/\/$/, '')}/v1`;

const socketEnv = import.meta.env.VITE_SOCKET_URL;
export const SOCKET_URL =
  !socketEnv || socketEnv.includes('hyperlift.io')
    ? import.meta.env.PROD
      ? 'https://fast-food-management-system.onrender.com'
      : API_ORIGIN
    : socketEnv;

export const api = axios.create({
  baseURL: BASE_URL,
  timeout: 15_000,
  headers: { 'Content-Type': 'application/json', 'X-Client': 'mobile' },
});

// Attach access token to every request
api.interceptors.request.use((config) => {
  const token = useAuthStore.getState().accessToken;
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// Single-flight refresh token promise shared by boot and 401 interceptor
let refreshPromise: Promise<string> | null = null;

export async function refreshAccessToken(): Promise<string> {
  if (refreshPromise) return refreshPromise;

  const { refreshToken, setTokens, logout } = useAuthStore.getState();
  if (!refreshToken) {
    logout();
    return Promise.reject(new Error('No refresh token available'));
  }

  refreshPromise = axios
    .post(`${BASE_URL}/auth/refresh`, { refreshToken })
    .then(({ data }) => {
      setTokens(data.accessToken, data.refreshToken);
      return data.accessToken as string;
    })
    .catch((err) => {
      logout();
      throw err;
    })
    .finally(() => {
      refreshPromise = null;
    });

  return refreshPromise;
}

api.interceptors.response.use(
  (res) => res,
  async (error) => {
    const original = error.config as (typeof error.config & { _retry?: boolean }) | undefined;
    const url = original?.url ?? '';
    const isAuthEndpoint =
      url.includes('/auth/refresh') ||
      url.includes('/auth/guest') ||
      url.includes('/auth/otp/');

    if (error.response?.status === 401 && original && !original._retry && !isAuthEndpoint) {
      original._retry = true;
      try {
        const token = await refreshAccessToken();
        original.headers = original.headers ?? {};
        original.headers.Authorization = `Bearer ${token}`;
        return api(original);
      } catch (refreshErr) {
        return Promise.reject(refreshErr);
      }
    }
    return Promise.reject(error);
  },
);

export default api;
