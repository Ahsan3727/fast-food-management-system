import { useQuery } from '@tanstack/react-query';
import { formatMoneyCompact } from '@fastfood/utils';
import api from '@/lib/api';

export function ReconciliationPanel() {
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['orders-reconciliation'],
    queryFn: () => api.get('/orders/reconciliation?days=7').then((r) => r.data),
    staleTime: 30_000,
  });

  if (isLoading) {
    return (
      <div className="card" style={{ padding: 'var(--space-5)', fontSize: 13, color: 'var(--text-muted)' }}>
        Checking cash & rider reconciliation…
      </div>
    );
  }
  if (isError || !data) {
    return (
      <div className="card" style={{ padding: 'var(--space-5)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span style={{ fontSize: 13, color: 'var(--danger)' }}>Could not load reconciliation ledger</span>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => void refetch()}>
          Retry
        </button>
      </div>
    );
  }

  return (
    <div
      className="card"
      style={{
        padding: 'var(--space-5)',
        border: data.hasDiscrepancy ? '1px solid var(--warning)' : '1px solid var(--border)',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 8 }}>
        <div>
          <h3 className="card-title" style={{ margin: 0 }}>Cash Ledger Reconciliation (Last {data.rangeDays} Days)</h3>
          <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--text-muted)' }}>
            {data.hasDiscrepancy
              ? 'Open exceptions or receivables need admin review.'
              : 'All delivered COD totals reconcile with rider cash ledgers.'}
          </p>
        </div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => void refetch()}>
          Refresh
        </button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12 }}>
        <div style={{ padding: 12, borderRadius: 'var(--r-md)', background: 'var(--bg-sunken)' }}>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>Expected COD</div>
          <div style={{ fontSize: 16, fontWeight: 800 }}>{formatMoneyCompact(data.totalExpectedPaisa ?? 0)}</div>
        </div>
        <div style={{ padding: 12, borderRadius: 'var(--r-md)', background: 'var(--bg-sunken)' }}>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>Collected Cash</div>
          <div style={{ fontSize: 16, fontWeight: 800 }}>{formatMoneyCompact(data.totalCollectedPaisa ?? 0)}</div>
        </div>
        <div style={{ padding: 12, borderRadius: 'var(--r-md)', background: 'var(--bg-sunken)' }}>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>Unsettled w/ Riders</div>
          <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--action-bg)' }}>
            {formatMoneyCompact(data.totalUnsettledRiderCashPaisa ?? 0)}
          </div>
        </div>
        <div style={{ padding: 12, borderRadius: 'var(--r-md)', background: 'var(--bg-sunken)' }}>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>Open Cash Issues / Debits</div>
          <div style={{ fontSize: 16, fontWeight: 800, color: data.hasDiscrepancy ? 'var(--danger)' : 'var(--success)' }}>
            {data.openCashExceptionsCount ?? 0} open · {formatMoneyCompact((data.totalReceivablesPaisa ?? 0) + (data.totalRiderDebitsPaisa ?? 0))}
          </div>
        </div>
      </div>
    </div>
  );
}
