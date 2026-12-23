import { Link } from 'react-router-dom';
import { Icon, type IconName } from '@/components/Icon';
import { OrderStatus } from '@fastfood/shared-types';
import { formatMoneyCompact } from '@fastfood/utils';

const TRACKER_STEPS: { label: string; icon: IconName; stepNumber: number }[] = [
  { label: 'Placed', icon: 'clipboard', stepNumber: 1 },
  { label: 'Accepted', icon: 'check', stepNumber: 2 },
  { label: 'Preparing', icon: 'chef', stepNumber: 3 },
  { label: 'On the way', icon: 'bike', stepNumber: 4 },
  { label: 'Delivered', icon: 'home', stepNumber: 5 },
];

interface TrackStatusDetailsProps {
  orderId?: string;
  order: any;
  statusMeta: any;
  currentStep: number;
  isDeliveryFailed: boolean;
  isTerminal: boolean;
  etaMinsRemaining: number | null;
  otpCode?: string;
  restaurantPhone: string;
}

export function TrackStatusDetails({
  orderId,
  order,
  statusMeta,
  currentStep,
  isDeliveryFailed,
  isTerminal,
  etaMinsRemaining,
  otpCode,
  restaurantPhone,
}: TrackStatusDetailsProps) {
  return (
    <>
      {order.cashException && (
        <div
          style={{
            padding: 14,
            borderRadius: 14,
            marginBottom: 16,
            border: `1px solid ${order.cashException.status === 'open' ? 'var(--warn)' : 'var(--border)'}`,
            background: 'var(--bg-surface)',
          }}
        >
          <div style={{ fontWeight: 700, fontSize: 13, color: 'var(--text)', marginBottom: 4 }}>
            Cash Review ({order.cashException.status === 'open' ? 'Pending Restaurant Confirmation' : 'Resolved'})
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            Expected: {formatMoneyCompact(order.cashException.expectedPaisa ?? 0)} · Offered:{' '}
            {formatMoneyCompact(order.cashException.offeredPaisa ?? 0)}
          </div>
        </div>
      )}

      {isDeliveryFailed && (
        <div
          style={{
            padding: 16,
            borderRadius: 16,
            marginBottom: 16,
            border: '1px solid var(--warn)',
            background: 'var(--warn-bg, rgba(245, 158, 11, 0.12))',
          }}
        >
          <div style={{ fontWeight: 800, fontSize: 15, color: 'var(--warn)', marginBottom: 4 }}>
            Delivery Attempt Delayed
          </div>
          <p style={{ fontSize: 13, color: 'var(--text-muted)', margin: '0 0 10px' }}>
            {order.failureReason ||
              'The rider could not complete delivery yet. Our team can re-dispatch or assist you.'}
          </p>
          <a
            href={`tel:${restaurantPhone}`}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 13,
              fontWeight: 700,
              color: 'var(--action-bg)',
              textDecoration: 'none',
            }}
          >
            <Icon name="phone" size={14} /> Call Restaurant ({restaurantPhone})
          </a>
        </div>
      )}

      {isTerminal ? (
        <div
          style={{
            padding: 16,
            borderRadius: 16,
            marginBottom: 16,
            border: `1px solid ${order.status === OrderStatus.DELIVERED ? 'var(--ok)' : 'var(--bad)'}`,
            background: order.status === OrderStatus.DELIVERED ? 'var(--ok-bg)' : 'var(--bad-bg)',
          }}
        >
          <div
            style={{
              fontWeight: 800,
              fontSize: 15,
              color: order.status === OrderStatus.DELIVERED ? 'var(--ok)' : 'var(--bad)',
              marginBottom: 4,
            }}
          >
            {statusMeta?.label}
          </div>
          {(order.rejectionReason || order.cancellationReason || order.failureReason) && (
            <p style={{ fontSize: 13, color: 'var(--text-muted)', margin: '0 0 10px' }}>
              {order.rejectionReason || order.cancellationReason || order.failureReason}
            </p>
          )}
          <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center' }}>
            <Link
              to={`/orders/${orderId}`}
              style={{ display: 'inline-block', fontSize: 13, fontWeight: 700, color: 'var(--link)', textDecoration: 'none' }}
            >
              {order.status === OrderStatus.DELIVERED ? 'View receipt & rate order →' : 'View order details →'}
            </Link>
            {order.status === OrderStatus.REJECTED && (
              <a
                href={`tel:${restaurantPhone}`}
                style={{ fontSize: 13, fontWeight: 700, color: 'var(--bad)', textDecoration: 'none' }}
              >
                Call Support ({restaurantPhone})
              </a>
            )}
          </div>
        </div>
      ) : etaMinsRemaining ? (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '12px 16px',
            borderRadius: 14,
            background: 'var(--bg-surface)',
            border: '1px solid var(--border)',
            marginBottom: 16,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600 }}>
            <Icon name="clock" size={16} />
            <span>Estimated Delivery</span>
          </div>
          <span style={{ fontWeight: 800, fontSize: 15, color: 'var(--action-bg)' }}>
            {etaMinsRemaining <= 5 ? 'Arriving soon' : `~${etaMinsRemaining} min`}
          </span>
        </div>
      ) : null}

      {otpCode &&
        (order?.status === OrderStatus.PICKED_UP ||
          order?.status === OrderStatus.RIDER_ASSIGNED ||
          order?.status === OrderStatus.READY ||
          order?.status === OrderStatus.PREPARING) && (
          <div
            style={{
              textAlign: 'center',
              border: '2px dashed var(--action-bg)',
              borderRadius: 16,
              padding: 20,
              marginBottom: 16,
              background: 'var(--bg-surface)',
            }}
          >
            <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--action-bg)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Doorstep Delivery Code
            </div>
            <div
              style={{
                fontSize: 40,
                fontWeight: 800,
                letterSpacing: '0.4em',
                paddingLeft: '0.4em',
                fontFamily: 'monospace',
                color: 'var(--text)',
                margin: '8px 0',
              }}
            >
              {otpCode}
            </div>
            <p style={{ fontSize: 12, color: 'var(--text-subtle)', margin: 0 }}>
              Show this code to the rider at delivery. Don&apos;t share it with anyone else.
            </p>
          </div>
        )}

      <div
        style={{
          background: 'var(--bg-surface)',
          border: '1px solid var(--border)',
          borderRadius: 16,
          padding: 20,
          marginBottom: 16,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', position: 'relative', marginBottom: 20 }}>
          <div style={{ position: 'absolute', top: 17, left: '10%', right: '10%', height: 3, background: 'var(--border)', zIndex: 1 }} />

          {TRACKER_STEPS.map((step) => {
            const isCompleted = step.stepNumber <= currentStep;
            const isCurrent = step.stepNumber === currentStep;

            return (
              <div key={step.label} style={{ position: 'relative', zIndex: 2, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, flex: 1 }}>
                <div
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: '50%',
                    background: isCompleted ? 'var(--action-bg)' : 'var(--bg-surface)',
                    border: `2px solid ${isCompleted ? 'var(--action-bg)' : 'var(--border)'}`,
                    color: isCompleted ? 'var(--action-fg)' : 'var(--text-subtle)',
                    display: 'grid',
                    placeItems: 'center',
                    boxShadow: isCurrent ? '0 0 0 5px var(--ring-brand)' : 'none',
                    transition: 'background var(--dur-fast), border-color var(--dur-fast), box-shadow var(--dur-fast)',
                  }}
                >
                  <Icon name={step.icon} size={16} />
                </div>
                <span style={{ fontSize: 11, fontWeight: isCurrent ? 700 : 500, color: isCurrent ? 'var(--text)' : 'var(--text-subtle)', textAlign: 'center' }}>
                  {step.label}
                </span>
              </div>
            );
          })}
        </div>

        <div style={{ padding: 12, borderRadius: 10, background: 'var(--bg-sunken)', border: '1px solid var(--border)' }}>
          <div style={{ fontWeight: 700, fontSize: 13, color: 'var(--text)', marginBottom: 2 }}>
            {statusMeta?.label}
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-subtle)', lineHeight: 1.4 }}>
            {statusMeta?.customerDescription}
          </div>
        </div>
      </div>

      {order?.rider && (
        <div
          style={{
            background: 'var(--bg-surface)',
            border: '1px solid var(--border)',
            borderRadius: 16,
            padding: 16,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 16,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div style={{ width: 44, height: 44, borderRadius: '50%', background: 'var(--bg-sunken)', display: 'grid', placeItems: 'center', fontWeight: 800, fontSize: 16, color: 'var(--action-bg)' }}>
              {order.rider.name?.[0] || 'R'}
            </div>
            <div>
              <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--text)' }}>
                {order.rider.name || 'Assigned Rider'}
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-subtle)' }}>
                {order.rider.vehicleInfo || 'FastFood Delivery Partner'}
              </div>
            </div>
          </div>

          {order.rider.phone && (
            <a
              href={`tel:${order.rider.phone}`}
              style={{
                padding: '8px 14px',
                borderRadius: 10,
                background: 'var(--bg-sunken)',
                border: '1px solid var(--border)',
                color: 'var(--text)',
                fontSize: 13,
                fontWeight: 600,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                textDecoration: 'none',
              }}
            >
              <Icon name="phone" size={14} /> Call
            </a>
          )}
        </div>
      )}
    </>
  );
}
