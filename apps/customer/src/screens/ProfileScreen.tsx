import { useState, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import api from '@/lib/api';
import { QK } from '@/api/queryKeys';
import { useAppConfig } from '@/hooks/useAppConfig';
import { useAuthStore, type SavedAddress } from '@/store/auth.store';
import { formatMoneyCompact } from '@fastfood/utils';
import AppNav from '@/components/AppNav';
import { Icon } from '@/components/Icon';
import { ConnectionBanner } from '@/components/ConnectionBanner';
import { GuestSignInModal } from '@/components/GuestSignInModal';
import { applyThemeChoice, persistThemeChoice, readThemeChoice, type ThemeChoice } from '@fastfood/ui';


export default function ProfileScreen() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data: appConfig } = useAppConfig();
  const {
    user,
    customerName,
    customerPhone,
    setCustomerProfile,
    setUser,
    logout,
    isAuthenticated,
  } = useAuthStore();

  const [themeChoice, setThemeChoice] = useState<ThemeChoice>(() => readThemeChoice('ff-customer-theme', 'system'));

  useEffect(() => {
    persistThemeChoice('ff-customer-theme', themeChoice);
    applyThemeChoice(themeChoice);
    if (themeChoice !== 'system') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = () => applyThemeChoice('system');
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, [themeChoice]);


  const [isEditing, setIsEditing] = useState(false);
  const [showPhoneModal, setShowPhoneModal] = useState(false);
  const [nameInput, setNameInput] = useState(customerName || user?.name || '');

  const { data: profile } = useQuery({
    queryKey: QK.profile,
    queryFn: () => api.get('/users/me').then(r => r.data.user),
    enabled: isAuthenticated,
  });

  const displayUser = profile ?? user;
  const currentName = customerName || displayUser?.name || 'Guest Customer';
  const currentPhone = customerPhone || displayUser?.phone || 'No phone set';
  const initial = currentName[0]?.toUpperCase() ?? 'C';
  const loyaltyPoints = displayUser?.loyaltyPointsBalance ?? 0;
  const pointValuePaisa = appConfig?.loyaltyPointValuePaisa ?? 100;
  const savedAddresses: SavedAddress[] = Array.isArray(displayUser?.savedAddresses)
    ? displayUser.savedAddresses
    : [];

  const handleSaveProfile = async () => {
    if (!nameInput.trim()) {
      toast.error('Please enter a name');
      return;
    }
    setCustomerProfile({ name: nameInput.trim() });

    if (isAuthenticated) {
      try {
        const { data } = await api.patch('/users/me', { name: nameInput.trim() });
        if (data?.user) setUser(data.user);
        void qc.invalidateQueries({ queryKey: QK.profile });
      } catch {
        // saved locally
      }
    }
    setIsEditing(false);
    toast.success('Details updated!');
  };

  const handleDeleteAddress = async (addrId: string) => {
    try {
      const { data } = await api.delete(`/users/me/address/${addrId}`);
      if (data?.user) setUser(data.user);
      void qc.invalidateQueries({ queryKey: QK.profile });
      toast.success('Address removed');
    } catch {
      toast.error('Could not remove address');
    }
  };

  const handleClearData = async () => {
    if (confirm('Clear saved customer details and order history from this device?')) {
      try {
        if (isAuthenticated) await api.post('/auth/logout');
      } catch {
        // ignore
      } finally {
        logout();
        qc.clear();
        setCustomerProfile({ name: '', phone: '', defaultAddress: '' });
        setNameInput('');
        toast.success('Saved data cleared');
      }
    }
  };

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

      <div className="app-container" style={{ flex: 1, overflowY: 'auto', paddingBottom: 100 }}>
        <h1 style={{ fontSize: 22, fontWeight: 800, margin: '0 0 20px', color: 'var(--text)' }}>
          Profile
        </h1>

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
            marginBottom: 16,
          }}
        >
          <div
            style={{
              width: 56,
              height: 56,
              borderRadius: '50%',
              background: 'var(--bg-sunken)',
              color: 'var(--action-bg)',
              border: '2px solid var(--border)',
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
              {currentName}
            </h2>
            <p style={{ fontSize: 13, color: 'var(--text-subtle)', margin: '2px 0 0' }}>
              {currentPhone}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setNameInput(currentName === 'Guest Customer' ? '' : currentName);
              setIsEditing(!isEditing);
            }}
            style={{
              padding: '6px 12px',
              borderRadius: 8,
              border: '1px solid var(--border)',
              background: 'var(--bg-sunken)',
              color: 'var(--text)',
              fontSize: 12,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            {isEditing ? 'Cancel' : 'Edit'}
          </button>
        </div>

        {/* Inline Edit Form (Name + Verified Phone Switch) */}
        {isEditing && (
          <div
            style={{
              padding: 16,
              borderRadius: 16,
              background: 'var(--bg-surface)',
              border: '1px solid var(--border)',
              marginBottom: 16,
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            <h3 style={{ fontSize: 14, fontWeight: 700, margin: 0, color: 'var(--text)' }}>
              Update Profile
            </h3>
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 4 }}>
                Your Name
              </label>
              <input
                type="text"
                value={nameInput}
                onChange={e => setNameInput(e.target.value)}
                placeholder="Full Name"
                style={{
                  width: '100%',
                  height: 44,
                  padding: '0 12px',
                  borderRadius: 8,
                  border: '1px solid var(--border)',
                  background: 'var(--bg)',
                  color: 'var(--text)',
                  fontSize: 16,
                }}
              />
            </div>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={handleSaveProfile}
                style={{
                  padding: '10px 18px',
                  borderRadius: 8,
                  background: 'var(--action-bg)',
                  color: 'var(--action-fg)',
                  border: 'none',
                  fontWeight: 600,
                  fontSize: 14,
                  cursor: 'pointer',
                }}
              >
                Save Name
              </button>
              <button
                type="button"
                onClick={() => setShowPhoneModal(true)}
                style={{
                  padding: '10px 14px',
                  borderRadius: 8,
                  background: 'var(--bg-sunken)',
                  color: 'var(--text)',
                  border: '1px solid var(--border)',
                  fontWeight: 600,
                  fontSize: 13,
                  cursor: 'pointer',
                }}
              >
                {isAuthenticated ? 'Switch Phone' : 'Sign In with Phone'}
              </button>
            </div>
          </div>
        )}

        {/* Loyalty Points Card */}
        {appConfig?.loyaltyEnabled !== false && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: 16,
              borderRadius: 16,
              background: 'var(--chip-bg)',
              color: 'var(--chip-fg)',
              marginBottom: 16,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <Icon name="gift" size={22} />
              <div>
                <div style={{ fontWeight: 800, fontSize: 15 }}>{loyaltyPoints} Loyalty Points</div>
                <div style={{ fontSize: 12 }}>
                  Worth up to {formatMoneyCompact(loyaltyPoints * pointValuePaisa)} on checkout
                </div>
              </div>
            </div>
            {!isAuthenticated && (
              <button
                type="button"
                onClick={() => setShowPhoneModal(true)}
                style={{ padding: '6px 12px', borderRadius: 8, border: 'none', background: 'var(--action-bg)', color: 'var(--action-fg)', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}
              >
                Sign In
              </button>
            )}
          </div>
        )}

        {/* Saved Addresses Card */}
        {savedAddresses.length > 0 && (
          <div
            style={{
              background: 'var(--bg-surface)',
              border: '1px solid var(--border)',
              borderRadius: 16,
              padding: 16,
              marginBottom: 16,
            }}
          >
            <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 10 }}>
              Saved Addresses
            </div>
            <div style={{ display: 'grid', gap: 8 }}>
              {savedAddresses.map((addr) => {
                const addrId = addr.id || addr._id;
                return (
                  <div
                    key={addrId || addr.addressLine}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      padding: '8px 10px',
                      borderRadius: 10,
                      background: 'var(--bg-sunken)',
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)' }}>
                        {addr.label || 'Saved'} {addr.isDefault ? '· Default' : ''}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {addr.addressLine}
                      </div>
                    </div>
                    {addrId && (
                      <button
                        type="button"
                        onClick={() => void handleDeleteAddress(addrId)}
                        aria-label="Delete address"
                        style={{ background: 'none', border: 'none', color: 'var(--bad)', cursor: 'pointer', padding: 6 }}
                      >
                        <Icon name="trash" size={15} />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Menu rows */}
        <div
          style={{
            background: 'var(--bg-surface)',
            border: '1px solid var(--border)',
            borderRadius: 16,
            overflow: 'hidden',
            marginBottom: 20,
          }}
        >
          {/* My Orders */}
          <button
            onClick={() => navigate('/orders')}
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
              <Icon name="receipt" size={18} style={{ color: 'var(--action-bg)' }} />
              <span>My Orders</span>
            </div>
            <Icon name="right" size={16} style={{ color: 'var(--text-subtle)' }} />
          </button>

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
                      height: 38,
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
                      name={choice === 'system' ? 'device' : choice === 'light' ? 'sun' : 'moon'}
                      size={15}
                    />
                    <span>{choice}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Clear Saved Data */}
          <button
            onClick={handleClearData}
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
            <Icon name="trash" size={18} />
            <span>Clear Saved Data</span>
          </button>
        </div>

        <p style={{ fontSize: 12, color: 'var(--text-subtle)', textAlign: 'center', lineHeight: 1.5, padding: '0 10px' }}>
          FastFood Ember Design System · Clean Architecture
        </p>
      </div>

      <AppNav active="profile" />

      <GuestSignInModal
        isOpen={showPhoneModal}
        phone={customerPhone || ''}
        name={customerName || ''}
        title="Verify Phone Number"
        onClose={() => setShowPhoneModal(false)}
        onSuccess={() => {
          setIsEditing(false);
          void qc.invalidateQueries({ queryKey: QK.profile });
        }}
      />
    </div>
  );
}
