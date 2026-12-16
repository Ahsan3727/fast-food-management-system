import { useNavigate } from 'react-router-dom';
import { useAppConfig } from '@/hooks/useAppConfig';
import { computeDelivery } from '@/lib/delivery';
import { useCartStore, lineKey } from '@/store/cart.store';
import { formatMoneyCompact } from '@fastfood/utils';
import { Icon } from '@/components/Icon';
import { ConnectionBanner } from '@/components/ConnectionBanner';

export default function CartScreen() {
  const navigate = useNavigate();
  const { items, updateQuantity, clear, displayTotalPaisa } = useCartStore();

  const { data: appConfig } = useAppConfig();

  const subtotalPaisa = displayTotalPaisa();
  // Same rule as before (free when subtotal >= threshold, fallbacks if config is
  // missing), now shared with the menu's free-delivery strip.
  const delivery = computeDelivery(subtotalPaisa, appConfig);
  const deliveryPaisa = delivery.feePaisa;
  const totalWithDelivery = subtotalPaisa + deliveryPaisa;
  const freeThresholdRemaining = delivery.remainingPaisa;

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
          style={{
            width: 80,
            height: 80,
            borderRadius: '50%',
            background: 'var(--bg-sunken)',
            display: 'grid',
            placeItems: 'center',
            color: 'var(--action-bg)',
            marginBottom: 16,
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
      {/* Network Connectivity Banner */}
      <ConnectionBanner />

      {/* Top Header */}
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
      </header>

      {/* Main item list */}
      <div className="app-container" style={{ flex: 1, overflowY: 'auto' }}>
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          {items.map(item => {
            const key = lineKey(item);
            const lineTotal = item.unitPricePaisa * item.quantity;
            return (
              <div
                key={key}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  padding: '14px 0',
                  borderBottom: '1px solid var(--border)',
                }}
              >
                {/* Image/Emoji Tile */}
                <div
                  style={{
                    width: 56,
                    height: 56,
                    borderRadius: 12,
                    background: 'var(--bg-sunken)',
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
                    item.emoji || 'üçî'
                  )}
                </div>

                {/* Details */}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <h3 style={{ fontSize: 14, fontWeight: 700, margin: '0 0 2px', color: 'var(--text)' }}>
                    {item.name}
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

                {/* Quantity Stepper */}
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
                    onClick={() => updateQuantity(key, 1)}
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: '50%',
                      border: 'none',
                      background: 'none',
                      color: 'var(--text)',
                      display: 'grid',
                      placeItems: 'center',
                      cursor: 'pointer',
                    }}
                    aria-label="Increase quantity"
                  >
                    <Icon name="plus" size={15} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Pricing breakdown card */}
        <div
          style={{
            marginTop: 20,
            background: 'var(--bg-surface)',
            border: '1px solid var(--border)',
            borderRadius: 14,
            padding: 16,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: 'var(--text-muted)', marginBottom: 8 }}>
            <span>Subtotal</span>
            <span style={{ fontWeight: 600, color: 'var(--text)' }}>{formatMoneyCompact(subtotalPaisa)}</span>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: 'var(--text-muted)', marginBottom: 8 }}>
            <span>Delivery fee</span>
            <span style={{ fontWeight: 600, color: deliveryPaisa === 0 ? 'var(--ok)' : 'var(--text)' }}>
              {deliveryPaisa === 0 ? 'FREE' : formatMoneyCompact(deliveryPaisa)}
            </span>
          </div>

          {/* Free delivery progress */}
          {deliveryPaisa > 0 && (
            <div style={{ marginTop: 8, marginBottom: 12 }}>
              <div
                style={{
                  height: 6,
                  borderRadius: 3,
                  background: 'var(--bg-sunken)',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    height: '100%',
                    width: `${delivery.progress * 100}%`,
                    background: 'var(--action-bg)',
                    borderRadius: 3,
                  }}
                />
              </div>
              <p style={{ fontSize: 12, color: 'var(--text-subtle)', margin: '6px 0 0' }}>
                Add {formatMoneyCompact(freeThresholdRemaining)} more for free delivery
              </p>
            </div>
          )}

          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: 16,
              fontWeight: 800,
              paddingTop: 12,
              borderTop: '1px solid var(--border)',
              marginTop: 8,
              color: 'var(--text)',
            }}
          >
            <span>Total (est.)</span>
            <span style={{ color: 'var(--action-bg)' }}>{formatMoneyCompact(totalWithDelivery)}</span>
          </div>

          <p style={{ fontSize: 11, color: 'var(--text-subtle)', margin: '8px 0 0', lineHeight: 1.4 }}>
            Final price and delivery confirmed at checkout.
          </p>
        </div>
      </div>

      {/* Footer Checkout button */}
      <div
        style={{
          padding: '12px 16px calc(12px + env(safe-area-inset-bottom, 0px))',
          background: 'var(--bg-surface)',
          borderTop: '1px solid var(--border)',
          boxShadow: 'var(--shadow-nav)',
        }}
      >
        <button
          onClick={() => navigate('/checkout')}
          style={{
            width: '100%',
            maxWidth: 688,
            margin: '0 auto',
            height: 52,
            borderRadius: 12,
            background: 'var(--action-bg)',
            color: 'var(--action-fg)',
            fontSize: 15,
            fontWeight: 700,
            border: 'none',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            cursor: 'pointer',
          }}
        >
          <span>Proceed to Checkout ∑ {formatMoneyCompact(totalWithDelivery)}</span>
          <Icon name="right" size={16} />
        </button>
      </div>
    </div>
  );
}
