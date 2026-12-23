import { Icon } from '@/components/Icon';
import { formatMoneyCompact } from '@fastfood/utils';

interface ProfileStatusBannersProps {
  isAuthenticated: boolean;
  sessionLevel: string;
  verificationRecommended: boolean;
  onOpenPhoneModal: () => void;
  loyaltyEnabled: boolean;
  loyaltyPoints: number;
  pointValuePaisa: number;
}

export function ProfileStatusBanners({
  isAuthenticated,
  sessionLevel,
  verificationRecommended,
  onOpenPhoneModal,
  loyaltyEnabled,
  loyaltyPoints,
  pointValuePaisa,
}: ProfileStatusBannersProps) {
  return (
    <>
      {isAuthenticated && sessionLevel === 'limited' && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            padding: 14,
            borderRadius: 14,
            background: 'var(--bg-surface)',
            border: '1px solid var(--action-bg)',
            marginBottom: 16,
          }}
        >
          <div style={{ fontSize: 13 }}>
            <div style={{ fontWeight: 700, color: 'var(--text)' }}>
              {verificationRecommended
                ? 'Verify phone to unlock saved profile & points'
                : 'Unverified guest session'}
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              Verify once with OTP to manage addresses and redeem loyalty points.
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenPhoneModal}
            style={{
              padding: '8px 14px',
              borderRadius: 8,
              border: 'none',
              background: 'var(--action-bg)',
              color: 'var(--action-fg)',
              fontSize: 12,
              fontWeight: 700,
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            Verify Phone
          </button>
        </div>
      )}

      {loyaltyEnabled && (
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
              onClick={onOpenPhoneModal}
              style={{
                padding: '6px 12px',
                borderRadius: 8,
                border: 'none',
                background: 'var(--action-bg)',
                color: 'var(--action-fg)',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Sign In
            </button>
          )}
        </div>
      )}
    </>
  );
}
