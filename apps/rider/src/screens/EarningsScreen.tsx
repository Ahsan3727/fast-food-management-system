import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import QRCode from 'react-qr-code';
import api from '@/lib/api';
import { formatMoneyCompact } from '@fastfood/utils';
import { Icon } from '@/components/Icon';
import RiderBottomNav from '@/components/RiderBottomNav';
import { ConnectionBanner } from '@/components/ConnectionBanner';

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
  return `${startDay}�${endDay} ${month}`;
}

export default function EarningsScreen() {
  const navigate = useNavigate();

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
  const payPeriod = getPayPeriodString();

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

      {/* Header */}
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
        <div>
          <h1 style={{ fontSize: 18, fontWeight: 800, margin: 0 }}>
            Salary &amp; Cash
          </h1>
          <div style={{ fontSize: 12, color: 'var(--text-subtle)', marginTop: 2 }}>
            Week: {payPeriod}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <div style={{ flex: 1, padding: 16, overflowY: 'auto' }}>
        {/* Unsettled Cash Ledger Card */}
        <div
          style={{
            background: unsettledCash > 0 ? 'var(--bg-sunken)' : 'var(--bg-surface)',
            border: `2px solid ${unsettledCash > 0 ? 'var(--warn)' : 'var(--border)'}`,
            borderRadius: 16,
            padding: 20,
            marginBottom: 16,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: unsettledCash > 0 ? 'var(--warn)' : 'var(--text-subtle)', fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
            <Icon name="cash" size={16} />
            <span>Unsettled Cash in Hand</span>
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
              ? 'Collected from customer COD orders. Please deposit this cash with the restaurant manager at shift end.'
              : 'All cash from your deliveries has been cleared and settled with management.'}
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
              <p style={{ fontSize: 13, color: 'var(--text-subtle)', margin: '12px 0 0', lineHeight: 1.45 }}>
                {unsettledCash > 0
                  ? 'Show this QR to the manager when handing over cash. They scan it and your exact balance is settled — no counting or typing.'
                  : 'No cash to settle right now. You can still show this QR to confirm your balance is clear.'}
              </p>
              <div style={{ fontSize: 11, color: 'var(--text-subtle)', marginTop: 6 }}>
                Code refreshes automatically. If the manager scans an old screenshot, ask them to scan again.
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
              Set by admin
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
            1. Every time you enter a customer's OTP, the cash collected is logged in your ledger.
            <br />
            2. When returning to the restaurant, show your Settlement QR to the manager.
            <br />
            3. The manager scans it and your cash ledger resets to Rs. 0 automatically.
          </p>
        </div>
      </div>

      <RiderBottomNav active="earnings" />
    </div>
  );
}
