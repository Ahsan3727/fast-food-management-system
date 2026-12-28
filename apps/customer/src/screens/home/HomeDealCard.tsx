import toast from 'react-hot-toast';
import { computeDealSavings, formatMoneyCompact } from '@fastfood/utils';
import { MAX_LINE_QTY } from '@fastfood/shared-types';
import { Icon } from '@/components/Icon';
import { getDealBadgeText } from '@/lib/deals';
import { minDisplayPrice } from '../menu/menu.utils';
import type { MenuItem } from '../MenuScreen';
import styles from '../HomeScreen.module.css';

interface HomeDealCardProps {
  item: MenuItem;
  cartItems: any[];
  toneIndex?: number;
  dealsCategoryId?: string;
  onSelect: (item: MenuItem) => void;
  onAdd: (payload: {
    menuItemId: string;
    name: string;
    image?: string;
    emoji?: string;
    addOns: never[];
    unitPricePaisa: number;
    quantity: number;
  }) => void;
}

const TONE_CLASSES = [styles.tone0, styles.tone1, styles.tone2, styles.tone3];

export function HomeDealCard({
  item,
  cartItems,
  toneIndex = 0,
  dealsCategoryId,
  onSelect,
  onAdd,
}: HomeDealCardProps) {
  const isOutOfStock = !item.isAvailable || item.stockCount === 0;
  const needsOptions = (item.sizes?.length ?? 0) > 0 || (item.addOns?.length ?? 0) > 0;
  const inCart = cartItems
    .filter((c) => c.menuItemId === item._id)
    .reduce((sum, c) => sum + c.quantity, 0);
  const maxAllowed =
    item.stockCount != null ? Math.min(MAX_LINE_QTY, item.stockCount) : MAX_LINE_QTY;
  const toneClass = TONE_CLASSES[toneIndex % TONE_CLASSES.length];
  const displayPrice = minDisplayPrice(item);
  const savings = computeDealSavings(displayPrice, item.originalPrice);
  const badgeText = getDealBadgeText(item, dealsCategoryId);

  return (
    <article className={`pressable ff-row ff-stagger ${styles.favCard}`}>
      <button
        type="button"
        onClick={() => onSelect(item)}
        style={{
          background: 'none',
          border: 'none',
          padding: 0,
          textAlign: 'left',
          cursor: 'pointer',
          width: '100%',
        }}
      >
        <div className={`${styles.favThumb} ${toneClass}`}>
          {item.image ? (
            <img
              src={item.image}
              alt={item.name}
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
          ) : (
            <Icon name="utensils" size={26} style={{ color: 'var(--text-subtle)' }} />
          )}
          {isOutOfStock ? (
            <span className={styles.soldOutPill}>Sold out</span>
          ) : (
            badgeText && (
              <span className={styles.dealBadgePill}>
                {badgeText}
              </span>
            )
          )}
          {(item.ratingCount ?? 0) > 0 && item.ratingAvg && (
            <span className={styles.ratingPill} style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
              <Icon name="star" size={10} />
              <span>{Number(item.ratingAvg).toFixed(1)}</span>
            </span>
          )}
        </div>

        <h3 className={styles.favTitle}>{item.name}</h3>
        {item.description && <p className={styles.dealDesc}>{item.description}</p>}
      </button>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 6,
          marginTop: 6,
          paddingLeft: 2,
        }}
      >
        <div className={styles.dealPriceRow}>
          <span className={styles.dealPriceNow}>
            {needsOptions && (item.sizes?.length ?? 0) > 0 ? 'from ' : ''}
            {formatMoneyCompact(displayPrice)}
          </span>
          {savings && item.originalPrice != null && (
            <s
              className={styles.dealPriceStrike}
              aria-label={`Was ${formatMoneyCompact(item.originalPrice)}`}
            >
              {formatMoneyCompact(item.originalPrice)}
            </s>
          )}
        </div>

        <button
          type="button"
          disabled={isOutOfStock}
          className={styles.favAddBtn}
          onClick={(e) => {
            e.stopPropagation();
            if (isOutOfStock) return;
            if (needsOptions) {
              onSelect(item);
              return;
            }
            if (inCart >= maxAllowed) {
              toast.error(`Maximum ${maxAllowed} available`);
              return;
            }
            onAdd({
              menuItemId: item._id,
              name: item.name,
              image: item.image,
              emoji: item.emoji,
              addOns: [],
              unitPricePaisa: item.basePrice,
              quantity: 1,
            });
            toast.success(`${item.name} added`);
          }}
          title={!isOutOfStock ? 'Add to cart' : 'Sold out'}
          aria-label={`Add ${item.name}`}
        >
          <Icon name="plus" size={16} />
        </button>
      </div>
    </article>
  );
}
