import { useState, useMemo, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import L from 'leaflet';
import { MapContainer, TileLayer, Marker, Popup } from 'react-leaflet';
import api from '@/lib/api';
import { queryKeys } from '@/api/queryKeys';
import { unwrapList } from '@/api/unwrap';
import { useAdminStore } from '@/store/admin.store';
import { formatMoneyCompact, RESTAURANT_LAT, RESTAURANT_LNG } from '@fastfood/utils';
import { Icon } from '@/components/Icon';
import { PageHeader } from '@/components/ui/PageHeader';
import { SettleDialog } from '@/components/ui/SettleDialog';
import { ScanSettlementDialog } from '@/components/ui/ScanSettlementDialog';
import { SuspendDialog } from '@/components/ui/SuspendDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import toast from 'react-hot-toast';

const storePinIcon = L.divIcon({
  html: '<div style="width:32px;height:32px;border-radius:50%;background:#c2410c;color:#fff;display:grid;place-items:center;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,0.35);font-size:16px;">🏪</div>',
  iconSize: [32, 32],
  iconAnchor: [16, 16],
  className: '',
});

const riderPinIcon = L.divIcon({
  html: '<div style="width:32px;height:32px;border-radius:50%;background:#15803d;color:#fff;display:grid;place-items:center;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,0.35);font-size:16px;">🏍️</div>',
  iconSize: [32, 32],
  iconAnchor: [16, 16],
  className: '',
});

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
  const [salaryInput, setSalaryInput] = useState('');
  const [showAddStaff, setShowAddStaff] = useState(false);
  const [staffName, setStaffName] = useState('');
  const [staffPhone, setStaffPhone] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffPassword, setStaffPassword] = useState('');
  const [staffRole, setStaffRole] = useState<'rider' | 'staff'>('rider');
  const [staffSalary, setStaffSalary] = useState('');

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

  const salaryMutation = useMutation({
    mutationFn: async ({ riderId, fixedSalaryPaisa }: { riderId: string; fixedSalaryPaisa: number }) => {
      return api.patch(`/riders/${riderId}/salary`, { fixedSalaryPaisa });
    },
    onSuccess: () => {
      toast.success('Fixed salary updated');
      qc.invalidateQueries({ queryKey: queryKeys.riders.all });
      setSalaryTarget(null);
      setSalaryInput('');
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Could not update salary');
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

  const createStaffMutation = useMutation({
    mutationFn: async () => {
      return api.post('/users/staff', {
        name: staffName.trim(),
        phone: staffPhone.trim(),
        email: staffEmail.trim() || undefined,
        password: staffPassword,
        role: staffRole,
        fixedSalaryPaisa: staffRole === 'rider' && staffSalary.trim() !== '' ? Math.max(0, Math.round(Number(staffSalary) * 100)) : undefined,
      });
    },
    onSuccess: () => {
      toast.success(staffRole === 'rider' ? 'Rider onboarded!' : 'Staff member created!');
      qc.invalidateQueries({ queryKey: queryKeys.riders.all });
      qc.invalidateQueries({ queryKey: ['team'] });
      setShowAddStaff(false);
      setStaffName('');
      setStaffPhone('');
      setStaffEmail('');
      setStaffPassword('');
      setStaffRole('rider');
      setStaffSalary('');
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Could not create account');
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
      <div className="stat-grid">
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
        <div className="card" style={{ padding: 'var(--space-5)', display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <div>
              <h2 style={{ fontSize: 16, fontWeight: 800, margin: 0 }}>Live GPS Fleet Map</h2>
              <p style={{ fontSize: 12, color: 'var(--text-muted)', margin: '2px 0 0' }}>
                Online riders broadcasting GPS coordinates in real time
              </p>
            </div>
            <button type="button" onClick={() => void refetchLocations()} className="btn btn-ghost btn-sm">
              <Icon name="refresh" size={14} />
              <span>Refresh GPS</span>
            </button>
          </div>

          <div style={{ height: 380, borderRadius: 'var(--r-md)', overflow: 'hidden', border: '1px solid var(--border)' }}>
            <MapContainer
              center={[appConfig?.restaurantLat ?? RESTAURANT_LAT, appConfig?.restaurantLng ?? RESTAURANT_LNG]}
              zoom={13}
              style={{ height: '100%', width: '100%' }}
            >
              <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" attribution="&copy; OpenStreetMap" />
              <Marker position={[appConfig?.restaurantLat ?? RESTAURANT_LAT, appConfig?.restaurantLng ?? RESTAURANT_LNG]} icon={storePinIcon}>
                <Popup>{appConfig?.restaurantName || 'Restaurant Kitchen'}</Popup>
              </Marker>
              {riderLocations.map((r) => {
                const live = liveCoords[r.riderId] || r.location;
                if (!live) return null;
                return (
                  <Marker key={r.riderId} position={[live.lat, live.lng]} icon={riderPinIcon}>
                    <Popup>
                      <strong>{r.name}</strong>
                      <br />
                      {r.isOnline ? 'Online' : 'Offline'}
                      {r.activeOrder ? (
                        <>
                          <br />
                          Active Order #{r.activeOrder.orderNumber}
                        </>
                      ) : null}
                    </Popup>
                  </Marker>
                );
              })}
            </MapContainer>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
            {riderLocations.map((r) => {
              const live = liveCoords[r.riderId] || r.location;
              return (
                <div key={r.riderId} style={{ padding: 12, borderRadius: 'var(--r-md)', background: 'var(--bg-sunken)', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontWeight: 700, fontSize: 13 }}>{r.name}</span>
                    <span style={{ fontSize: 11, fontWeight: 700, color: r.isOnline ? 'var(--success)' : 'var(--text-muted)' }}>
                      {r.isOnline ? 'ONLINE' : 'OFFLINE'}
                    </span>
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    {live ? `${live.lat.toFixed(4)}, ${live.lng.toFixed(4)}` : 'No recent GPS signal'}
                  </div>
                  {r.activeOrder && (
                    <Link to={`/orders/${r.activeOrder.orderId}`} style={{ fontSize: 12, fontWeight: 700, color: 'var(--link)', textDecoration: 'none' }}>
                      Order #{r.activeOrder.orderNumber} ({r.activeOrder.status.replace(/_/g, ' ')}) →
                    </Link>
                  )}
                </div>
              );
            })}
          </div>
        </div>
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
      ) : riders.length === 0 ? (
        <EmptyState
          icon="bike"
          title="No riders registered"
          description="There are currently no delivery riders on this platform."
        />
      ) : (
        <>
          {/* Desktop Table */}
          <div className="table-wrap desktop-riders-table">
            <table>
              <thead>
                <tr>
                  <th>Rider</th>
                  <th>Contact</th>
                  <th>Presence</th>
                  <th>Deliveries</th>
                  <th>Fixed Salary</th>
                  <th>Cash in Hand</th>
                  {isAdmin && <th style={{ textAlign: 'right' }}>Actions</th>}
                </tr>
              </thead>
              <tbody>
                {riders.map((r) => {
                  const hasCash = (r.unsettledCashPaisa || 0) > 0;
                  return (
                    <tr key={r._id}>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <div
                            style={{
                              width: 36,
                              height: 36,
                              borderRadius: '50%',
                              background: 'var(--chip-bg)',
                              color: 'var(--action-bg)',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontWeight: 700,
                              fontSize: 14,
                            }}
                          >
                            {r.name?.charAt(0) || 'R'}
                          </div>
                          <div>
                            <div style={{ fontWeight: 700, color: 'var(--text)' }}>{r.name}</div>
                            {r.isSuspended && (
                              <span style={{ fontSize: 11, color: 'var(--danger)', fontWeight: 600 }}>
                                Suspended
                              </span>
                            )}
                          </div>
                        </div>
                      </td>
                      <td>
                        {r.phone ? (
                          <a
                            href={`tel:${r.phone}`}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 6,
                              color: 'var(--link)',
                              textDecoration: 'none',
                              fontSize: 13,
                              fontWeight: 600,
                            }}
                          >
                            <Icon name="phone" size={13} />
                            <span>{r.phone}</span>
                          </a>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td>
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 6,
                            fontSize: 12,
                            fontWeight: 700,
                            color: r.isOnline ? 'var(--success)' : 'var(--text-muted)',
                          }}
                        >
                          <span
                            className={r.isOnline ? 'animate-pulse' : ''}
                            style={{
                              width: 8,
                              height: 8,
                              borderRadius: '50%',
                              background: 'currentColor',
                            }}
                          />
                          <span>{r.isOnline ? 'Online' : 'Offline'}</span>
                        </span>
                      </td>
                      <td>
                        <span style={{ fontWeight: 600, fontSize: 13, color: 'var(--text)' }}>
                          {r.totalDeliveries ?? r.completedDeliveriesCount ?? 0}
                        </span>
                      </td>
                      <td>
                        <span style={{ fontWeight: 700, fontSize: 13, color: (r.fixedSalaryPaisa || 0) > 0 ? 'var(--text)' : 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>
                          {(r.fixedSalaryPaisa || 0) > 0 ? formatMoneyCompact(r.fixedSalaryPaisa) : '—'}
                        </span>
                      </td>
                      <td>
                        <span
                          style={{
                            fontWeight: 800,
                            color: hasCash ? 'var(--warning)' : 'var(--text-muted)',
                            fontVariantNumeric: 'tabular-nums',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                          }}
                        >
                          {hasCash && <Icon name="cash" size={15} />}
                          <span>{formatMoneyCompact(r.unsettledCashPaisa || 0)}</span>
                        </span>
                      </td>
                      {isAdmin && (
                        <td style={{ textAlign: 'right' }}>
                          <div style={{ display: 'inline-flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                            <button
                              type="button"
                              onClick={() => { setSalaryTarget(r); setSalaryInput(String(Math.round((r.fixedSalaryPaisa || 0) / 100))); }}
                              className="btn btn-ghost btn-sm"
                            >
                              Set Salary
                            </button>
                            {hasCash && (
                              <button
                                type="button"
                                onClick={() => setSettleTarget(r)}
                                className="btn btn-primary btn-sm"
                              >
                                Settle
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setSettleTarget(r)}
                              className="btn btn-ghost btn-sm"
                            >
                              History
                            </button>
                            <button
                              type="button"
                              onClick={() => setSuspendTarget(r)}
                              className={`btn btn-sm ${r.isSuspended ? 'btn-ghost' : 'btn-danger'}`}
                            >
                              {r.isSuspended ? 'Reactivate' : 'Suspend'}
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Cards */}
          <div className="mobile-riders-cards" style={{ display: 'none', flexDirection: 'column', gap: 12 }}>
            {riders.map((r) => {
              const hasCash = (r.unsettledCashPaisa || 0) > 0;
              return (
                <div key={r._id} className="card" style={{ padding: 'var(--space-4)', display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <div
                        style={{
                          width: 36,
                          height: 36,
                          borderRadius: '50%',
                          background: 'var(--chip-bg)',
                          color: 'var(--action-bg)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontWeight: 700,
                        }}
                      >
                        {r.name?.charAt(0) || 'R'}
                      </div>
                      <div>
                        <div style={{ fontWeight: 700 }}>{r.name}</div>
                        <div style={{ fontSize: 12, color: r.isOnline ? 'var(--success)' : 'var(--text-muted)' }}>
                          {r.isOnline ? '● Online' : '○ Offline'}
                        </div>
                      </div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontSize: 14, fontWeight: 800, color: hasCash ? 'var(--warning)' : 'var(--text-muted)' }}>
                        {formatMoneyCompact(r.unsettledCashPaisa || 0)}
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                        Salary: {(r.fixedSalaryPaisa || 0) > 0 ? formatMoneyCompact(r.fixedSalaryPaisa) : 'Not set'}
                      </div>
                    </div>
                  </div>

                  {isAdmin && (
                    <div style={{ display: 'flex', gap: 8, paddingTop: 8, borderTop: '1px solid var(--border)', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        onClick={() => { setSalaryTarget(r); setSalaryInput(String(Math.round((r.fixedSalaryPaisa || 0) / 100))); }}
                        className="btn btn-ghost btn-sm"
                        style={{ flex: 1 }}
                      >
                        Set Salary
                      </button>
                      {hasCash && (
                        <button
                          type="button"
                          onClick={() => setSettleTarget(r)}
                          className="btn btn-primary btn-sm"
                          style={{ flex: 1 }}
                        >
                          Settle Cash
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setSettleTarget(r)}
                        className="btn btn-ghost btn-sm"
                        style={{ flex: 1 }}
                      >
                        History
                      </button>
                      <button
                        type="button"
                        onClick={() => setSuspendTarget(r)}
                        className={`btn btn-sm ${r.isSuspended ? 'btn-ghost' : 'btn-danger'}`}
                        style={{ flex: 1 }}
                      >
                        {r.isSuspended ? 'Reactivate' : 'Suspend'}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <style>{`
            @media (max-width: 767px) {
              .desktop-riders-table {
                display: none !important;
              }
              .mobile-riders-cards {
                display: flex !important;
              }
            }
          `}</style>
        </>
      )}

      {/* Settle Dialog with Confirmation */}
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

      {/* Scan Rider Settlement QR */}
      <ScanSettlementDialog isOpen={showScan} onClose={() => setShowScan(false)} />

      {/* Set Fixed Salary Dialog */}
      {salaryTarget && (
        <div
          role="dialog"
          aria-modal="true"
          style={{ position: 'fixed', inset: 0, background: 'var(--bg-overlay)', zIndex: 'var(--z-dialog)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 'var(--space-4)' }}
          onClick={() => setSalaryTarget(null)}
        >
          <div className="card animate-fade-in" style={{ width: '100%', maxWidth: 400, padding: 'var(--space-6)', display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }} onClick={(e) => e.stopPropagation()}>
            <div>
              <h2 style={{ fontSize: 17, fontWeight: 700, margin: 0, color: 'var(--text)' }}>Set Fixed Salary</h2>
              <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4 }}>{salaryTarget.name}</div>
            </div>
            <form onSubmit={(e) => { e.preventDefault(); const rupees = Number(salaryInput); if (Number.isNaN(rupees) || rupees < 0) return; salaryMutation.mutate({ riderId: salaryTarget._id, fixedSalaryPaisa: Math.round(rupees * 100) }); }} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
              <div className="input-group">
                <label className="label" htmlFor="rider-salary">Fixed salary (PKR)</label>
                <input id="rider-salary" type="number" min="0" step="1" className="input" value={salaryInput} onChange={(e) => setSalaryInput(e.target.value)} placeholder="e.g. 25000" />
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Admin-managed fixed salary. Not auto-calculated from deliveries.</div>
              </div>
              <div style={{ display: 'flex', gap: 10 }}>
                <button type="button" className="btn btn-ghost" onClick={() => setSalaryTarget(null)} style={{ flex: 1 }}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={salaryMutation.isPending} style={{ flex: 1, fontWeight: 700 }}>{salaryMutation.isPending ? 'Saving…' : 'Save Salary'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Suspend / Reactivate Dialog with Reason */}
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

      {/* Add Rider / Staff Modal */}
      {showAddStaff && (
        <div
          role="dialog"
          aria-modal="true"
          style={{
            position: 'fixed',
            inset: 0,
            background: 'var(--bg-overlay)',
            zIndex: 'var(--z-dialog)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 'var(--space-4)',
          }}
          onClick={() => setShowAddStaff(false)}
        >
          <div
            className="card animate-fade-in"
            style={{ width: '100%', maxWidth: 420, padding: 'var(--space-6)', display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <h2 style={{ fontSize: 18, fontWeight: 700, margin: 0 }}>Onboard Rider or Staff</h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                createStaffMutation.mutate();
              }}
              style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}
            >
              <div className="input-group">
                <label className="label" htmlFor="staff-role">Role</label>
                <select
                  id="staff-role"
                  className="input"
                  value={staffRole}
                  onChange={(e) => setStaffRole(e.target.value as 'rider' | 'staff')}
                >
                  <option value="rider">Delivery Rider</option>
                  <option value="staff">Kitchen Staff</option>
                </select>
              </div>
              <div className="input-group">
                <label className="label" htmlFor="staff-name">Full Name *</label>
                <input
                  id="staff-name"
                  className="input"
                  value={staffName}
                  onChange={(e) => setStaffName(e.target.value)}
                  placeholder="Ali Raza"
                  required
                />
              </div>
              <div className="input-group">
                <label className="label" htmlFor="staff-phone">Phone *</label>
                <input
                  id="staff-phone"
                  className="input"
                  value={staffPhone}
                  onChange={(e) => setStaffPhone(e.target.value)}
                  placeholder="+923001234567"
                  required
                />
              </div>
              <div className="input-group">
                <label className="label" htmlFor="staff-email">Email (optional)</label>
                <input
                  id="staff-email"
                  type="email"
                  className="input"
                  value={staffEmail}
                  onChange={(e) => setStaffEmail(e.target.value)}
                  placeholder="rider@fastfood.local"
                />
              </div>
              <div className="input-group">
                <label className="label" htmlFor="staff-password">Initial Password (min 8 chars) *</label>
                <input
                  id="staff-password"
                  type="password"
                  minLength={8}
                  className="input"
                  value={staffPassword}
                  onChange={(e) => setStaffPassword(e.target.value)}
                  required
                />
              </div>
              {staffRole === 'rider' && (
                <div className="input-group">
                  <label className="label" htmlFor="staff-salary">Fixed Salary (PKR, optional)</label>
                  <input
                    id="staff-salary"
                    type="number"
                    min="0"
                    step="1"
                    className="input"
                    value={staffSalary}
                    onChange={(e) => setStaffSalary(e.target.value)}
                    placeholder="e.g. 25000"
                  />
                </div>
              )}
              <div style={{ display: 'flex', gap: 10, marginTop: 'var(--space-2)' }}>
                <button type="button" className="btn btn-ghost" onClick={() => setShowAddStaff(false)} style={{ flex: 1 }}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={createStaffMutation.isPending} style={{ flex: 1, fontWeight: 700 }}>
                  {createStaffMutation.isPending ? 'Creating…' : 'Create Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
