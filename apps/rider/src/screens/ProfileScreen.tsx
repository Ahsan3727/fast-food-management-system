import { useState, useEffect, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { useRiderAuthStore } from '@/store/auth.store';
import api from '@/lib/api';
import { clearPushToken } from '@/lib/push';
import { stopLocationTracking } from '@/lib/location';
import { Icon } from '@/components/Icon';
import RiderBottomNav from '@/components/RiderBottomNav';
import { ConnectionBanner } from '@/components/ConnectionBanner';
import { RiderRefreshButton } from '@/hooks/useRiderRefresh';
import { applyThemeChoice, persistThemeChoice, readThemeChoice, type ThemeChoice } from '@fastfood/ui';


export default function ProfileScreen() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { rider, setRider, logout } = useRiderAuthStore();

  const refreshProfile = async () => {
    try {
      const { data } = await api.get('/users/me');
      if (data?.user) setRider(data.user);
    } catch {
      // handled gracefully by ConnectionBanner / caller
    }
  };

  useEffect(() => {
    const onRefresh = () => { void refreshProfile(); };
    window.addEventListener('ff:rider-refresh', onRefresh);
    return () => window.removeEventListener('ff:rider-refresh', onRefresh);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const [themeChoice, setThemeChoice] = useState<ThemeChoice>(() => readThemeChoice('ff-rider-theme', 'system'));
  const [showPwForm, setShowPwForm] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [pwSaving, setPwSaving] = useState(false);

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    if (newPassword.trim().length < 8) {
      toast.error('New password must be at least 8 characters');
      return;
    }
    setPwSaving(true);
    try {
      await api.post('/auth/change-password', { currentPassword, newPassword });
      toast.success('Password changed. Please sign in again.');
      await api.post('/auth/logout').catch(() => {});
      qc.clear();
      logout();
      navigate('/login', { replace: true });
    } catch (err: any) {
      toast.error(err?.response?.data?.message ?? 'Could not change password');
    } finally {
      setPwSaving(false);
    }
  };

  useEffect(() => {
    persistThemeChoice('ff-rider-theme', themeChoice);
    applyThemeChoice(themeChoice);
    if (themeChoice !== 'system') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = () => applyThemeChoice('system');
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, [themeChoice]);

  const handleLogout = async () => {
    try {
      await stopLocationTracking();
      await clearPushToken();
      await api.post('/riders/status', { isOnline: false }).catch(() => {});
      await api.post('/auth/logout').catch(() => {});
    } finally {
      qc.clear();
      logout();
      navigate('/login', { replace: true });
    }
  };

  const initial = rider?.name?.[0]?.toUpperCase() ?? 'R';

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        minHeight: '100vh',
        background: 'var(--bg)',
        color: 'var(--text)',
      }}
    >
      {/* Network Connectivity Banner */}
      <ConnectionBanner />

      <div style={{ flex: 1, padding: '24px 20px', overflowY: 'auto' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', margin: '0 0 20px', gap: 10 }}>
          <h1 style={{ fontSize: 22, fontWeight: 800, margin: 0, color: 'var(--text)' }}>
            Rider Profile
          </h1>
          <RiderRefreshButton extraRefresh={refreshProfile} />
        </div>

        {/* User Card */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 16,
            padding: 16,
            borderRadius: 16,
            background: 'var(--bg-surface)',
            border: '1px solid var(--border)',
            marginBottom: 24,
          }}
        >
          <div
            style={{
              width: 56,
              height: 56,
              borderRadius: '50%',
              background: 'var(--tint-bg)',
              color: 'var(--action-bg)',
              display: 'grid',
              placeItems: 'center',
              fontWeight: 800,
              fontSize: 22,
              flexShrink: 0,
            }}
          >
            {initial}
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2 style={{ fontSize: 16, fontWeight: 700, margin: 0, color: 'var(--text)' }}>
              {rider?.name || 'Rider'}
            </h2>
            <p style={{ fontSize: 13, color: 'var(--text-subtle)', margin: '2px 0 0' }}>
              {rider?.phone || 'Delivery Partner'}
            </p>
          </div>
        </div>

        {/* Actions Menu */}
        <div
          style={{
            background: 'var(--bg-surface)',
            border: '1px solid var(--border)',
            borderRadius: 16,
            overflow: 'hidden',
            marginBottom: 24,
          }}
        >
          {/* Earnings link */}
          <button
            onClick={() => navigate('/earnings')}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              width: '100%',
              padding: '16px',
              border: 'none',
              background: 'none',
              color: 'var(--text)',
              fontSize: 14,
              fontWeight: 600,
              cursor: 'pointer',
              borderBottom: '1px solid var(--border)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <Icon name="cash" size={18} style={{ color: 'var(--action-bg)' }} />
              <span>Earnings History & Ledger</span>
            </div>
            <Icon name="right" size={16} style={{ color: 'var(--text-subtle)' }} />
          </button>

          {/* Change Password (`SEC-02`) */}
          <div style={{ borderBottom: '1px solid var(--border)' }}>
            <button
              type="button"
              onClick={() => setShowPwForm((v) => !v)}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                width: '100%',
                padding: '16px',
                border: 'none',
                background: 'none',
                color: 'var(--text)',
                fontSize: 14,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <Icon name="lock" size={18} style={{ color: 'var(--text-muted)' }} />
                <span>Change Password</span>
              </div>
              <Icon name="right" size={16} style={{ color: 'var(--text-subtle)' }} />
            </button>
            {showPwForm && (
              <form onSubmit={handleChangePassword} style={{ padding: '0 16px 16px', display: 'grid', gap: 10 }}>
                <input
                  type="password"
                  className="input"
                  placeholder="Current password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  required
                />
                <input
                  type="password"
                  className="input"
                  placeholder="New password (min 8 characters)"
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                />
                <button type="submit" className="btn-primary" disabled={pwSaving}>
                  {pwSaving ? 'Updating…' : 'Update Password'}
                </button>
              </form>
            )}
          </div>

          {/* 3-Choice Theme Switcher Segmented Control */}
          <div
            style={{
              padding: '16px',
              borderBottom: '1px solid var(--border)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Icon name="sun" size={18} style={{ color: 'var(--text-muted)' }} />
                <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--text)' }}>
                  Theme Appearance
                </span>
              </div>
              <span style={{ fontSize: 12, color: 'var(--text-subtle)', textTransform: 'capitalize' }}>
                {themeChoice}
              </span>
            </div>

            <div
              role="radiogroup"
              aria-label="Theme selection"
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr 1fr',
                gap: 4,
                padding: 4,
                background: 'var(--bg-sunken)',
                borderRadius: 'var(--radius-md, 10px)',
                border: '1px solid var(--border)',
              }}
            >
              {(['system', 'light', 'dark'] as const).map(choice => {
                const active = themeChoice === choice;
                return (
                  <button
                    key={choice}
                    role="radio"
                    aria-checked={active}
                    onClick={() => setThemeChoice(choice)}
                    style={{
                      height: 36,
                      borderRadius: 8,
                      border: 'none',
                      background: active ? 'var(--bg-surface)' : 'transparent',
                      color: active ? 'var(--action-bg)' : 'var(--text-muted)',
                      fontSize: 13,
                      fontWeight: active ? 700 : 500,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 6,
                      boxShadow: active ? 'var(--shadow-1)' : 'none',
                      transition: 'background var(--dur-fast), color var(--dur-fast)',
                      textTransform: 'capitalize',
                    }}
                  >
                    <Icon
                      name={choice === 'dark' ? 'moon' : choice === 'light' ? 'sun' : 'device'}
                      size={14}
                    />
                    <span>{choice}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Sign Out */}
          <button
            onClick={handleLogout}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              width: '100%',
              padding: '16px',
              border: 'none',
              background: 'none',
              color: 'var(--bad)',
              fontSize: 14,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            <Icon name="out" size={18} />
            <span>Sign Out</span>
          </button>
        </div>

        <p style={{ fontSize: 12, color: 'var(--text-subtle)', textAlign: 'center' }}>
          FastFood Rider Portal · Ember Design System v1.0
        </p>
      </div>

      <RiderBottomNav active="profile" />
    </div>
  );
}
