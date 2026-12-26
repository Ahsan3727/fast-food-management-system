import { useNavigate } from 'react-router-dom';
import { useCartStore } from '@/store/cart.store';
import { formatMoneyCompact } from '@fastfood/utils';
import { Icon } from '@/components/Icon';

export default function CartBar() {
  const navigate = useNavigate();
  const { totalItems, displayTotalPaisa } = useCartStore();
  const count = totalItems();
  const total = displayTotalPaisa();

  if (count === 0) return null;

  return (
    <div
      style={{
        padding: '0 16px 8px',
        position: 'sticky',
        bottom: 'calc(var(--nav-h, 56px) + 12px + env(safe-area-inset-bottom, 0px))',
        zIndex: 15,
        animation: 'cartRise var(--dur-base, 240ms) var(--ease, cubic-bezier(0.2, 0, 0, 1))',
      }}
    >
      <button
        type="button"
        data-cart-target="true"
        onClick={() => navigate('/cart')}
        style={{
          width: '100%',
          maxWidth: 460,
          margin: '0 auto',
          minHeight: 52,
          padding: '0 18px',
          borderRadius: 'var(--pill-radius, 999px)',
          background: 'var(--cta-dark-bg)',
          color: 'var(--cta-dark-fg)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          border: 'none',
          boxShadow: 'var(--shadow-3)',
          fontWeight: 700,
          fontSize: 14.5,
          cursor: 'pointer',
          transition: 'transform var(--dur-press, 100ms) ease',
        }}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
          <span
            data-cart-bag="true"
            style={{
              width: 28,
              height: 28,
              borderRadius: '50%',
              background: 'var(--action-bg)',
              color: 'var(--action-fg)',
              display: 'grid',
              placeItems: 'center',
              flexShrink: 0,
            }}
          >
            <Icon name="bag" size={15} />
          </span>
          <span>
            {count} {count === 1 ? 'item' : 'items'} · {formatMoneyCompact(total)}
          </span>
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <span>View Cart</span>
          <Icon name="right" size={16} />
        </span>
      </button>
    </div>
  );
}
