import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import type { TouchEvent } from 'react';
import toast from 'react-hot-toast';
import { MAX_LINE_QTY } from '@fastfood/shared-types';
import { computeDealSavings, formatMoneyCompact } from '@fastfood/utils';
import { useCartStore, lineKey } from '@/store/cart.store';
import { getDealBadgeText } from '@/lib/deals';
import { Icon } from '@/components/Icon';
import { isNative } from '@/lib/platform';
import { isWebglSupported, retainModalSheetForeground } from '@/lib/three-lifecycle';
import type { MenuItem } from './menu/menu.types';
import styles from './ItemDetailSheet.module.css';

const LazyItemThreePlatterStage = lazy(() =>
  import('@/components/menu/ItemThreePlatterStage').then((m) => ({
    default: m.ItemThreePlatterStage,
  })),
);

async function lightHaptic(): Promise<void> {
  if (!isNative()) return;
  try {
    const { Haptics, ImpactStyle } = await import('@capacitor/haptics');
    await Haptics.impact({ style: ImpactStyle.Light });
  } catch {
    /* ignore */
  }
}

export interface ItemDetailContentProps {
  item: MenuItem;
  titleId?: string;
  onClose?: () => void;
  onAdded?: () => void;
  variant?: 'sheet' | 'page';
}

