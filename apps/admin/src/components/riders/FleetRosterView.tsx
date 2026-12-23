import { formatMoneyCompact } from '@fastfood/utils';
import { Icon } from '@/components/Icon';
import { EmptyState } from '@/components/ui/EmptyState';

interface FleetRosterViewProps {
  riders: any[];
  isAdmin: boolean;
  onSelectSalary: (rider: any) => void;
  onSelectSettle: (rider: any) => void;
  onSelectSuspend: (rider: any) => void;
}

export function FleetRosterView({
  riders,
  isAdmin,
  onSelectSalary,
  onSelectSettle,
  onSelectSuspend,
}: FleetRosterViewProps) {
  if (riders.length === 0) {
    return (
      <EmptyState
        icon="bike"
        title="No riders registered"
        description="There are currently no delivery riders on this platform."
      />
    );
  }

  return (
    <>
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
                      <div style={{ width: 36, height: 36, borderRadius: '50%', background: 'var(--chip-bg)', color: 'var(--action-bg)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 14 }}>
                        {r.name?.charAt(0) || 'R'}
                      </div>
                      <div>
                        <div style={{ fontWeight: 700, color: 'var(--text)' }}>{r.name}</div>
                        {r.isSuspended && (
                          <span style={{ fontSize: 11, color: 'var(--danger)', fontWeight: 600 }}>Suspended</span>
                        )}
                      </div>
                    </div>
                  </td>
                  <td>
                    {r.phone ? (
                      <a href={`tel:${r.phone}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--link)', textDecoration: 'none', fontSize: 13, fontWeight: 600 }}>
                        <Icon name="phone" size={13} />
                        <span>{r.phone}</span>
                      </a>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700, color: r.isOnline ? 'var(--success)' : 'var(--text-muted)' }}>
                      <span className={r.isOnline ? 'animate-pulse' : ''} style={{ width: 8, height: 8, borderRadius: '50%', background: 'currentColor' }} />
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
                    <span style={{ fontWeight: 800, color: hasCash ? 'var(--warning)' : 'var(--text-muted)', fontVariantNumeric: 'tabular-nums', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      {hasCash && <Icon name="cash" size={15} />}
                      <span>{formatMoneyCompact(r.unsettledCashPaisa || 0)}</span>
                    </span>
                  </td>
                  {isAdmin && (
                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                        <button type="button" onClick={() => onSelectSalary(r)} className="btn btn-ghost btn-sm">
                          Set Salary
                        </button>
                        {hasCash && (
                          <button type="button" onClick={() => onSelectSettle(r)} className="btn btn-primary btn-sm">
                            Settle
                          </button>
                        )}
                        <button type="button" onClick={() => onSelectSettle(r)} className="btn btn-ghost btn-sm">
                          History
                        </button>
                        <button
                          type="button"
                          onClick={() => onSelectSuspend(r)}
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

      <div className="mobile-riders-cards" style={{ display: 'none', flexDirection: 'column', gap: 12 }}>
        {riders.map((r) => {
          const hasCash = (r.unsettledCashPaisa || 0) > 0;
          return (
            <div key={r._id} className="card" style={{ padding: 'var(--space-4)', display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div style={{ width: 36, height: 36, borderRadius: '50%', background: 'var(--chip-bg)', color: 'var(--action-bg)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700 }}>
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
                  <button type="button" onClick={() => onSelectSalary(r)} className="btn btn-ghost btn-sm" style={{ flex: 1 }}>
                    Set Salary
                  </button>
                  {hasCash && (
                    <button type="button" onClick={() => onSelectSettle(r)} className="btn btn-primary btn-sm" style={{ flex: 1 }}>
                      Settle Cash
                    </button>
                  )}
                  <button type="button" onClick={() => onSelectSettle(r)} className="btn btn-ghost btn-sm" style={{ flex: 1 }}>
                    History
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectSuspend(r)}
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
          .desktop-riders-table { display: none !important; }
          .mobile-riders-cards { display: flex !important; }
        }
      `}</style>
    </>
  );
}
