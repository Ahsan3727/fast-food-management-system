/**
 * OrderDetailScreen — full order view with status tracker, item list,
 * pricing breakdown, reorder, and a proper cancel modal (no prompt()).
 */
import { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { MAX_LINE_QTY } from '@fastfood/shared-types';
import api from '@/lib/api';
import { QK } from '@/api/queryKeys';
import { useAppConfig } from '@/hooks/useAppConfig';
import { useCartStore } from '@/store/cart.store';
import { formatMoneyCompact, formatDateTime } from '@fastfood/utils';
import { Icon } from '@/components/Icon';
import { ConnectionBanner } from '@/components/ConnectionBanner';
import styles from './OrderDetailScreen.module.css';

const STATUS_STEPS = [
  { key: 'PLACED',        label: 'Order Placed',   icon: '📋' },
  { key: 'ACCEPTED',      label: 'Accepted',        icon: '✅' },
  { key: 'PREPARING',     label: 'Preparing',       icon: '👨‍🍳' },
  { key: 'READY',         label: 'Ready',           icon: '🔔' },
  { key: 'RIDER_ASSIGNED',label: 'Rider Assigned',  icon: '🏍️' },
  { key: 'PICKED_UP',     label: 'Picked Up',       icon: '📦' },
  { key: 'DELIVERED',     label: 'Delivered',       icon: '🎉' },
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

  if (isLoading) {
    return (
      <div className={styles.loading}>
        <div className="skeleton" style={{ height: 400, borderRadius: 16 }} />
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

  // ── Reorder ──────────────────────────────────────────────────────────────
  const handleReorder = async () => {
    let itemsList = currentMenuItems;
    if (!itemsList || itemsList.length === 0) {
      try {
        const res = await api.get('/menu');
        itemsList = res.data;
      } catch {
        toast.error('Could not refresh menu items. Please try again.');
        return;
      }
    }

    const menuMap = new Map((itemsList || []).map((m: any) => [m._id, m]));
    let addedCount = 0;
    let skippedCount = 0;

    for (const item of (order.items || [])) {
      const current = menuMap.get(item.menuItemId);
      if (!current || !current.isAvailable || current.stockCount === 0) {
        skippedCount++;
        toast.error(`"${item.name}" is currently unavailable and was skipped`);
        continue;
      }

      let resolvedSize: string | undefined = item.sizeLabel ?? undefined;
      let unitPrice = current.basePrice;
      if (resolvedSize) {
        const matchingSize = current.sizes?.find((s: any) => s.label === resolvedSize);
        if (matchingSize) {
          unitPrice = matchingSize.price;
        } else if (current.sizes?.length > 0) {
          resolvedSize = current.sizes[0].label;
          unitPrice = current.sizes[0].price;
        } else {
          resolvedSize = undefined;
        }
      }

      const validAddOns: string[] = [];
      for (const addOnLabel of (item.addOns || [])) {
        const matchingAddon = current.addOns?.find((a: any) => a.label === addOnLabel);
        if (matchingAddon) {
          validAddOns.push(matchingAddon.label);
          unitPrice += matchingAddon.price;
        }
      }

      const maxQty = current.stockCount != null ? Math.min(MAX_LINE_QTY, current.stockCount) : MAX_LINE_QTY;
      addItem({
        menuItemId:     current._id,
        name:           current.name,
        image:          current.image ?? undefined,
        emoji:          current.emoji ?? undefined,
        sizeLabel:      resolvedSize,
        addOns:         validAddOns,
        unitPricePaisa: unitPrice,
        quantity:       Math.min(item.quantity || 1, Math.max(1, maxQty)),
      });
      addedCount++;
    }

    if (addedCount > 0) {
      toast.success(
        skippedCount > 0
          ? `${addedCount} items added to cart (${skippedCount} unavailable)`
          : 'Items added to cart!'
      );
      navigate('/cart');
    } else {
      toast.error('None of the items from this order are currently available');
    }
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

  // ── Rate Order ───────────────────────────────────────────────────────────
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
      toast.error(err?.response?.data?.message ?? 'Could not submit rating');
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
                  {done ? step.icon : ''}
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
          ❌ Order {order.status.toLowerCase().replace(/_/g, ' ')}
          {(order.cancellationReason || order.rejectionReason || order.failureReason) && (
            <p style={{ margin: '6px 0 0', fontWeight: 500, fontSize: 13 }}>
              {order.cancellationReason || order.rejectionReason || order.failureReason}
            </p>
          )}
        </div>
      )}

      {/* Items */}
      <div className={styles.section}>
        <p className={styles.sectionTitle}>Items</p>

        {order.items?.map((item: any, i: number) => (
          <div key={i} className={styles.itemRow}>
            <div className={styles.itemThumb}>
              {item.image ? (
                <img src={item.image} alt={item.name} className={styles.itemImg} />
              ) : (
                <span>{item.emoji || '🍔'}</span>
              )}
            </div>
            <div className={styles.itemInfo}>
              <p className={styles.itemName}>{item.name} × {item.quantity}</p>
              {item.sizeLabel && (
                <p className={styles.itemMeta}>{item.sizeLabel}</p>
              )}
              {item.addOns?.length > 0 && (
                <p className={styles.itemMeta}>+ {item.addOns.join(', ')}</p>
              )}
            </div>
            <span className={styles.itemPrice}>
              {formatMoneyCompact(item.lineTotalPaisa)}
            </span>
          </div>
        ))}

        {/* Pricing breakdown */}
        <div className={styles.feeRow}>
          <span className={styles.feeLabel}>Subtotal</span>
          <span className={styles.feeAmt}>{formatMoneyCompact(itemsTotal)}</span>
        </div>
        {(order.discountPaisa ?? 0) > 0 && (
          <div className={styles.feeRow}>
            <span className={styles.feeLabel}>
              Promo {order.promoCode ? `(${order.promoCode})` : ''}
            </span>
            <span className={`${styles.feeAmt} ${styles.feeFree}`}>
              -{formatMoneyCompact(order.discountPaisa)}
            </span>
          </div>
        )}
        {(order.loyaltyDiscountPaisa ?? 0) > 0 && (
          <div className={styles.feeRow}>
            <span className={styles.feeLabel}>Loyalty Points</span>
            <span className={`${styles.feeAmt} ${styles.feeFree}`}>
              -{formatMoneyCompact(order.loyaltyDiscountPaisa)}
            </span>
          </div>
        )}
        <div className={styles.feeRow}>
          <span className={styles.feeLabel}>Delivery fee</span>
          <span className={`${styles.feeAmt} ${deliveryFee === 0 ? styles.feeFree : ''}`}>
            {deliveryFee === 0 ? 'FREE' : formatMoneyCompact(deliveryFee)}
          </span>
        </div>
        <div className={styles.totalRow}>
          <span>Total</span>
          <span>{formatMoneyCompact(order.totalPaisa)}</span>
        </div>
      </div>

      {/* Kitchen / Delivery Notes */}
      {order.notes && (
        <div className={styles.section}>
          <p className={styles.sectionTitle}>Instructions</p>
          <p className={styles.address}>{order.notes}</p>
        </div>
      )}

      {/* Rating Summary / Prompt (Delivered orders) */}
      {order.status === 'DELIVERED' && (
        <div className={styles.section}>
          <p className={styles.sectionTitle}>Feedback</p>
          {order.foodRating ? (
            <div style={{ fontSize: 14, color: 'var(--text)' }}>
              <div style={{ fontWeight: 700, marginBottom: 4 }}>
                Food: {'★'.repeat(order.foodRating)}{'☆'.repeat(5 - order.foodRating)}
                {order.riderRating
                  ? ` · Rider: ${'★'.repeat(order.riderRating)}${'☆'.repeat(5 - order.riderRating)}`
                  : ''}
              </div>
              {order.ratingComment && (
                <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>
                  “{order.ratingComment}”
                </p>
              )}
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
          <p className={styles.landmark}>📍 {order.deliveryAddress.landmark}</p>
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
        <button className={styles.reorderBtn} onClick={handleReorder}>
          🔁 Reorder
        </button>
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

      {/* ── Rate order modal ── */}
      {showRate && (
        <>
          <div className={styles.scrim} onClick={() => setShowRate(false)} aria-hidden="true" />
          <div className={styles.modal} role="dialog" aria-modal="true" aria-label="Rate order">
            <div className={styles.modalHandle} />
            <h3 className={styles.modalTitle}>Rate your order</h3>
            <p className={styles.modalSub}>How was the food and delivery?</p>

            <div style={{ marginBottom: 14 }}>
              <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Food quality</div>
              <div style={{ display: 'flex', gap: 8 }}>
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setFoodRating(star)}
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: 10,
                      border: `1.5px solid ${star <= foodRating ? 'var(--action-bg)' : 'var(--border)'}`,
                      background: star <= foodRating ? 'var(--tint-bg)' : 'var(--bg-surface)',
                      color: star <= foodRating ? 'var(--action-bg)' : 'var(--text-subtle)',
                      fontSize: 18,
                      cursor: 'pointer',
                    }}
                  >
                    ★
                  </button>
                ))}
              </div>
            </div>

            {order.riderId && (
              <div style={{ marginBottom: 14 }}>
                <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Rider service</div>
                <div style={{ display: 'flex', gap: 8 }}>
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setRiderRating(star)}
                      style={{
                        width: 40,
                        height: 40,
                        borderRadius: 10,
                        border: `1.5px solid ${star <= riderRating ? 'var(--action-bg)' : 'var(--border)'}`,
                        background: star <= riderRating ? 'var(--tint-bg)' : 'var(--bg-surface)',
                        color: star <= riderRating ? 'var(--action-bg)' : 'var(--text-subtle)',
                        fontSize: 18,
                        cursor: 'pointer',
                      }}
                    >
                      ★
                    </button>
                  ))}
                </div>
              </div>
            )}

            <textarea
              rows={2}
              maxLength={300}
              value={ratingComment}
              onChange={(e) => setRatingComment(e.target.value)}
              placeholder="Optional comment..."
              style={{
                width: '100%',
                padding: 12,
                borderRadius: 10,
                border: '1px solid var(--border)',
                background: 'var(--bg)',
                color: 'var(--text)',
                fontSize: 14,
                marginBottom: 14,
                resize: 'none',
              }}
            />

            <button
              className={styles.trackBtn}
              onClick={() => void handleRate()}
              disabled={submittingRating}
              style={{ marginBottom: 10 }}
            >
              {submittingRating ? 'Submitting…' : 'Submit Rating'}
            </button>
            <button className={styles.keepBtn} onClick={() => setShowRate(false)}>
              Not now
            </button>
          </div>
        </>
      )}

      {/* ── Cancel modal ── */}
      {showCancel && (
        <>
          <div
            className={styles.scrim}
            onClick={() => setShowCancel(false)}
            aria-hidden="true"
          />
          <div className={styles.modal} role="dialog" aria-modal="true">
            <div className={styles.modalHandle} />
            <h3 className={styles.modalTitle}>Cancel Order?</h3>
            <p className={styles.modalSub}>Select a reason</p>

            <div className={styles.reasonList}>
              {CANCEL_REASONS.map(r => (
                <button
                  key={r}
                  className={`${styles.reasonBtn} ${cancelReason === r ? styles.reasonActive : ''}`}
                  onClick={() => setCancelReason(r)}
                >
                  <span className={styles.reasonDot} />
                  {r}
                </button>
              ))}
            </div>

            <button
              className={styles.confirmBtn}
              onClick={handleCancel}
              disabled={cancelling}
            >
              {cancelling ? 'Cancelling…' : 'Confirm Cancellation'}
            </button>
            <button
              className={styles.keepBtn}
              onClick={() => setShowCancel(false)}
            >
              Keep my order
            </button>
          </div>
        </>
      )}
    </div>
  );
}
