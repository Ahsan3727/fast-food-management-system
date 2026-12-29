import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { DiscountType } from '@fastfood/shared-types';
import {
  MAX_DELIVERY_RADIUS_KM,
  RESTAURANT_LAT,
  RESTAURANT_LNG,
} from '@fastfood/utils';
import api from '@/lib/api';
import { unwrapList } from '@/api/unwrap';
import { useAdminStore } from '@/store/admin.store';
import { PageHeader } from '@/components/ui/PageHeader';
import { ErrorState } from '@/components/ui/ErrorState';
import { PromoCodesSection } from '@/components/PromoCodesSection';
import {
  AppUpdatesSettingsSection,
  INITIAL_APP_UPDATES,
  extractAppUpdatesFromConfig,
  type AppUpdatesFormState,
} from '@/components/settings/AppUpdatesSettingsSection';

export function buildStoreSettingsPayload(input: {
  isAdmin: boolean;
  isOpen: boolean;
  closedReason: string;
  busyMode: boolean;
  busyExtraMinutes: string;
  restaurantName: string;
  restaurantPhone: string;
  restaurantAddress: string;
  openingTime: string;
  closingTime: string;
  basePrepMinutes: string;
  deliveryFeeRupees: string;
  freeOverRupees: string;
  minOrderRupees: string;
  maxRadiusKm: string;
  maxActiveCodOrders: string;
  otpVerificationRequired: boolean;
  loyaltyEnabled: boolean;
  loyaltyEarnPercent: string;
  loyaltyPointValueRupees: string;
  minVersion: string;
  appUpdates?: AppUpdatesFormState;
}) {
  const payload: Record<string, unknown> = {
    isOpen: input.isOpen,
    closedReason: input.closedReason.trim(),
    busyMode: input.busyMode,
    busyExtraMinutes: Math.max(0, parseInt(input.busyExtraMinutes, 10) || 0),
  };
  if (input.isAdmin) {
    const parsedRadius = Math.max(1, parseFloat(input.maxRadiusKm) || MAX_DELIVERY_RADIUS_KM);
    const upd = input.appUpdates;
    Object.assign(payload, {
      restaurantName: input.restaurantName.trim() || 'FastFood',
      restaurantPhone: input.restaurantPhone.trim(),
      restaurantAddress: input.restaurantAddress.trim(),
      openingTime: input.openingTime.trim(),
      closingTime: input.closingTime.trim(),
      basePrepMinutes: Math.max(5, parseInt(input.basePrepMinutes, 10) || 15),
      deliveryFeePaisa: Math.max(0, Math.round((parseFloat(input.deliveryFeeRupees) || 0) * 100)),
      freeDeliveryOverPaisa: Math.max(0, Math.round((parseFloat(input.freeOverRupees) || 0) * 100)),
      minOrderPaisa: Math.max(0, Math.round((parseFloat(input.minOrderRupees) || 0) * 100)),
      maxDeliveryRadiusKm: Math.min(MAX_DELIVERY_RADIUS_KM, parsedRadius),
      maxActiveCodOrders: Math.min(10, Math.max(1, parseInt(input.maxActiveCodOrders, 10) || 2)),
      otpVerificationRequired: input.otpVerificationRequired,
      loyaltyEnabled: input.loyaltyEnabled,
      loyaltyEarnRatePercent: Math.min(50, Math.max(0, Math.round(parseFloat(input.loyaltyEarnPercent) || 0))),
      loyaltyPointValuePaisa: Math.max(1, Math.round((parseFloat(input.loyaltyPointValueRupees) || 1) * 100)),
      minVersion: (upd?.minVersion ?? input.minVersion).trim() || '1.0.0',
      ...(upd
        ? {
            riderMinVersion: upd.riderMinVersion.trim() || '1.0.0',
            customerLatestVersion: upd.customerLatestVersion.trim() || '1.0.0',
            customerUpdateUrl: upd.customerUpdateUrl.trim(),
            riderLatestVersion: upd.riderLatestVersion.trim() || '1.0.0',
            riderUpdateUrl: upd.riderUpdateUrl.trim(),
            customerOtaVersion: upd.customerOtaVersion.trim(),
            customerOtaUrl: upd.customerOtaUrl.trim(),
            customerOtaChecksum: upd.customerOtaChecksum.trim(),
            riderOtaVersion: upd.riderOtaVersion.trim(),
            riderOtaUrl: upd.riderOtaUrl.trim(),
            riderOtaChecksum: upd.riderOtaChecksum.trim(),
          }
        : {}),
    });
  }
  return payload;
}

