/**
 * OrderDetailScreen — full order view with status tracker, item list,
 * pricing breakdown, reorder, and a proper cancel modal (no prompt()).
 */
import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import api from '@/lib/api';
import { QK } from '@/api/queryKeys';
import { useAppConfig } from '@/hooks/useAppConfig';
import { useCartStore } from '@/store/cart.store';
import {
  enqueuePendingRating,
  flushPendingRatings,
  getPendingRating,
} from '@/lib/pending-ratings';
import { reorderOrderItems } from '@/lib/reorder-helper';
import { formatDateTime } from '@fastfood/utils';
import { Icon, type IconName } from '@/components/Icon';
import { ConnectionBanner } from '@/components/ConnectionBanner';
import { Skeleton, SkeletonRow } from '@/components/Skeleton';
import { CustomerPageRefreshButton } from '@/hooks/useAppRefresh';
import { OrderDetailModals } from '@/components/order-detail/OrderDetailModals';
import { OrderDetailItemsSection } from '@/components/order-detail/OrderDetailItemsSection';
import { OrderDetailFavoriteBtn } from '@/components/order-detail/OrderDetailFavoriteBtn';
import styles from './OrderDetailScreen.module.css';

const STATUS_STEPS: Array<{ key: string; label: string; icon: IconName }> = [
  { key: 'PLACED',        label: 'Order Placed',   icon: 'clipboard' },
  { key: 'ACCEPTED',      label: 'Accepted',        icon: 'check' },
  { key: 'PREPARING',     label: 'Preparing',       icon: 'chef' },
  { key: 'READY',         label: 'Ready',           icon: 'bell' },
  { key: 'RIDER_ASSIGNED',label: 'Rider Assigned',  icon: 'bike' },
  { key: 'PICKED_UP',     label: 'Picked Up',       icon: 'package' },
  { key: 'DELIVERED',     label: 'Delivered',       icon: 'home' },
];

const CANCEL_REASONS = [
  'Changed my mind',
  'Order taking too long',
  'Ordered by mistake',
  'Found a better deal elsewhere',
];