export function ItemDetailContent({ item, titleId, onClose, onAdded, variant = 'sheet' }: ItemDetailContentProps) {
  const { addItem, items: cartItems } = useCartStore();
  const sizes = item.sizes ?? [];
  const addOns = item.addOns ?? [];

  const [selectedSize, setSelectedSize] = useState<string | undefined>(sizes[0]?.label);
  const [selectedAddOns, setSelectedAddOns] = useState<string[]>([]);
  const [qty, setQty] = useState(1);
  const [imgFailed, setImgFailed] = useState(false);
  const [dragY, setDragY] = useState(0);
  const touchStartY = useRef(0);

  const sizePrice = selectedSize
    ? (sizes.find((s) => s.label === selectedSize)?.price ?? item.basePrice)
    : item.basePrice;
  const addOnTotal = selectedAddOns.reduce((sum, label) => sum + (addOns.find((a) => a.label === label)?.price ?? 0), 0);
  const unitPrice = sizePrice + addOnTotal;

  const key = lineKey({ menuItemId: item._id, sizeLabel: selectedSize, addOns: selectedAddOns });
  const alreadyInCart = cartItems.find((i) => lineKey(i) === key)?.quantity ?? 0;
  const maxByStock = item.stockCount != null ? Math.max(0, item.stockCount) : MAX_LINE_QTY;
  const effectiveMax = Math.min(MAX_LINE_QTY, maxByStock);
  const available = item.isAvailable && maxByStock > 0;
  const room = Math.max(0, effectiveMax - alreadyInCart);
  const shownQty = room === 0 ? 0 : Math.min(qty, room);

  const toggleAddOn = (label: string) =>
    setSelectedAddOns((prev) => (prev.includes(label) ? prev.filter((a) => a !== label) : [...prev, label]));

  const handleAdd = async () => {
    if (!available || shownQty < 1) return;
    await lightHaptic();
    addItem({
      menuItemId: item._id,
      name: item.name,
      image: item.image,
      emoji: item.emoji,
      sizeLabel: selectedSize,
      addOns: selectedAddOns,
      unitPricePaisa: unitPrice,
      quantity: shownQty,
    });
    toast.success(`${item.name} added to cart`, {
      style: { background: 'var(--action-bg)', color: 'var(--action-fg)', borderRadius: 10, fontWeight: 700 },
    });
    onAdded?.();
    onClose?.();
  };

  const onDragTouchStart = (e: TouchEvent) => {
    touchStartY.current = e.touches[0].clientY;
  };
  const onDragTouchMove = (e: TouchEvent) => {
    const dy = Math.max(0, e.touches[0].clientY - touchStartY.current);
    setDragY(dy);
  };
  const onDragTouchEnd = (e: TouchEvent) => {
    const dy = e.changedTouches[0].clientY - touchStartY.current;
    setDragY(0);
    if (dy > 60) onClose?.();
  };

  const showImg = !!item.image && !imgFailed;
  const [webglOk, setWebglOk] = useState(() => isWebglSupported());
  const [prefer3d, setPrefer3d] = useState(false);

  useEffect(() => {
    return retainModalSheetForeground();
  }, []);

  const handlePlatterWebglUnavailable = useCallback(() => {
    setWebglOk(false);
    setPrefer3d(false);
  }, []);

  const show3dPlatter = webglOk && (prefer3d || !showImg);
  const baseSavings = computeDealSavings(unitPrice, item.originalPrice);
  const dealBadge = getDealBadgeText(item);
  const ctaLabel = !available
    ? 'Sold out'
    : room === 0
      ? `Limit of ${effectiveMax} reached`
      : `Add to cart · ${formatMoneyCompact(unitPrice * shownQty)}`;

  return (
    <div
      className={styles.sheet}
      style={dragY > 0 ? { transform: `translateY(${dragY}px)`, transition: 'none' } : undefined}
    >
      {onClose && variant === 'sheet' && (
        <button type="button" className={styles.closeBtn} onClick={onClose} aria-label="Close">
          <Icon name="close" size={18} />
        </button>
      )}

      {variant === 'sheet' && (
        <div
          className={styles.dragHandle}
          onTouchStart={onDragTouchStart}
          onTouchMove={onDragTouchMove}
          onTouchEnd={onDragTouchEnd}
          aria-hidden="true"
        >
          <div className={styles.dragPill} />
        </div>
      )}

      <div className={styles.body}>
        <div className={styles.hero}>
          {show3dPlatter ? (
            <Suspense
              fallback={
                <span className={styles.heroEmoji} aria-hidden="true" style={{ color: 'var(--text-subtle)', display: 'grid', placeItems: 'center' }}>
                  <Icon name="utensils" size={44} />
                </span>
              }
            >
              <LazyItemThreePlatterStage
                itemName={item.name}
                isDeal={item.isDeal}
                sizeLabel={selectedSize}
                addOnsCount={selectedAddOns.length}
                onWebglUnavailable={handlePlatterWebglUnavailable}
              />
            </Suspense>
          ) : showImg ? (
            <img src={item.image} alt="" className={styles.heroImg} onError={() => setImgFailed(true)} />
          ) : (
            <span className={styles.heroEmoji} aria-hidden="true" style={{ color: 'var(--text-subtle)', display: 'grid', placeItems: 'center' }}>
              <Icon name="utensils" size={44} />
            </span>
          )}

          {showImg && webglOk && (
            <button
              type="button"
              aria-pressed={prefer3d}
              onClick={() => setPrefer3d((v) => !v)}
              style={{
                position: 'absolute',
                left: 12,
                bottom: 10,
                zIndex: 3,
                border: '1px solid var(--border)',
                borderRadius: 999,
                padding: '4px 10px',
                fontSize: 11,
                fontWeight: 800,
                cursor: 'pointer',
                background: prefer3d ? 'var(--action-bg)' : 'var(--bg-surface)',
                color: prefer3d ? 'var(--action-fg)' : 'var(--text)',
                boxShadow: 'var(--shadow-1)',
              }}
            >
              {prefer3d ? 'Photo' : '3D Platter'}
            </button>
          )}
        </div>

        <div className={styles.titleRow}>
          <h2 id={titleId} className={styles.itemTitle}>{item.name}</h2>
          {!available ? (
            <span className={styles.soldOutBadge}>Sold out</span>
          ) : dealBadge ? (
            <span
              style={{
                flexShrink: 0,
                padding: '3px 9px',
                borderRadius: 'var(--r-pill)',
                background: 'var(--deal-badge-bg)',
                color: 'var(--deal-badge-fg)',
                fontSize: 11,
                fontWeight: 800,
              }}
            >
              {dealBadge}
            </span>
          ) : null}
        </div>

        {(baseSavings || item.isDeal) && (
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginTop: 6 }}>
            <span style={{ fontSize: 16, fontWeight: 800, color: 'var(--action-bg)' }}>
              {formatMoneyCompact(unitPrice)}
            </span>
            {baseSavings && item.originalPrice != null && (
              <>
                <s style={{ fontSize: 13, color: 'var(--deal-strike-fg)' }}>
                  {formatMoneyCompact(item.originalPrice)}
                </s>
                <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--success)' }}>
                  Save {formatMoneyCompact(baseSavings.savingsPaisa)}
                </span>
              </>
            )}
          </div>
        )}

        {((item.ratingCount ?? 0) > 0 || (item.prepTimeMinutes ?? 0) > 0) && (
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 6, fontSize: 12, color: 'var(--text-subtle)', fontWeight: 600 }}>
            {(item.ratingCount ?? 0) > 0 && item.ratingAvg ? (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: 'var(--warning)' }}>
                <Icon name="star" size={12} />
                <span>{Number(item.ratingAvg).toFixed(1)} ({item.ratingCount})</span>
              </span>
            ) : null}
            {(item.prepTimeMinutes ?? 0) > 0 ? <span>~{item.prepTimeMinutes} min prep</span> : null}
            {item.stockCount != null && item.stockCount > 0 && item.stockCount <= 5 ? (
              <span style={{ color: 'var(--warning)' }}>Only {item.stockCount} left</span>
            ) : null}
          </div>
        )}

        {item.description && <p className={styles.description}>{item.description}</p>}

        {sizes.length > 0 && (
          <fieldset className={styles.section}>
            <div className={styles.sectionHead}>
              <legend className={styles.sectionLabel}>Size</legend>
              <span className={styles.sectionHint}>Choose one</span>
            </div>
            <div className={styles.sizeGrid}>
              {sizes.map((s, idx) => {
                const active = selectedSize === s.label;
                const radioId = `size-${item._id}-${idx}`;
                return (
                  <label
                    key={s.label}
                    htmlFor={radioId}
                    aria-label={`${s.label} ${formatMoneyCompact(s.price)}`}
                    className={`${styles.sizeCard} ${active ? styles.sizeCardActive : ''}`}
                  >
                    <input
                      id={radioId}
                      type="radio"
                      name={`size-${item._id}`}
                      className={styles.nativeInput}
                      checked={active}
                      onChange={() => setSelectedSize(s.label)}
                    />
                    <span className={styles.radioDot} aria-hidden="true" />
                    <span className={styles.sizeText}>
                      <span className={styles.sizeLabel}>{s.label}</span>
                      <span className={styles.sizePrice}>{formatMoneyCompact(s.price)}</span>
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>
        )}

        {addOns.length > 0 && (
          <fieldset className={styles.section}>
            <div className={styles.sectionHead}>
              <legend className={styles.sectionLabel}>Add-ons</legend>
              <span className={styles.sectionHint}>Optional</span>
            </div>
            <div className={styles.addOnList}>
              {addOns.map((ao) => {
                const checked = selectedAddOns.includes(ao.label);
                return (
                  <label key={ao.label} className={styles.addOnRow}>
                    <input
                      type="checkbox"
                      className={styles.nativeInput}
                      checked={checked}
                      onChange={() => toggleAddOn(ao.label)}
                    />
                    <span className={`${styles.checkBox} ${checked ? styles.checkBoxOn : ''}`} aria-hidden="true">
                      {checked && <Icon name="check" size={14} />}
                    </span>
                    <span className={styles.addOnLabel}>{ao.label}</span>
                    <span className={styles.addOnPrice}>+{formatMoneyCompact(ao.price)}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>
        )}
      </div>

      <div className={styles.footer}>
        <div className={styles.stepper} role="group" aria-label="Quantity">
          <button
            type="button"
            className={styles.stepperBtn}
            aria-label="Decrease quantity"
            disabled={shownQty <= 1}
            onClick={() => setQty((q) => Math.max(1, q - 1))}
          >
            <Icon name="minus" size={16} />
          </button>
          <span className={styles.stepperCount} aria-live="polite">{shownQty}</span>
          <button
            type="button"
            className={styles.stepperBtn}
            aria-label="Increase quantity"
            disabled={shownQty >= room}
            onClick={() => setQty((q) => Math.min(room, q + 1))}
          >
            <Icon name="plus" size={16} />
          </button>
        </div>

        <button
          type="button"
          className={styles.addToCartBtn}
          disabled={!available || shownQty < 1}
          onClick={handleAdd}
        >
          {ctaLabel}
        </button>
      </div>
    </div>
  );
}