import { formatDateTime } from '@fastfood/utils';
import { Icon } from '@/components/Icon';
import { EmptyState } from '@/components/ui/EmptyState';

interface CustomersListViewProps {
  customers: any[];
  search: string;
  onClearSearch: () => void;
  isAdmin: boolean;
  onSelectSuspend: (customer: any) => void;
  page: number;
  totalPages: number;
  totalCustomers: number;
  onPageChange: (nextPage: number) => void;
}

export function CustomersListView({
  customers,
  search,
  onClearSearch,
  isAdmin,
  onSelectSuspend,
  page,
  totalPages,
  totalCustomers,
  onPageChange,
}: CustomersListViewProps) {
  if (customers.length === 0) {
    return (
      <EmptyState
        icon="users"
        title="No customers found"
        description={search ? `No customer found matching "${search}".` : 'No customers have registered yet.'}
        actionLabel={search ? 'Clear Search' : undefined}
        onAction={onClearSearch}
      />
    );
  }

  return (
    <>
      <div className="table-wrap desktop-customers-table">
        <table>
          <thead>
            <tr>
              <th>Customer</th>
              <th>Contact</th>
              <th>Saved Address</th>
              <th>Loyalty</th>
              <th>Joined Date</th>
              <th>Status</th>
              {isAdmin && <th style={{ textAlign: 'right' }}>Actions</th>}
            </tr>
          </thead>
          <tbody>
            {customers.map((c) => (
              <tr key={c._id}>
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
                      {c.name?.charAt(0) || 'C'}
                    </div>
                    <div>
                      <div style={{ fontWeight: 700, color: 'var(--text)' }}>{c.name}</div>
                      {c.email && (
                        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{c.email}</div>
                      )}
                    </div>
                  </div>
                </td>
                <td>
                  {c.phone ? (
                    <a
                      href={`tel:${c.phone}`}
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
                      <span>{c.phone}</span>
                    </a>
                  ) : (
                    '—'
                  )}
                </td>
                <td style={{ fontSize: 13, color: 'var(--text)', maxWidth: 220 }}>
                  {c.savedAddress?.addressLine || c.savedAddresses?.[0]?.addressLine || c.address?.street || '—'}
                </td>
                <td style={{ fontWeight: 700, color: 'var(--action-bg)', fontSize: 13 }}>
                  {c.loyaltyPointsBalance ?? 0} pts
                </td>
                <td style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  {formatDateTime(c.createdAt)}
                </td>
                <td>
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: '3px 10px',
                      borderRadius: 'var(--r-pill)',
                      fontSize: 11,
                      fontWeight: 700,
                      background: c.isSuspended ? 'var(--danger-bg)' : 'var(--success-bg)',
                      color: c.isSuspended ? 'var(--danger)' : 'var(--success)',
                    }}
                  >
                    <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'currentColor' }} />
                    <span>{c.isSuspended ? 'Suspended' : 'Active'}</span>
                  </span>
                </td>
                {isAdmin && (
                  <td style={{ textAlign: 'right' }}>
                    <button
                      type="button"
                      onClick={() => onSelectSuspend(c)}
                      className={`btn btn-sm ${c.isSuspended ? 'btn-ghost' : 'btn-danger'}`}
                    >
                      {c.isSuspended ? 'Reactivate' : 'Suspend…'}
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mobile-customers-cards" style={{ display: 'none', flexDirection: 'column', gap: 10 }}>
        {customers.map((c) => (
          <div key={c._id} className="card" style={{ padding: 'var(--space-4)', display: 'flex', flexDirection: 'column', gap: 8 }}>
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
                  {c.name?.charAt(0) || 'C'}
                </div>
                <div>
                  <div style={{ fontWeight: 700 }}>{c.name}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{c.phone || c.email}</div>
                </div>
              </div>
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  padding: '2px 8px',
                  borderRadius: 'var(--r-pill)',
                  background: c.isSuspended ? 'var(--danger-bg)' : 'var(--success-bg)',
                  color: c.isSuspended ? 'var(--danger)' : 'var(--success)',
                }}
              >
                {c.isSuspended ? 'Suspended' : 'Active'}
              </span>
            </div>

            {isAdmin && (
              <div style={{ borderTop: '1px solid var(--border)', paddingTop: 8, display: 'flex', justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  onClick={() => onSelectSuspend(c)}
                  className={`btn btn-sm ${c.isSuspended ? 'btn-ghost' : 'btn-danger'}`}
                >
                  {c.isSuspended ? 'Reactivate Customer' : 'Suspend Customer…'}
                </button>
              </div>
            )}
          </div>
        ))}
      </div>

      <style>{`
        @media (max-width: 767px) {
          .desktop-customers-table { display: none !important; }
          .mobile-customers-cards { display: flex !important; }
        }
      `}</style>

      {totalPages > 1 && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: 8 }}>
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            Page {page} of {totalPages} ({totalCustomers} customers)
          </span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => onPageChange(Math.max(1, page - 1))}
              className="btn btn-ghost btn-sm"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => onPageChange(Math.min(totalPages, page + 1))}
              className="btn btn-ghost btn-sm"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </>
  );
}
