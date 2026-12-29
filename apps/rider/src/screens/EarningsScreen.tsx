import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import QRCode from 'react-qr-code';
import toast from 'react-hot-toast';
import api from '@/lib/api';
import { useRiderAuthStore } from '@/store/auth.store';
import { formatMoneyCompact } from '@fastfood/utils';
import { Icon } from '@/components/Icon';
import RiderBottomNav from '@/components/RiderBottomNav';
import { ConnectionBanner } from '@/components/ConnectionBanner';
import { RiderRefreshButton } from '@/hooks/useRiderRefresh';

function getPayPeriodString(): string {
  const now = new Date();
  const day = now.getDay();
  const diffToMonday = (day + 6) % 7;
  const monday = new Date(now);
  monday.setDate(now.getDate() - diffToMonday);
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);

  const startDay = monday.getDate();
  const endDay = sunday.getDate();
  const month = sunday.toLocaleString('en-US', { month: 'short' });
  return `${startDay}–${endDay} ${month}`;
}

export default function EarningsScreen() {
  const navigate = useNavigate();
  const { rider } = useRiderAuthStore();

  const { data: dashboard } = useQuery({
    queryKey: ['rider-dashboard'],
    queryFn: () => api.get('/riders/dashboard').then(r => r.data),
  });

  const { data: settlementQr } = useQuery({
    queryKey: ['rider-settlement-qr'],
    queryFn: () => api.get('/riders/settlement-qr').then(r => r.data),
    staleTime: 10 * 60_000,
    refetchInterval: 10 * 60_000,
  });

  const unsettledCash = dashboard?.unsettledCashPaisa ?? 0;
  const totalDeliveries = dashboard?.totalDeliveries ?? 0;
  const fixedSalaryPaisa = dashboard?.fixedSalaryPaisa ?? 0;
  const ratingAvg = dashboard?.ratingAvg ?? rider?.ratingAvg;
  const ratingCount = dashboard?.ratingCount ?? rider?.ratingCount ?? 0;
  const payPeriod = getPayPeriodString();

  const copyToken = async () => {
    if (!settlementQr?.token) return;
    try {
      await navigator.clipboard.writeText(settlementQr.token);
      toast.success('Settlement code copied');
    } catch {
      toast.error('Copy failed — show the QR or read the code below');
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
      <ConnectionBanner />

      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          padding: '16px 20px',
          borderBottom: '1px solid var(--border)',
          background: 'var(--bg-surface)',
        }}
      >
        <button
          onClick={() => navigate('/')}
          style={{
            width: 36,
            height: 36,
            borderRadius: '50%',
            background: 'none',
            border: 'none',
            display: 'grid',
            placeItems: 'center',
            color: 'var(--text)',
            cursor: 'pointer',
          }}
          aria-label="Back"
        >
          <Icon name="left" size={20} />
        </button>
        <div style={{ flex: 1 }}>
          <h1 style={{ fontSize: 18, fontWeight: 800, margin: 0 }}>
            Salary &amp; COD Ledger
          </h1>
          <div style={{ fontSize: 12, color: 'var(--text-subtle)', marginTop: 2 }}>
            Week: {payPeriod}
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {ratingCount > 0 && ratingAvg && (
            <div style={{ padding: '4px 10px', borderRadius: 999, background: 'var(--bg-sunken)', border: '1px solid var(--border)', fontSize: 12, fontWeight: 700, color: 'var(--warn)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <Icon name="star" size={12} />
              <span>{Number(ratingAvg).toFixed(1)} ({ratingCount})</span>
            </div>
          )}
          <RiderRefreshButton />
        </div>
      </header>

      <div style={{ flex: 1, padding: 16, overflowY: 'auto', paddingBottom: 88 }}>
        {/* Unsettled Cash Ledger Card */}
        <div
          className="ff-row"
          style={{
            background: unsettledCash > 0 ? 'var(--hero-grad)' : 'var(--bg-surface)',
            border: `2px solid ${unsettledCash > 0 ? 'var(--warn)' : 'var(--border)'}`,
            borderRadius: 18,
            padding: 20,
            marginBottom: 16,
            boxShadow: 'var(--shadow-1)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: unsettledCash > 0 ? 'var(--warn)' : 'var(--text-subtle)', fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
            <Icon name="cash" size={16} />
            <span>Unsettled COD Cash in Hand</span>
          </div>

          <div
            style={{
              fontSize: 34,
              fontWeight: 800,
              color: unsettledCash > 0 ? 'var(--warn)' : 'var(--text)',
              marginTop: 6,
              letterSpacing: '-0.02em',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {formatMoneyCompact(unsettledCash)}
          </div>

          <p style={{ fontSize: 13, color: 'var(--text-muted)', margin: '8px 0 0', lineHeight: 1.4 }}>
            {unsettledCash > 0
              ? 'Collected from customer COD orders. Hand this cash over to the restaurant manager at shift end.'
              : 'All COD cash from your deliveries has been settled with management.'}
          </p>
        </div>

        {/* Settlement QR */}
        <div
          style={{
            background: 'var(--bg-surface)',
            border: '1px solid var(--border)',
            borderRadius: 16,
            padding: 20,
            marginBottom: 16,
            textAlign: 'center',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, color: 'var(--text-subtle)', fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
            <Icon name="qr" size={16} />
            <span>Cash Settlement QR</span>
          </div>

          {settlementQr?.token ? (
            <>
              <div
                style={{
                  background: '#fff',
                  padding: 12,
                  borderRadius: 12,
                  display: 'inline-block',
                  marginTop: 12,
                }}
              >
                <QRCode value={settlementQr.token} size={170} />
              </div>
              <div style={{ marginTop: 10 }}>
                <button
                  type="button"
                  onClick={() => void copyToken()}
                  style={{
                    padding: '7px 14px',
                    borderRadius: 'var(--pill-radius, 999px)',
                    border: '1px solid var(--border)',
                    background: 'var(--cta-dark-bg)',
                    color: 'var(--cta-dark-fg)',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  Copy Fallback Settlement Code
                </button>
              </div>
              <p style={{ fontSize: 13, color: 'var(--text-subtle)', margin: '10px 0 0', lineHeight: 1.45 }}>
                {unsettledCash > 0
                  ? 'Show this QR to the manager when handing over cash. Scanning settles your exact balance.'
                  : 'No cash to settle right now. Show this QR to confirm your balance is clear.'}
              </p>
              <div style={{ fontSize: 11, color: 'var(--text-subtle)', marginTop: 6 }}>
                Code refreshes automatically.
              </div>
            </>
          ) : (
            <div style={{ fontSize: 13, color: 'var(--text-subtle)', marginTop: 12 }}>Loading QR…</div>
          )}
        </div>

        {/* Fixed Salary & Deliveries */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 16 }}>
          <div
            style={{
              background: 'var(--bg-surface)',
              border: '1px solid var(--border)',
              borderRadius: 14,
              padding: 16,
            }}
          >
            <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-subtle)' }}>
              Fixed Salary
            </div>
            <div
              style={{
                fontSize: 24,
                fontWeight: 800,
                color: 'var(--ok)',
                marginTop: 4,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {fixedSalaryPaisa > 0 ? formatMoneyCompact(fixedSalaryPaisa) : 'Not set'}
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
              Managed by admin
            </div>
          </div>

          <div
            style={{
              background: 'var(--bg-surface)',
              border: '1px solid var(--border)',
              borderRadius: 14,
              padding: 16,
            }}
          >
            <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-subtle)' }}>
              Completed Runs
            </div>
            <div
              style={{
                fontSize: 26,
                fontWeight: 800,
                color: 'var(--text)',
                marginTop: 4,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {totalDeliveries}
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
              Verified with OTP
            </div>
          </div>
        </div>

        {/* Cash Settlement Policy Card */}
        <div
          style={{
            background: 'var(--bg-surface)',
            border: '1px solid var(--border)',
            borderRadius: 16,
            padding: 18,
            marginBottom: 16,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
            <Icon name="receipt" size={18} style={{ color: 'var(--action-bg)' }} />
            <h3 style={{ fontSize: 14, fontWeight: 700, margin: 0, color: 'var(--text)' }}>
              COD Settlement Procedure
            </h3>
          </div>
          <p style={{ fontSize: 13, color: 'var(--text-subtle)', margin: 0, lineHeight: 1.5 }}>
            1. Every time you enter a customer&apos;s OTP, the cash collected is logged in your COD ledger.
            <br />
            2. When returning to the restaurant, show your Settlement QR to the manager.
            <br />
            3. The manager scans it and your unsettled cash ledger resets cleanly.
          </p>
        </div>
      </div>

      <RiderBottomNav active="earnings" />
    </div>
  );
}