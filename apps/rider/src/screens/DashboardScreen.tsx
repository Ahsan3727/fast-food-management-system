import { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRiderAuthStore } from '@/store/auth.store';
import { useDispatchStore } from '@/store/dispatch.store';
import { calculateHaversineDistanceKm, formatMoneyCompact, RESTAURANT_LAT, RESTAURANT_LNG } from '@fastfood/utils';
import api from '@/lib/api';
import RiderBottomNav from '@/components/RiderBottomNav';
import { ConnectionBanner } from '@/components/ConnectionBanner';
import { DeliveryRequestSheet } from '@/components/DeliveryRequestSheet';
import { DashboardDutySection } from '@/components/DashboardDutySection';
import { RiderRefreshButton } from '@/hooks/useRiderRefresh';
import toast from 'react-hot-toast';

export default function DashboardScreen() {
  const navigate = useNavigate();
  const { rider } = useRiderAuthStore();
  const { pendingOffer, setPendingOffer } = useDispatchStore();
  const [isOnline, setIsOnline] = useState(false);
  const [isAccepting, setIsAccepting] = useState(false);
  const [driverPos, setDriverPos] = useState<{ lat: number; lng: number } | null>(null);
  const queryClient = useQueryClient();

  const { data: appConfig } = useQuery<any>({
    queryKey: ['app-config'],
    queryFn: () => api.get('/app-config').then((r) => r.data),
    staleTime: 5 * 60_000,
  });

  const { data: dashboard } = useQuery({
    queryKey: ['rider-dashboard'],
    queryFn: () => api.get('/riders/dashboard').then((r) => r.data),
    refetchInterval: 15_000,
  });

  useEffect(() => {
    if (typeof dashboard?.isOnline === 'boolean') {
      setIsOnline(dashboard.isOnline);
    }
  }, [dashboard?.isOnline]);

  const { data: activeOrder } = useQuery({
    queryKey: ['rider-active-order'],
    queryFn: () => api.get('/orders/rider/active').then((r) => r.data),
    refetchInterval: 8000,
  });

  const { data: availableOrders = [] } = useQuery<any[]>({
    queryKey: ['rider-available-orders'],
    queryFn: () => api.get('/orders/available').then((r) => (Array.isArray(r.data) ? r.data : [])),
    enabled: isOnline && !activeOrder?._id,
    refetchInterval: 10_000,
  });

  // Navigate to active job immediately if assigned
  useEffect(() => {
    if (activeOrder?._id) {
      navigate(`/order/${activeOrder._id}`);
    }
  }, [activeOrder?._id, navigate]);

  // Grab rider position once while online to display real pickup distances
  useEffect(() => {
    if (!isOnline || !navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (p) => setDriverPos({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => undefined,
      { timeout: 6000, maximumAge: 60_000 },
    );
  }, [isOnline]);

  // Toggle online status
  const toggleOnline = async () => {
    const newStatus = !isOnline;
    try {
      await api.post('/riders/status', { isOnline: newStatus });
      setIsOnline(newStatus);
      void queryClient.invalidateQueries({ queryKey: ['rider-dashboard'] });
      void queryClient.invalidateQueries({ queryKey: ['rider-available-orders'] });
      if (newStatus) {
        toast.success('Online — ready for delivery jobs');
      } else {
        toast('Offline — paused receiving orders');
      }
    } catch {
      toast.error('Failed to update status');
    }
  };

  const acceptOrder = async (targetOrderId?: string) => {
    const orderIdToAccept = targetOrderId || pendingOffer?.orderId;
    if (!orderIdToAccept || isAccepting) return;
    setIsAccepting(true);
    try {
      await api.post(`/orders/${orderIdToAccept}/accept`);
      setPendingOffer(null);
      void queryClient.invalidateQueries({ queryKey: ['rider-active-order'] });
      void queryClient.invalidateQueries({ queryKey: ['rider-available-orders'] });
      navigate(`/order/${orderIdToAccept}`);
    } catch (err: any) {
      toast.error(err?.response?.data?.message ?? 'Could not accept order');
      if (!targetOrderId) setPendingOffer(null);
    } finally {
      setIsAccepting(false);
    }
  };

  const declineRequest = useCallback(
    (reason?: string) => {
      if (reason === 'expired') {
        toast('Delivery offer expired');
      }
      setPendingOffer(null);
    },
    [setPendingOffer],
  );

  const restLat = appConfig?.restaurantLat ?? pendingOffer?.restaurantLat ?? RESTAURANT_LAT;
  const restLng = appConfig?.restaurantLng ?? pendingOffer?.restaurantLng ?? RESTAURANT_LNG;
  const computedPickupDist =
    pendingOffer?.pickupDistance ||
    (driverPos
      ? `${calculateHaversineDistanceKm(driverPos.lat, driverPos.lng, restLat, restLng).toFixed(1)} km`
      : undefined);
  const dropLat = pendingOffer?.deliveryAddress?.lat;
  const dropLng = pendingOffer?.deliveryAddress?.lng;
  const computedDropDist =
    pendingOffer?.dropoffDistance ||
    (dropLat != null && dropLng != null
      ? `${calculateHaversineDistanceKm(restLat, restLng, dropLat, dropLng).toFixed(1)} km`
      : undefined);

  const unsettledCash = dashboard?.unsettledCashPaisa ?? 0;
  const totalDeliveries = dashboard?.totalDeliveries ?? 0;
  const firstName = rider?.name?.split(' ')[0] || 'Rider';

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

      {/* Top Header */}
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '16px 20px',
          borderBottom: '1px solid var(--border)',
          background: 'var(--bg-surface)',
        }}
      >
        <div>
          <h1 style={{ fontSize: 18, fontWeight: 800, margin: 0, letterSpacing: '-0.02em' }}>
            Hi, {firstName}
          </h1>
          <p style={{ fontSize: 12, color: 'var(--text-subtle)', margin: '2px 0 0' }}>
            FastFood Dispatch Fleet
          </p>
        </div>

        {/* Presence indicator + refresher */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <RiderRefreshButton />
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '5px 12px',
              borderRadius: 'var(--pill-radius, 999px)',
              background: isOnline ? 'var(--ok-bg)' : 'var(--bg-sunken)',
              color: isOnline ? 'var(--ok)' : 'var(--text-subtle)',
              border: `1px solid ${isOnline ? 'var(--ok)' : 'var(--border)'}`,
              fontSize: 12,
              fontWeight: 700,
            }}
          >
            <span
              className={isOnline ? 'ff-pulse' : undefined}
              style={{
                width: 8,
                height: 8,
                borderRadius: '50%',
                background: isOnline ? 'var(--ok)' : 'var(--text-subtle)',
                boxShadow: isOnline ? '0 0 8px var(--ok)' : 'none',
              }}
            />
            <span>{isOnline ? 'ONLINE' : 'OFFLINE'}</span>
          </div>
        </div>
      </header>

      <div style={{ flex: 1, padding: 16, overflowY: 'auto' }}>
        <DashboardDutySection
          isOnline={isOnline}
          onToggleOnline={toggleOnline}
          totalDeliveries={totalDeliveries}
          unsettledCash={unsettledCash}
        />
      </div>

      {/* Available READY Orders Queue when Online */}
      {isOnline && availableOrders.length > 0 && (
        <div style={{ padding: '0 16px 16px', display: 'grid', gap: 10 }}>
          <div style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-subtle)' }}>
            Ready for Pickup ({availableOrders.length})
          </div>
          {availableOrders.map((o) => (
            <div
              key={o._id}
              className="ff-row ff-stagger"
              style={{
                background: 'var(--bg-surface)',
                border: '1px solid var(--border)',
                borderRadius: 16,
                padding: 14,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                boxShadow: 'var(--shadow-1)',
              }}
            >
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 800, fontSize: 15 }}>Order #{o.orderNumber}</div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {o.deliveryAddress?.addressLine || 'Delivery order'}
                </div>
                <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--action-bg)', marginTop: 2 }}>
                  COD {formatMoneyCompact(o.totalPaisa)}
                </div>
              </div>
              <button
                type="button"
                disabled={isAccepting}
                onClick={() => void acceptOrder(o._id)}
                style={{
                  padding: '10px 16px',
                  borderRadius: 'var(--pill-radius, 999px)',
                  border: 'none',
                  background: 'var(--cta-dark-bg)',
                  color: 'var(--cta-dark-fg)',
                  fontSize: 13,
                  fontWeight: 700,
                  cursor: isAccepting ? 'wait' : 'pointer',
                  flexShrink: 0,
                }}
              >
                Accept
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Incoming Job 30s Sheet Modal */}
      {pendingOffer && (
        <DeliveryRequestSheet
          request={{
            orderId: pendingOffer.orderId,
            orderNumber: pendingOffer.orderNumber,
            totalPaisa: pendingOffer.totalPaisa,
            pickupAddress: pendingOffer.restaurantAddress || appConfig?.restaurantAddress,
            deliveryAddress: pendingOffer.deliveryAddress
              ? pendingOffer.deliveryAddress
              : pendingOffer.dropArea
                ? { addressLine: pendingOffer.dropArea }
                : undefined,
            pickupDistance: computedPickupDist,
            dropoffDistance: computedDropDist,
          }}
          onAccept={() => void acceptOrder()}
          onDecline={declineRequest}
          loading={isAccepting}
        />
      )}

      <RiderBottomNav active="jobs" />
    </div>
  );
}
