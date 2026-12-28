import { Icon } from '@/components/Icon';
import styles from '@/screens/OrderDetailScreen.module.css';

interface OrderDetailModalsProps {
  showRate: boolean;
  onCloseRate: () => void;
  foodRating: number;
  onChangeFoodRating: (r: number) => void;
  hasRider: boolean;
  riderRating: number;
  onChangeRiderRating: (r: number) => void;
  ratingComment: string;
  onChangeRatingComment: (c: string) => void;
  submittingRating: boolean;
  onSubmitRate: () => void;
  showCancel: boolean;
  onCloseCancel: () => void;
  cancelReasons: string[];
  cancelReason: string;
  onChangeCancelReason: (r: string) => void;
  cancelling: boolean;
  onConfirmCancel: () => void;
}

export function OrderDetailModals({
  showRate,
  onCloseRate,
  foodRating,
  onChangeFoodRating,
  hasRider,
  riderRating,
  onChangeRiderRating,
  ratingComment,
  onChangeRatingComment,
  submittingRating,
  onSubmitRate,
  showCancel,
  onCloseCancel,
  cancelReasons,
  cancelReason,
  onChangeCancelReason,
  cancelling,
  onConfirmCancel,
}: OrderDetailModalsProps) {
  return (
    <>
      {showRate && (
        <>
          <div className={styles.scrim} onClick={onCloseRate} aria-hidden="true" />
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
                    aria-label={`${star} food star${star > 1 ? 's' : ''}`}
                    onClick={() => onChangeFoodRating(star)}
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: 10,
                      border: `1.5px solid ${star <= foodRating ? 'var(--action-bg)' : 'var(--border)'}`,
                      background: star <= foodRating ? 'var(--tint-bg)' : 'var(--bg-surface)',
                      color: star <= foodRating ? 'var(--action-bg)' : 'var(--text-subtle)',
                      display: 'grid',
                      placeItems: 'center',
                      cursor: 'pointer',
                    }}
                  >
                    <Icon name="star" size={18} style={{ fill: star <= foodRating ? 'currentColor' : 'none' }} />
                  </button>
                ))}
              </div>
            </div>

            {hasRider && (
              <div style={{ marginBottom: 14 }}>
                <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Rider service</div>
                <div style={{ display: 'flex', gap: 8 }}>
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      aria-label={`${star} rider star${star > 1 ? 's' : ''}`}
                      onClick={() => onChangeRiderRating(star)}
                      style={{
                        width: 40,
                        height: 40,
                        borderRadius: 10,
                        border: `1.5px solid ${star <= riderRating ? 'var(--action-bg)' : 'var(--border)'}`,
                        background: star <= riderRating ? 'var(--tint-bg)' : 'var(--bg-surface)',
                        color: star <= riderRating ? 'var(--action-bg)' : 'var(--text-subtle)',
                        display: 'grid',
                        placeItems: 'center',
                        cursor: 'pointer',
                      }}
                    >
                      <Icon name="star" size={18} style={{ fill: star <= riderRating ? 'currentColor' : 'none' }} />
                    </button>
                  ))}
                </div>
              </div>
            )}

            <textarea
              rows={2}
              maxLength={300}
              value={ratingComment}
              onChange={(e) => onChangeRatingComment(e.target.value)}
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
              onClick={onSubmitRate}
              disabled={submittingRating}
              style={{ marginBottom: 10 }}
            >
              {submittingRating ? 'Submitting…' : 'Submit Rating'}
            </button>
            <button className={styles.keepBtn} onClick={onCloseRate}>
              Not now
            </button>
          </div>
        </>
      )}

      {showCancel && (
        <>
          <div className={styles.scrim} onClick={onCloseCancel} aria-hidden="true" />
          <div className={styles.modal} role="dialog" aria-modal="true">
            <div className={styles.modalHandle} />
            <h3 className={styles.modalTitle}>Cancel Order?</h3>
            <p className={styles.modalSub}>Select a reason</p>

            <div className={styles.reasonList}>
              {cancelReasons.map((r) => (
                <button
                  key={r}
                  className={`${styles.reasonBtn} ${cancelReason === r ? styles.reasonActive : ''}`}
                  onClick={() => onChangeCancelReason(r)}
                >
                  <span className={styles.reasonDot} />
                  {r}
                </button>
              ))}
            </div>

            <button className={styles.confirmBtn} onClick={onConfirmCancel} disabled={cancelling}>
              {cancelling ? 'Cancelling…' : 'Confirm Cancellation'}
            </button>
            <button className={styles.keepBtn} onClick={onCloseCancel}>
              Keep my order
            </button>
          </div>
        </>
      )}
    </>
  );
}
