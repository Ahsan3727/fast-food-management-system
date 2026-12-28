import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { useCartStore } from '@/store/cart.store';

const SPARK_COLORS = ['#f97316', '#fbbf24', '#cde88e', '#fff7ed', '#d1c5f0'];

interface FlightItem {
  initial: string;
  image?: string;
  qtyDelta: number;
}

function isReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
  );
}

function isInViewport(el: HTMLElement): boolean {
  if (el.getClientRects().length === 0) return false;
  const r = el.getBoundingClientRect();
  const vw = window.innerWidth || 1024;
  const vh = window.innerHeight || 768;
  return r.width > 0 && r.height > 0 && r.bottom > 4 && r.top < vh - 4 && r.right > 4 && r.left < vw - 4;
}

function findVisibleBagTarget(): HTMLElement | null {
  const bags = Array.from(document.querySelectorAll<HTMLElement>('[data-cart-bag="true"]'));
  const visibleBag = bags.find(isInViewport);
  if (visibleBag) return visibleBag;

  const fallbacks = Array.from(document.querySelectorAll<HTMLElement>('[data-cart-target="true"]'));
  return fallbacks.find(isInViewport) ?? fallbacks.find((el) => el.getClientRects().length > 0) ?? null;
}

function triggerBagCatch(target: HTMLElement, qtyDelta: number): void {
  const rect = target.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;

  // Expanding glow ripple around cart bag
  const ripple = document.createElement('div');
  ripple.className = 'ff-bag-ripple';
  ripple.setAttribute('aria-hidden', 'true');
  ripple.style.left = `${cx}px`;
  ripple.style.top = `${cy}px`;
  document.body.appendChild(ripple);
  if (typeof ripple.animate === 'function') {
    const rAnim = ripple.animate(
      [
        { transform: 'scale(0.45)', opacity: 0.9 },
        { transform: 'scale(2.25)', opacity: 0 },
      ],
      { duration: 520, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
    );
    rAnim.onfinish = () => ripple.remove();
    rAnim.oncancel = () => ripple.remove();
  } else {
    ripple.remove();
  }

  // Rising +N pill above bag
  const plus = document.createElement('div');
  plus.className = 'ff-bag-plus';
  plus.textContent = `+${qtyDelta}`;
  plus.setAttribute('aria-hidden', 'true');
  plus.style.left = `${cx}px`;
  plus.style.top = `${cy - 14}px`;
  document.body.appendChild(plus);
  if (typeof plus.animate === 'function') {
    const pAnim = plus.animate(
      [
        { transform: 'translate(-50%, 0) scale(0.6)', opacity: 0 },
        { transform: 'translate(-50%, -14px) scale(1.12)', opacity: 1, offset: 0.25 },
        { transform: 'translate(-50%, -34px) scale(0.95)', opacity: 0 },
      ],
      { duration: 760, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
    );
    pAnim.onfinish = () => plus.remove();
    pAnim.oncancel = () => plus.remove();
  } else {
    plus.remove();
  }

  // Weighted squash -> spring catch wobble on cart bag target
  if (typeof target.animate === 'function') {
    target.animate(
      [
        { transform: 'scale(1) translateY(0) rotate(0deg)' },
        { transform: 'scale(0.84, 1.12) translateY(5px) rotate(6deg)', offset: 0.28 },
        { transform: 'scale(1.24, 0.9) translateY(-4px) rotate(-8deg)', offset: 0.62 },
        { transform: 'scale(1) translateY(0) rotate(0deg)' },
      ],
      { duration: 540, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
    );
  }
}

function spawnSparkTrail(
  startX: number,
  startY: number,
  dx: number,
  apexY: number,
  dy: number,
): void {
  const stops = [0.22, 0.36, 0.5, 0.64, 0.78];
  stops.forEach((t, idx) => {
    const spark = document.createElement('span');
    spark.className = 'ff-fly-spark';
    spark.setAttribute('aria-hidden', 'true');
    spark.style.background = SPARK_COLORS[idx % SPARK_COLORS.length];

    // Sample quadratic-style arc point matching orb flight
    const px = startX + dx * t;
    const oneMinusT = 1 - t;
    const py = startY + (2 * oneMinusT * t * apexY + t * t * dy);
    spark.style.left = `${px}px`;
    spark.style.top = `${py}px`;
    spark.style.opacity = '0';
    document.body.appendChild(spark);

    if (typeof spark.animate !== 'function') {
      spark.remove();
      return;
    }

    const driftX = (idx % 2 === 0 ? -1 : 1) * (10 + idx * 4);
    const sAnim = spark.animate(
      [
        { transform: 'scale(0.3) translate(0, 0)', opacity: 0 },
        { transform: 'scale(1.25) translate(0, -4px)', opacity: 0.95, offset: 0.3 },
        { transform: `scale(0.1) translate(${driftX}px, 18px)`, opacity: 0 },
      ],
      {
        duration: 540,
        delay: 240 + idx * 140,
        easing: 'ease-out',
      },
    );
    sAnim.onfinish = () => spark.remove();
    sAnim.oncancel = () => spark.remove();
  });
}

function launchSlowMoBagFlight(
  originX: number,
  originY: number,
  target: HTMLElement,
  item: FlightItem,
): void {
  const targetRect = target.getBoundingClientRect();
  const dx = targetRect.left + targetRect.width / 2 - originX;
  const dy = targetRect.top + targetRect.height / 2 - originY;
  const apexY = Math.min(0, dy) - 96;

  const orb = document.createElement('div');
  orb.className = 'ff-fly-orb';
  orb.setAttribute('aria-hidden', 'true');
  orb.style.left = `${originX}px`;
  orb.style.top = `${originY}px`;

  if (item.image) {
    const img = document.createElement('img');
    img.src = item.image;
    img.alt = '';
    img.className = 'ff-fly-img';
    orb.appendChild(img);
  } else {
    orb.textContent = item.initial;
  }

  const badge = document.createElement('span');
  badge.className = 'ff-fly-badge';
  badge.textContent = `+${item.qtyDelta}`;
  orb.appendChild(badge);

  document.body.appendChild(orb);

  if (typeof orb.animate !== 'function') {
    orb.remove();
    triggerBagCatch(target, item.qtyDelta);
    return;
  }

  spawnSparkTrail(originX, originY, dx, apexY, dy);

  const anim = orb.animate(
    [
      { transform: 'translate(0, 0) scale(0.65) rotate(0deg)', opacity: 0.9 },
      { transform: 'translate(0, -24px) scale(1.48) rotate(-10deg)', opacity: 1, offset: 0.22 },
      {
        transform: `translate(${dx * 0.45}px, ${apexY}px) scale(1.22) rotate(130deg)`,
        opacity: 1,
        offset: 0.56,
      },
      {
        transform: `translate(${dx * 0.88}px, ${dy - 14}px) scale(0.68) rotate(300deg)`,
        opacity: 0.98,
        offset: 0.88,
      },
      { transform: `translate(${dx}px, ${dy}px) scale(0.28) rotate(360deg)`, opacity: 0.75 },
    ],
    { duration: 1250, easing: 'cubic-bezier(0.22, 0.85, 0.3, 1)' },
  );

  anim.onfinish = () => {
    orb.remove();
    triggerBagCatch(target, item.qtyDelta);
  };
  anim.oncancel = () => {
    orb.remove();
  };
}

/**
 * Watches global pointer clicks + Zustand cart increments to fly the added item
 * in smooth slow motion along a sparkling Ember arc right into the visible Cart Bag,
 * complete with ripple shockwave and bag gulp bounce.
 */
export function CartFlyController() {
  const location = useLocation();
  const items = useCartStore((s) => s.items);
  const prevCountsRef = useRef<Map<string, number>>(
    new Map(items.map((i) => [`${i.menuItemId}:${i.sizeLabel ?? ''}:${i.addOns.join(',')}`, i.quantity])),
  );
  const originRef = useRef<{ x: number; y: number; at: number } | null>(null);

  useEffect(() => {
    const captureOrigin = (e: Event) => {
      const target = e.target as HTMLElement | null;
      const btn = target?.closest?.('button');
      if (!btn) return;
      const rect = btn.getBoundingClientRect();
      originRef.current = {
        x: rect.left + rect.width / 2,
        y: rect.top + rect.height / 2,
        at: performance.now(),
      };
    };
    document.addEventListener('pointerdown', captureOrigin, true);
    document.addEventListener('click', captureOrigin, true);
    return () => {
      document.removeEventListener('pointerdown', captureOrigin, true);
      document.removeEventListener('click', captureOrigin, true);
    };
  }, []);

  useEffect(() => {
    const nextMap = new Map<string, number>();
    let added: FlightItem | null = null;
    for (const item of items) {
      const key = `${item.menuItemId}:${item.sizeLabel ?? ''}:${item.addOns.join(',')}`;
      nextMap.set(key, item.quantity);
      const delta = item.quantity - (prevCountsRef.current.get(key) ?? 0);
      if (delta > 0) {
        const ch = item.name?.trim().charAt(0).toUpperCase();
        added = { initial: ch || '+', image: item.image, qtyDelta: delta };
      }
    }
    prevCountsRef.current = nextMap;

    if (!added || isReducedMotion()) return;
    if (location.pathname === '/cart' || location.pathname === '/checkout') return;

    const flight = added;
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        const target = findVisibleBagTarget();
        if (!target) return;

        const origin = originRef.current;
        if (!origin || performance.now() - origin.at > 1800) {
          triggerBagCatch(target, flight.qtyDelta);
          return;
        }
        launchSlowMoBagFlight(origin.x, origin.y, target, flight);
      });
    });

    return () => {
      cancelAnimationFrame(raf1);
      if (raf2) cancelAnimationFrame(raf2);
    };
  }, [items, location.pathname]);

  return null;
}
