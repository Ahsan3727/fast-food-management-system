import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { useQuery } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { MapContainer, TileLayer, Marker, useMap } from 'react-leaflet';
import api from '@/lib/api';
import { useCartStore } from '@/store/cart.store';
import { useAuthStore } from '@/store/auth.store';
import {
  formatMoneyCompact,
  MAX_DELIVERY_RADIUS_KM,
  RESTAURANT_LAT,
  RESTAURANT_LNG,
} from '@fastfood/utils';
import { Icon } from '@/components/Icon';
import { ConnectionBanner } from '@/components/ConnectionBanner';
import { GuestSignInModal } from '@/components/GuestSignInModal';
import { v4 as uuidv4 } from 'uuid';

/** Pans the Leaflet map when markerPos changes (MapContainer ignores prop updates after mount). */
function MapRecenter({ pos }: { pos: [number, number] }) {
  const map = useMap();
  useEffect(() => { map.setView(pos); }, [pos[0], pos[1]]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

interface CheckoutForm {
  customerName: string;
  customerPhone: string;
  addressLine: string;
  landmark?: string;
  lat: number;
  lng: number;
}

export default function CheckoutScreen() {
  const navigate = useNavigate();
  const { items, clear, displayTotalPaisa } = useCartStore();
  const { customerName, customerPhone, defaultAddress, setCustomerProfile } = useAuthStore();
  const [loading, setLoading] = useState(false);
  const [markerPos, setMarkerPos] = useState<[number, number]>([RESTAURANT_LAT, RESTAURANT_LNG]);
  const [locConfirmed, setLocConfirmed] = useState(Boolean(defaultAddress));
  const [showGuestModal, setShowGuestModal] = useState(false);
  const [pendingValues, setPendingValues] = useState<CheckoutForm | null>(null);

  const { data: appConfig } = useQuery<{
    deliveryFeePaisa: number;
    freeDeliveryOverPaisa: number;
    restaurantLat: number;
    restaurantLng: number;
    maxDeliveryRadiusKm: number;
  }>({
    queryKey: ['app-config'],
    queryFn: () => api.get('/app-config').then(r => r.data),
    staleTime: 5 * 60_000,
  });

  const subtotalPaisa = displayTotalPaisa();
  const freeThreshold = appConfig?.freeDeliveryOverPaisa ?? 100000;
  const standardFee = appConfig?.deliveryFeePaisa ?? 10000;
  const deliveryPaisa = subtotalPaisa >= freeThreshold ? 0 : standardFee;
  const totalWithDelivery = subtotalPaisa + deliveryPaisa;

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
      lat: RESTAURANT_LAT,
      lng: RESTAURANT_LNG,
    },
  });

  const addressValue = watch('addressLine');

  useEffect(() => {
    if (items.length === 0) {
      navigate('/cart', { replace: true });
    }
  }, [items.length, navigate]);

  const handleUseMyLocation = () => {
    if (!navigator.geolocation) {
      toast.error('Geolocation is not supported by your browser');
      return;
    }
    toast('Detecting location...', { icon: '??' });
    navigator.geolocation.getCurrentPosition(
      pos => {
        setValue('lat', pos.coords.latitude);
        setValue('lng', pos.coords.longitude);
        setMarkerPos([pos.coords.latitude, pos.coords.longitude]);
        setLocConfirmed(true);
        if (!addressValue) {
          setValue('addressLine', 'Current GPS Location, Chiniot');
        }
        toast.success('Location updated');
      },
      () => {
        toast.error('Could not retrieve GPS location');
      },
      { timeout: 10000 }
    );
  };

  const handleFillSaved = (addr: string) => {
    setValue('addressLine', addr);
    setLocConfirmed(true);
  };

  const onSubmit = async (values: CheckoutForm) => {
    if (items.length === 0) {
      toast.error('Cart is empty');
      return;
    }

    if (!locConfirmed) {
      toast.error('Please confirm your delivery location on the map or tap "Use my location"');
      return;
    }

    const lat = Number(values.lat);
    const lng = Number(values.lng);
    if (!lat || !lng || isNaN(lat) || isNaN(lng)) {
      toast.error('Please select a valid delivery location on the map');
      return;
    }

    // Client-side service area check uses the same fixed area as the server.
    const restLat = RESTAURANT_LAT;
    const restLng = RESTAURANT_LNG;
    const maxRadiusKm = MAX_DELIVERY_RADIUS_KM;

    const R = 6371;
    const dLat = ((lat - restLat) * Math.PI) / 180;
    const dLon = ((lng - restLng) * Math.PI) / 180;
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos((restLat * Math.PI) / 180) *
        Math.cos((lat * Math.PI) / 180) *
        Math.sin(dLon / 2) *
        Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    const distKm = R * c;

    if (distKm > maxRadiusKm) {
      toast.error(
        `Selected location is outside our delivery area (${Math.round(distKm)} km away, max is ${maxRadiusKm} km)`
      );
      return;
    }

    const token = useAuthStore.getState().accessToken;
    const currentUser = useAuthStore.getState().user;
    const needsGuestSignIn = !token || currentUser?.phone !== values.customerPhone.trim();

    if (needsGuestSignIn) {
      setPendingValues(values);
      setShowGuestModal(true);
      return;
    }

    await placeOrder(values);
  };

  const placeOrder = async (values: CheckoutForm) => {
    setLoading(true);
    try {
      // 1. Save customer details in local store (auto-persists in browser)
      setCustomerProfile({
        name: values.customerName.trim(),
        phone: values.customerPhone.trim(),
        defaultAddress: values.addressLine.trim(),
      });

      const lat = Number(values.lat);
      const lng = Number(values.lng);
      const idempotencyKey = uuidv4();

      const { data: order } = await api.post(
        '/orders',
        {
          items: items.map(i => ({
            menuItemId: i.menuItemId,
            quantity: i.quantity,
            sizeLabel: i.sizeLabel,
            addOns: i.addOns,
          })),
          deliveryAddress: {
            lat,
            lng,
            addressLine: values.addressLine.trim(),
            landmark: values.landmark?.trim() || undefined,
          },
          payment: { method: 'cod' },
        },
        { headers: { 'idempotency-key': idempotencyKey } }
      );

      clear();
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
      {/* Network Connectivity Banner */}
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
        <h1 style={{ fontSize: 18, fontWeight: 800, margin: 0 }}>Checkout</h1>
      </header>

      <form onSubmit={handleSubmit(onSubmit)} style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
        <div className="app-container" style={{ flex: 1, overflowY: 'auto' }}>
          {/* Contact Information */}
          <div style={{ marginBottom: 20 }}>
            <h2 style={{ fontSize: 16, fontWeight: 700, margin: '0 0 10px', color: 'var(--text)' }}>
              Contact Information
            </h2>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 12 }}>
              {/* Customer Name */}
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

              {/* Customer Phone */}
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

            {/* Delivery location — drag the pin to the exact drop point */}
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
                <Marker
                  position={markerPos}
                  draggable
                  eventHandlers={{
                    dragend: (e: any) => {
                      const latlng = e.target.getLatLng();
                      setMarkerPos([latlng.lat, latlng.lng]);
                      setValue('lat', latlng.lat);
                      setValue('lng', latlng.lng);
                      setLocConfirmed(true);
                    },
                  }}
                />
              </MapContainer>
            </div>

            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={handleUseMyLocation}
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
                  cursor: 'pointer',
                }}
              >
                <Icon name="locate" size={16} />
                Use my location
              </button>
              {locConfirmed ? (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12, color: 'var(--ok)', fontWeight: 600 }}>
                  <Icon name="check" size={14} /> Location confirmed
                </span>
              ) : (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12, color: 'var(--bad)', fontWeight: 600 }}>
                  Drag pin or use GPS to confirm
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

            {/* Landmark Input */}
            <div style={{ marginTop: 10 }}>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 6 }}>
                Landmark <span style={{ fontSize: 12, fontWeight: 400, color: 'var(--text-subtle)' }}>(optional)</span>
              </label>
              <input
                type="text"
                placeholder="Near mosque, park, or market..."
                style={{
                  width: '100%',
                  height: 48,
                  padding: '0 14px',
                  borderRadius: 10,
                  border: '1px solid var(--border)',
                  background: 'var(--bg-surface)',
                  color: 'var(--text)',
                  fontSize: 16,
                }}
                {...register('landmark')}
              />
            </div>

            {/* Saved Address Chips */}
            <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
              <button
                type="button"
                onClick={() => handleFillSaved('Mohalla Rajanpur, near Railway Road, Chiniot')}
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
                <Icon name="home" size={14} /> Home
              </button>
              <button
                type="button"
                onClick={() => handleFillSaved('Katchery Bazaar, Chiniot, Punjab')}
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
                <Icon name="store" size={14} /> Work
              </button>
            </div>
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

            {items.map(item => (
              <div
                key={`${item.menuItemId}:${item.sizeLabel || ''}`}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: 13,
                  color: 'var(--text-muted)',
                  marginBottom: 6,
                }}
              >
                <span>
                  {item.quantity}x {item.name}
                  {item.sizeLabel ? ` (${item.sizeLabel})` : ''}
                </span>
                <span style={{ fontWeight: 600, color: 'var(--text)' }}>
                  {formatMoneyCompact(item.unitPricePaisa * item.quantity)}
                </span>
              </div>
            ))}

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
            disabled={loading}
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
              cursor: loading ? 'not-allowed' : 'pointer',
              opacity: loading ? 0.7 : 1,
            }}
          >
            {loading ? 'Placing order...' : `Place Order · ${formatMoneyCompact(totalWithDelivery)}`}
          </button>
        </div>
      </form>

      <GuestSignInModal
        isOpen={showGuestModal}
        phone={pendingValues?.customerPhone || watch('customerPhone') || ''}
        name={pendingValues?.customerName || watch('customerName') || ''}
        title="Continue to Place Order"
        subtitle="Enter your name and phone number to continue. No verification code is needed."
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