export function buildCreatePromoPayload(input: {
  promoCode: string;
  promoDesc: string;
  discountType: DiscountType;
  discountValue: string;
  promoMinOrder: string;
  promoMaxDiscount: string;
  promoUsageLimit: string;
}) {
  const valNum = parseFloat(input.discountValue);
  return {
    code: input.promoCode.trim().toUpperCase(),
    description: input.promoDesc.trim() || undefined,
    discountType: input.discountType,
    discountValue:
      input.discountType === DiscountType.PERCENT
        ? Math.min(100, Math.max(1, Math.round(valNum)))
        : Math.max(100, Math.round(valNum * 100)),
    minOrderPaisa: Math.max(0, Math.round((parseFloat(input.promoMinOrder) || 0) * 100)),
    maxDiscountPaisa:
      input.discountType === DiscountType.PERCENT && input.promoMaxDiscount.trim()
        ? Math.max(100, Math.round(parseFloat(input.promoMaxDiscount) * 100))
        : undefined,
    usageLimit: input.promoUsageLimit.trim() ? Math.max(1, parseInt(input.promoUsageLimit, 10)) : undefined,
    isActive: true,
  };
}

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
  const [openingTime, setOpeningTime] = useState('11:00');
  const [closingTime, setClosingTime] = useState('23:59');
  const [basePrepMinutes, setBasePrepMinutes] = useState('15');
  const [deliveryFeeRupees, setDeliveryFeeRupees] = useState('100');
  const [freeOverRupees, setFreeOverRupees] = useState('1000');
  const [minOrderRupees, setMinOrderRupees] = useState('0');
  const [maxRadiusKm, setMaxRadiusKm] = useState(String(MAX_DELIVERY_RADIUS_KM));
  const [maxActiveCodOrders, setMaxActiveCodOrders] = useState('2');
  const [otpRequired, setOtpRequired] = useState(false);
  const [loyaltyEnabled, setLoyaltyEnabled] = useState(true);
  const [loyaltyEarnPercent, setLoyaltyEarnPercent] = useState('5');
  const [loyaltyPointValueRupees, setLoyaltyPointValueRupees] = useState('1');
  const [appUpdates, setAppUpdates] = useState<AppUpdatesFormState>(INITIAL_APP_UPDATES);

  useEffect(() => {
    if (!config) return;
    setIsOpen(config.isOpen !== false);
    setClosedReason(config.closedReason || '');
    setBusyMode(Boolean(config.busyMode));
    setBusyExtraMinutes(String(config.busyExtraMinutes ?? 15));
    setRestaurantName(config.restaurantName || 'FastFood');
    setRestaurantPhone(config.restaurantPhone || '');
    setRestaurantAddress(config.restaurantAddress || '');
    setOpeningTime(config.openingTime || '11:00');
    setClosingTime(config.closingTime || '23:59');
    setBasePrepMinutes(String(config.basePrepMinutes ?? 15));
    setDeliveryFeeRupees(String(Math.round((config.deliveryFeePaisa ?? 10_000) / 100)));
    setFreeOverRupees(String(Math.round((config.freeDeliveryOverPaisa ?? 100_000) / 100)));
    setMinOrderRupees(String(Math.round((config.minOrderPaisa ?? 0) / 100)));
    setMaxRadiusKm(String(Math.min(MAX_DELIVERY_RADIUS_KM, Number(config.maxDeliveryRadiusKm ?? MAX_DELIVERY_RADIUS_KM))));
    setMaxActiveCodOrders(String(config.maxActiveCodOrders ?? 2));
    setOtpRequired(Boolean(config.otpVerificationRequired));
    setLoyaltyEnabled(config.loyaltyEnabled !== false);
    setLoyaltyEarnPercent(String(config.loyaltyEarnRatePercent ?? 5));
    setLoyaltyPointValueRupees(String((config.loyaltyPointValuePaisa ?? 100) / 100));
    setAppUpdates(extractAppUpdatesFromConfig(config));
  }, [config]);

  const saveSettingsMutation = useMutation({
    mutationFn: async (e: React.FormEvent) => {
      e.preventDefault();
      const payload = buildStoreSettingsPayload({
        isAdmin,
        isOpen,
        closedReason,
        busyMode,
        busyExtraMinutes,
        restaurantName,
        restaurantPhone,
        restaurantAddress,
        openingTime,
        closingTime,
        basePrepMinutes,
        deliveryFeeRupees,
        freeOverRupees,
        minOrderRupees,
        maxRadiusKm,
        maxActiveCodOrders,
        otpVerificationRequired: otpRequired,
        loyaltyEnabled,
        loyaltyEarnPercent,
        loyaltyPointValueRupees,
        minVersion: appUpdates.minVersion,
        appUpdates,
      });
      return api.patch('/app-config', payload);
    },
    onSuccess: () => {
      toast.success('Store settings saved');
      qc.invalidateQueries({ queryKey: ['app-config'] });
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Failed to update settings'),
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
                <label className="label">Store Latitude (Fixed: Chiniot)</label>
                <input className="input" value={String(RESTAURANT_LAT)} disabled aria-label="Store Latitude" />
              </div>
              <div className="input-group">
                <label className="label">Store Longitude (Fixed: Chiniot)</label>
                <input className="input" value={String(RESTAURANT_LNG)} disabled aria-label="Store Longitude" />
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
                <label className="label">Max Delivery Radius (km — fixed 15 km max)</label>
                <input type="number" min="1" max={MAX_DELIVERY_RADIUS_KM} step="0.5" className="input" value={maxRadiusKm} onChange={(e) => setMaxRadiusKm(e.target.value)} />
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
            </div>

            <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'center' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
                <input type="checkbox" checked={otpRequired} onChange={(e) => setOtpRequired(e.target.checked)} />
                <span>Ask returning customers to verify for account features</span>
                <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 400 }}>(Never blocks placing an order.)</span>
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
                <input type="checkbox" checked={loyaltyEnabled} onChange={(e) => setLoyaltyEnabled(e.target.checked)} />
                <span>Enable Loyalty Points</span>
              </label>
            </div>

            <div style={{ height: 1, background: 'var(--border)' }} />
            <AppUpdatesSettingsSection value={appUpdates} onChange={setAppUpdates} />
          </>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button type="submit" disabled={saveSettingsMutation.isPending} className="btn btn-primary" style={{ fontWeight: 700 }}>
            {saveSettingsMutation.isPending ? 'Saving…' : 'Save Store Settings'}
          </button>
        </div>
      </form>

      <PromoCodesSection promos={promos} isAdmin={isAdmin} />
    </div>
  );
}
