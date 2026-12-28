import { useState, useMemo, useEffect, lazy, Suspense } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '@/lib/api';
import { queryKeys } from '@/api/queryKeys';
import { unwrapList } from '@/api/unwrap';
import { useAdminStore } from '@/store/admin.store';
import { formatMoneyCompact } from '@fastfood/utils';
import { Icon } from '@/components/Icon';
import { PageHeader } from '@/components/ui/PageHeader';
import { SettleDialog } from '@/components/ui/SettleDialog';
import { ScanSettlementDialog } from '@/components/ui/ScanSettlementDialog';
import { SuspendDialog } from '@/components/ui/SuspendDialog';
import { ErrorState } from '@/components/ui/ErrorState';
import { Skeleton } from '@/components/ui/Skeleton';
import { FleetRosterView } from '@/components/riders/FleetRosterView';
import { AddStaffModal, RiderSalaryModal } from '@/components/riders/RiderModals';
import toast from 'react-hot-toast';

const FleetMapPanel = lazy(() =>
  import('@/components/riders/FleetMapPanel').then((m) => ({ default: m.FleetMapPanel })),
);

export default function RidersPage() {
  const qc = useQueryClient();
  const { user } = useAdminStore();
  const isAdmin = user?.role === 'admin';

  const [tab, setTab] = useState<'fleet' | 'map' | 'team'>('fleet');
  const [liveCoords, setLiveCoords] = useState<
    Record<string, { lat: number; lng: number; orderId?: string; ts: number }>
  >({});

  const [settleTarget, setSettleTarget] = useState<any | null>(null);
  const [showScan, setShowScan] = useState(false);
  const [suspendTarget, setSuspendTarget] = useState<any | null>(null);
  const [salaryTarget, setSalaryTarget] = useState<any | null>(null);
  const [showAddStaff, setShowAddStaff] = useState(false);

  const {
    data: rawRiders,
    isError,
    refetch,
  } = useQuery({
    queryKey: queryKeys.riders.all,
    queryFn: async () => {
      const res = await api.get('/users?role=rider');
      return unwrapList(res.data);
    },
    staleTime: 15_000,
  });

  const riders: any[] = useMemo(() => unwrapList(rawRiders), [rawRiders]);

  const { data: appConfig } = useQuery<any>({
    queryKey: ['app-config'],
    queryFn: () => api.get('/app-config').then((r) => r.data),
    staleTime: 60_000,
  });

  const { data: riderLocationsRaw, refetch: refetchLocations } = useQuery({
    queryKey: ['rider-locations'],
    queryFn: () => api.get('/riders/locations').then((r) => unwrapList(r.data)),
    enabled: tab === 'map',
    refetchInterval: 15_000,
  });
  const riderLocations: any[] = useMemo(() => unwrapList(riderLocationsRaw), [riderLocationsRaw]);

  const { data: capacityReport } = useQuery({
    queryKey: ['riders-capacity'],
    queryFn: () => api.get('/riders/capacity').then((r) => r.data),
    enabled: tab === 'map',
    staleTime: 15_000,
  });

  useEffect(() => {
    const onRiderLocation = (e: Event) => {
      const detail = (e as CustomEvent<any>).detail;
      if (!detail?.riderId || !Number.isFinite(detail?.lat) || !Number.isFinite(detail?.lng)) return;
      setLiveCoords((prev) => ({
        ...prev,
        [detail.riderId]: {
          lat: detail.lat,
          lng: detail.lng,
          orderId: detail.orderId,
          ts: detail.ts || Date.now(),
        },
      }));
    };
    window.addEventListener('ff:rider-location', onRiderLocation);
    return () => window.removeEventListener('ff:rider-location', onRiderLocation);
  }, []);

  const { data: teamRaw } = useQuery({
    queryKey: ['team'],
    queryFn: () => api.get('/users?role=team').then((r) => unwrapList(r.data)),
    enabled: tab === 'team',
    staleTime: 30_000,
  });
  const teamMembers: any[] = useMemo(() => unwrapList(teamRaw), [teamRaw]);

  const { data: settlementsData, isLoading: settlementsLoading } = useQuery({
    queryKey: queryKeys.riders.settlements(settleTarget?._id ?? ''),
    queryFn: async () => {
      const res = await api.get(`/riders/${settleTarget?._id}/settlements`);
      return res.data;
    },
    enabled: Boolean(settleTarget?._id),
  });

  const settleMutation = useMutation({
    mutationFn: async ({ riderId, amountPaisa, note }: { riderId: string; amountPaisa: number; note?: string }) => {
      return api.post(`/riders/${riderId}/settle`, { amountPaisa, note });
    },
    onSuccess: () => {
      toast.success('Rider cash settled successfully!');
      qc.invalidateQueries({ queryKey: queryKeys.riders.all });
      qc.invalidateQueries({ queryKey: ['riders', 'settlements'] });
      setSettleTarget(null);
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Settlement failed');
    },
  });

  const suspendMutation = useMutation({
    mutationFn: async ({ id, isSuspended, reason }: { id: string; isSuspended: boolean; reason: string }) => {
      return api.patch(`/users/${id}`, { isSuspended, reason });
    },
    onSuccess: (_, vars) => {
      toast.success(vars.isSuspended ? 'Account suspended' : 'Account reactivated');
      qc.invalidateQueries({ queryKey: queryKeys.riders.all });
      qc.invalidateQueries({ queryKey: ['team'] });
      setSuspendTarget(null);
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Action failed');
    },
  });

  const onlineRiders = useMemo(() => riders.filter((r) => r.isOnline), [riders]);
  const totalUnsettled = useMemo(
    () => riders.reduce((acc, r) => acc + (r.unsettledCashPaisa || 0), 0),
    [riders],
  );

  if (isError) {
    return (
      <div className="page">
        <PageHeader title="Fleet & Dispatch" subtitle="Monitor delivery presence and cash settlements" />
        <ErrorState
          title="Failed to load riders"
          message="Could not retrieve active fleet. Please check your connection."
          onRetry={() => refetch()}
        />
      </div>
    );
  }

  return (
    <div className="page">
      <PageHeader
        title="Fleet & Dispatch"
        subtitle="Live delivery personnel status and cash collection reconciliation"
        actions={
          isAdmin ? (
            <>
              <button
                type="button"
                onClick={() => setShowScan(true)}
                className="btn btn-primary"
                style={{ fontWeight: 700 }}
              >
                <Icon name="qr" size={16} />
                <span>Scan Rider QR</span>
              </button>
              <button
                type="button"
                onClick={() => setShowAddStaff(true)}
                className="btn btn-ghost"
                style={{ fontWeight: 700 }}
              >
                <Icon name="plus" size={16} />
                <span>Add Rider / Staff</span>
              </button>
            </>
          ) : undefined
        }
      />

      {/* KPI Strip */}
      <div className="stat-grid stat-grid--3">
        <div className="stat-card">
          <div className="stat-label">Online Fleet</div>
          <div className="stat-value" style={{ color: 'var(--success)' }}>
            {onlineRiders.length}
          </div>
          <div className="stat-delta delta-up">● Active and accepting jobs</div>
        </div>

        <div className="stat-card">
          <div className="stat-label">Total Fleet</div>
          <div className="stat-value">{riders.length}</div>
          <div className="stat-delta delta-up">Registered riders</div>
        </div>

        <div className="stat-card">
          <div className="stat-label">Unsettled Cash in Hand</div>
          <div
            className="stat-value"
            style={{ color: totalUnsettled > 0 ? 'var(--warning)' : 'var(--text)' }}
          >
            {formatMoneyCompact(totalUnsettled)}
          </div>
          <div className="stat-delta">Collected COD awaiting reconciliation</div>
        </div>
      </div>

      {/* View Switcher Tabs */}
      <div style={{ display: 'inline-flex', background: 'var(--bg-sunken)', padding: 4, borderRadius: 'var(--r-md)', border: '1px solid var(--border)', alignSelf: 'flex-start', flexWrap: 'wrap', gap: 4 }}>
        <button
          type="button"
          onClick={() => setTab('fleet')}
          className="btn btn-sm"
          style={{
            border: 'none',
            background: tab === 'fleet' ? 'var(--bg-surface)' : 'transparent',
            color: tab === 'fleet' ? 'var(--text)' : 'var(--text-muted)',
            fontWeight: tab === 'fleet' ? 700 : 500,
          }}
        >
          <Icon name="bike" size={14} />
          <span>Fleet Roster</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('map')}
          className="btn btn-sm"
          style={{
            border: 'none',
            background: tab === 'map' ? 'var(--bg-surface)' : 'transparent',
            color: tab === 'map' ? 'var(--text)' : 'var(--text-muted)',
            fontWeight: tab === 'map' ? 700 : 500,
          }}
        >
          <Icon name="map" size={14} />
          <span>Live Fleet Map</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('team')}
          className="btn btn-sm"
          style={{
            border: 'none',
            background: tab === 'team' ? 'var(--bg-surface)' : 'transparent',
            color: tab === 'team' ? 'var(--text)' : 'var(--text-muted)',
            fontWeight: tab === 'team' ? 700 : 500,
          }}
        >
          <Icon name="users" size={14} />
          <span>Team & Staff</span>
        </button>
      </div>

      {tab === 'map' ? (
        <Suspense fallback={<Skeleton height="440px" borderRadius="var(--r-lg)" />}>
          <FleetMapPanel
            appConfig={appConfig}
            riderLocations={riderLocations}
            liveCoords={liveCoords}
            capacityReport={capacityReport}
            onRefresh={() => void refetchLocations()}
          />
        </Suspense>
      ) : tab === 'team' ? (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Staff / Admin</th>
                <th>Role</th>
                <th>Contact</th>
                <th>Status</th>
                {isAdmin && <th style={{ textAlign: 'right' }}>Actions</th>}
              </tr>
            </thead>
            <tbody>
              {teamMembers.length === 0 ? (
                <tr>
                  <td colSpan={isAdmin ? 5 : 4} style={{ textAlign: 'center', padding: 24, color: 'var(--text-muted)' }}>
                    No team members found
                  </td>
                </tr>
              ) : (
                teamMembers.map((m) => (
                  <tr key={m._id}>
                    <td>
                      <div style={{ fontWeight: 700 }}>{m.name}</div>
                      {m.email && <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{m.email}</div>}
                    </td>
                    <td>
                      <span style={{ padding: '2px 8px', borderRadius: 'var(--r-pill)', fontSize: 11, fontWeight: 700, background: 'var(--chip-bg)', color: 'var(--chip-fg)', textTransform: 'uppercase' }}>
                        {m.role}
                      </span>
                    </td>
                    <td>{m.phone || m.email || '—'}</td>
                    <td>
                      <span style={{ fontSize: 12, fontWeight: 700, color: m.isSuspended ? 'var(--danger)' : 'var(--success)' }}>
                        {m.isSuspended ? 'Suspended' : 'Active'}
                      </span>
                    </td>
                    {isAdmin && (
                      <td style={{ textAlign: 'right' }}>
                        {m._id !== user?._id && (
                          <button
                            type="button"
                            onClick={() => setSuspendTarget(m)}
                            className={`btn btn-sm ${m.isSuspended ? 'btn-ghost' : 'btn-danger'}`}
                          >
                            {m.isSuspended ? 'Reactivate' : 'Suspend'}
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <FleetRosterView
          riders={riders}
          isAdmin={isAdmin}
          onSelectSalary={setSalaryTarget}
          onSelectSettle={setSettleTarget}
          onSelectSuspend={setSuspendTarget}
        />
      )}

      <SettleDialog
        isOpen={settleTarget !== null}
        onClose={() => setSettleTarget(null)}
        onConfirm={(amountPaisa, note) => {
          if (settleTarget) {
            settleMutation.mutate({ riderId: settleTarget._id, amountPaisa, note });
          }
        }}
        riderName={settleTarget?.name || 'Rider'}
        unsettledPaisa={settleTarget?.unsettledCashPaisa || 0}
        loading={settleMutation.isPending}
        history={settlementsData?.settlements ?? []}
        historyLoading={settlementsLoading}
      />

      <ScanSettlementDialog isOpen={showScan} onClose={() => setShowScan(false)} />
      <RiderSalaryModal key={salaryTarget?._id ?? 'none'} rider={salaryTarget} onClose={() => setSalaryTarget(null)} />

      <SuspendDialog
        isOpen={suspendTarget !== null}
        onClose={() => setSuspendTarget(null)}
        onConfirm={(reason) => {
          if (suspendTarget) {
            suspendMutation.mutate({
              id: suspendTarget._id,
              isSuspended: !suspendTarget.isSuspended,
              reason,
            });
          }
        }}
        userName={suspendTarget?.name || 'Rider'}
        isCurrentlySuspended={Boolean(suspendTarget?.isSuspended)}
        loading={suspendMutation.isPending}
      />

      <AddStaffModal isOpen={showAddStaff} onClose={() => setShowAddStaff(false)} />
    </div>
  );
}
