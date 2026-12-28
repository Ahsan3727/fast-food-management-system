import { useState, type FormEvent } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { useAdminStore } from '@/store/admin.store';
import api from '@/lib/api';
import { Icon, IconName } from '@/components/Icon';
import { queryKeys } from '@/api/queryKeys';
import { prefetchAdminRoute } from '@/lib/routePrefetch';

interface NavItem {
  path: string;
  icon: IconName;
  label: string;
}

const NAV: NavItem[] = [
  { path: '/', icon: 'home', label: 'Live Board' },
  { path: '/orders', icon: 'receipt', label: 'Orders' },
  { path: '/menu', icon: 'utensils', label: 'Menu Manager' },
  { path: '/riders', icon: 'bike', label: 'Riders & Fleet' },
  { path: '/customers', icon: 'users', label: 'Customers' },
  { path: '/analytics', icon: 'chart', label: 'Analytics' },
  { path: '/settings', icon: 'settings', label: 'Store & Promos' },
];

export default function Sidebar() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { logout } = useAdminStore();
  const [showPwModal, setShowPwModal] = useState(false);
  const [curPw, setCurPw] = useState('');
  const [nextPw, setNextPw] = useState('');
  const [pwSaving, setPwSaving] = useState(false);

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    if (nextPw.trim().length < 8) {
      toast.error('New password must be at least 8 characters');
      return;
    }
    setPwSaving(true);
    try {
      await api.post('/auth/change-password', { currentPassword: curPw, newPassword: nextPw });
      toast.success('Password changed. Please sign in again.');
      setShowPwModal(false);
      await handleLogout();
    } catch (err: any) {
      toast.error(err?.response?.data?.message ?? 'Could not change password');
    } finally {
      setPwSaving(false);
    }
  };

  const { data: placedCount = 0 } = useQuery<number>({
    queryKey: queryKeys.orders.placedCount,
    queryFn: async () => {
      try {
        const res = await api.get('/orders?status=PLACED&limit=1');
        if (typeof res.data?.total === 'number') return res.data.total;
        const list = res.data?.items ?? res.data?.orders ?? (Array.isArray(res.data) ? res.data : []);
        return list.length;
      } catch {
        return 0;
      }
    },
    staleTime: 15_000,
  });

  const handleLogout = async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      // ignore
    } finally {
      qc.clear();
      logout();
      navigate('/login');
    }
  };

  return (
    <aside className="admin-sidebar" aria-label="Main Navigation">
      <div className="sidebar-brand">
        <div className="sidebar-brand-icon">
          <Icon name="flame" size={22} />
        </div>
        <div className="sidebar-brand-name-wrap">
          <div className="sidebar-brand-name">FastFood</div>
          <div className="sidebar-brand-sub">Admin Portal</div>
        </div>
      </div>

      <nav className="sidebar-nav">
        {NAV.map((item) => (
          <NavLink
            key={item.path}
            to={item.path}
            onMouseEnter={() => prefetchAdminRoute(item.path)}
            onFocus={() => prefetchAdminRoute(item.path)}
            className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
            end={item.path === '/'}
          >
            <span className="nav-icon">
              <Icon name={item.icon} size={20} />
            </span>
            <span className="nav-item-label" style={{ flex: 1 }}>
              {item.label}
            </span>
            {item.path === '/orders' && placedCount > 0 && (
              <span
                className="nav-item-badge"
                style={{
                  minWidth: 20,
                  height: 20,
                  borderRadius: 'var(--r-pill)',
                  background: 'var(--danger-solid)',
                  color: 'var(--on-danger)',
                  fontSize: 11,
                  fontWeight: 800,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: '0 6px',
                }}
              >
                {placedCount}
              </span>
            )}
          </NavLink>
        ))}
      </nav>

      <div className="sidebar-bottom">
        <button
          type="button"
          className="nav-item"
          onClick={() => setShowPwModal(true)}
          aria-label="Change Password"
        >
          <span className="nav-icon">
            <Icon name="lock" size={20} />
          </span>
          <span className="nav-item-label">Change Password</span>
        </button>
        <button
          type="button"
          className="nav-item"
          onClick={handleLogout}
          aria-label="Sign Out"
        >
          <span className="nav-icon">
            <Icon name="out" size={20} />
          </span>
          <span className="nav-item-label">Sign Out</span>
        </button>
      </div>

      {showPwModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.55)',
            display: 'grid',
            placeItems: 'center',
            zIndex: 999,
            padding: 16,
          }}
          onClick={() => setShowPwModal(false)}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleChangePassword}
            style={{
              width: '100%',
              maxWidth: 380,
              background: 'var(--bg-surface)',
              border: '1px solid var(--border)',
              borderRadius: 'var(--r-lg)',
              padding: 20,
              display: 'grid',
              gap: 12,
            }}
          >
            <h3 style={{ margin: 0, fontSize: 17, fontWeight: 700, color: 'var(--text)' }}>
              Change Password
            </h3>
            <input
              type="password"
              className="input"
              placeholder="Current password"
              value={curPw}
              onChange={(e) => setCurPw(e.target.value)}
              required
            />
            <input
              type="password"
              className="input"
              placeholder="New password (min 8 chars)"
              minLength={8}
              value={nextPw}
              onChange={(e) => setNextPw(e.target.value)}
              required
            />
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-secondary" onClick={() => setShowPwModal(false)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={pwSaving}>
                {pwSaving ? 'Saving…' : 'Update Password'}
              </button>
            </div>
          </form>
        </div>
      )}
    </aside>
  );
}
