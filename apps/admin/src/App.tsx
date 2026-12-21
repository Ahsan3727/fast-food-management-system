import React, { lazy, Suspense, useEffect } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';

import { useAdminStore, selectIsAuthenticated } from '@/store/admin.store';
import api, { refreshAccessToken } from '@/lib/api';
import { Icon } from '@/components/Icon';
import { PageSkeleton } from '@/components/ui/Skeleton';
import AdminLayout from '@/layouts/AdminLayout';

// Route-level code splitting (Gate G9)
const LoginPage = lazy(() => import('@/pages/LoginPage'));
const DashboardPage = lazy(() => import('@/pages/DashboardPage'));
const OrdersPage = lazy(() => import('@/pages/OrdersPage'));
const MenuPage = lazy(() => import('@/pages/MenuPage'));
const RidersPage = lazy(() => import('@/pages/RidersPage'));
const CustomersPage = lazy(() => import('@/pages/CustomersPage'));
const AnalyticsPage = lazy(() => import('@/pages/AnalyticsPage'));
const StoreAndPromosPage = lazy(() => import('@/pages/StoreAndPromosPage'));

function Private() {
  const store = useAdminStore();
  const isAuthenticated = selectIsAuthenticated(store);
  const { bootStatus } = store;

  if (bootStatus === 'booting') {
    return (
      <div
        style={{
          minHeight: '100dvh',
          background: 'var(--bg-page)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16 }}>
          <div
            style={{
              width: 52,
              height: 52,
              borderRadius: 'var(--r-lg)',
              background: 'var(--chip-bg)',
              color: 'var(--action-bg)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: 'var(--shadow-2)',
            }}
          >
            <Icon name="flame" size={30} />
          </div>
          <p style={{ fontSize: 13, color: 'var(--text-muted)', fontWeight: 600 }}>
            Verifying Session…
          </p>
        </div>
      </div>
    );
  }

  return isAuthenticated ? <AdminLayout /> : <Navigate to="/login" replace />;
}

export default function App() {
  const { refreshToken, setUser, logout, setBootStatus } = useAdminStore();

  // Boot: Single-flight refresh token check
  useEffect(() => {
    let active = true;

    async function initializeSession() {
      if (!refreshToken) {
        setBootStatus('ready');
        return;
      }

      try {
        const token = await refreshAccessToken();
        if (token && active) {
          const res = await api.get('/users/me');
          const meUser = res.data?.user;
          if (meUser && ['admin', 'staff'].includes(meUser.role)) {
            setUser(meUser);
          } else {
            logout();
          }
        }
      } catch {
        if (active) logout();
      } finally {
        if (active) setBootStatus('ready');
      }
    }

    initializeSession();
    return () => {
      active = false;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Routes>
      <Route
        path="/login"
        element={
          <Suspense fallback={<PageSkeleton />}>
            <LoginPage />
          </Suspense>
        }
      />
      <Route path="/" element={<Private />}>
        <Route index element={<DashboardPage />} />
        <Route path="orders" element={<OrdersPage />} />
        <Route path="orders/:id" element={<OrdersPage />} />
        <Route path="menu" element={<MenuPage />} />
        <Route path="riders" element={<RidersPage />} />
        <Route path="customers" element={<CustomersPage />} />
        <Route path="analytics" element={<AnalyticsPage />} />
        <Route path="settings" element={<StoreAndPromosPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}