export default function OrderDetailScreen() {
  const { id }   = useParams<{ id: string }>();
  const navigate = useNavigate();
  const qc       = useQueryClient();
  const { addItem } = useCartStore();
  const { data: appConfig } = useAppConfig();

  const [showCancel,   setShowCancel  ] = useState(false);
  const [cancelReason, setCancelReason] = useState(CANCEL_REASONS[0]);
  const [cancelling,   setCancelling  ] = useState(false);

  const [showRate,         setShowRate        ] = useState(false);
  const [foodRating,       setFoodRating      ] = useState(5);
  const [riderRating,      setRiderRating     ] = useState(5);
  const [ratingComment,    setRatingComment   ] = useState('');
  const [submittingRating, setSubmittingRating] = useState(false);

  const { data: order, isLoading, isError, refetch } = useQuery({
    queryKey: QK.order(id ?? ''),
    queryFn:  () => api.get(`/orders/${id}`).then(r => r.data),
    enabled: Boolean(id),
    refetchInterval: 8_000,
  });

  // Declared BEFORE the early returns below: hooks must run in the same order on
  // every render. (It used to sit after them, which crashed the screen the moment
  // the order finished loading.)
  const { data: currentMenuItems } = useQuery<any[]>({
    queryKey: QK.menu(),
    queryFn:  () => api.get('/menu').then(r => r.data),
    staleTime: 60_000,
  });

  useEffect(() => {
    void flushPendingRatings().then((n) => {
      if (n > 0 && id) {
        void qc.invalidateQueries({ queryKey: QK.order(id) });
        void qc.invalidateQueries({ queryKey: QK.myOrders });
      }
    });
  }, [id, qc]);

  if (isLoading) {
    return (
      <div className={styles.loading}>
        <div className={styles.header}>
          <button className={styles.back} onClick={() => navigate('/orders')} aria-label="Back"><Icon name="left" size={20} /></button>
          <Skeleton h={20} w={150} />
        </div>
        <div className="app-container" style={{ display: 'grid', gap: 12, paddingTop: 16 }}>
          <Skeleton h={180} r="var(--r-lg)" />
          <div className="card"><SkeletonRow /><SkeletonRow /><SkeletonRow /></div>
        </div>
      </div>
    );
  }
  if (isError || !order) {
    return (
      <div className={styles.loading} style={{ textAlign: 'center', paddingTop: 64 }}>
        <p style={{ marginBottom: 14 }}>{isError ? 'Could not load order details.' : 'Order not found'}</p>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
          {isError && (
            <button
              type="button"
              onClick={() => void refetch()}
              style={{ padding: '10px 18px', borderRadius: 10, border: 'none', background: 'var(--action-bg)', color: 'var(--action-fg)', fontWeight: 700, cursor: 'pointer' }}
            >
              Retry
            </button>
          )}
          <button
            type="button"
            onClick={() => navigate('/orders')}
            style={{ padding: '10px 18px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--bg-surface)', color: 'var(--text)', fontWeight: 600, cursor: 'pointer' }}
          >
            Back to Orders
          </button>
        </div>
      </div>
    );
  }

  const currentStepIdx = STATUS_STEPS.findIndex(s => s.key === order.status);
  const isCancelled    = ['CANCELLED', 'REJECTED', 'DELIVERY_FAILED'].includes(order.status);
  const isActive       = !isCancelled && order.status !== 'DELIVERED';

  // Pricing: prefer API fields, fall back to summing item lines
  const itemsTotal: number =
    order.subtotalPaisa ??
    (order.items?.reduce((s: number, i: any) => s + (i.lineTotalPaisa || 0), 0) ?? 0);
  const deliveryFee: number =
    order.deliveryFeePaisa ?? (itemsTotal >= 100_000 ? 0 : 10_000);

  const handleReorder = async () => {
    const added = await reorderOrderItems({
      orderItems: order.items || [],
      currentMenuItems,
      addItem,
    });
    if (added) navigate('/cart');
  };

  // ── Cancel ───────────────────────────────────────────────────────────────
  const handleCancel = async () => {
    setCancelling(true);
    try {
      await api.post(`/orders/${id}/cancel`, { reason: cancelReason });
      await qc.invalidateQueries({ queryKey: QK.order(id ?? '') });
      await qc.invalidateQueries({ queryKey: QK.myOrders });
      toast.success('Order cancelled');
      setShowCancel(false);
      navigate('/orders');
    } catch (err: any) {
      toast.error(err?.response?.data?.message ?? 'Failed to cancel order');
    } finally {
      setCancelling(false);
    }
  };

  const pendingRating = id ? getPendingRating(id) : null;

  // ── Rate Order (offline-queued fallback) ───────────────────────────────
  const handleRate = async () => {
    setSubmittingRating(true);
    try {
      await api.post(`/orders/${id}/rate`, {
        foodRating,
        riderRating: order.riderId ? riderRating : undefined,
        comment: ratingComment.trim() || undefined,
      });
      await qc.invalidateQueries({ queryKey: QK.order(id ?? '') });
      await qc.invalidateQueries({ queryKey: QK.myOrders });
      await qc.invalidateQueries({ queryKey: QK.menu() });
      toast.success('Thank you for your feedback!');
      setShowRate(false);
    } catch (err: any) {
      if (!err?.response && id) {
        enqueuePendingRating({
          orderId: id,
          foodRating,
          riderRating: order.riderId ? riderRating : undefined,
          comment: ratingComment.trim() || undefined,
        });
        toast('Offline — rating saved and will sync automatically when online.');
        setShowRate(false);
      } else {
        toast.error(err?.response?.data?.message ?? 'Could not submit rating');
      }
    } finally {
      setSubmittingRating(false);
    }
  };

  return (
    <div className={styles.page}>
      <ConnectionBanner />

      {/* Header */}
      <div className={styles.header}>
        <button
          className={styles.back}
          onClick={() => navigate('/orders')}
          aria-label="Back to orders"
        >
          ←
        </button>
        <div>
          <h1>Order #{order.orderNumber}</h1>
          <p className={styles.time}>{formatDateTime(order.createdAt)}</p>
        </div>
        <CustomerPageRefreshButton style={{ marginLeft: 'auto' }} />
      </div>

      {/* Status tracker */}
      {!isCancelled && (
        <div className={styles.tracker}>
          {STATUS_STEPS.map((step, idx) => {
            const done   = idx <= currentStepIdx;
            const active = idx === currentStepIdx;
            return (
              <div key={step.key} className={styles.step}>
                <div
                  className={[
                    styles.stepDot,
                    done   ? styles.stepDone   : '',
                    active ? styles.stepActive : '',
                  ].join(' ')}
                >
                  {done ? <Icon name={step.icon} size={15} /> : null}
                </div>
                <p className={`${styles.stepLabel} ${active ? styles.stepLabelActive : ''}`}>
                  {step.label}
                </p>
                {idx < STATUS_STEPS.length - 1 && (
                  <div
                    className={`${styles.stepLine} ${
                      done && idx < currentStepIdx ? styles.stepLineDone : ''
                    }`}
                  />
                )}
              </div>
            );
          })}
        </div>
      )}

      {isCancelled && (
        <div className={styles.cancelledBanner}>
          Order {order.status.toLowerCase().replace(/_/g, ' ')}
          {(order.cancellationReason || order.rejectionReason || order.failureReason) && (
            <p style={{ margin: '6px 0 0', fontWeight: 500, fontSize: 13 }}>
              {order.cancellationReason || order.rejectionReason || order.failureReason}
            </p>
          )}
        </div>
      )}

      <OrderDetailItemsSection order={order} itemsTotal={itemsTotal} deliveryFee={deliveryFee} />

      {/* Kitchen / Delivery Notes */}
      {order.notes && (
        <div className={styles.section}>
          <p className={styles.sectionTitle}>Instructions</p>
          <p className={styles.address}>{order.notes}</p>
        </div>
      )}

      {/* Rating Summary / Prompt (Delivered orders — IN-04 reads order.rating.*) */}
      {order.status === 'DELIVERED' && (
        <div className={styles.section}>
          <p className={styles.sectionTitle}>Feedback</p>
          {order.rating?.foodRating || order.foodRating ? (
            <div style={{ fontSize: 14, color: 'var(--text)' }}>
              {(() => {
                const fStars = Number(order.rating?.foodRating ?? order.foodRating ?? 0);
                const rStars = Number(order.rating?.riderRating ?? order.riderRating ?? 0);
                const cmt = order.rating?.comment ?? order.ratingComment;
                return (
                  <>
                    <div style={{ fontWeight: 700, marginBottom: 4 }}>
                      Food: {fStars}/5
                      {rStars > 0 ? ` · Rider: ${rStars}/5` : ''}
                    </div>
                    {cmt && (
                      <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>
                        “{cmt}”
                      </p>
                    )}
                  </>
                );
              })()}
            </div>
          ) : pendingRating ? (
            <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
              Rating queued offline ({pendingRating.foodRating}/5) — will sync when online.
            </div>
          ) : (
            <button
              type="button"
              className={styles.trackBtn}
              onClick={() => setShowRate(true)}
            >
              Rate Food & Delivery
            </button>
          )}
        </div>
      )}

      {/* Delivery address */}
      <div className={styles.section}>
        <p className={styles.sectionTitle}>Delivery Address</p>
        <p className={styles.address}>{order.deliveryAddress?.addressLine}</p>
        {order.deliveryAddress?.landmark && (
          <p className={styles.landmark} style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <Icon name="pin" size={13} />
            <span>{order.deliveryAddress.landmark}</span>
          </p>
        )}
      </div>

      {/* Actions */}
      <div className={styles.actions}>
        {isActive && (
          <button
            className={styles.trackBtn}
            onClick={() => navigate(`/orders/${id}/track`)}
          >
            <Icon name="nav" size={18} /> Track Order
          </button>
        )}
        <button className={styles.reorderBtn} onClick={handleReorder} style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
          <Icon name="refresh" size={16} />
          <span>Reorder</span>
        </button>
        <OrderDetailFavoriteBtn
          orderId={id}
          orderStatus={order.status}
          className={styles.reorderBtn}
        />
        {order.status === 'PLACED' ? (
          <button
            className={styles.cancelBtn}
            onClick={() => setShowCancel(true)}
          >
            Cancel Order
          </button>
        ) : (
          isActive && (
            <p style={{ fontSize: 12, color: 'var(--text-muted)', textAlign: 'center', margin: '4px 0' }}>
              Order is being prepared. To request cancellation, please contact the restaurant
              {appConfig?.restaurantPhone ? (
                <> at <a href={`tel:${appConfig.restaurantPhone}`} style={{ color: 'var(--link)', fontWeight: 700 }}>{appConfig.restaurantPhone}</a></>
              ) : ' directly'}.
            </p>
          )
        )}
      </div>

      <OrderDetailModals
        showRate={showRate}
        onCloseRate={() => setShowRate(false)}
        foodRating={foodRating}
        onChangeFoodRating={setFoodRating}
        hasRider={Boolean(order.riderId)}
        riderRating={riderRating}
        onChangeRiderRating={setRiderRating}
        ratingComment={ratingComment}
        onChangeRatingComment={setRatingComment}
        submittingRating={submittingRating}
        onSubmitRate={() => void handleRate()}
        showCancel={showCancel}
        onCloseCancel={() => setShowCancel(false)}
        cancelReasons={CANCEL_REASONS}
        cancelReason={cancelReason}
        onChangeCancelReason={setCancelReason}
        cancelling={cancelling}
        onConfirmCancel={handleCancel}
      />
    </div>
  );
}
