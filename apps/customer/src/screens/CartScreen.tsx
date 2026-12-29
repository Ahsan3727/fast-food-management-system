import { useNavigate } from 'react-router-dom';
import { MAX_LINE_QTY } from '@fastfood/shared-types';
import { useAppConfig } from '@/hooks/useAppConfig';
import { useCartSync } from '@/hooks/useCartSync';
import { computeDelivery } from '@/lib/delivery';
import { useCartStore, lineKey } from '@/store/cart.store';
import { formatMoneyCompact } from '@fastfood/utils';
import { Icon } from '@/components/Icon';
import { ConnectionBanner } from '@/components/ConnectionBanner';
import { CartSummaryFooter } from '@/components/CartSummaryFooter';
import { CustomerPageRefreshButton } from '@/hooks/useAppRefresh';

export default function CartScreen() {
  const navigate = useNavigate();
  const { items, updateQuantity, clear, displayTotalPaisa } = useCartStore();

  const { data: appConfig } = useAppConfig();
  const { menuById, hasUnavailable, hasPriceChange, handleSyncCart } = useCartSync();

  const subtotalPaisa = displayTotalPaisa();
  const delivery = computeDelivery(subtotalPaisa, appConfig);
  const deliveryPaisa = delivery.feePaisa;
  const totalWithDelivery = subtotalPaisa + deliveryPaisa;
  const freeThresholdRemaining = delivery.remainingPaisa;
  const storeClosed = appConfig?.acceptingOrders === false;

  if (items.length === 0) {
    return (
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          minHeight: '100vh',
          background: 'var(--bg)',
          color: 'var(--text)',
          padding: 24,
          textAlign: 'center',
        }}
      >
        <ConnectionBanner />
        <div
          className="ff-float"
          style={{
            width: 80,
            height: 80,
            borderRadius: '50%',
            background: 'var(--tone-2-bg)',
            display: 'grid',
            placeItems: 'center',
            color: 'var(--action-bg)',
            marginBottom: 16,
            boxShadow: 'var(--shadow-1)',
          }}
        >
          <Icon name="bag" size={36} />
        </div>
        <h2 style={{ fontSize: 20, fontWeight: 700, margin: '0 0 6px' }}>Your cart is empty</h2>
        <p style={{ fontSize: 14, color: 'var(--text-muted)', margin: '0 0 24px', maxWidth: 260 }}>
          Add something tasty from the menu and it will show up here.
        </p>
        <button
          onClick={() => navigate('/menu')}
          style={{
            padding: '12px 28px',
            borderRadius: 12,
            background: 'var(--action-bg)',
            color: 'var(--action-fg)',
            fontSize: 14,
            fontWeight: 700,
            border: 'none',
            cursor: 'pointer',
          }}
        >
          Browse Menu
        </button>
      </div>
    );
  }

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        minHeight: '100vh',
        background: 'var(--bg)',
        color: 'var(--text)',
      }}
    >
      <ConnectionBanner />

      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '16px 20px',
          borderBottom: '1px solid var(--border)',
          background: 'var(--bg-surface)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button
            onClick={() => navigate(-1)}
            style={{
              width: 40,
              height: 40,
              borderRadius: '50%',
              background: 'none',
              border: 'none',
              display: 'grid',
              placeItems: 'center',
              color: 'var(--text)',
              cursor: 'pointer',
            }}
            aria-label="Back"
          >
            <Icon name="left" size={20} />
          </button>
          <h1 style={{ fontSize: 18, fontWeight: 800, margin: 0 }}>Cart ({items.length})</h1>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <CustomerPageRefreshButton />
          <button
            onClick={() => {
              if (confirm('Clear all items from your cart?')) clear();
            }}
            style={{
              background: 'none',
              border: 'none',
              color: 'var(--text-subtle)',
              fontSize: 13,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Clear
          </button>
        </div>
      </header>

      <div className="app-container" style={{ flex: 1, overflowY: 'auto' }}>
        {storeClosed && (
          <div style={{ padding: '10px 14px', borderRadius: 12, background: 'var(--bad-bg)', color: 'var(--bad)', fontSize: 13, fontWeight: 600, marginBottom: 12 }}>
            {appConfig?.closedReason || 'Store is currently closed for orders.'}
          </div>
        )}
        {(hasUnavailable || hasPriceChange) && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '10px 14px', borderRadius: 12, background: 'var(--warn-bg)', color: 'var(--warn)', fontSize: 12, fontWeight: 600, marginBottom: 12 }}>
            <span>
              {hasUnavailable
                ? 'Some items in your cart are sold out or unavailable.'
                : 'Menu prices changed since you added these items.'}
            </span>
            <button
              type="button"
              onClick={handleSyncCart}
              style={{ padding: '6px 10px', borderRadius: 8, border: 'none', background: 'var(--action-bg)', color: 'var(--action-fg)', fontSize: 12, fontWeight: 700, cursor: 'pointer', flexShrink: 0 }}
            >
              Sync Cart
            </button>
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column' }}>
          {items.map(item => {
            const key = lineKey(item);
            const lineTotal = item.unitPricePaisa * item.quantity;
            const live = menuById.get(item.menuItemId);
            const maxLineAllowed =
              live?.stockCount != null
                ? Math.min(MAX_LINE_QTY, Math.max(0, live.stockCount))
                : MAX_LINE_QTY;
            const atLimit = item.quantity >= maxLineAllowed;
            const itemUnavailable = Boolean(live && (!live.isAvailable || live.stockCount === 0));

            return (
              <div
                key={key}
                className="ff-row"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  padding: '12px 14px',
                  marginBottom: 8,
                  borderRadius: 16,
                  background: 'var(--bg-surface)',
                  border: '1px solid var(--border)',
                  boxShadow: 'var(--shadow-1)',
                  opacity: itemUnavailable ? 0.65 : 1,
                }}
              >
                <div
                  style={{
                    width: 56,
                    height: 56,
                    borderRadius: 13,
                    background: 'var(--tint-bg)',
                    display: 'grid',
                    placeItems: 'center',
                    fontSize: 26,
                    flexShrink: 0,
                    overflow: 'hidden',
                  }}
                >
                  {item.image ? (
                    <img
                      src={item.image}
                      alt={item.name}
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    />
                  ) : (
                    <Icon name="utensils" size={20} style={{ color: 'var(--text-subtle)' }} />
                  )}
                </div>

                <div style={{ flex: 1, minWidth: 0 }}>
                  <h3 style={{ fontSize: 14, fontWeight: 700, margin: '0 0 2px', color: 'var(--text)' }}>
                    {item.name}
                    {itemUnavailable && (
                      <span style={{ marginLeft: 6, fontSize: 11, color: 'var(--bad)', fontWeight: 700 }}>
                        (Sold out)
                      </span>
                    )}
                  </h3>
                  {item.sizeLabel && (
                    <p style={{ fontSize: 12, color: 'var(--text-subtle)', margin: 0 }}>
                      Size: {item.sizeLabel}
                    </p>
                  )}
                  {item.addOns.length > 0 && (
                    <p style={{ fontSize: 12, color: 'var(--text-subtle)', margin: 0 }}>
                      + {item.addOns.join(', ')}
                    </p>
                  )}
                  <div style={{ fontWeight: 700, fontSize: 13, color: 'var(--action-bg)', marginTop: 4 }}>
                    {formatMoneyCompact(lineTotal)}
                  </div>
                </div>

                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    border: '1px solid var(--border)',
                    borderRadius: 999,
                    background: 'var(--bg-sunken)',
                    height: 42,
                    padding: '0 4px',
                    flexShrink: 0,
                  }}
                >
                  <button
                    onClick={() => updateQuantity(key, -1)}
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: '50%',
                      border: 'none',
                      background: 'none',
                      color: item.quantity === 1 ? 'var(--bad)' : 'var(--text)',
                      display: 'grid',
                      placeItems: 'center',
                      cursor: 'pointer',
                    }}
                    title={item.quantity === 1 ? 'Remove item' : 'Decrease quantity'}
                    aria-label={item.quantity === 1 ? 'Remove item' : 'Decrease quantity'}
                  >
                    <Icon name={item.quantity === 1 ? 'trash' : 'minus'} size={15} />
                  </button>

                  <span style={{ minWidth: 26, textAlign: 'center', fontWeight: 700, fontSize: 14 }}>
                    {item.quantity}
                  </span>

                  <button
                    disabled={atLimit}
                    onClick={() => updateQuantity(key, 1)}
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: '50%',
                      border: 'none',
                      background: 'none',
                      color: atLimit ? 'var(--text-subtle)' : 'var(--text)',
                      display: 'grid',
                      placeItems: 'center',
                      cursor: atLimit ? 'not-allowed' : 'pointer',
                    }}
                    title={atLimit ? `Max ${maxLineAllowed}` : 'Increase quantity'}
                    aria-label="Increase quantity"
                  >
                    <Icon name="plus" size={15} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <CartSummaryFooter
          subtotalPaisa={subtotalPaisa}
          deliveryPaisa={deliveryPaisa}
          deliveryProgress={delivery.progress}
          freeThresholdRemaining={freeThresholdRemaining}
          totalWithDelivery={totalWithDelivery}
          hasUnavailable={hasUnavailable}
          storeClosed={storeClosed}
          onCheckout={() => navigate('/checkout')}
        />
      </div>
    </div>
  );
}