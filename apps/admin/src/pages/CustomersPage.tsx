import { useState, useMemo, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '@/lib/api';
import { queryKeys } from '@/api/queryKeys';
import { unwrapList } from '@/api/unwrap';
import { useAdminStore } from '@/store/admin.store';
import { Icon } from '@/components/Icon';
import { PageHeader } from '@/components/ui/PageHeader';
import { SuspendDialog } from '@/components/ui/SuspendDialog';
import { ErrorState } from '@/components/ui/ErrorState';
import { BlockedPhonesTab } from '@/components/BlockedPhonesTab';
import { CustomersListView } from '@/components/CustomersListView';
import toast from 'react-hot-toast';

export default function CustomersPage() {
  const [tab, setTab] = useState<'customers' | 'blocked'>('customers');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const limit = 25;
  const [suspendTarget, setSuspendTarget] = useState<any | null>(null);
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
    placeholderData: (prev) => prev,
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
              <div style={{ position: 'relative', flex: '1 1 200px', maxWidth: 260, minWidth: 160 }}>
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
        <BlockedPhonesTab isAdmin={isAdmin} blockedPhones={blockedPhones} />
      ) : (
        <CustomersListView
          customers={filtered}
          search={search}
          onClearSearch={() => setSearch('')}
          isAdmin={isAdmin}
          onSelectSuspend={setSuspendTarget}
          page={page}
          totalPages={totalPages}
          totalCustomers={totalCustomers}
          onPageChange={setPage}
        />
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
