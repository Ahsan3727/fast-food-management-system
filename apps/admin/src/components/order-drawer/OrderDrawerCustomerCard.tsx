import { Icon } from '@/components/Icon';
import { formatMoneyCompact } from '@fastfood/utils';
import { OrderDrawerCashBox } from './OrderDrawerCashBox';

interface OrderDrawerCustomerCardProps {
  order: any;
  isAdmin: boolean;
  exceptionNote: string;
  onChangeExceptionNote: (v: string) => void;
  loading: boolean;
  onResolveCashException: (
    resolution: 'accept_shortage' | 'charge_rider' | 'customer_receivable' | 'reverse_cash',
  ) => void;
}

export function OrderDrawerCustomerCard({
  order,
  isAdmin,
  exceptionNote,
  onChangeExceptionNote,
  loading,
  onResolveCashException,
}: OrderDrawerCustomerCardProps) {
  return (
    <div className="card" style={{ padding: 'var(--space-4)' }}>
      <div className="card-title" style={{ marginBottom: 12 }}>Customer Details</div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <div style={{ fontWeight: 700, fontSize: 15, color: 'var(--text)' }}>
            {order.customerName || 'Walk-in Customer'}
          </div>
          {order.customerPhone && (
            <a
              href={`tel:${order.customerPhone}`}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 13,
                color: 'var(--link)',
                textDecoration: 'none',
                marginTop: 4,
                fontWeight: 600,
              }}
            >
              <Icon name="phone" size={14} />
              <span>{order.customerPhone}</span>
            </a>
          )}
        </div>
        <div
          style={{
            padding: '4px 10px',
            borderRadius: 'var(--r-pill)',
            background: 'var(--bg-sunken)',
            fontSize: 11,
            fontWeight: 700,
            color: 'var(--text-muted)',
          }}
        >
          COD · {order.payment?.status ? String(order.payment.status).toUpperCase() : 'PENDING'}
        </div>
      </div>

      {(order.notes || order.failureReason || order.rejectionReason || order.cancellationReason) && (
        <div style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: 6 }}>
          {order.notes && (
            <div style={{ padding: '6px 10px', borderRadius: 'var(--r-sm)', background: 'var(--warning-bg)', color: 'var(--warning)', fontSize: 12, fontWeight: 600 }}>
              Note: {order.notes}
            </div>
          )}
          {(order.failureReason || order.rejectionReason || order.cancellationReason) && (
            <div style={{ padding: '6px 10px', borderRadius: 'var(--r-sm)', background: 'var(--danger-bg)', color: 'var(--danger)', fontSize: 12, fontWeight: 600 }}>
              Reason: {order.failureReason || order.rejectionReason || order.cancellationReason}
            </div>
          )}
        </div>
      )}

      {(order.cashDiscrepancyPaisa ?? order.payment?.cashDiscrepancyPaisa ?? 0) !== 0 && (
        <div style={{ marginTop: 8, padding: '6px 10px', borderRadius: 'var(--r-sm)', background: 'var(--danger-bg)', color: 'var(--danger)', fontSize: 12, fontWeight: 700 }}>
          Cash discrepancy recorded: {formatMoneyCompact(order.cashDiscrepancyPaisa ?? order.payment?.cashDiscrepancyPaisa ?? 0)}
        </div>
      )}

      {isAdmin && (
        <OrderDrawerCashBox
          cashException={order.cashException}
          exceptionNote={exceptionNote}
          onChangeNote={onChangeExceptionNote}
          loading={loading}
          onResolve={onResolveCashException}
        />
      )}
    </div>
  );
}
