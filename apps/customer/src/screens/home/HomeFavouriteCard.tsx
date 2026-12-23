import toast from 'react-hot-toast';
import { formatMoneyCompact } from '@fastfood/utils';
import { MAX_LINE_QTY } from '@fastfood/shared-types';
import { Icon } from '@/components/Icon';
import type { MenuItem } from '../MenuScreen';

interface HomeFavouriteCardProps {
  item: any;
  cartItems: any[];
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

export function HomeFavouriteCard({ item, cartItems, onSelect, onAdd }: HomeFavouriteCardProps) {
  const isOutOfStock = !item.isAvailable || item.stockCount === 0;
  const needsOptions = (item.sizes?.length ?? 0) > 0 || (item.addOns?.length ?? 0) > 0;
  const inCart = cartItems
    .filter((c) => c.menuItemId === item._id)
    .reduce((sum, c) => sum + c.quantity, 0);
  const maxAllowed =
    item.stockCount != null ? Math.min(MAX_LINE_QTY, item.stockCount) : MAX_LINE_QTY;

  return (
    <article
      className="pressable"
      style={{
        background: 'var(--bg-surface)',
        border: '1px solid var(--border)',
        borderRadius: 14,
        padding: 8,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
      }}
    >
      <button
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
        <div
          style={{
            position: 'relative',
            aspectRatio: '4/3',
            borderRadius: 10,
            background: 'var(--bg-sunken)',
            display: 'grid',
            placeItems: 'center',
            fontSize: 40,
            overflow: 'hidden',
            marginBottom: 8,
          }}
        >
          {item.image ? (
            <img
              src={item.image}
              alt={item.name}
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
          ) : (
            item.emoji || '🍔'
          )}
          {isOutOfStock && (
            <span
              style={{
                position: 'absolute',
                top: 6,
                left: 6,
                fontSize: 10,
                fontWeight: 700,
                padding: '2px 6px',
                borderRadius: 999,
                background: 'var(--stone-900)',
                color: 'var(--stone-0)',
              }}
            >
              Sold out
            </span>
          )}
          {(item.ratingCount ?? 0) > 0 && item.ratingAvg && (
            <span
              style={{
                position: 'absolute',
                bottom: 6,
                right: 6,
                fontSize: 10,
                fontWeight: 700,
                padding: '2px 6px',
                borderRadius: 999,
                background: 'var(--bg-surface)',
                color: 'var(--text)',
                border: '1px solid var(--border)',
              }}
            >
              ★ {Number(item.ratingAvg).toFixed(1)}
            </span>
          )}
        </div>

        <h3
          style={{
            fontSize: 14,
            fontWeight: 700,
            color: 'var(--text)',
            margin: '0 0 4px',
            display: '-webkit-box',
            WebkitLineClamp: 2,
            WebkitBoxOrient: 'vertical',
            overflow: 'hidden',
          }}
        >
          {item.name}
        </h3>
      </button>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginTop: 6,
        }}
      >
        <span style={{ fontWeight: 700, fontSize: 13, color: 'var(--action-bg)' }}>
          {needsOptions ? 'from ' : ''}
          {formatMoneyCompact(
            item.sizes?.length > 0
              ? Math.min(item.basePrice, ...item.sizes.map((s: any) => s.price))
              : item.basePrice,
          )}
        </span>

        <button
          disabled={isOutOfStock}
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
          style={{
            width: 38,
            height: 38,
            borderRadius: '50%',
            background: !isOutOfStock ? 'var(--action-bg)' : 'var(--bg-sunken)',
            color: !isOutOfStock ? 'var(--action-fg)' : 'var(--text-subtle)',
            border: 'none',
            display: 'grid',
            placeItems: 'center',
            cursor: !isOutOfStock ? 'pointer' : 'not-allowed',
            transition: 'transform var(--dur-press), background var(--dur-fast)',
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
