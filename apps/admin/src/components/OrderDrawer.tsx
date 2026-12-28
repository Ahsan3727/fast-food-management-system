import React, { useState, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { OrderStatus } from '@fastfood/shared-types';
import toast from 'react-hot-toast';
import api from '@/lib/api';
import { queryKeys } from '@/api/queryKeys';
import { unwrapList } from '@/api/unwrap';
import { StatusBadge } from './StatusBadge';
import { Icon } from './Icon';
import { useAdminStore } from '@/store/admin.store';
import { printKotReceipt } from '@/lib/printKot';
import { ReasonDialog } from '@/components/ui/ReasonDialog';
import { OrderDrawerCustomerCard } from './order-drawer/OrderDrawerCustomerCard';
import { OrderDrawerItemsSection } from './order-drawer/OrderDrawerItemsSection';
import { OrderDrawerActions } from './order-drawer/OrderDrawerActions';
import {
  OrderDrawerLocationSection,
  OrderDrawerTimelineSection,
} from './order-drawer/OrderDrawerLocationTimeline';

interface OrderDrawerProps {
  order: any | null;
  onClose: () => void;
  onTransition: (orderId: string, status: OrderStatus, note?: string) => Promise<void>;
}

export const OrderDrawer: React.FC<OrderDrawerProps> = ({ order, onClose, onTransition }) => {
  const { user } = useAdminStore();
  const isAdmin = user?.role === 'admin';
  const canManageReady = user?.role === 'admin' || user?.role === 'staff';
  const qc = useQueryClient();

  const [loading, setLoading] = useState(false);
  const [reasonAction, setReasonAction] = useState<'reject' | 'cancel' | null>(null);
  const [selectedRiderId, setSelectedRiderId] = useState('');
  const [showOverride, setShowOverride] = useState(false);
  const [overrideCash, setOverrideCash] = useState('');
  const [overrideNote, setOverrideNote] = useState('');
  const [exceptionNote, setExceptionNote] = useState('');

  const { data: rawRiders } = useQuery({
    queryKey: queryKeys.riders.all,
    queryFn: async () => {
      const res = await api.get('/users?role=rider');
      return unwrapList(res.data);
    },
    enabled: Boolean(order && order.status === OrderStatus.READY),
    staleTime: 15_000,
  });

  const activeRiders = unwrapList(rawRiders).filter((r: any) => !r.isSuspended);

  useEffect(() => {
    setSelectedRiderId('');
    setShowOverride(false);
    setOverrideNote('');
    setExceptionNote('');
    setOverrideCash(order?.totalPaisa ? String(order.totalPaisa / 100) : '');
  }, [order?._id, order?.totalPaisa]);

  // Close on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  if (!order) return null;

  const handleAction = async (status: OrderStatus, note?: string) => {
    setLoading(true);
    try {
      await onTransition(order._id, status, note);
      setReasonAction(null);
    } finally {
      setLoading(false);
    }
  };

  const handleAssignRider = async () => {
    if (!order || !selectedRiderId) return;
    setLoading(true);
    try {
      await api.post(`/orders/${order._id}/assign-rider`, { riderId: selectedRiderId });
      toast.success('Rider assigned');
      qc.invalidateQueries({ queryKey: queryKeys.orders.all });
      qc.invalidateQueries({ queryKey: queryKeys.riders.all });
      setSelectedRiderId('');
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Could not assign rider');
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmReason = async (reason: string) => {
    if (reasonAction === 'reject') {
      await handleAction(OrderStatus.REJECTED, reason);
    } else if (reasonAction === 'cancel') {
      await handleAction(OrderStatus.CANCELLED, reason);
    }
  };

  const handleUnassignRider = async () => {
    if (!order) return;
    setLoading(true);
    try {
      await api.post(`/orders/${order._id}/unassign-rider`, { reason: 'Unassigned by dispatcher' });
      toast.success('Rider unassigned — order returned to READY dispatch');
      qc.invalidateQueries({ queryKey: queryKeys.orders.all });
      qc.invalidateQueries({ queryKey: queryKeys.riders.all });
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Could not unassign rider');
    } finally {
      setLoading(false);
    }
  };

  const handleAdminOverrideDeliver = async () => {
    if (!order) return;
    const cashNum = parseFloat(overrideCash);
    if (!Number.isFinite(cashNum) || cashNum < 0) {
      toast.error('Enter valid cash collected (PKR)');
      return;
    }
    setLoading(true);
    try {
      await api.post(`/orders/${order._id}/admin-deliver-override`, {
        cashCollectedPaisa: Math.round(cashNum * 100),
        note: overrideNote.trim() || undefined,
      });
      toast.success('Order manually marked DELIVERED');
      setShowOverride(false);
      qc.invalidateQueries({ queryKey: queryKeys.orders.all });
      qc.invalidateQueries({ queryKey: queryKeys.riders.all });
      qc.invalidateQueries({ queryKey: ['today-summary'] });
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Override failed');
    } finally {
      setLoading(false);
    }
  };

  const handleResolveCashException = async (
    resolution: 'accept_shortage' | 'charge_rider' | 'customer_receivable' | 'reverse_cash',
  ) => {
    if (!order) return;
    setLoading(true);
    try {
      await api.post(`/orders/${order._id}/admin-resolve-cash-exception`, {
        resolution,
        note: exceptionNote.trim() || undefined,
      });
      toast.success('Cash exception resolved');
      setExceptionNote('');
      qc.invalidateQueries({ queryKey: queryKeys.orders.all });
      qc.invalidateQueries({ queryKey: queryKeys.riders.all });
      qc.invalidateQueries({ queryKey: ['today-summary'] });
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to resolve cash exception');
    } finally {
      setLoading(false);
    }
  };

  const items = order.items ?? [];
  const subtotalPaisa =
    order.subtotalPaisa ??
    items.reduce((s: number, it: any) => s + (it.lineTotalPaisa ?? it.totalPaisa ?? it.unitPricePaisa * it.quantity), 0);
  const deliveryFeePaisa = order.deliveryFeePaisa ?? (order.totalPaisa ? Math.max(0, order.totalPaisa - subtotalPaisa) : 0);
  const totalPaisa = order.totalPaisa ?? subtotalPaisa + deliveryFeePaisa;

  const addressText =
    order.deliveryAddress?.addressLine ||
    order.address?.street ||
    order.address?.formatted ||
    order.address?.address ||
    (typeof order.address === 'string' ? order.address : 'Standard Delivery');
  const landmarkText = order.deliveryAddress?.landmark || order.address?.landmark;
  const mapQuery =
    order.deliveryAddress?.lat && order.deliveryAddress?.lng
      ? `${order.deliveryAddress.lat},${order.deliveryAddress.lng}`
      : addressText;

  return (
    <>
      {/* Scrim Overlay */}
      <div
        onClick={onClose}
        style={{
          position: 'fixed',
          inset: 0,
          background: 'var(--bg-overlay)',
          zIndex: 'var(--z-scrim)',
          animation: 'fadeIn var(--dur-fast) ease',
        }}
        aria-hidden="true"
      />

      {/* Drawer Panel */}
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="order-drawer-title"
        style={{
          position: 'fixed',
          top: 0,
          right: 0,
          bottom: 0,
          width: 'min(480px, 100%)',
          background: 'var(--bg-surface)',
          borderLeft: '1px solid var(--border)',
          boxShadow: 'var(--shadow-3)',
          zIndex: 'var(--z-overlay)',
          display: 'flex',
          flexDirection: 'column',
          animation: 'slideIn var(--dur-base) var(--ease-enter)',
        }}
      >
        {/* 1. Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            padding: 'var(--space-5) var(--space-6)',
            borderBottom: '1px solid var(--border)',
            background: 'var(--bg-surface)',
          }}
        >
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <h2 id="order-drawer-title" style={{ fontSize: 20, fontWeight: 800, margin: 0, color: 'var(--text)' }}>
                #{order.orderNumber}
              </h2>
              <StatusBadge status={order.status} />
            </div>
            <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4, margin: '4px 0 0 0' }}>
              Placed at {new Date(order.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button
              type="button"
              onClick={() => printKotReceipt(order)}
              aria-label="Print 80mm KOT receipt"
              title="Print 80mm KOT"
              className="btn btn-ghost btn-sm"
              style={{ gap: 6 }}
            >
              <Icon name="printer" size={16} />
              <span>KOT</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close drawer"
              className="btn btn-ghost"
              style={{ width: 36, height: 36, padding: 0 }}
            >
              <Icon name="x" size={18} />
            </button>
          </div>
        </div>

        {/* 2. Scrollable Body Content */}
        <div style={{ flex: 1, overflowY: 'auto', padding: 'var(--space-6)', display: 'flex', flexDirection: 'column', gap: 'var(--space-6)' }}>
          <OrderDrawerCustomerCard
            order={order}
            isAdmin={isAdmin}
            exceptionNote={exceptionNote}
            onChangeExceptionNote={setExceptionNote}
            loading={loading}
            onResolveCashException={(res) => void handleResolveCashException(res)}
          />

          {/* Assigned Rider (if any) */}
          {(order.rider || order.riderName || order.riderPhone) && (
            <div className="card" style={{ padding: 'var(--space-4)' }}>
              <div className="card-title" style={{ marginBottom: 10 }}>Assigned Rider</div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: '50%',
                      background: 'var(--action-bg)',
                      color: 'var(--action-fg)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Icon name="bike" size={18} />
                  </div>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--text)' }}>
                      {order.rider?.name || order.riderName || 'Assigned Courier'}
                    </div>
                    {(order.rider?.phone || order.riderPhone) && (
                      <a
                        href={`tel:${order.rider?.phone || order.riderPhone}`}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          fontSize: 12,
                          color: 'var(--link)',
                          textDecoration: 'none',
                          marginTop: 2,
                          fontWeight: 600,
                        }}
                      >
                        <Icon name="phone" size={12} />
                        <span>{order.rider?.phone || order.riderPhone}</span>
                      </a>
                    )}
                  </div>
                </div>
                <div
                  style={{
                    padding: '3px 8px',
                    borderRadius: 'var(--r-pill)',
                    background: 'var(--bg-sunken)',
                    fontSize: 11,
                    fontWeight: 600,
                    color: 'var(--success)',
                  }}
                >
                  Active
                </div>
              </div>
            </div>
          )}

          <OrderDrawerLocationSection
            addressText={addressText}
            landmarkText={landmarkText}
            mapQuery={mapQuery}
          />

          <OrderDrawerItemsSection
            order={order}
            items={items}
            subtotalPaisa={subtotalPaisa}
            deliveryFeePaisa={deliveryFeePaisa}
            totalPaisa={totalPaisa}
          />

          <OrderDrawerTimelineSection statusHistory={order.statusHistory} />
        </div>

        <OrderDrawerActions
          order={order}
          userRole={user?.role}
          isAdmin={isAdmin}
          canManageReady={canManageReady}
          loading={loading}
          activeRiders={activeRiders}
          selectedRiderId={selectedRiderId}
          onSelectRider={setSelectedRiderId}
          onAssignRider={() => void handleAssignRider()}
          onUnassignRider={() => void handleUnassignRider()}
          onTransitionStatus={(status) => void handleAction(status)}
          onRequestReason={(action) => setReasonAction(action)}
          showOverride={showOverride}
          onSetShowOverride={setShowOverride}
          overrideCash={overrideCash}
          onChangeOverrideCash={setOverrideCash}
          overrideNote={overrideNote}
          onChangeOverrideNote={setOverrideNote}
          onAdminOverrideDeliver={() => void handleAdminOverrideDeliver()}
        />
      </aside>

      {/* Standardized Reason Dialog for Reject / Cancel */}
      <ReasonDialog
        isOpen={reasonAction !== null}
        onClose={() => setReasonAction(null)}
        onConfirm={handleConfirmReason}
        orderNumber={order.orderNumber}
        actionType={reasonAction || 'reject'}
        loading={loading}
      />
    </>
  );
};
