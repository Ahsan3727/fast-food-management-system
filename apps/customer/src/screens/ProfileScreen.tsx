import { useState, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import api from '@/lib/api';
import { QK } from '@/api/queryKeys';
import { useAppConfig } from '@/hooks/useAppConfig';
import { useAuthStore, type SavedAddress } from '@/store/auth.store';
import AppNav from '@/components/AppNav';
import { ConnectionBanner } from '@/components/ConnectionBanner';
import { GuestSignInModal } from '@/components/GuestSignInModal';
import { applyThemeChoice, persistThemeChoice, readThemeChoice, type ThemeChoice } from '@fastfood/ui';
import { ProfileStatusBanners } from '@/components/profile/ProfileStatusBanners';
import { ProfileAddressesSection } from '@/components/profile/ProfileAddressesSection';
import { ProfileThemeMenuCard } from '@/components/profile/ProfileThemeMenuCard';
import { ProfileUserCard } from '@/components/profile/ProfileUserCard';
import { ProfileLoyaltyReferralCard } from '@/components/profile/ProfileLoyaltyReferralCard';
import { CustomerPageRefreshButton } from '@/hooks/useAppRefresh';


export default function ProfileScreen() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data: appConfig } = useAppConfig();
  const {
    user,
    customerName,
    customerPhone,
    sessionLevel,
    verificationRecommended,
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
  const [editingAddr, setEditingAddr] = useState<SavedAddress | null>(null);
  const [addrLabel, setAddrLabel] = useState('Home');
  const [addrLine, setAddrLine] = useState('');
  const [addrLandmark, setAddrLandmark] = useState('');
  const [pinInput, setPinInput] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);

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

  const handleSaveAddress = async () => {
    if (!editingAddr || addrLine.trim().length < 5) {
      toast.error('Please enter a valid street address');
      return;
    }
    const addrId = editingAddr.id || editingAddr._id;
    try {
      const res = addrId
        ? await api.patch(`/users/me/address/${addrId}`, {
            label: addrLabel.trim() || 'Saved',
            addressLine: addrLine.trim(),
            landmark: addrLandmark.trim() || undefined,
          })
        : await api.post('/users/me/address', {
            label: addrLabel.trim() || 'Saved',
            addressLine: addrLine.trim(),
            landmark: addrLandmark.trim() || undefined,
            lat: editingAddr.lat,
            lng: editingAddr.lng,
          });
      if (res.data?.user) setUser(res.data.user);
      void qc.invalidateQueries({ queryKey: QK.profile });
      setEditingAddr(null);
      toast.success('Address saved');
    } catch (err: any) {
      toast.error(err?.response?.data?.message ?? 'Could not save address');
    }
  };

  const handleSetPin = async () => {
    if (!/^\d{4,6}$/.test(pinInput.trim())) {
      toast.error('PIN must be 4 to 6 digits');
      return;
    }
    try {
      await api.post('/auth/pin', { pin: pinInput.trim() });
      setPinInput('');
      toast.success('Account PIN saved! You can use it for instant sign-in.');
    } catch (err: any) {
      toast.error(err?.response?.data?.message ?? 'Could not save PIN');
    }
  };

  const handleClearData = async () => {
    try {
      if (isAuthenticated) await api.post('/auth/logout');
    } catch {
      // ignore
    } finally {
      logout();
      qc.clear();
      setCustomerProfile({ name: '', phone: '', defaultAddress: '' });
      setNameInput('');
      setConfirmClear(false);
      toast.success('Saved data cleared');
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
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', margin: '0 0 20px', gap: 10 }}>
          <h1 style={{ fontSize: 22, fontWeight: 800, margin: 0, color: 'var(--text)' }}>
            Profile
          </h1>
          <CustomerPageRefreshButton />
        </div>

        <ProfileUserCard
          initial={initial}
          currentName={currentName}
          currentPhone={currentPhone}
          isEditing={isEditing}
          isAuthenticated={isAuthenticated}
          nameInput={nameInput}
          onChangeName={setNameInput}
          onToggleEdit={() => {
            setNameInput(currentName === 'Guest Customer' ? '' : currentName);
            setIsEditing(!isEditing);
          }}
          onSaveProfile={() => void handleSaveProfile()}
          onOpenPhoneModal={() => setShowPhoneModal(true)}
        />

        <ProfileStatusBanners
          isAuthenticated={isAuthenticated}
          sessionLevel={sessionLevel ?? 'limited'}
          verificationRecommended={verificationRecommended}
          onOpenPhoneModal={() => setShowPhoneModal(true)}
          loyaltyEnabled={appConfig?.loyaltyEnabled !== false}
          loyaltyPoints={loyaltyPoints}
          pointValuePaisa={pointValuePaisa}
        />

        <ProfileLoyaltyReferralCard
          isVerified={isAuthenticated && sessionLevel === 'verified'}
          loyaltyEnabled={appConfig?.loyaltyEnabled !== false}
          onOpenOrders={() => navigate('/orders')}
        />

        <ProfileAddressesSection
          savedAddresses={savedAddresses}
          sessionLevel={sessionLevel ?? 'limited'}
          editingAddr={editingAddr}
          addrLabel={addrLabel}
          addrLine={addrLine}
          addrLandmark={addrLandmark}
          onStartEdit={(addr) => {
            setEditingAddr(addr);
            setAddrLabel(addr.label || 'Home');
            setAddrLine(addr.addressLine);
            setAddrLandmark(addr.landmark || '');
          }}
          onCancelEdit={() => setEditingAddr(null)}
          onChangeLabel={setAddrLabel}
          onChangeLine={setAddrLine}
          onChangeLandmark={setAddrLandmark}
          onSaveAddress={() => void handleSaveAddress()}
          onDeleteAddress={(addrId) => void handleDeleteAddress(addrId)}
        />

        {/* Quick 4-6 Digit PIN setup (`WP-02`) for verified customers */}
        {isAuthenticated && sessionLevel === 'verified' && (
          <div
            style={{
              background: 'var(--bg-surface)',
              border: '1px solid var(--border)',
              borderRadius: 16,
              padding: 16,
              marginBottom: 16,
              display: 'grid',
              gap: 8,
            }}
          >
            <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)' }}>
              Quick Sign-In PIN (Optional)
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                placeholder="4–6 digits"
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                style={{ flex: 1, height: 40, padding: '0 12px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg)', color: 'var(--text)' }}
              />
              <button
                type="button"
                onClick={() => void handleSetPin()}
                disabled={pinInput.length < 4}
                style={{ padding: '0 16px', height: 40, borderRadius: 8, border: 'none', background: 'var(--action-bg)', color: 'var(--action-fg)', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}
              >
                Save PIN
              </button>
            </div>
          </div>
        )}

        <ProfileThemeMenuCard
          onOpenOrders={() => navigate('/orders')}
          themeChoice={themeChoice}
          onChangeTheme={setThemeChoice}
          confirmClear={confirmClear}
          onSetConfirmClear={setConfirmClear}
          onConfirmClear={() => void handleClearData()}
        />

        <p style={{ fontSize: 12, color: 'var(--text-subtle)', textAlign: 'center', lineHeight: 1.5, padding: '0 10px' }}>
          FastFood Ember Design System · Clean Architecture
        </p>
      </div>

      <AppNav active="profile" />

      <GuestSignInModal
        isOpen={showPhoneModal}
        phone={customerPhone || ''}
        name={customerName || ''}
        requireVerified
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
