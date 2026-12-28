import { lazy, Suspense, useCallback, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import api from '@/lib/api';
import { QK } from '@/api/queryKeys';
import { Icon } from '@/components/Icon';
import { isWebglSupported } from '@/lib/three-lifecycle';

const LazyLoyaltyThreeMedallion = lazy(() =>
  import('./LoyaltyThreeMedallion').then((m) => ({ default: m.LoyaltyThreeMedallion })),
);

interface LoyaltySummary {
  pointsBalance: number;
  referralCode: string;
  referredByUserId?: string | null;
  referralRewardGranted?: boolean;
  favoriteOrderIds?: string[];
  tier: 'Bronze' | 'Silver' | 'Gold';
  lifetimeEarned: number;
  nextTier?: 'Silver' | 'Gold' | null;
  pointsToNextTier: number;
  earnMultiplier: number;
}

interface ProfileLoyaltyReferralCardProps {
  isVerified: boolean;
  loyaltyEnabled: boolean;
  onOpenOrders: () => void;
}

export function ProfileLoyaltyReferralCard({
  isVerified,
  loyaltyEnabled,
  onOpenOrders,
}: ProfileLoyaltyReferralCardProps) {
  const qc = useQueryClient();
  const [friendCode, setFriendCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [webglOk, setWebglOk] = useState(() => isWebglSupported());
  const handleMedallionFallback = useCallback(() => setWebglOk(false), []);

  const { data: summary } = useQuery<LoyaltySummary | null>({
    queryKey: QK.loyaltySummary,
    queryFn: () =>
      api
        .get('/users/me/loyalty')
        .then((r) => (r.data && typeof r.data.tier === 'string' ? r.data : null))
        .catch(() => null),
    enabled: isVerified,
    retry: false,
  });

  if (!isVerified || !loyaltyEnabled || !summary) return null;

  const progressBase = summary.tier === 'Gold' ? 1000 : summary.tier === 'Silver' ? 1000 : 250;
  const pct = Math.min(100, Math.round(((summary.lifetimeEarned || 0) / progressBase) * 100));
  const favCount = Array.isArray(summary.favoriteOrderIds) ? summary.favoriteOrderIds.length : 0;

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard?.writeText(summary.referralCode);
      toast.success(`Referral code ${summary.referralCode} copied`);
    } catch {
      toast.success(`Your referral code: ${summary.referralCode}`);
    }
  };

  const handleApplyReferral = async () => {
    const clean = friendCode.trim().toUpperCase();
    if (clean.length < 4) {
      toast.error('Enter a valid referral code');
      return;
    }
    setSubmitting(true);
    try {
      const { data } = await api.post('/users/me/referral/apply', { code: clean });
      toast.success(`Bonus +${data?.bonusPointsAwarded ?? 0} points credited!`);
      setFriendCode('');
      void qc.invalidateQueries({ queryKey: QK.loyaltySummary });
      void qc.invalidateQueries({ queryKey: QK.profile });
    } catch (err: any) {
      toast.error(err?.response?.data?.message ?? 'Could not apply referral code');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      style={{
        background: 'var(--bg-surface)',
        border: '1px solid var(--border)',
        borderRadius: 16,
        padding: 16,
        marginBottom: 16,
        display: 'grid',
        gap: 12,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          {webglOk ? (
            <Suspense
              fallback={
                <div style={{ width: 52, height: 52, borderRadius: '50%', background: 'var(--tint-bg)', color: 'var(--action-bg)', display: 'grid', placeItems: 'center', flexShrink: 0 }}>
                  <Icon name="star" size={22} style={{ fill: 'currentColor' }} />
                </div>
              }
            >
              <LazyLoyaltyThreeMedallion tier={summary.tier} onWebglUnavailable={handleMedallionFallback} />
            </Suspense>
          ) : (
            <div
              data-testid="loyalty-svg-medallion"
              style={{
                width: 48,
                height: 48,
                borderRadius: '50%',
                background: 'var(--tint-bg)',
                border: '1px solid var(--border)',
                color: 'var(--action-bg)',
                display: 'grid',
                placeItems: 'center',
                flexShrink: 0,
              }}
              aria-hidden="true"
            >
              <Icon name="star" size={20} style={{ fill: 'currentColor' }} />
            </div>
          )}
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-subtle)', textTransform: 'uppercase' }}>
              Loyalty Tier
            </div>
            <div style={{ fontSize: 18, fontWeight: 800, color: 'var(--text)' }}>
              {summary.tier} Member · {summary.earnMultiplier}x Points
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onOpenOrders}
          style={{
            padding: '6px 10px',
            borderRadius: 999,
            border: '1px solid var(--border)',
            background: 'var(--bg-sunken)',
            color: 'var(--text)',
            fontSize: 12,
            fontWeight: 700,
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
          }}
        >
          <Icon name="star" size={12} style={{ fill: 'currentColor' }} />
          <span>{favCount} Favourite{favCount === 1 ? '' : 's'}</span>
        </button>
      </div>

      <div>
        <div
          style={{
            height: 8,
            borderRadius: 999,
            background: 'var(--bg-sunken)',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              width: `${pct}%`,
              height: '100%',
              background: 'var(--action-bg)',
              borderRadius: 999,
            }}
          />
        </div>
        <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 6 }}>
          {summary.nextTier
            ? `${summary.pointsToNextTier} lifetime pts to ${summary.nextTier}`
            : 'Top Gold tier unlocked!'}
        </div>
      </div>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '10px 12px',
          borderRadius: 10,
          background: 'var(--bg-sunken)',
          border: '1px dashed var(--border)',
          gap: 8,
        }}
      >
        <div>
          <div style={{ fontSize: 11, color: 'var(--text-subtle)', fontWeight: 700 }}>
            YOUR REFERRAL CODE
          </div>
          <div style={{ fontSize: 15, fontWeight: 800, letterSpacing: 1, color: 'var(--text)' }}>
            {summary.referralCode}
          </div>
        </div>
        <button
          type="button"
          onClick={() => void handleCopyCode()}
          style={{
            padding: '8px 12px',
            borderRadius: 8,
            border: 'none',
            background: 'var(--action-bg)',
            color: 'var(--action-fg)',
            fontSize: 12,
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          Copy Code
        </button>
      </div>

      {summary.referredByUserId ? (
        <div style={{ fontSize: 12, color: 'var(--ok)', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
          <Icon name="check" size={13} />
          <span>Referral welcome bonus claimed</span>
        </div>
      ) : (
        <div style={{ display: 'flex', gap: 8 }}>
          <input
            type="text"
            placeholder="Friend code (e.g. FF-A1B2C3)"
            value={friendCode}
            onChange={(e) => setFriendCode(e.target.value.toUpperCase())}
            maxLength={24}
            style={{
              flex: 1,
              height: 38,
              padding: '0 10px',
              borderRadius: 8,
              border: '1px solid var(--border)',
              background: 'var(--bg)',
              color: 'var(--text)',
              fontSize: 13,
            }}
          />
          <button
            type="button"
            disabled={submitting || friendCode.trim().length < 4}
            onClick={() => void handleApplyReferral()}
            style={{
              padding: '0 14px',
              height: 38,
              borderRadius: 8,
              border: 'none',
              background: 'var(--action-bg)',
              color: 'var(--action-fg)',
              fontSize: 13,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            {submitting ? '...' : 'Claim'}
          </button>
        </div>
      )}
    </div>
  );
}
