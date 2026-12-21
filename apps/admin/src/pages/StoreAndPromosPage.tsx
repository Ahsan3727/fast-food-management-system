import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { DiscountType } from '@fastfood/shared-types';
import { formatMoneyCompact } from '@fastfood/utils';
import api from '@/lib/api';
import { unwrapList } from '@/api/unwrap';
import { useAdminStore } from '@/store/admin.store';
import { PageHeader } from '@/components/ui/PageHeader';
import { Icon } from '@/components/Icon';
import { ErrorState } from '@/components/ui/ErrorState';

export default function StoreAndPromosPage() {
  const qc = useQueryClient();
  const { user } = useAdminStore();
  const isAdmin = user?.role === 'admin';

  const {
    data: config,
    isError,
    refetch,
  } = useQuery<any>({
    queryKey: ['app-config'],
    queryFn: () => api.get('/app-config').then((r) => r.data),
  });

  const { data: promosRaw } = useQuery({
    queryKey: ['promos'],
    queryFn: () => api.get('/promos').then((r) => unwrapList(r.data)),
  });
  const promos: any[] = unwrapList(promosRaw);

  // Store Settings state
  const [isOpen, setIsOpen] = useState(true);
  const [closedReason, setClosedReason] = useState('');
  const [busyMode, setBusyMode] = useState(false);
  const [busyExtraMinutes, setBusyExtraMinutes] = useState('15');
  const [restaurantName, setRestaurantName] = useState('');
  const [restaurantPhone, setRestaurantPhone] = useState('');
  const [restaurantAddress, setRestaurantAddress] = useState('');
  const [restaurantLat, setRestaurantLat] = useState('31.72');
  const [restaurantLng, setRestaurantLng] = useState('72.9789');
  const [openingTime, setOpeningTime] = useState('11:00');
  const [closingTime, setClosingTime] = useState('23:59');
  const [basePrepMinutes, setBasePrepMinutes] = useState('15');
  const [deliveryFeeRupees, setDeliveryFeeRupees] = useState('100');
  const [freeOverRupees, setFreeOverRupees] = useState('1000');
  const [minOrderRupees, setMinOrderRupees] = useState('0');
  const [maxRadiusKm, setMaxRadiusKm] = useState('15');
  const [maxActiveCodOrders, setMaxActiveCodOrders] = useState('3');
  const [otpRequired, setOtpRequired] = useState(false);
  const [loyaltyEnabled, setLoyaltyEnabled] = useState(true);
  const [loyaltyEarnPercent, setLoyaltyEarnPercent] = useState('5');
  const [loyaltyPointValueRupees, setLoyaltyPointValueRupees] = useState('1');
  const [minVersion, setMinVersion] = useState('1.0.0');

  useEffect(() => {
    if (!config) return;
    setIsOpen(config.isOpen !== false);
    setClosedReason(config.closedReason || '');
    setBusyMode(Boolean(config.busyMode));
    setBusyExtraMinutes(String(config.busyExtraMinutes ?? 15));
    setRestaurantName(config.restaurantName || 'FastFood');
    setRestaurantPhone(config.restaurantPhone || '');
    setRestaurantAddress(config.restaurantAddress || '');
    setRestaurantLat(String(config.restaurantLat ?? 31.72));
    setRestaurantLng(String(config.restaurantLng ?? 72.9789));
    setOpeningTime(config.openingTime || '11:00');
    setClosingTime(config.closingTime || '23:59');
    setBasePrepMinutes(String(config.basePrepMinutes ?? 15));
    setDeliveryFeeRupees(String(Math.round((config.deliveryFeePaisa ?? 10_000) / 100)));
    setFreeOverRupees(String(Math.round((config.freeDeliveryOverPaisa ?? 100_000) / 100)));
    setMinOrderRupees(String(Math.round((config.minOrderPaisa ?? 0) / 100)));
    setMaxRadiusKm(String(config.maxDeliveryRadiusKm ?? 15));
    setMaxActiveCodOrders(String(config.maxActiveCodOrders ?? 3));
    setOtpRequired(Boolean(config.otpVerificationRequired));
    setLoyaltyEnabled(config.loyaltyEnabled !== false);
    setLoyaltyEarnPercent(String(config.loyaltyEarnRatePercent ?? 5));
    setLoyaltyPointValueRupees(String((config.loyaltyPointValuePaisa ?? 100) / 100));
    setMinVersion(config.minVersion || '1.0.0');
  }, [config]);

  const saveSettingsMutation = useMutation({
    mutationFn: async (e: React.FormEvent) => {
      e.preventDefault();
      const payload: any = {
        isOpen,
        closedReason: closedReason.trim(),
        busyMode,
        busyExtraMinutes: Math.max(0, parseInt(busyExtraMinutes, 10) || 0),
      };
      if (isAdmin) {
        Object.assign(payload, {
          restaurantName: restaurantName.trim() || 'FastFood',
          restaurantPhone: restaurantPhone.trim(),
          restaurantAddress: restaurantAddress.trim(),
          restaurantLat: parseFloat(restaurantLat) || 31.72,
          restaurantLng: parseFloat(restaurantLng) || 72.9789,
          openingTime: openingTime.trim(),
          closingTime: closingTime.trim(),
          basePrepMinutes: Math.max(5, parseInt(basePrepMinutes, 10) || 15),
          deliveryFeePaisa: Math.max(0, Math.round((parseFloat(deliveryFeeRupees) || 0) * 100)),
          freeDeliveryOverPaisa: Math.max(0, Math.round((parseFloat(freeOverRupees) || 0) * 100)),
          minOrderPaisa: Math.max(0, Math.round((parseFloat(minOrderRupees) || 0) * 100)),
          maxDeliveryRadiusKm: Math.max(1, parseFloat(maxRadiusKm) || 15),
          maxActiveCodOrders: Math.max(1, parseInt(maxActiveCodOrders, 10) || 3),
          otpVerificationRequired: otpRequired,
          loyaltyEnabled,
          loyaltyEarnRatePercent: Math.min(50, Math.max(0, parseFloat(loyaltyEarnPercent) || 0)),
          loyaltyPointValuePaisa: Math.max(1, Math.round((parseFloat(loyaltyPointValueRupees) || 1) * 100)),
          minVersion: minVersion.trim() || '1.0.0',
        });
      }
      return api.patch('/app-config', payload);
    },
    onSuccess: () => {
      toast.success('Store settings saved');
      qc.invalidateQueries({ queryKey: ['app-config'] });
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Failed to update settings'),
  });

  // Promo create state
  const [promoCode, setPromoCode] = useState('');
  const [promoDesc, setPromoDesc] = useState('');
  const [discountType, setDiscountType] = useState<DiscountType>(DiscountType.PERCENT);
  const [discountValue, setDiscountValue] = useState('15');
  const [promoMinOrder, setPromoMinOrder] = useState('500');
  const [promoMaxDiscount, setPromoMaxDiscount] = useState('500');
  const [promoMaxUses, setPromoMaxUses] = useState('100');

  const createPromoMutation = useMutation({
    mutationFn: async (e: React.FormEvent) => {
      e.preventDefault();
      const valNum = parseFloat(discountValue);
      return api.post('/promos', {
        code: promoCode.trim().toUpperCase(),
        description: promoDesc.trim() || undefined,
        discountType,
        discountValue:
          discountType === DiscountType.PERCENT
            ? Math.min(100, Math.max(1, Math.round(valNum)))
            : Math.max(100, Math.round(valNum * 100)),
        minOrderPaisa: Math.max(0, Math.round((parseFloat(promoMinOrder) || 0) * 100)),
        maxDiscountPaisa:
          discountType === DiscountType.PERCENT && promoMaxDiscount.trim()
            ? Math.max(100, Math.round(parseFloat(promoMaxDiscount) * 100))
            : undefined,
        maxUses: promoMaxUses.trim() ? Math.max(1, parseInt(promoMaxUses, 10)) : undefined,
        isActive: true,
      });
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

  if (isError) {
    return (
      <div className="page">
        <PageHeader title="Store Settings & Promos" subtitle="Operations, fees, loyalty and promo codes" />
        <ErrorState title="Could not load settings" message="Please retry." onRetry={() => refetch()} />
      </div>
    );
  }

  return (
    <div className="page">
      <PageHeader
        title="Store Settings & Promos"
        subtitle="Configure store status, delivery pricing, loyalty points, and promo campaigns"
      />

      {/* Section 1: Live Operations & Store Settings */}
      <form onSubmit={(e) => saveSettingsMutation.mutate(e)} className="card" style={{ padding: 'var(--space-5)', display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <div>
            <h2 style={{ fontSize: 17, fontWeight: 800, margin: 0 }}>Live Store Controls</h2>
            <p style={{ fontSize: 12, color: 'var(--text-muted)', margin: '2px 0 0' }}>
              Changes sync live to customer checkout and tracking
            </p>
          </div>
          <span
            style={{
              padding: '4px 12px',
              borderRadius: 'var(--r-pill)',
              fontSize: 12,
              fontWeight: 700,
              background: config?.acceptingOrders !== false ? 'var(--success-bg)' : 'var(--danger-bg)',
              color: config?.acceptingOrders !== false ? 'var(--success)' : 'var(--danger)',
            }}
          >
            {config?.acceptingOrders !== false ? 'Currently Accepting Orders' : 'Not Accepting Orders'}
          </span>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 'var(--space-3)' }}>
          <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: 12, borderRadius: 'var(--r-md)', border: '1px solid var(--border)', background: 'var(--bg-sunken)', cursor: 'pointer' }}>
            <span style={{ fontWeight: 700, fontSize: 13 }}>Store Open</span>
            <input type="checkbox" checked={isOpen} onChange={(e) => setIsOpen(e.target.checked)} />
          </label>

          <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: 12, borderRadius: 'var(--r-md)', border: '1px solid var(--border)', background: 'var(--bg-sunken)', cursor: 'pointer' }}>
            <span style={{ fontWeight: 700, fontSize: 13 }}>Kitchen Busy Mode (+ETA)</span>
            <input type="checkbox" checked={busyMode} onChange={(e) => setBusyMode(e.target.checked)} />
          </label>

          <div className="input-group">
            <label className="label">Busy Buffer (min)</label>
            <input type="number" min="0" className="input" value={busyExtraMinutes} onChange={(e) => setBusyExtraMinutes(e.target.value)} />
          </div>

          <div className="input-group">
            <label className="label">Closed Notice</label>
            <input className="input" value={closedReason} onChange={(e) => setClosedReason(e.target.value)} placeholder="e.g. Closed for prayer break" />
          </div>
        </div>

        {isAdmin && (
          <>
            <div style={{ height: 1, background: 'var(--border)' }} />
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 'var(--space-3)' }}>
              <div className="input-group">
                <label className="label">Restaurant Name</label>
                <input className="input" value={restaurantName} onChange={(e) => setRestaurantName(e.target.value)} />
              </div>
              <div className="input-group">
                <label className="label">Support Phone</label>
                <input className="input" value={restaurantPhone} onChange={(e) => setRestaurantPhone(e.target.value)} placeholder="03001234567" />
              </div>
              <div className="input-group">
                <label className="label">Address</label>
                <input className="input" value={restaurantAddress} onChange={(e) => setRestaurantAddress(e.target.value)} />
              </div>
              <div className="input-group">
                <label className="label">Opening Time (PKT)</label>
                <input className="input" value={openingTime} onChange={(e) => setOpeningTime(e.target.value)} placeholder="11:00" />
              </div>
              <div className="input-group">
                <label className="label">Closing Time (PKT)</label>
                <input className="input" value={closingTime} onChange={(e) => setClosingTime(e.target.value)} placeholder="23:59" />
              </div>
              <div className="input-group">
                <label className="label">Store Latitude</label>
                <input className="input" value={restaurantLat} onChange={(e) => setRestaurantLat(e.target.value)} />
              </div>
              <div className="input-group">
                <label className="label">Store Longitude</label>
                <input className="input" value={restaurantLng} onChange={(e) => setRestaurantLng(e.target.value)} />
              </div>
              <div className="input-group">
                <label className="label">Base Prep Time (min)</label>
                <input type="number" min="5" className="input" value={basePrepMinutes} onChange={(e) => setBasePrepMinutes(e.target.value)} />
              </div>
              <div className="input-group">
                <label className="label">Delivery Fee (PKR)</label>
                <input type="number" min="0" className="input" value={deliveryFeeRupees} onChange={(e) => setDeliveryFeeRupees(e.target.value)} />
              </div>
              <div className="input-group">
                <label className="label">Free Delivery Over (PKR)</label>
                <input type="number" min="0" className="input" value={freeOverRupees} onChange={(e) => setFreeOverRupees(e.target.value)} />
              </div>
              <div className="input-group">
                <label className="label">Min Order (PKR)</label>
                <input type="number" min="0" className="input" value={minOrderRupees} onChange={(e) => setMinOrderRupees(e.target.value)} />
              </div>
              <div className="input-group">
                <label className="label">Max Delivery Radius (km)</label>
                <input type="number" min="1" step="0.5" className="input" value={maxRadiusKm} onChange={(e) => setMaxRadiusKm(e.target.value)} />
              </div>
              <div className="input-group">
                <label className="label">Max Active COD Orders / Phone</label>
                <input type="number" min="1" className="input" value={maxActiveCodOrders} onChange={(e) => setMaxActiveCodOrders(e.target.value)} />
              </div>
              <div className="input-group">
                <label className="label">Loyalty Earn (%)</label>
                <input type="number" min="0" max="50" className="input" value={loyaltyEarnPercent} onChange={(e) => setLoyaltyEarnPercent(e.target.value)} />
              </div>
              <div className="input-group">
                <label className="label">1 Point Value (PKR)</label>
                <input type="number" min="0.5" step="0.5" className="input" value={loyaltyPointValueRupees} onChange={(e) => setLoyaltyPointValueRupees(e.target.value)} />
              </div>
              <div className="input-group">
                <label className="label">Min Customer App Version</label>
                <input className="input" value={minVersion} onChange={(e) => setMinVersion(e.target.value)} />
              </div>
            </div>

            <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
                <input type="checkbox" checked={otpRequired} onChange={(e) => setOtpRequired(e.target.checked)} />
                <span>Require SMS/WhatsApp OTP on Customer Login</span>
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
                <input type="checkbox" checked={loyaltyEnabled} onChange={(e) => setLoyaltyEnabled(e.target.checked)} />
                <span>Enable Loyalty Points</span>
              </label>
            </div>
          </>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button type="submit" disabled={saveSettingsMutation.isPending} className="btn btn-primary" style={{ fontWeight: 700 }}>
            {saveSettingsMutation.isPending ? 'Saving…' : 'Save Store Settings'}
          </button>
        </div>
      </form>

      {/* Section 2: Promo Codes */}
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
            <input type="number" min="1" className="input" placeholder="Max Uses" value={promoMaxUses} onChange={(e) => setPromoMaxUses(e.target.value)} />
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
                    <td>{p.usedCount ?? 0}{p.maxUses ? ` / ${p.maxUses}` : ''}</td>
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
    </div>
  );
}
