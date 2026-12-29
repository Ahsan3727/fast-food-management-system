import { useParams, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { OrderStatus } from '@fastfood/shared-types';
import { RESTAURANT_ADDRESS, RESTAURANT_LAT, RESTAURANT_LNG } from '@fastfood/utils';
import api from '@/lib/api';
import { startLocationTracking, stopLocationTracking } from '@/lib/location';
import { joinOrderRoom, emitRiderLocation } from '@/lib/socket';
import { Icon } from '@/components/Icon';
import { StatusBadge } from '@/components/StatusBadge';
import { ConnectionBanner } from '@/components/ConnectionBanner';
import RiderBottomNav from '@/components/RiderBottomNav';
import { RiderOrderMap } from '@/components/order-assigned/RiderOrderMap';
import { RiderOrderDetailsCard } from '@/components/order-assigned/RiderOrderDetailsCard';
import {
  DeliveryFailedModal,
  FAILED_REASONS,
} from '@/components/order-assigned/DeliveryFailedModal';
import { RiderStickyActionsFooter } from '@/components/order-assigned/RiderStickyActionsFooter';
import { RiderRefreshButton } from '@/hooks/useRiderRefresh';
import toast from 'react-hot-toast';

export default function OrderAssignedScreen() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const lastEmitRef = useRef(0);

  const [otpInput, setOtpInput] = useState('');
  const [otpError, setOtpError] = useState<string | null>(null);
  const [cashCollected, setCashCollected] = useState('');
  const [pickingUp, setPickingUp] = useState(false);
  const [delivering, setDelivering] = useState(false);
  const [showFailedModal, setShowFailedModal] = useState(false);
  const [failedReason, setFailedReason] = useState(FAILED_REASONS[0]);
  const [cashExceptionState, setCashExceptionState] = useState<{
    expectedPaisa: number;
    offeredPaisa: number;
  } | null>(null);
  const [riderPos, setRiderPos] = useState<{ lat: number; lng: number } | null>(null);
  const [firstRiderPos, setFirstRiderPos] = useState<{ lat: number; lng: number } | null>(null);
  const prevActiveStatusRef = useRef<string | null>(null);

  const { data: appConfig } = useQuery<any>({
    queryKey: ['app-config'],
    queryFn: () => api.get('/app-config').then((r) => r.data),
    staleTime: 5 * 60_000,
  });

  const {
    data: order,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ['order', id],
    queryFn: () => api.get(`/orders/${id}`).then((r) => r.data),
    enabled: Boolean(id),
    refetchInterval: 10_000,
  });

  // Pre-fill cash collected with order total if not edited
  useEffect(() => {
    if (order?.totalPaisa && !cashCollected) {
      setCashCollected(String((order.totalPaisa / 100).toFixed(0)));
    }
  }, [order?.totalPaisa]); // eslint-disable-line react-hooks/exhaustive-deps

  // Join order room on mount & reconnect, and stream background GPS while order is active
  const isOrderActive = Boolean(
    order &&
      [OrderStatus.RIDER_ASSIGNED, OrderStatus.PICKED_UP].includes(order.status),
  );

  useEffect(() => {
    if (!id) return;
    joinOrderRoom(id);
    const onReconnect = () => joinOrderRoom(id);
    window.addEventListener('ff:socket-reconnect', onReconnect);
    return () => window.removeEventListener('ff:socket-reconnect', onReconnect);
  }, [id]);

  useEffect(() => {
    setRiderPos(null);
    setFirstRiderPos(null);
    prevActiveStatusRef.current = null;
  }, [id]);

  // Auto-exit back to Dashboard if an active job is completed or cancelled externally (e.g. Admin override / cash resolution)
  useEffect(() => {
    const cur = order?.status;
    if (!cur) return;
    const wasActive =
      prevActiveStatusRef.current === OrderStatus.RIDER_ASSIGNED ||
      prevActiveStatusRef.current === OrderStatus.PICKED_UP;
    prevActiveStatusRef.current = cur;

    if (wasActive && !delivering && (cur === OrderStatus.DELIVERED || cur === OrderStatus.CANCELLED)) {
      void queryClient.invalidateQueries({ queryKey: ['rider-active-order'] });
      void queryClient.invalidateQueries({ queryKey: ['rider-dashboard'] });
      toast(
        cur === OrderStatus.DELIVERED
          ? `Order #${order.orderNumber} completed by dispatch`
          : `Order #${order.orderNumber} was cancelled`,
      );
      navigate('/', { replace: true });
    }
  }, [order?.status, order?.orderNumber, delivering, navigate, queryClient]);

  useEffect(() => {
    if (!id || !isOrderActive) {
      void stopLocationTracking();
      return;
    }

    if (typeof navigator !== 'undefined' && navigator.geolocation?.getCurrentPosition) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const fix = { lat: pos.coords.latitude, lng: pos.coords.longitude };
          setRiderPos(fix);
          setFirstRiderPos((prev) => prev ?? fix);
        },
        () => undefined,
        { enableHighAccuracy: true, timeout: 6000, maximumAge: 10_000 },
      );
    }

    void startLocationTracking(id, (lat, lng) => {
      const fix = { lat, lng };
      setRiderPos(fix);
      setFirstRiderPos((prev) => prev ?? fix);
      const now = Date.now();
      if (now - lastEmitRef.current < 4000) return;
      lastEmitRef.current = now;
      emitRiderLocation(id, lat, lng);
    });

    return () => {
      void stopLocationTracking();
    };
  }, [id, isOrderActive]);

  const markPickedUp = async () => {
    setPickingUp(true);
    try {
      await api.patch(`/orders/${id}/status`, { status: OrderStatus.PICKED_UP });
      toast.success('Picked up! Heading to customer doorstep');
      refetch();
    } catch (err: any) {
      toast.error(err?.response?.data?.message ?? 'Failed to update status');
    } finally {
      setPickingUp(false);
    }
  };

  const markDelivered = async () => {
    if (otpInput.trim().length !== 6) {
      setOtpError('Please enter the customer 6-digit delivery OTP code');
      toast.error('Please enter the customer 6-digit OTP');
      return;
    }
    const cash = parseFloat(cashCollected) * 100;
    if (isNaN(cash) || cash < 0) {
      toast.error('Please enter valid cash collected amount');
      return;
    }

    setDelivering(true);
    try {
      await api.post(`/orders/${id}/deliver`, {
        otp: otpInput.trim(),
        cashCollectedPaisa: Math.round(cash),
      });
      queryClient.invalidateQueries({ queryKey: ['rider-active-order'] });
      queryClient.invalidateQueries({ queryKey: ['rider-dashboard'] });
      toast.success('Order Delivered & Cash Collected!', {
        style: { background: 'var(--ok)', color: 'var(--on-success)', fontWeight: 700 },
      });
      navigate('/', { replace: true });
    } catch (err: any) {
      const errData = err?.response?.data;
      if (err?.response?.status === 409 && errData?.code === 'CASH_MISMATCH') {
        setCashExceptionState({
          expectedPaisa: Number(errData.expectedPaisa ?? order?.totalPaisa ?? 0),
          offeredPaisa: Number(errData.offeredPaisa ?? Math.round(cash)),
        });
        setOtpError(errData.message ?? 'Cash offered is short of expected COD.');
        return;
      }
      const msg = errData?.message ?? 'Invalid OTP code. Please verify with customer.';
      setOtpError(msg);
      toast.error(msg);
    } finally {
      setDelivering(false);
    }
  };

  const submitFailedDelivery = async () => {
    try {
      await api.patch(`/orders/${id}/status`, {
        status: OrderStatus.DELIVERY_FAILED,
        reason: failedReason,
      });
      queryClient.invalidateQueries({ queryKey: ['rider-active-order'] });
      queryClient.invalidateQueries({ queryKey: ['rider-dashboard'] });
      toast.error('Order marked as delivery failed');
      setShowFailedModal(false);
      navigate('/', { replace: true });
    } catch (err: any) {
      toast.error(err?.response?.data?.message ?? 'Failed to update status');
    }
  };

  if (isLoading) {
    return (
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          height: '100vh',
          background: 'var(--bg)',
          color: 'var(--text-subtle)',
        }}
      >
        Loading assignment details...
      </div>
    );
  }

  if (isError || !order) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 24, background: 'var(--bg)', color: 'var(--text)', textAlign: 'center' }}>
        <p style={{ marginBottom: 14, color: 'var(--text-muted)' }}>Could not load delivery assignment.</p>
        <div style={{ display: 'flex', gap: 10 }}>
          <button type="button" onClick={() => void refetch()} style={{ padding: '10px 18px', borderRadius: 10, border: 'none', background: 'var(--action-bg)', color: 'var(--action-fg)', fontWeight: 700, cursor: 'pointer' }}>
            Retry
          </button>
          <button type="button" onClick={() => navigate('/', { replace: true })} style={{ padding: '10px 18px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--bg-surface)', color: 'var(--text)', fontWeight: 600, cursor: 'pointer' }}>
            Dashboard
          </button>
        </div>
      </div>
    );
  }

  const restLat = appConfig?.restaurantLat ?? RESTAURANT_LAT;
  const restLng = appConfig?.restaurantLng ?? RESTAURANT_LNG;
  const restAddress = appConfig?.restaurantAddress || RESTAURANT_ADDRESS;
  const restName = appConfig?.restaurantName || 'FastFood Kitchen';
  const dropLat = order.deliveryAddress?.lat ?? restLat;
  const dropLng = order.deliveryAddress?.lng ?? restLng;
  const isPickedUp = order.status === OrderStatus.PICKED_UP;
  const isTerminal = ![OrderStatus.RIDER_ASSIGNED, OrderStatus.PICKED_UP].includes(order.status);
  const cashEnteredPaisa = Math.round((parseFloat(cashCollected || '0') || 0) * 100);
  const cashMismatch = isPickedUp && cashCollected.trim() !== '' && cashEnteredPaisa !== order.totalPaisa;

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
          justifyContent: 'space-between',
          padding: '16px 20px',
          borderBottom: '1px solid var(--border)',
          background: 'var(--bg-surface)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button
            onClick={() => navigate('/')}
            style={{
              width: 36,
              height: 36,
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
          <div>
            <h1 style={{ fontSize: 18, fontWeight: 800, margin: 0 }}>
              Order #{order.orderNumber}
            </h1>
            <div style={{ fontSize: 12, color: 'var(--text-subtle)', marginTop: 2 }}>
              {isPickedUp ? 'Phase 2: Delivering to Customer' : 'Phase 1: Head to Restaurant'}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <RiderRefreshButton />
          <StatusBadge status={order.status} />
        </div>
      </header>

      {/* Main Content */}
      <div style={{ flex: 1, padding: 16, overflowY: 'auto' }}>
        <RiderOrderMap
          restLat={restLat}
          restLng={restLng}
          restName={restName}
          dropLat={dropLat}
          dropLng={dropLng}
          status={order.status}
          isPickedUp={isPickedUp}
          isTerminal={isTerminal}
          riderPos={riderPos}
          riderStartLocation={order.riderStartLocation ?? firstRiderPos}
        />

        <RiderOrderDetailsCard
          order={order}
          isPickedUp={isPickedUp}
          restName={restName}
          restAddress={restAddress}
          otpInput={otpInput}
          onChangeOtp={(val) => {
            setOtpInput(val);
            if (otpError) setOtpError(null);
          }}
          otpError={otpError}
          delivering={delivering}
          cashCollected={cashCollected}
          onChangeCash={setCashCollected}
          cashMismatch={cashMismatch}
        />
      </div>

      <RiderStickyActionsFooter
        order={order}
        isTerminal={isTerminal}
        isPickedUp={isPickedUp}
        pickingUp={pickingUp}
        delivering={delivering}
        otpInput={otpInput}
        cashEnteredPaisa={cashEnteredPaisa}
        cashExceptionState={cashExceptionState}
        onBackToDashboard={() => navigate('/', { replace: true })}
        onMarkPickedUp={markPickedUp}
        onMarkDelivered={markDelivered}
        onOpenCashException={setCashExceptionState}
        onCloseCashException={() => setCashExceptionState(null)}
        onCashExceptionSubmitted={() => void queryClient.invalidateQueries({ queryKey: ['rider-active-order'] })}
        onOpenFailedModal={() => setShowFailedModal(true)}
      />

      <RiderBottomNav active="jobs" hasActiveJob={!isTerminal} />

      <DeliveryFailedModal
        isOpen={showFailedModal}
        failedReason={failedReason}
        onSelectReason={setFailedReason}
        onClose={() => setShowFailedModal(false)}
        onConfirm={submitFailedDelivery}
      />
    </div>
  );
}
