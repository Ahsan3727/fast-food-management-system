import { useState, useEffect, useRef, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import L from 'leaflet';
import { MapContainer, TileLayer, Marker, useMap, useMapEvents } from 'react-leaflet';
import api from '@/lib/api';
import { QK } from '@/api/queryKeys';
import { isNative } from '@/lib/platform';
import { useAppConfig } from '@/hooks/useAppConfig';
import { useCartStore, lineKey } from '@/store/cart.store';
import { useAuthStore, type SavedAddress } from '@/store/auth.store';
import {
  formatMoneyCompact,
  calculateHaversineDistanceKm,
  estimateDeliveryEtaMinutes,
  normalizePakistaniPhone,
  MAX_DELIVERY_RADIUS_KM,
  RESTAURANT_LAT,
  RESTAURANT_LNG,
} from '@fastfood/utils';
import { Icon } from '@/components/Icon';
import { ConnectionBanner } from '@/components/ConnectionBanner';
import { GuestSignInModal } from '@/components/GuestSignInModal';
import { v4 as uuidv4 } from 'uuid';

const pinIcon = L.divIcon({
  html: '<div class="ff-map-marker ff-map-marker--home" aria-hidden="true"><span>📍</span></div>',
  iconSize: [34, 34],
  iconAnchor: [17, 34],
  className: '',
});

/** Pans the Leaflet map when markerPos changes (MapContainer ignores prop updates after mount). */
function MapRecenter({ pos }: { pos: [number, number] }) {
  const map = useMap();
  useEffect(() => {
    map.setView(pos);
  }, [map, pos[0], pos[1]]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

function MapClickHandler({ onSelect }: { onSelect: (lat: number, lng: number) => void }) {
  useMapEvents({
    click(e) {
      onSelect(e.latlng.lat, e.latlng.lng);
    },
  });
  return null;
}

interface CheckoutForm {
  customerName: string;
  customerPhone: string;
  addressLine: string;
  landmark?: string;
  notes?: string;
  lat: number;
  lng: number;
}

interface PromoApplied {
  code: string;
  discountPaisa: number;
  description?: string;
}

export default function CheckoutScreen() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { items, clear, displayTotalPaisa } = useCartStore();
  const { accessToken, customerName, customerPhone, defaultAddress, setCustomerProfile, setUser } =
    useAuthStore();

  const { data: appConfig } = useAppConfig();

  const { data: profile } = useQuery({
    queryKey: QK.profile,
    queryFn: () => api.get('/users/me').then((r) => r.data.user),
    enabled: Boolean(accessToken),
    staleTime: 60_000,
  });

  const restLat = appConfig?.restaurantLat ?? RESTAURANT_LAT;
  const restLng = appConfig?.restaurantLng ?? RESTAURANT_LNG;
  const maxRadiusKm = appConfig?.maxDeliveryRadiusKm ?? MAX_DELIVERY_RADIUS_KM;

  const [loading, setLoading] = useState(false);
  const [markerPos, setMarkerPos] = useState<[number, number]>([restLat, restLng]);
  const [locConfirmed, setLocConfirmed] = useState(false);
  const [detectingGps, setDetectingGps] = useState(false);
  const [showGuestModal, setShowGuestModal] = useState(false);
  const [pendingValues, setPendingValues] = useState<CheckoutForm | null>(null);

  const [saveAddress, setSaveAddress] = useState(true);
  const [saveLabel, setSaveLabel] = useState<'Home' | 'Work' | 'Other'>('Home');

  const [promoInput, setPromoInput] = useState('');
  const [promoLoading, setPromoLoading] = useState(false);
  const [appliedPromo, setAppliedPromo] = useState<PromoApplied | null>(null);
  const [redeemPoints, setRedeemPoints] = useState(false);

  const idempotencyRef = useRef<{ key: string; sig: string }>({ key: uuidv4(), sig: '' });

  const subtotalPaisa = displayTotalPaisa();
  const freeThreshold = appConfig?.freeDeliveryOverPaisa ?? 100_000;
  const standardFee = appConfig?.deliveryFeePaisa ?? 10_000;
  const deliveryPaisa = subtotalPaisa >= freeThreshold ? 0 : standardFee;
  const promoDiscountPaisa = appliedPromo ? Math.min(subtotalPaisa, appliedPromo.discountPaisa) : 0;

  const availablePoints = profile?.loyaltyPointsBalance ?? 0;
  const loyaltyEnabled = appConfig?.loyaltyEnabled !== false;
  const pointValuePaisa = appConfig?.loyaltyPointValuePaisa ?? 100;
  const afterPromoSubtotal = Math.max(0, subtotalPaisa - promoDiscountPaisa);
  const loyaltyDiscountPaisa =
    redeemPoints && loyaltyEnabled && availablePoints > 0
      ? Math.min(afterPromoSubtotal, availablePoints * pointValuePaisa)
      : 0;
  const totalWithDelivery =
    Math.max(0, subtotalPaisa - promoDiscountPaisa - loyaltyDiscountPaisa) + deliveryPaisa;

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors },
  } = useForm<CheckoutForm>({
    defaultValues: {
      customerName: customerName || '',
      customerPhone: customerPhone || '',
      addressLine: defaultAddress || '',
      landmark: '',
      notes: '',
      lat: restLat,
      lng: restLng,
    },
  });

  const savedAddresses = useMemo<SavedAddress[]>(() => {
    const list: SavedAddress[] = Array.isArray(profile?.savedAddresses)
      ? profile.savedAddresses.filter((a: any) => a?.addressLine && Number.isFinite(a?.lat) && Number.isFinite(a?.lng))
      : [];
    if (
      list.length === 0 &&
      profile?.savedAddress?.addressLine &&
      Number.isFinite(profile?.savedAddress?.lat) &&
      Number.isFinite(profile?.savedAddress?.lng)
    ) {
      return [
        {
          id: 'default',
          label: 'Saved',
          addressLine: profile.savedAddress.addressLine,
          landmark: profile.savedAddress.landmark,
          lat: profile.savedAddress.lat,
          lng: profile.savedAddress.lng,
          isDefault: true,
        },
      ];
    }
    return list;
  }, [profile]);

  const appliedSavedDefaultRef = useRef(false);
  useEffect(() => {
    if (appliedSavedDefaultRef.current || locConfirmed || savedAddresses.length === 0) return;
    const def = savedAddresses.find((a) => a.isDefault) ?? savedAddresses[0];
    if (def) {
      appliedSavedDefaultRef.current = true;
      setValue('addressLine', def.addressLine);
      if (def.landmark) setValue('landmark', def.landmark);
      setValue('lat', def.lat);
      setValue('lng', def.lng);
      setMarkerPos([def.lat, def.lng]);
      setLocConfirmed(true);
    }
  }, [savedAddresses, locConfirmed, setValue]);

  const addressValue = watch('addressLine');
  const currentLat = watch('lat');
  const currentLng = watch('lng');

  const distKm = useMemo(
    () => calculateHaversineDistanceKm(restLat, restLng, Number(currentLat) || restLat, Number(currentLng) || restLng),
    [restLat, restLng, currentLat, currentLng],
  );

  const etaEstimate = useMemo(
    () =>
      estimateDeliveryEtaMinutes({
        distanceKm: locConfirmed ? distKm : 2,
        basePrepMinutes: appConfig?.basePrepMinutes ?? 15,
        busyMode: appConfig?.busyMode ?? false,
        busyExtraMinutes: appConfig?.busyExtraMinutes ?? 15,
      }),
    [locConfirmed, distKm, appConfig],
  );

  useEffect(() => {
    if (items.length === 0) {
      navigate('/cart', { replace: true });
    }
  }, [items.length, navigate]);

  const setCoordinates = (lat: number, lng: number) => {
    setMarkerPos([lat, lng]);
    setValue('lat', lat);
    setValue('lng', lng);
    setLocConfirmed(true);
  };

  const handleUseMyLocation = async () => {
    setDetectingGps(true);
    try {
      let lat: number;
      let lng: number;
      if (isNative()) {
        const { Geolocation } = await import('@capacitor/geolocation');
        const perm = await Geolocation.requestPermissions();
        if (perm.location !== 'granted' && perm.coarseLocation !== 'granted') {
          toast.error('Location permission denied');
          return;
        }
        const pos = await Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 10_000 });
        lat = pos.coords.latitude;
        lng = pos.coords.longitude;
      } else {
        if (!navigator.geolocation) {
          toast.error('Geolocation is not supported by your browser');
          return;
        }
        const pos = await new Promise<GeolocationPosition>((resolve, reject) =>
          navigator.geolocation.getCurrentPosition(resolve, reject, {
            enableHighAccuracy: true,
            timeout: 10_000,
          }),
        );
        lat = pos.coords.latitude;
        lng = pos.coords.longitude;
      }
      setCoordinates(lat, lng);
      if (!addressValue?.trim()) {
        setValue('addressLine', 'Current GPS Location');
      }
      toast.success('GPS location pinned');
    } catch {
      toast.error('Could not detect GPS location. Tap on the map to place your pin.');
    } finally {
      setDetectingGps(false);
    }
  };

  const handleFillSaved = (addr: SavedAddress) => {
    setValue('addressLine', addr.addressLine);
    setValue('landmark', addr.landmark || '');
    setCoordinates(addr.lat, addr.lng);
  };

  const handleApplyPromo = async () => {
    const code = promoInput.trim().toUpperCase();
    if (!code) return;
    setPromoLoading(true);
    try {
      const { data } = await api.post('/promos/validate', {
        code,
        subtotalPaisa,
      });
      setAppliedPromo({
        code: data.code,
        discountPaisa: data.discountPaisa,
        description: data.description,
      });
      toast.success(`Promo ${data.code} applied!`);
    } catch (err: any) {
      setAppliedPromo(null);
      toast.error(err?.response?.data?.message ?? 'Invalid or expired promo code');
    } finally {
      setPromoLoading(false);
    }
  };

  const storeClosed = appConfig?.acceptingOrders === false;
  const minOrderPaisa = appConfig?.minOrderPaisa ?? 0;
  const belowMinOrder = minOrderPaisa > 0 && subtotalPaisa < minOrderPaisa;

  const onSubmit = async (values: CheckoutForm) => {
    if (items.length === 0) {
      toast.error('Cart is empty');
      return;
    }
    if (storeClosed) {
      toast.error(appConfig?.closedReason || 'Store is not accepting orders right now');
      return;
    }
    if (belowMinOrder) {
      toast.error(`Minimum order is ${formatMoneyCompact(minOrderPaisa)}`);
      return;
    }
    if (!locConfirmed) {
      toast.error('Please tap the map, drag the pin, or tap "Use my location"');
      return;
    }

    const lat = Number(values.lat);
    const lng = Number(values.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      toast.error('Please select a valid delivery location on the map');
      return;
    }

    const dist = calculateHaversineDistanceKm(restLat, restLng, lat, lng);
    if (dist > maxRadiusKm) {
      toast.error(
        `Selected location is outside our delivery area (${Math.round(dist)} km away, max is ${maxRadiusKm} km)`,
      );
      return;
    }

    const token = useAuthStore.getState().accessToken;
    const currentUser = useAuthStore.getState().user;
    const samePhone =
      Boolean(currentUser?.phone) &&
      normalizePakistaniPhone(currentUser?.phone || '') ===
        normalizePakistaniPhone(values.customerPhone.trim());

    if (!token || !samePhone) {
      setPendingValues(values);
      setShowGuestModal(true);
      return;
    }

    await placeOrder(values);
  };

  const placeOrder = async (values: CheckoutForm) => {
    setLoading(true);
    try {
      const cleanName = values.customerName.trim();
      const cleanPhone = values.customerPhone.trim();
      const cleanAddr = values.addressLine.trim();

      setCustomerProfile({
        name: cleanName,
        phone: cleanPhone,
        defaultAddress: cleanAddr,
      });

      const lat = Number(values.lat);
      const lng = Number(values.lng);
      const payload = {
        items: items.map((i) => ({
          menuItemId: i.menuItemId,
          quantity: i.quantity,
          sizeLabel: i.sizeLabel,
          addOns: i.addOns,
        })),
        deliveryAddress: {
          lat,
          lng,
          addressLine: cleanAddr,
          landmark: values.landmark?.trim() || undefined,
        },
        payment: { method: 'cod' as const },
        notes: values.notes?.trim() || undefined,
        promoCode: appliedPromo?.code || undefined,
        redeemPoints: redeemPoints && loyaltyEnabled && availablePoints > 0 ? true : undefined,
      };

      const sig = JSON.stringify(payload);
      if (idempotencyRef.current.sig !== sig) {
        idempotencyRef.current = { key: uuidv4(), sig };
      }

      const { data: order } = await api.post('/orders', payload, {
        headers: { 'idempotency-key': idempotencyRef.current.key },
      });

      if (saveAddress) {
        try {
          const res = await api.post('/users/me/address', {
            label: saveLabel,
            addressLine: cleanAddr,
            landmark: values.landmark?.trim() || undefined,
            lat,
            lng,
            isDefault: savedAddresses.length === 0,
          });
          if (res.data?.user) setUser(res.data.user);
        } catch {
          // Saving address is best-effort
        }
      }

      idempotencyRef.current = { key: uuidv4(), sig: '' };
      clear();
      void qc.invalidateQueries({ queryKey: QK.myOrders });
      void qc.invalidateQueries({ queryKey: QK.profile });
      toast.success(`Order #${order.orderNumber} placed!`);
      navigate(`/orders/${order._id}/track`, { replace: true });
    } catch (err: any) {
      toast.error(err?.response?.data?.message ?? 'Failed to place order');
    } finally {
      setLoading(false);
    }
  };

  if (items.length === 0) return null;

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        minHeight: '100vh',
        background: 'var(--bg)',
        color: 'var(--text)',
      }}
    >
      <ConnectionBanner />

      {/* Header */}
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          padding: '16px 20px',
          borderBottom: '1px solid var(--border)',
          background: 'var(--bg-surface)',
        }}
      >
        <button
          onClick={() => navigate(-1)}
          style={{
            width: 40,
            height: 40,
            borderRadius: '50%',
            background: 'none',
            border: 'none',
            display: 'grid',
            placeItems: 'center',
            color: 'var(--text)',
            cursor: 'pointer',
          }}
          aria-label="Back"
        >
          <Icon name="left" size={20} />
        </button>
        <div style={{ flex: 1 }}>
          <h1 style={{ fontSize: 18, fontWeight: 800, margin: 0 }}>Checkout</h1>
          <div style={{ fontSize: 12, color: 'var(--text-subtle)' }}>
            Est. delivery {etaEstimate.totalMinutes} min · {appConfig?.restaurantName || 'FastFood'}
          </div>
        </div>
      </header>

      <form onSubmit={handleSubmit(onSubmit)} style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
        <div className="app-container" style={{ flex: 1, overflowY: 'auto' }}>
          {storeClosed && (
            <div
              style={{
                padding: '12px 14px',
                borderRadius: 12,
                background: 'var(--bad-bg)',
                border: '1px solid var(--bad)',
                color: 'var(--bad)',
                fontSize: 13,
                fontWeight: 600,
                marginBottom: 16,
              }}
            >
              {appConfig?.closedReason || 'Store is currently closed and not accepting orders.'}
            </div>
          )}

          {appConfig?.busyMode && !storeClosed && (
            <div
              style={{
                padding: '10px 14px',
                borderRadius: 12,
                background: 'var(--warn-bg)',
                color: 'var(--warn)',
                fontSize: 12,
                fontWeight: 600,
                marginBottom: 16,
              }}
            >
              High kitchen demand — delivery estimates include +{appConfig.busyExtraMinutes ?? 15} min buffer.
            </div>
          )}

          {belowMinOrder && (
            <div
              style={{
                padding: '10px 14px',
                borderRadius: 12,
                background: 'var(--warn-bg)',
                color: 'var(--warn)',
                fontSize: 13,
                fontWeight: 600,
                marginBottom: 16,
              }}
            >
              Minimum order amount is {formatMoneyCompact(minOrderPaisa)}. Add{' '}
              {formatMoneyCompact(minOrderPaisa - subtotalPaisa)} more to proceed.
            </div>
          )}

          {/* Contact Information */}
          <div style={{ marginBottom: 20 }}>
            <h2 style={{ fontSize: 16, fontWeight: 700, margin: '0 0 10px', color: 'var(--text)' }}>
              Contact Information
            </h2>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 12 }}>
              <div>
                <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 6 }}>
                  Full Name *
                </label>
                <input
                  type="text"
                  placeholder="e.g. Ali Khan"
                  style={{
                    width: '100%',
                    height: 48,
                    padding: '0 14px',
                    borderRadius: 10,
                    border: `1px solid ${errors.customerName ? 'var(--bad)' : 'var(--border)'}`,
                    background: 'var(--bg-surface)',
                    color: 'var(--text)',
                    fontSize: 16,
                  }}
                  {...register('customerName', {
                    required: 'Name is required',
                    minLength: { value: 2, message: 'Name must be at least 2 characters' },
                  })}
                />
                {errors.customerName && (
                  <p style={{ fontSize: 12, color: 'var(--bad)', margin: '4px 0 0' }}>
                    {errors.customerName.message}
                  </p>
                )}
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 6 }}>
                  Phone Number *
                </label>
                <input
                  type="tel"
                  placeholder="e.g. 03001234567"
                  style={{
                    width: '100%',
                    height: 48,
                    padding: '0 14px',
                    borderRadius: 10,
                    border: `1px solid ${errors.customerPhone ? 'var(--bad)' : 'var(--border)'}`,
                    background: 'var(--bg-surface)',
                    color: 'var(--text)',
                    fontSize: 16,
                  }}
                  {...register('customerPhone', {
                    required: 'Phone number is required',
                    pattern: {
                      value: /^(\+92|0)?3\d{9}$/,
                      message: 'Enter a valid 11-digit mobile number (e.g. 03001234567)',
                    },
                  })}
                />
                {errors.customerPhone && (
                  <p style={{ fontSize: 12, color: 'var(--bad)', margin: '4px 0 0' }}>
                    {errors.customerPhone.message}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Deliver To Section */}
          <div style={{ marginBottom: 20 }}>
            <h2 style={{ fontSize: 16, fontWeight: 700, margin: '0 0 10px', color: 'var(--text)' }}>
              Deliver to
            </h2>

            {savedAddresses.length > 0 && (
              <div style={{ display: 'flex', gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
                {savedAddresses.map((addr, idx) => (
                  <button
                    key={addr.id || addr._id || `${addr.addressLine}-${idx}`}
                    type="button"
                    onClick={() => handleFillSaved(addr)}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: '6px 12px',
                      borderRadius: 999,
                      border: '1px solid var(--border)',
                      background: 'var(--bg-surface)',
                      color: 'var(--text)',
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    <Icon name={addr.label === 'Work' ? 'store' : 'home'} size={14} />
                    {addr.label || 'Saved'}: {addr.addressLine.slice(0, 24)}
                    {addr.addressLine.length > 24 ? '…' : ''}
                  </button>
                ))}
              </div>
            )}

            {/* Delivery location map — tap or drag pin */}
            <div
              style={{
                borderRadius: 14,
                overflow: 'hidden',
                marginBottom: 10,
                border: '1px solid var(--border)',
              }}
            >
              <MapContainer
                center={markerPos}
                zoom={14}
                style={{ height: 200, width: '100%' }}
                scrollWheelZoom={false}
                zoomControl={false}
              >
                <TileLayer
                  url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                  attribution="&copy; OpenStreetMap"
                />
                <MapRecenter pos={markerPos} />
                <MapClickHandler onSelect={setCoordinates} />
                <Marker
                  position={markerPos}
                  icon={pinIcon}
                  draggable
                  eventHandlers={{
                    dragend: (e: any) => {
                      const latlng = e.target.getLatLng();
                      setCoordinates(latlng.lat, latlng.lng);
                    },
                  }}
                />
              </MapContainer>
            </div>

            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => void handleUseMyLocation()}
                disabled={detectingGps}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '8px 14px',
                  borderRadius: 10,
                  border: '1px solid var(--border)',
                  background: 'var(--bg-surface)',
                  color: 'var(--text)',
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: detectingGps ? 'wait' : 'pointer',
                }}
              >
                <Icon name="locate" size={16} />
                {detectingGps ? 'Locating…' : 'Use my location'}
              </button>
              {locConfirmed ? (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12, color: 'var(--ok)', fontWeight: 600 }}>
                  <Icon name="check" size={14} /> Pin set ({distKm.toFixed(1)} km away)
                </span>
              ) : (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12, color: 'var(--bad)', fontWeight: 600 }}>
                  Tap map, drag pin, or use GPS to confirm
                </span>
              )}
            </div>

            {/* Address Input */}
            <div style={{ marginTop: 14 }}>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 6 }}>
                Street Address *
              </label>
              <textarea
                rows={2}
                placeholder="House / Flat #, Street, Area name..."
                style={{
                  width: '100%',
                  padding: 12,
                  borderRadius: 10,
                  border: `1px solid ${errors.addressLine ? 'var(--bad)' : 'var(--border)'}`,
                  background: 'var(--bg-surface)',
                  color: 'var(--text)',
                  fontSize: 16,
                  resize: 'none',
                }}
                {...register('addressLine', {
                  required: 'Delivery address is required',
                  minLength: {
                    value: 10,
                    message: 'Please enter a full address (at least 10 characters)',
                  },
                })}
              />
              {errors.addressLine && (
                <p style={{ fontSize: 12, color: 'var(--bad)', margin: '4px 0 0' }}>
                  {errors.addressLine.message}
                </p>
              )}
            </div>

            {/* Landmark + Kitchen Notes */}
            <div style={{ display: 'grid', gap: 10, marginTop: 10 }}>
              <div>
                <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 6 }}>
                  Landmark <span style={{ fontSize: 12, fontWeight: 400, color: 'var(--text-subtle)' }}>(optional)</span>
                </label>
                <input
                  type="text"
                  placeholder="Near mosque, park, or market..."
                  style={{
                    width: '100%',
                    height: 44,
                    padding: '0 14px',
                    borderRadius: 10,
                    border: '1px solid var(--border)',
                    background: 'var(--bg-surface)',
                    color: 'var(--text)',
                    fontSize: 15,
                  }}
                  {...register('landmark')}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 6 }}>
                  Order Instructions <span style={{ fontSize: 12, fontWeight: 400, color: 'var(--text-subtle)' }}>(optional)</span>
                </label>
                <input
                  type="text"
                  maxLength={300}
                  placeholder="Extra spicy, less oil, call on arrival..."
                  style={{
                    width: '100%',
                    height: 44,
                    padding: '0 14px',
                    borderRadius: 10,
                    border: '1px solid var(--border)',
                    background: 'var(--bg-surface)',
                    color: 'var(--text)',
                    fontSize: 15,
                  }}
                  {...register('notes')}
                />
              </div>
            </div>

            {/* Save Address Toggle */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 10, gap: 8, flexWrap: 'wrap' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={saveAddress}
                  onChange={(e) => setSaveAddress(e.target.checked)}
                />
                <span>Save this address</span>
              </label>
              {saveAddress && (
                <div style={{ display: 'flex', gap: 6 }}>
                  {(['Home', 'Work', 'Other'] as const).map((lbl) => (
                    <button
                      key={lbl}
                      type="button"
                      onClick={() => setSaveLabel(lbl)}
                      style={{
                        padding: '4px 10px',
                        borderRadius: 999,
                        border: `1px solid ${saveLabel === lbl ? 'var(--action-bg)' : 'var(--border)'}`,
                        background: saveLabel === lbl ? 'var(--chip-bg)' : 'var(--bg-surface)',
                        color: saveLabel === lbl ? 'var(--chip-fg)' : 'var(--text-muted)',
                        fontSize: 12,
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Promo & Loyalty Section */}
          <div style={{ marginBottom: 20 }}>
            <h2 style={{ fontSize: 16, fontWeight: 700, margin: '0 0 10px', color: 'var(--text)' }}>
              Offers & Rewards
            </h2>

            <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
              <input
                type="text"
                value={promoInput}
                onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                placeholder="Enter promo code"
                disabled={Boolean(appliedPromo)}
                style={{
                  flex: 1,
                  height: 44,
                  padding: '0 14px',
                  borderRadius: 10,
                  border: '1px solid var(--border)',
                  background: 'var(--bg-surface)',
                  color: 'var(--text)',
                  fontSize: 14,
                  fontWeight: 600,
                }}
              />
              {appliedPromo ? (
                <button
                  type="button"
                  onClick={() => {
                    setAppliedPromo(null);
                    setPromoInput('');
                  }}
                  style={{
                    padding: '0 14px',
                    borderRadius: 10,
                    border: '1px solid var(--bad)',
                    background: 'var(--bad-bg)',
                    color: 'var(--bad)',
                    fontSize: 13,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  Remove
                </button>
              ) : (
                <button
                  type="button"
                  disabled={promoLoading || !promoInput.trim()}
                  onClick={() => void handleApplyPromo()}
                  style={{
                    padding: '0 16px',
                    borderRadius: 10,
                    border: 'none',
                    background: 'var(--action-bg)',
                    color: 'var(--action-fg)',
                    fontSize: 13,
                    fontWeight: 700,
                    cursor: promoLoading ? 'wait' : 'pointer',
                    opacity: !promoInput.trim() ? 0.6 : 1,
                  }}
                >
                  {promoLoading ? 'Checking…' : 'Apply'}
                </button>
              )}
            </div>

            {appliedPromo && (
              <div style={{ fontSize: 12, color: 'var(--ok)', fontWeight: 600, marginBottom: 8 }}>
                {appliedPromo.code} applied — saving {formatMoneyCompact(promoDiscountPaisa)}
                {appliedPromo.description ? ` (${appliedPromo.description})` : ''}
              </div>
            )}

            {loyaltyEnabled && availablePoints > 0 && (
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '10px 14px',
                  borderRadius: 12,
                  border: '1px solid var(--border)',
                  background: 'var(--bg-surface)',
                  cursor: 'pointer',
                  fontSize: 13,
                }}
              >
                <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Icon name="gift" size={16} />
                  <span>
                    Redeem <strong>{availablePoints}</strong> points (worth{' '}
                    {formatMoneyCompact(availablePoints * pointValuePaisa)})
                  </span>
                </span>
                <input
                  type="checkbox"
                  checked={redeemPoints}
                  onChange={(e) => setRedeemPoints(e.target.checked)}
                />
              </label>
            )}
          </div>

          {/* Payment Method */}
          <div style={{ marginBottom: 20 }}>
            <h2 style={{ fontSize: 16, fontWeight: 700, margin: '0 0 10px', color: 'var(--text)' }}>
              Payment Method
            </h2>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '14px 16px',
                borderRadius: 12,
                border: '2px solid var(--action-bg)',
                background: 'var(--bg-sunken)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 10,
                    background: 'var(--action-bg)',
                    color: 'var(--action-fg)',
                    display: 'grid',
                    placeItems: 'center',
                  }}
                >
                  <Icon name="cash" size={20} />
                </div>
                <div>
                  <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--text)' }}>
                    Cash on Delivery (COD)
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-subtle)' }}>
                    Pay {formatMoneyCompact(totalWithDelivery)} in cash upon delivery
                  </div>
                </div>
              </div>
              <div
                style={{
                  width: 20,
                  height: 20,
                  borderRadius: '50%',
                  background: 'var(--action-bg)',
                  color: 'var(--action-fg)',
                  display: 'grid',
                  placeItems: 'center',
                }}
              >
                <Icon name="check" size={12} />
              </div>
            </div>
          </div>

          {/* Order Summary */}
          <div
            style={{
              background: 'var(--bg-surface)',
              border: '1px solid var(--border)',
              borderRadius: 14,
              padding: 16,
              marginBottom: 16,
            }}
          >
            <h3 style={{ fontSize: 15, fontWeight: 700, margin: '0 0 12px', color: 'var(--text)' }}>
              Order Breakdown
            </h3>

            {items.map((item) => (
              <div
                key={lineKey(item)}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: 13,
                  color: 'var(--text-muted)',
                  marginBottom: 6,
                  gap: 8,
                }}
              >
                <span>
                  {item.quantity}x {item.name}
                  {item.sizeLabel ? ` (${item.sizeLabel})` : ''}
                  {item.addOns?.length ? ` · +${item.addOns.join(', ')}` : ''}
                </span>
                <span style={{ fontWeight: 600, color: 'var(--text)', flexShrink: 0 }}>
                  {formatMoneyCompact(item.unitPricePaisa * item.quantity)}
                </span>
              </div>
            ))}

            {promoDiscountPaisa > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: 'var(--ok)', marginTop: 6 }}>
                <span>Promo ({appliedPromo?.code})</span>
                <span>-{formatMoneyCompact(promoDiscountPaisa)}</span>
              </div>
            )}

            {loyaltyDiscountPaisa > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: 'var(--ok)', marginTop: 6 }}>
                <span>Loyalty Points</span>
                <span>-{formatMoneyCompact(loyaltyDiscountPaisa)}</span>
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: 'var(--text-muted)', marginTop: 8, paddingTop: 8, borderTop: '1px solid var(--border)' }}>
              <span>Delivery Fee</span>
              <span style={{ fontWeight: 600, color: deliveryPaisa === 0 ? 'var(--ok)' : 'var(--text)' }}>
                {deliveryPaisa === 0 ? 'FREE' : formatMoneyCompact(deliveryPaisa)}
              </span>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 16, fontWeight: 800, marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--border)', color: 'var(--text)' }}>
              <span>Total to Pay</span>
              <span style={{ color: 'var(--action-bg)' }}>{formatMoneyCompact(totalWithDelivery)}</span>
            </div>
          </div>
        </div>

        {/* Sticky Foot */}
        <div
          style={{
            padding: '12px 16px calc(12px + env(safe-area-inset-bottom, 0px))',
            background: 'var(--bg-surface)',
            borderTop: '1px solid var(--border)',
            boxShadow: 'var(--shadow-nav)',
          }}
        >
          <button
            type="submit"
            disabled={loading || storeClosed || belowMinOrder}
            style={{
              width: '100%',
              maxWidth: 688,
              margin: '0 auto',
              height: 52,
              borderRadius: 12,
              background: 'var(--action-bg)',
              color: 'var(--action-fg)',
              fontSize: 15,
              fontWeight: 700,
              border: 'none',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              cursor: loading || storeClosed || belowMinOrder ? 'not-allowed' : 'pointer',
              opacity: loading || storeClosed || belowMinOrder ? 0.65 : 1,
            }}
          >
            {loading
              ? 'Placing order...'
              : storeClosed
                ? 'Store Closed'
                : `Place Order · ${formatMoneyCompact(totalWithDelivery)}`}
          </button>
        </div>
      </form>

      <GuestSignInModal
        isOpen={showGuestModal}
        phone={pendingValues?.customerPhone || watch('customerPhone') || ''}
        name={pendingValues?.customerName || watch('customerName') || ''}
        title="Confirm Phone to Place Order"
        onClose={() => setShowGuestModal(false)}
        onSuccess={() => {
          if (pendingValues) {
            void placeOrder(pendingValues);
          }
        }}
      />
    </div>
  );
}
