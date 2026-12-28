import { useState, useMemo, lazy, Suspense } from 'react';
import { useQuery } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import api from '@/lib/api';
import { queryKeys } from '@/api/queryKeys';
import { formatMoneyCompact } from '@fastfood/utils';
import { PageHeader } from '@/components/ui/PageHeader';
import { ErrorState } from '@/components/ui/ErrorState';
import { Skeleton } from '@/components/ui/Skeleton';
import { Icon } from '@/components/Icon';
import { ReconciliationPanel } from '@/components/ReconciliationPanel';

const AnalyticsCharts = lazy(() =>
  import('@/components/AnalyticsCharts').then((m) => ({ default: m.AnalyticsCharts })),
);

export default function AnalyticsPage() {
  const [rangeDays, setRangeDays] = useState<number>(30);
  const [viewAsTable, setViewAsTable] = useState<Record<string, boolean>>({});
  const [exporting, setExporting] = useState(false);

  const toggleTable = (chartId: string) => {
    setViewAsTable((prev) => ({ ...prev, [chartId]: !prev[chartId] }));
  };

  const { data: analytics, isError, refetch, dataUpdatedAt } = useQuery<{
    rangeDays: number;
    timezone: string;
    summary: {
      totalRevenuePaisa: number;
      deliveredCount: number;
      totalOrdersCount: number;
      avgOrderValuePaisa: number;
      avgFoodRating?: number;
      avgRiderRating?: number;
      ratedOrdersCount?: number;
    };
    ratingStats?: { avgFoodRating: number; avgRiderRating: number; ratedOrdersCount: number };
    revenueTrend: Array<{ isoDate: string; date: string; revenuePaisa: number; orders: number }>;
    statusBreakdown: Array<{ status: string; count: number }>;
    hourlyBreakdown: Array<{ hour: string; orders: number }>;
    topItems: Array<{ menuItemId: string; name: string; qty: number; revenuePaisa: number }>;
  }>({
    queryKey: queryKeys.orders.list({ analyticsRange: rangeDays }),
    queryFn: async () => (await api.get(`/orders/analytics?days=${rangeDays}`)).data,
    staleTime: 60_000,
  });

  const totalRevenue = analytics?.summary?.totalRevenuePaisa ?? 0;
  const deliveredCount = analytics?.summary?.deliveredCount ?? 0;
  const totalOrdersCount = analytics?.summary?.totalOrdersCount ?? 0;
  const avgOrderValue = analytics?.summary?.avgOrderValuePaisa ?? 0;
  const ratingInfo = analytics?.ratingStats ?? (analytics?.summary?.ratedOrdersCount ? analytics.summary : undefined);

  const revenueTrend = useMemo(
    () =>
      (analytics?.revenueTrend ?? []).map((row) => ({
        date: row.date,
        revenue: Math.round((row.revenuePaisa || 0) / 100),
        orders: row.orders,
      })),
    [analytics],
  );

  const hourlyData = useMemo(
    () => (analytics?.hourlyBreakdown ?? []).filter((h, idx) => h.orders > 0 || idx % 3 === 0),
    [analytics],
  );

  const topItems = analytics?.topItems ?? [];
  const updatedMinutesAgo = Math.max(0, Math.floor((Date.now() - (dataUpdatedAt || Date.now())) / 60000));

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      const { data: csv } = await api.get<string>(`/orders/analytics/csv?days=${rangeDays}`, {
        responseType: 'text' as any,
      });
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `fastfood-analytics-${rangeDays}d.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      toast.error('Could not export CSV report');
    } finally {
      setExporting(false);
    }
  };

  if (isError) {
    return (
      <div className="page">
        <PageHeader title="Performance Analytics" subtitle="Revenue trends & order statistics" />
        <ErrorState title="Failed to load analytics data" message="Could not load aggregate sales metrics. Please retry." onRetry={() => refetch()} />
      </div>
    );
  }

  return (
    <div className="page">
      <PageHeader
        title="Performance Analytics"
        subtitle="Live sales metrics, peak order volumes, and cash reconciliation"
        updatedAt={updatedMinutesAgo === 0 ? 'just now' : `${updatedMinutesAgo}m ago`}
        actions={
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <div style={{ display: 'inline-flex', background: 'var(--bg-sunken)', padding: 3, borderRadius: 'var(--r-md)', border: '1px solid var(--border)' }}>
              {[7, 30, 90].map((days) => (
                <button
                  key={days}
                  type="button"
                  onClick={() => setRangeDays(days)}
                  style={{
                    padding: '6px 12px',
                    borderRadius: 'var(--r-sm)',
                    fontSize: 12,
                    fontWeight: 700,
                    border: 'none',
                    background: rangeDays === days ? 'var(--bg-surface)' : 'transparent',
                    color: rangeDays === days ? 'var(--text)' : 'var(--text-muted)',
                    cursor: 'pointer',
                    boxShadow: rangeDays === days ? 'var(--shadow-1)' : 'none',
                  }}
                >
                  {days} Days
                </button>
              ))}
            </div>
            <button type="button" onClick={() => void handleExportCsv()} disabled={exporting} className="btn btn-secondary" style={{ height: 38, padding: '0 12px', gap: 6 }}>
              <Icon name="download" size={15} />
              <span style={{ fontSize: 13 }}>{exporting ? 'Exporting…' : 'Export CSV'}</span>
            </button>
            <button type="button" onClick={() => refetch()} className="btn btn-ghost" style={{ height: 38, padding: '0 12px', gap: 6 }} aria-label="Refresh data">
              <Icon name="refresh" size={15} />
              <span style={{ fontSize: 13 }}>Refresh</span>
            </button>
          </div>
        }
      />

      <div className="stat-grid">
        <div className="stat-card">
          <div className="stat-label">{rangeDays}-Day Revenue</div>
          <div className="stat-value" style={{ color: 'var(--action-bg)' }}>{formatMoneyCompact(totalRevenue)}</div>
          <div className="stat-delta delta-up">Delivered orders (COD)</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Delivered Orders</div>
          <div className="stat-value">{deliveredCount}</div>
          <div className="stat-delta delta-up">of {totalOrdersCount} total orders placed</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Average Ticket Size</div>
          <div className="stat-value" style={{ color: 'var(--text)' }}>{formatMoneyCompact(avgOrderValue)}</div>
          <div className="stat-delta delta-up">Average revenue per basket</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Customer Rating</div>
          <div className="stat-value" style={{ color: 'var(--warning)' }}>
            {ratingInfo?.ratedOrdersCount ? `${ratingInfo.avgFoodRating} / 5` : '—'}
          </div>
          <div className="stat-delta">
            {ratingInfo?.ratedOrdersCount
              ? `Rider ${ratingInfo.avgRiderRating ?? '—'} / 5 · ${ratingInfo.ratedOrdersCount} reviews`
              : 'No ratings yet'}
          </div>
        </div>
      </div>

      <Suspense fallback={<Skeleton height="260px" borderRadius="var(--r-lg)" />}>
        <AnalyticsCharts
          rangeDays={rangeDays}
          revenueTrend={revenueTrend}
          hourlyData={hourlyData}
          viewAsTable={viewAsTable}
          toggleTable={toggleTable}
        />
      </Suspense>

      <ReconciliationPanel />

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(300px, 100%), 1fr))', gap: 'var(--space-4)' }}>
        <div className="card" style={{ padding: 'var(--space-5)' }}>
          <h2 style={{ fontSize: 16, fontWeight: 700, marginBottom: 4 }}>Top Selling Items</h2>
          <p style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 14 }}>Highest grossing items by order volume</p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {topItems.length === 0 ? (
              <div style={{ padding: '24px 0', textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>No completed orders in this range</div>
            ) : (
              topItems.map((item, idx) => (
                <div key={idx} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 12px', borderRadius: 'var(--r-sm)', background: 'var(--bg-sunken)', border: '1px solid var(--border)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span style={{ width: 22, height: 22, borderRadius: '50%', background: 'var(--chip-bg)', color: 'var(--action-bg)', fontSize: 11, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{idx + 1}</span>
                    <span style={{ fontWeight: 700, fontSize: 13, color: 'var(--text)' }}>{item.name}</span>
                  </div>
                  <div style={{ textAlign: 'right', whiteSpace: 'nowrap', flexShrink: 0 }}>
                    <div style={{ fontWeight: 800, fontSize: 13, color: 'var(--action-bg)' }}>{formatMoneyCompact(item.revenuePaisa)}</div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{item.qty} sold</div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {(analytics?.statusBreakdown?.length ?? 0) > 0 && (
          <div className="card" style={{ padding: 'var(--space-5)' }}>
            <h2 style={{ fontSize: 16, fontWeight: 700, marginBottom: 4 }}>Order Status Breakdown</h2>
            <p style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 14 }}>Fulfillment vs cancellations across this period</p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {analytics!.statusBreakdown.map((s) => (
                <div key={s.status} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 12px', borderRadius: 'var(--r-sm)', background: 'var(--bg-sunken)', border: '1px solid var(--border)' }}>
                  <span style={{ fontWeight: 700, fontSize: 13 }}>{s.status.replace(/_/g, ' ')}</span>
                  <span style={{ fontWeight: 800, color: 'var(--action-bg)' }}>{s.count}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
