import { formatMoneyCompact } from '@fastfood/utils';
import { Icon } from '@/components/Icon';
import styles from '@/screens/OrderDetailScreen.module.css';

interface OrderDetailItemsSectionProps {
  order: any;
  itemsTotal: number;
  deliveryFee: number;
}

export function OrderDetailItemsSection({
  order,
  itemsTotal,
  deliveryFee,
}: OrderDetailItemsSectionProps) {
  return (
    <div className={styles.section}>
      <p className={styles.sectionTitle}>Items</p>

      {order.items?.map((item: any, i: number) => (
        <div key={i} className={styles.itemRow}>
          <div className={styles.itemThumb}>
            {item.image ? (
              <img src={item.image} alt={item.name} className={styles.itemImg} />
            ) : (
              <Icon name="utensils" size={18} style={{ color: 'var(--text-subtle)' }} />
            )}
          </div>
          <div className={styles.itemInfo}>
            <p className={styles.itemName}>
              {item.name} × {item.quantity}
            </p>
            {item.sizeLabel && <p className={styles.itemMeta}>{item.sizeLabel}</p>}
            {item.addOns?.length > 0 && (
              <p className={styles.itemMeta}>+ {item.addOns.join(', ')}</p>
            )}
          </div>
          <span className={styles.itemPrice}>{formatMoneyCompact(item.lineTotalPaisa)}</span>
        </div>
      ))}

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
  );
}
