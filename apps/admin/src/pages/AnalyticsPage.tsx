import { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import api from '@/lib/api';
import { queryKeys } from '@/api/queryKeys';
import { formatMoneyCompact } from '@fastfood/utils';
import { PageHeader } from '@/components/ui/PageHeader';
import { ErrorState } from '@/components/ui/ErrorState';
import { Icon } from '@/components/Icon';

export default function AnalyticsPage() {
  const [rangeDays, setRangeDays] = useState<number>(30);
  const [viewAsTable, setViewAsTable] = useState<Record<string, boolean>>({});

  const toggleTable = (chartId: string) => {
    setViewAsTable((prev) => ({ ...prev, [chartId]: !prev[chartId] }));
  };

  const {
    data: analytics,
    isError,
    refetch,
    dataUpdatedAt,
  } = useQuery<{
    rangeDays: number;
    timezone: string;
    summary: {
      totalRevenuePaisa: number;
      deliveredCount: number;
      totalOrdersCount: number;
      avgOrderValuePaisa: number;
    };
    ratingStats?: {
      avgFoodRating: number;
      avgRiderRating: number;
      ratedOrdersCount: number;
    };
    revenueTrend: Array<{ isoDate: string; date: string; revenuePaisa: number; orders: number }>;
    statusBreakdown: Array<{ status: string; count: number }>;
    hourlyBreakdown: Array<{ hour: string; orders: number }>;
    topItems: Array<{ menuItemId: string; name: string; qty: number; revenuePaisa: number }>;
  }>({
    queryKey: queryKeys.orders.list({ analyticsRange: rangeDays }),
    queryFn: async () => {
      const res = await api.get(`/orders/analytics?days=${rangeDays}`);
      return res.data;
    },
    staleTime: 60_000,
  });

  const totalRevenue = analytics?.summary?.totalRevenuePaisa ?? 0;
  const deliveredCount = analytics?.summary?.deliveredCount ?? 0;
  const totalOrdersCount = analytics?.summary?.totalOrdersCount ?? 0;
  const avgOrderValue = analytics?.summary?.avgOrderValuePaisa ?? 0;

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
    () =>
      (analytics?.hourlyBreakdown ?? []).filter(
        (h, idx) => h.orders > 0 || idx % 3 === 0,
      ),
    [analytics],
  );

  const topItems = analytics?.topItems ?? [];

  const updatedMinutesAgo = Math.max(0, Math.floor((Date.now() - (dataUpdatedAt || Date.now())) / 60000));

  if (isError) {
    return (
      <div className="page">
        <PageHeader title="Performance Analytics" subtitle="Revenue trends & order statistics" />
        <ErrorState
          title="Failed to load analytics data"
          message="Could not load aggregate sales metrics. Please retry."
          onRetry={() => refetch()}
        />
      </div>
    );
  }

  return (
    <div className="page">
      {/* 1. Header with Range Control */}
      <PageHeader
        title="Performance Analytics"
        subtitle="Live sales metrics, peak order volumes, and menu popularity"
        updatedAt={updatedMinutesAgo === 0 ? 'just now' : `${updatedMinutesAgo}m ago`}
        actions={
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {/* Range Selector */}
            <div
              style={{
                display: 'inline-flex',
                background: 'var(--bg-sunken)',
                padding: 3,
                borderRadius: 'var(--r-md)',
                border: '1px solid var(--border)',
              }}
            >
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

            {/* Refresh Button */}
            <button
              type="button"
              onClick={() => refetch()}
              className="btn btn-ghost"
              style={{ height: 38, padding: '0 12px', gap: 6 }}
              aria-label="Refresh data"
            >
              <Icon name="refresh" size={15} />
              <span style={{ fontSize: 13 }}>Refresh</span>
            </button>
          </div>
        }
      />

      {/* 2. KPI Cards */}
      <div className="stat-grid">
        <div className="stat-card">
          <div className="stat-label">{rangeDays}-Day Revenue</div>
          <div className="stat-value" style={{ color: 'var(--action-bg)' }}>
            {formatMoneyCompact(totalRevenue)}
          </div>
          <div className="stat-delta delta-up">Delivered orders (COD)</div>
        </div>

        <div className="stat-card">
          <div className="stat-label">Delivered Orders</div>
          <div className="stat-value">{deliveredCount}</div>
          <div className="stat-delta delta-up">of {totalOrdersCount} total orders placed</div>
        </div>

        <div className="stat-card">
          <div className="stat-label">Average Ticket Size</div>
          <div className="stat-value" style={{ color: 'var(--text)' }}>
            {formatMoneyCompact(avgOrderValue)}
          </div>
          <div className="stat-delta delta-up">Average revenue per basket</div>
        </div>

        <div className="stat-card">
          <div className="stat-label">Customer Rating</div>
          <div className="stat-value" style={{ color: 'var(--warning)' }}>
            {analytics?.ratingStats?.ratedOrdersCount
              ? `★ ${analytics.ratingStats.avgFoodRating}`
              : '—'}
          </div>
          <div className="stat-delta">
            {analytics?.ratingStats?.ratedOrdersCount
              ? `Rider ★ ${analytics.ratingStats.avgRiderRating} · ${analytics.ratingStats.ratedOrdersCount} reviews`
              : 'No ratings yet'}
          </div>
        </div>
      </div>

      {/* 3. Revenue Trend Chart with Accessible Table View */}
      <div className="card" style={{ padding: 'var(--space-5)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <div>
            <h2 style={{ fontSize: 16, fontWeight: 700, margin: 0 }}>
              Revenue Trend ({rangeDays} Days)
            </h2>
            <p style={{ fontSize: 12, color: 'var(--text-muted)', margin: '2px 0 0' }}>
              Daily gross sales in PKR for fulfilled orders
            </p>
          </div>
          <button
            type="button"
            onClick={() => toggleTable('revenue')}
            className="btn btn-ghost btn-sm"
          >
            {viewAsTable.revenue ? 'View Chart' : 'View as Table'}
          </button>
        </div>

        {viewAsTable.revenue ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Revenue (PKR)</th>
                  <th>Orders</th>
                </tr>
              </thead>
              <tbody>
                {revenueTrend.map((row, idx) => (
                  <tr key={idx}>
                    <td>{row.date}</td>
                    <td>{row.revenue.toLocaleString('en-PK')}</td>
                    <td>{row.orders}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div style={{ width: '100%', height: 260 }}>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={revenueTrend} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
                <defs>
                  <linearGradient id="emberGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--chart-1)" stopOpacity={0.4} />
                    <stop offset="95%" stopColor="var(--chart-1)" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" opacity={0.6} />
                <XAxis
                  dataKey="date"
                  tick={{ fill: 'var(--text-subtle)', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: 'var(--text-subtle)', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    background: 'var(--bg-raised)',
                    border: '1px solid var(--border)',
                    borderRadius: 8,
                    color: 'var(--text)',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="revenue"
                  stroke="var(--chart-1)"
                  strokeWidth={2.5}
                  fill="url(#emberGradient)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* 4. Row: Peak Order Hours & Top Items */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 'var(--space-4)' }}>
        {/* Peak Order Hours Bar Chart */}
        <div className="card" style={{ padding: 'var(--space-5)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
            <div>
              <h2 style={{ fontSize: 16, fontWeight: 700, margin: 0 }}>Peak Order Hours</h2>
              <p style={{ fontSize: 12, color: 'var(--text-muted)', margin: '2px 0 0' }}>
                Order frequency by time of day
              </p>
            </div>
            <button
              type="button"
              onClick={() => toggleTable('hours')}
              className="btn btn-ghost btn-sm"
            >
              {viewAsTable.hours ? 'View Chart' : 'View as Table'}
            </button>
          </div>

          {viewAsTable.hours ? (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Hour</th>
                    <th>Orders</th>
                  </tr>
                </thead>
                <tbody>
                  {hourlyData.map((h, i) => (
                    <tr key={i}>
                      <td>{h.hour}</td>
                      <td>{h.orders}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div style={{ width: '100%', height: 220 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={hourlyData} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" opacity={0.6} />
                  <XAxis dataKey="hour" tick={{ fill: 'var(--text-subtle)', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: 'var(--text-subtle)', fontSize: 11 }} axisLine={false} tickLine={false} allowDecimals={false} />
                  <Tooltip contentStyle={{ background: 'var(--bg-raised)', border: '1px solid var(--border)', borderRadius: 8, color: 'var(--text)' }} />
                  <Bar dataKey="orders" fill="var(--chart-3)" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Top Selling Items */}
        <div className="card" style={{ padding: 'var(--space-5)' }}>
          <h2 style={{ fontSize: 16, fontWeight: 700, marginBottom: 4 }}>Top Selling Items</h2>
          <p style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 14 }}>
            Highest grossing items by order volume
          </p>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {topItems.length === 0 ? (
              <div style={{ padding: '24px 0', textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
                No completed orders in this range
              </div>
            ) : (
              topItems.map((item, idx) => (
                <div
                  key={idx}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '8px 12px',
                    borderRadius: 'var(--r-sm)',
                    background: 'var(--bg-sunken)',
                    border: '1px solid var(--border)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span
                      style={{
                        width: 22,
                        height: 22,
                        borderRadius: '50%',
                        background: 'var(--chip-bg)',
                        color: 'var(--action-bg)',
                        fontSize: 11,
                        fontWeight: 800,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      {idx + 1}
                    </span>
                    <span style={{ fontWeight: 700, fontSize: 13, color: 'var(--text)' }}>
                      {item.name}
                    </span>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontWeight: 800, fontSize: 13, color: 'var(--action-bg)' }}>
                      {formatMoneyCompact(item.revenuePaisa)}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{item.qty} sold</div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Order Status Breakdown */}
        {(analytics?.statusBreakdown?.length ?? 0) > 0 && (
          <div className="card" style={{ padding: 'var(--space-5)' }}>
            <h2 style={{ fontSize: 16, fontWeight: 700, marginBottom: 4 }}>Order Status Breakdown</h2>
            <p style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 14 }}>
              Fulfillment vs cancellations across this period
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {analytics!.statusBreakdown.map((s) => (
                <div
                  key={s.status}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '8px 12px',
                    borderRadius: 'var(--r-sm)',
                    background: 'var(--bg-sunken)',
                    border: '1px solid var(--border)',
                  }}
                >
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
