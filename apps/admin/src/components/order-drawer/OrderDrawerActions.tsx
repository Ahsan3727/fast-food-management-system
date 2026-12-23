import { OrderStatus } from '@fastfood/shared-types';

interface OrderDrawerActionsProps {
  order: any;
  userRole?: string;
  isAdmin: boolean;
  canManageReady: boolean;
  loading: boolean;
  activeRiders: any[];
  selectedRiderId: string;
  onSelectRider: (id: string) => void;
  onAssignRider: () => void;
  onUnassignRider: () => void;
  onTransitionStatus: (status: OrderStatus) => void;
  onRequestReason: (action: 'reject' | 'cancel') => void;
  showOverride: boolean;
  onSetShowOverride: (open: boolean) => void;
  overrideCash: string;
  onChangeOverrideCash: (val: string) => void;
  overrideNote: string;
  onChangeOverrideNote: (val: string) => void;
  onAdminOverrideDeliver: () => void;
}

export function OrderDrawerActions({
  order,
  userRole,
  isAdmin,
  canManageReady,
  loading,
  activeRiders,
  selectedRiderId,
  onSelectRider,
  onAssignRider,
  onUnassignRider,
  onTransitionStatus,
  onRequestReason,
  showOverride,
  onSetShowOverride,
  overrideCash,
  onChangeOverrideCash,
  overrideNote,
  onChangeOverrideNote,
  onAdminOverrideDeliver,
}: OrderDrawerActionsProps) {
  return (
    <div
      style={{
        padding: 'var(--space-4) var(--space-6)',
        borderTop: '1px solid var(--border)',
        background: 'var(--bg-surface)',
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
      }}
    >
      {order.status === OrderStatus.PLACED && (
        <div style={{ display: 'flex', gap: 10 }}>
          <button
            type="button"
            disabled={loading}
            onClick={() => onTransitionStatus(OrderStatus.ACCEPTED)}
            className="btn btn-primary btn-lg"
            style={{ flex: 1, fontWeight: 700 }}
          >
            Accept Order
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => onRequestReason('reject')}
            className="btn btn-danger btn-lg"
            style={{ padding: '0 20px', fontWeight: 700 }}
          >
            Reject…
          </button>
        </div>
      )}

      {order.status === OrderStatus.ACCEPTED && (
        <button
          type="button"
          disabled={loading}
          onClick={() => onTransitionStatus(OrderStatus.PREPARING)}
          className="btn btn-primary btn-lg"
          style={{ width: '100%', fontWeight: 700 }}
        >
          Start Cooking (Preparing)
        </button>
      )}

      {order.status === OrderStatus.PREPARING && (
        <button
          type="button"
          disabled={loading}
          onClick={() => onTransitionStatus(OrderStatus.READY)}
          className="btn btn-success btn-lg"
          style={{ width: '100%', fontWeight: 700 }}
        >
          Mark Ready for Pickup
        </button>
      )}

      {order.status === OrderStatus.READY && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div
            data-tone="teal"
            style={{
              padding: '10px 14px',
              borderRadius: 'var(--r-md)',
              background: 'var(--b-bg)',
              color: 'var(--b-fg)',
              fontWeight: 600,
              fontSize: 13,
              textAlign: 'center',
            }}
          >
            Finding rider · Waiting for fleet claim…
          </div>
          {canManageReady && activeRiders.length > 0 && (
            <div style={{ display: 'flex', gap: 8 }}>
              <select
                aria-label="Select rider to assign"
                className="input"
                value={selectedRiderId}
                onChange={(e) => onSelectRider(e.target.value)}
                style={{ flex: 1, height: 38 }}
              >
                <option value="">Assign rider manually…</option>
                {activeRiders.map((r: any) => (
                  <option key={r._id} value={r._id}>
                    {r.name} {r.isOnline ? '(Online)' : '(Offline)'}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={loading || !selectedRiderId}
                onClick={onAssignRider}
                className="btn btn-primary btn-sm"
                style={{ fontWeight: 700, padding: '0 14px' }}
              >
                Assign
              </button>
            </div>
          )}
        </div>
      )}

      {order.status === OrderStatus.RIDER_ASSIGNED && canManageReady && (
        <button
          type="button"
          disabled={loading}
          onClick={onUnassignRider}
          className="btn btn-ghost"
          style={{ width: '100%', fontWeight: 600 }}
        >
          Unassign Rider (Return to Ready)
        </button>
      )}

      {order.status === OrderStatus.DELIVERY_FAILED && canManageReady && (
        <div style={{ display: 'flex', gap: 10 }}>
          <button
            type="button"
            disabled={loading}
            onClick={() => onTransitionStatus(OrderStatus.READY)}
            className="btn btn-primary"
            style={{ flex: 1, fontWeight: 700 }}
          >
            Retry Dispatch (Ready)
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => onRequestReason('cancel')}
            className="btn btn-danger"
            style={{ fontWeight: 700 }}
          >
            Cancel Order…
          </button>
        </div>
      )}

      {order.status === OrderStatus.PICKED_UP && isAdmin && (
        <div>
          {!showOverride ? (
            <button
              type="button"
              onClick={() => onSetShowOverride(true)}
              className="btn btn-ghost btn-sm"
              style={{ width: '100%', fontWeight: 600 }}
            >
              Admin Override: Force Mark Delivered
            </button>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: 10, borderRadius: 'var(--r-md)', background: 'var(--bg-sunken)', border: '1px solid var(--border)' }}>
              <div style={{ fontSize: 12, fontWeight: 700 }}>Admin Delivery Override</div>
              <input
                type="number"
                min="0"
                step="0.01"
                className="input"
                value={overrideCash}
                onChange={(e) => onChangeOverrideCash(e.target.value)}
                placeholder="Cash collected (PKR)"
              />
              <input
                type="text"
                className="input"
                value={overrideNote}
                onChange={(e) => onChangeOverrideNote(e.target.value)}
                placeholder="Reason (e.g. customer phone off)"
              />
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  disabled={loading}
                  onClick={onAdminOverrideDeliver}
                  className="btn btn-primary btn-sm"
                  style={{ flex: 1, fontWeight: 700 }}
                >
                  Confirm Delivered
                </button>
                <button
                  type="button"
                  onClick={() => onSetShowOverride(false)}
                  className="btn btn-ghost btn-sm"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {((isAdmin && ['ACCEPTED', 'PREPARING', 'READY', 'RIDER_ASSIGNED'].includes(order.status)) ||
        (userRole === 'staff' && ['ACCEPTED', 'PREPARING', 'READY'].includes(order.status))) && (
        <button
          type="button"
          disabled={loading}
          onClick={() => onRequestReason('cancel')}
          className="btn btn-ghost"
          style={{ width: '100%', color: 'var(--danger)', fontSize: 13 }}
        >
          Cancel Order…
        </button>
      )}
    </div>
  );
}
