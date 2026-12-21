import { useState, useMemo, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '@/lib/api';
import { queryKeys } from '@/api/queryKeys';
import { unwrapList } from '@/api/unwrap';
import { useAdminStore } from '@/store/admin.store';
import { formatDateTime } from '@fastfood/utils';
import { Icon } from '@/components/Icon';
import { PageHeader } from '@/components/ui/PageHeader';
import { SuspendDialog } from '@/components/ui/SuspendDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import toast from 'react-hot-toast';

export default function CustomersPage() {
  const [tab, setTab] = useState<'customers' | 'blocked'>('customers');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const limit = 25;
  const [suspendTarget, setSuspendTarget] = useState<any | null>(null);
  const [blockPhone, setBlockPhone] = useState('');
  const [blockReason, setBlockReason] = useState('');
  const qc = useQueryClient();
  const { user } = useAdminStore();
  const isAdmin = user?.role === 'admin';

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(t);
  }, [search]);

  const {
    data: customerPage,
    isError,
    refetch,
  } = useQuery({
    queryKey: queryKeys.customers.all(`page-${page}-${debouncedSearch}`),
    queryFn: async () => {
      const sParam = debouncedSearch ? `&search=${encodeURIComponent(debouncedSearch)}` : '';
      const res = await api.get(`/users?role=customer&page=${page}&limit=${limit}${sParam}`);
      const items = unwrapList(res.data);
      const total = typeof res.data?.total === 'number' ? res.data.total : items.length;
      return { items, total };
    },
    staleTime: 30_000,
  });

  const { data: blockedRaw } = useQuery({
    queryKey: ['blocked-phones'],
    queryFn: () => api.get('/users/blocked-phones').then((r) => unwrapList(r.data)),
    enabled: tab === 'blocked',
  });
  const blockedPhones: any[] = unwrapList(blockedRaw);

  const customers: any[] = useMemo(() => customerPage?.items ?? [], [customerPage]);
  const totalCustomers = customerPage?.total ?? customers.length;
  const totalPages = Math.max(1, Math.ceil(totalCustomers / limit));

  const suspendMutation = useMutation({
    mutationFn: async ({ id, isSuspended, reason }: { id: string; isSuspended: boolean; reason: string }) => {
      return api.patch(`/users/${id}`, { isSuspended, reason });
    },
    onSuccess: (_, vars) => {
      toast.success(vars.isSuspended ? 'Customer suspended' : 'Customer reactivated');
      qc.invalidateQueries({ queryKey: ['customers'] });
      setSuspendTarget(null);
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Action failed');
    },
  });

  const blockMutation = useMutation({
    mutationFn: () =>
      api.post('/users/blocked-phones', {
        phone: blockPhone.trim(),
        reason: blockReason.trim() || undefined,
      }),
    onSuccess: () => {
      toast.success('Phone number blocked');
      setBlockPhone('');
      setBlockReason('');
      qc.invalidateQueries({ queryKey: ['blocked-phones'] });
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Failed to block phone'),
  });

  const unblockMutation = useMutation({
    mutationFn: (phone: string) =>
      api.delete(`/users/blocked-phones/${encodeURIComponent(phone)}`),
    onSuccess: () => {
      toast.success('Phone number unblocked');
      qc.invalidateQueries({ queryKey: ['blocked-phones'] });
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Failed to unblock phone'),
  });

  const filtered = customers;

  if (isError) {
    return (
      <div className="page">
        <PageHeader title="Customer Directory" subtitle="Manage registered customers" />
        <ErrorState
          title="Failed to load customers"
          message="Could not retrieve registered customers directory. Please retry."
          onRetry={() => refetch()}
        />
      </div>
    );
  }

  return (
    <div className="page">
      <PageHeader
        title="Customer Directory"
        subtitle={
          tab === 'customers'
            ? `Showing ${filtered.length} of ${totalCustomers} registered customers (Page ${page} of ${totalPages})`
            : `${blockedPhones.length} blocked phone numbers (COD & OTP protection)`
        }
        actions={
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <div style={{ display: 'inline-flex', background: 'var(--bg-sunken)', padding: 3, borderRadius: 'var(--r-md)', border: '1px solid var(--border)' }}>
              <button
                type="button"
                onClick={() => setTab('customers')}
                style={{
                  padding: '6px 12px',
                  borderRadius: 'var(--r-sm)',
                  border: 'none',
                  background: tab === 'customers' ? 'var(--bg-surface)' : 'transparent',
                  color: tab === 'customers' ? 'var(--text)' : 'var(--text-muted)',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Customers
              </button>
              <button
                type="button"
                onClick={() => setTab('blocked')}
                style={{
                  padding: '6px 12px',
                  borderRadius: 'var(--r-sm)',
                  border: 'none',
                  background: tab === 'blocked' ? 'var(--bg-surface)' : 'transparent',
                  color: tab === 'blocked' ? 'var(--text)' : 'var(--text-muted)',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Blocked Phones
              </button>
            </div>

            {tab === 'customers' && (
              <div style={{ position: 'relative', width: 260 }}>
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search name, phone, email…"
                  className="input"
                  style={{ paddingLeft: 34, height: 38 }}
                />
                <Icon
                  name="search"
                  size={16}
                  style={{ position: 'absolute', left: 10, top: 11, color: 'var(--text-subtle)' }}
                />
              </div>
            )}
          </div>
        }
      />

      {tab === 'blocked' ? (
        <div className="card" style={{ padding: 'var(--space-5)', display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
          {isAdmin && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (blockPhone.trim()) blockMutation.mutate();
              }}
              style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}
            >
              <input
                className="input"
                placeholder="Phone (e.g. 03001234567)"
                value={blockPhone}
                onChange={(e) => setBlockPhone(e.target.value)}
                style={{ flex: 1, minWidth: 180 }}
                required
              />
              <input
                className="input"
                placeholder="Reason (e.g. Repeated fake COD)"
                value={blockReason}
                onChange={(e) => setBlockReason(e.target.value)}
                style={{ flex: 1.5, minWidth: 200 }}
              />
              <button type="submit" disabled={blockMutation.isPending} className="btn btn-danger" style={{ fontWeight: 700 }}>
                <Icon name="shield" size={16} />
                <span>{blockMutation.isPending ? 'Blocking…' : 'Block Phone'}</span>
              </button>
            </form>
          )}

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Phone</th>
                  <th>Reason</th>
                  <th>Blocked At</th>
                  {isAdmin && <th style={{ textAlign: 'right' }}>Action</th>}
                </tr>
              </thead>
              <tbody>
                {blockedPhones.length === 0 ? (
                  <tr>
                    <td colSpan={isAdmin ? 4 : 3} style={{ textAlign: 'center', padding: 24, color: 'var(--text-muted)' }}>
                      No blocked phone numbers
                    </td>
                  </tr>
                ) : (
                  blockedPhones.map((b) => (
                    <tr key={b._id || b.phone}>
                      <td style={{ fontWeight: 700 }}>{b.phone}</td>
                      <td>{b.reason || '—'}</td>
                      <td style={{ fontSize: 12, color: 'var(--text-muted)' }}>{formatDateTime(b.createdAt)}</td>
                      {isAdmin && (
                        <td style={{ textAlign: 'right' }}>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => unblockMutation.mutate(b.phone)}
                          >
                            Unblock
                          </button>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon="users"
          title="No customers found"
          description={search ? `No customer found matching "${search}".` : 'No customers have registered yet.'}
          actionLabel={search ? 'Clear Search' : undefined}
          onAction={() => setSearch('')}
        />
      ) : (
        <>
          {/* Desktop Table View */}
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
                {filtered.map((c) => (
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
                        <span
                          style={{
                            width: 6,
                            height: 6,
                            borderRadius: '50%',
                            background: 'currentColor',
                          }}
                        />
                        <span>{c.isSuspended ? 'Suspended' : 'Active'}</span>
                      </span>
                    </td>
                    {isAdmin && (
                      <td style={{ textAlign: 'right' }}>
                        <button
                          type="button"
                          onClick={() => setSuspendTarget(c)}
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

          {/* Mobile Card View (< 768px) */}
          <div className="mobile-customers-cards" style={{ display: 'none', flexDirection: 'column', gap: 10 }}>
            {filtered.map((c) => (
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
                      onClick={() => setSuspendTarget(c)}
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
              .desktop-customers-table {
                display: none !important;
              }
              .mobile-customers-cards {
                display: flex !important;
              }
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
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="btn btn-ghost btn-sm"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="btn btn-ghost btn-sm"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {/* Suspend Reason Dialog */}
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
        userName={suspendTarget?.name || 'Customer'}
        isCurrentlySuspended={Boolean(suspendTarget?.isSuspended)}
        loading={suspendMutation.isPending}
      />
    </div>
  );
}
