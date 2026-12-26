import toast from 'react-hot-toast';
import { formatMoneyCompact } from '@fastfood/utils';
import { MAX_LINE_QTY } from '@fastfood/shared-types';
import { Icon } from '@/components/Icon';
import type { MenuItem } from '../MenuScreen';
import styles from '../HomeScreen.module.css';

interface HomeFavouriteCardProps {
  item: any;
  cartItems: any[];
  toneIndex?: number;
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

export function HomeFavouriteCard({
  item,
  cartItems,
  toneIndex = 0,
  onSelect,
  onAdd,
}: HomeFavouriteCardProps) {
  const isOutOfStock = !item.isAvailable || item.stockCount === 0;
  const needsOptions = (item.sizes?.length ?? 0) > 0 || (item.addOns?.length ?? 0) > 0;
  const inCart = cartItems
    .filter((c) => c.menuItemId === item._id)
    .reduce((sum, c) => sum + c.quantity, 0);
  const maxAllowed =
    item.stockCount != null ? Math.min(MAX_LINE_QTY, item.stockCount) : MAX_LINE_QTY;
  const toneClass = TONE_CLASSES[toneIndex % TONE_CLASSES.length];

  return (
    <article className={`pressable ff-row ff-stagger ${styles.favCard}`}>
      <button
        type="button"
        onClick={() => onSelect(item as unknown as MenuItem)}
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
            item.emoji || '🍔'
          )}
          {isOutOfStock && <span className={styles.soldOutPill}>Sold out</span>}
          {(item.ratingCount ?? 0) > 0 && item.ratingAvg && (
            <span className={styles.ratingPill}>★ {Number(item.ratingAvg).toFixed(1)}</span>
          )}
        </div>

        <h3 className={styles.favTitle}>{item.name}</h3>
      </button>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginTop: 6,
          paddingLeft: 2,
        }}
      >
        <span style={{ fontWeight: 800, fontSize: 13.5, color: 'var(--action-bg)' }}>
          {needsOptions ? 'from ' : ''}
          {formatMoneyCompact(
            item.sizes?.length > 0
              ? Math.min(item.basePrice, ...item.sizes.map((s: any) => s.price))
              : item.basePrice,
          )}
        </span>

        <button
          type="button"
          disabled={isOutOfStock}
          className={styles.favAddBtn}
          onClick={(e) => {
            e.stopPropagation();
            if (isOutOfStock) return;
            if (needsOptions) {
              onSelect(item as unknown as MenuItem);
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
