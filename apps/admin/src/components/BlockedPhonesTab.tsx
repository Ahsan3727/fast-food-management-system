import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import api from '@/lib/api';
import { formatDateTime } from '@fastfood/utils';
import { Icon } from '@/components/Icon';
import toast from 'react-hot-toast';

interface BlockedPhonesTabProps {
  isAdmin: boolean;
  blockedPhones: any[];
}

export function BlockedPhonesTab({ isAdmin, blockedPhones }: BlockedPhonesTabProps) {
  const qc = useQueryClient();
  const [blockPhone, setBlockPhone] = useState('');
  const [blockReason, setBlockReason] = useState('');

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

  return (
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
  );
}
