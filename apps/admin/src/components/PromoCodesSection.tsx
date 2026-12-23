import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { DiscountType } from '@fastfood/shared-types';
import { formatMoneyCompact } from '@fastfood/utils';
import api from '@/lib/api';
import { Icon } from '@/components/Icon';
import { buildCreatePromoPayload } from '@/pages/StoreAndPromosPage';

interface PromoCodesSectionProps {
  promos: any[];
  isAdmin: boolean;
}

export function PromoCodesSection({ promos, isAdmin }: PromoCodesSectionProps) {
  const qc = useQueryClient();
  const [promoCode, setPromoCode] = useState('');
  const [promoDesc, setPromoDesc] = useState('');
  const [discountType, setDiscountType] = useState<DiscountType>(DiscountType.PERCENT);
  const [discountValue, setDiscountValue] = useState('15');
  const [promoMinOrder, setPromoMinOrder] = useState('500');
  const [promoMaxDiscount, setPromoMaxDiscount] = useState('500');
  const [promoUsageLimit, setPromoUsageLimit] = useState('100');

  const createPromoMutation = useMutation({
    mutationFn: async (e: React.FormEvent) => {
      e.preventDefault();
      return api.post(
        '/promos',
        buildCreatePromoPayload({
          promoCode,
          promoDesc,
          discountType,
          discountValue,
          promoMinOrder,
          promoMaxDiscount,
          promoUsageLimit,
        }),
      );
    },
    onSuccess: () => {
      toast.success('Promo code created');
      qc.invalidateQueries({ queryKey: ['promos'] });
      setPromoCode('');
      setPromoDesc('');
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Could not create promo code'),
  });

  const togglePromoMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      api.patch(`/promos/${id}`, { isActive }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['promos'] });
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Failed to update promo'),
  });

  const deletePromoMutation = useMutation({
    mutationFn: (id: string) => api.delete(`/promos/${id}`),
    onSuccess: () => {
      toast.success('Promo deleted');
      qc.invalidateQueries({ queryKey: ['promos'] });
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Failed to delete promo'),
  });

  return (
    <div className="card" style={{ padding: 'var(--space-5)', display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <Icon name="tag" size={20} style={{ color: 'var(--action-bg)' }} />
        <div>
          <h2 style={{ fontSize: 17, fontWeight: 800, margin: 0 }}>Promo Codes ({promos.length})</h2>
          <p style={{ fontSize: 12, color: 'var(--text-muted)', margin: '2px 0 0' }}>
            Percentage or flat PKR discounts validated on checkout
          </p>
        </div>
      </div>

      {isAdmin && (
        <form onSubmit={(e) => createPromoMutation.mutate(e)} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 'var(--space-3)', padding: 14, borderRadius: 'var(--r-md)', background: 'var(--bg-sunken)', border: '1px solid var(--border)' }}>
          <input className="input" placeholder="Code (e.g. EID20)" value={promoCode} onChange={(e) => setPromoCode(e.target.value.toUpperCase())} required />
          <input className="input" placeholder="Description" value={promoDesc} onChange={(e) => setPromoDesc(e.target.value)} />
          <select className="input" value={discountType} onChange={(e) => setDiscountType(e.target.value as DiscountType)}>
            <option value={DiscountType.PERCENT}>Percent (%)</option>
            <option value={DiscountType.FIXED}>Flat (PKR)</option>
          </select>
          <input type="number" min="1" className="input" placeholder={discountType === DiscountType.PERCENT ? '% Off' : 'PKR Off'} value={discountValue} onChange={(e) => setDiscountValue(e.target.value)} required />
          <input type="number" min="0" className="input" placeholder="Min Order (PKR)" value={promoMinOrder} onChange={(e) => setPromoMinOrder(e.target.value)} />
          {discountType === DiscountType.PERCENT && (
            <input type="number" min="0" className="input" placeholder="Max Cap (PKR)" value={promoMaxDiscount} onChange={(e) => setPromoMaxDiscount(e.target.value)} />
          )}
          <input type="number" min="1" className="input" placeholder="Usage Limit" value={promoUsageLimit} onChange={(e) => setPromoUsageLimit(e.target.value)} />
          <button type="submit" disabled={createPromoMutation.isPending || !promoCode.trim()} className="btn btn-primary" style={{ fontWeight: 700 }}>
            {createPromoMutation.isPending ? 'Adding…' : 'Create Promo'}
          </button>
        </form>
      )}

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Code</th>
              <th>Discount</th>
              <th>Min Order</th>
              <th>Usage</th>
              <th>Status</th>
              {isAdmin && <th style={{ textAlign: 'right' }}>Actions</th>}
            </tr>
          </thead>
          <tbody>
            {promos.length === 0 ? (
              <tr>
                <td colSpan={isAdmin ? 6 : 5} style={{ textAlign: 'center', padding: 24, color: 'var(--text-muted)' }}>
                  No promo codes yet
                </td>
              </tr>
            ) : (
              promos.map((p) => (
                <tr key={p._id}>
                  <td>
                    <div style={{ fontWeight: 800, fontFamily: 'monospace' }}>{p.code}</div>
                    {p.description && <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{p.description}</div>}
                  </td>
                  <td style={{ fontWeight: 700 }}>
                    {p.discountType === DiscountType.PERCENT
                      ? `${p.discountValue}%${p.maxDiscountPaisa ? ` (cap ${formatMoneyCompact(p.maxDiscountPaisa)})` : ''}`
                      : formatMoneyCompact(p.discountValue)}
                  </td>
                  <td>{p.minOrderPaisa ? formatMoneyCompact(p.minOrderPaisa) : 'None'}</td>
                  <td>{p.usedCount ?? 0}{p.usageLimit ? ` / ${p.usageLimit}` : ''}</td>
                  <td>
                    <span
                      style={{
                        padding: '2px 8px',
                        borderRadius: 'var(--r-pill)',
                        fontSize: 11,
                        fontWeight: 700,
                        background: p.isActive ? 'var(--success-bg)' : 'var(--danger-bg)',
                        color: p.isActive ? 'var(--success)' : 'var(--danger)',
                      }}
                    >
                      {p.isActive ? 'Active' : 'Disabled'}
                    </span>
                  </td>
                  {isAdmin && (
                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: 6 }}>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => togglePromoMutation.mutate({ id: p._id, isActive: !p.isActive })}
                        >
                          {p.isActive ? 'Disable' : 'Enable'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{ color: 'var(--danger)' }}
                          onClick={() => deletePromoMutation.mutate(p._id)}
                        >
                          <Icon name="trash" size={14} />
                        </button>
                      </div>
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
