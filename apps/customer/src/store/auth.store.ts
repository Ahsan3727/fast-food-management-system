import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { initPush, clearPushToken } from '@/lib/push';
import { clearTrustedDeviceToken } from '@/lib/session';

export type SessionLevel = 'limited' | 'verified';

export interface SavedAddress {
  id?: string;
  _id?: string;
  label?: string;
  addressLine: string;
  landmark?: string;
  lat: number;
  lng: number;
  isDefault?: boolean;
}

export interface User {
  _id: string;
  name: string;
  phone?: string;
  email?: string;
  role: string;
  sessionLevel?: SessionLevel;
  loyaltyPointsBalance?: number;
  savedAddresses?: SavedAddress[];
  savedAddress?: {
    addressLine?: string;
    landmark?: string;
    lat?: number;
    lng?: number;
  };
}

interface AuthSessionPayload {
  accessToken: string;
  refreshToken: string;
  sessionLevel?: SessionLevel;
  hasAccount?: boolean;
  verificationRecommended?: boolean;
  user?: User;
}

interface AuthState {
  user: User | null;
  customerName: string;
  customerPhone: string;
  defaultAddress: string;
  accessToken: string | null;
  refreshToken: string | null;
  sessionLevel: SessionLevel | null;
  hasAccount: boolean;
  verificationRecommended: boolean;
  isAuthenticated: boolean;
  bootStatus: 'booting' | 'ready';

  setCustomerProfile: (data: { name?: string; phone?: string; defaultAddress?: string }) => void;
  setTokens: (access: string, refresh: string, sessionLevel?: SessionLevel) => void;
  setAuthSession: (data: AuthSessionPayload, confirmedPhone?: string) => void;
  setUser: (user: User) => void;
  setBootStatus: (status: 'booting' | 'ready') => void;
  logout: () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      user: null,
      customerName: '',
      customerPhone: '',
      defaultAddress: '',
      accessToken: null,
      refreshToken: null,
      sessionLevel: null,
      hasAccount: false,
      verificationRecommended: false,
      isAuthenticated: false,
      bootStatus: 'booting',

      setCustomerProfile: (data) =>
        set((state) => ({
          customerName: data.name !== undefined ? data.name : state.customerName,
          customerPhone: data.phone !== undefined ? data.phone : state.customerPhone,
          defaultAddress: data.defaultAddress !== undefined ? data.defaultAddress : state.defaultAddress,
        })),

      setTokens: (accessToken, refreshToken, sessionLevel) => {
        set((state) => ({
          accessToken,
          refreshToken,
          isAuthenticated: true,
          sessionLevel: sessionLevel ?? state.sessionLevel ?? 'limited',
        }));
        void initPush();
      },

      setAuthSession: (data, confirmedPhone) => {
        const level: SessionLevel =
          data.sessionLevel ?? data.user?.sessionLevel ?? 'limited';
        set((state) => ({
          accessToken: data.accessToken,
          refreshToken: data.refreshToken,
          isAuthenticated: true,
          sessionLevel: level,
          hasAccount: data.hasAccount ?? (level === 'verified' ? true : state.hasAccount),
          verificationRecommended:
            level === 'verified' ? false : (data.verificationRecommended ?? state.verificationRecommended),
          user: data.user ? { ...data.user, sessionLevel: level } : state.user,
          customerName: data.user?.name || state.customerName,
          customerPhone:
            level === 'verified'
              ? data.user?.phone || confirmedPhone || state.customerPhone
              : confirmedPhone || state.customerPhone,
        }));
        void initPush();
      },

      setUser: (user) =>
        set((state) => ({
          user,
          sessionLevel: user.sessionLevel ?? state.sessionLevel,
          customerName: user.name || state.customerName,
          // Keep full locally confirmed phone for limited sessions where server masks user.phone
          customerPhone:
            (user.sessionLevel ?? state.sessionLevel) === 'verified'
              ? user.phone || state.customerPhone
              : state.customerPhone,
        })),

      setBootStatus: (bootStatus) => set({ bootStatus }),

      logout: () => {
        void clearPushToken();
        void clearTrustedDeviceToken();
        set({
          user: null,
          accessToken: null,
          refreshToken: null,
          sessionLevel: null,
          hasAccount: false,
          verificationRecommended: false,
          isAuthenticated: false,
        });
      },
    }),
    {
      name: 'fastfood-auth',
      // Persist customer profile and refresh token
      partialize: (state) => ({
        refreshToken: state.refreshToken,
        user: state.user,
        sessionLevel: state.sessionLevel,
        hasAccount: state.hasAccount,
        verificationRecommended: state.verificationRecommended,
        isAuthenticated: state.isAuthenticated,
        customerName: state.customerName,
        customerPhone: state.customerPhone,
        defaultAddress: state.defaultAddress,
      }),
    },
  ),
);
