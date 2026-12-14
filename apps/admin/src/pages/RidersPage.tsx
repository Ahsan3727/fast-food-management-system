import { useState, useMemo } from 'react';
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
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import toast from 'react-hot-toast';

export default function RidersPage() {
  const qc = useQueryClient();
  const { user } = useAdminStore();
  const isAdmin = user?.role === 'admin';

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

  const { data: settlementsData, isLoading: settlementsLoading } = useQuery({
    queryKey: queryKeys.riders.settlements(settleTarget?._id ?? ''),
    queryFn: async () => {
      const res = await api.get(`/riders/${settleTarget?._id}/settlements`);
      return res.data;
    },
    enabled: Boolean(settleTarget?._id),
  });

  const settleMutation = useMutation({
    mutationFn: async ({ riderId, amountPaisa }: { riderId: string; amountPaisa: number }) => {
      return api.post(`/riders/${riderId}/settle`, { amountPaisa });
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
      toast.success(vars.isSuspended ? 'Rider suspended' : 'Rider reactivated');
      qc.invalidateQueries({ queryKey: queryKeys.riders.all });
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

      {riders.length === 0 ? (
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
        onConfirm={(amountPaisa) => {
          if (settleTarget) {
            settleMutation.mutate({ riderId: settleTarget._id, amountPaisa });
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
