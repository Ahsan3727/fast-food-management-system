import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { useCartStore } from '@/store/cart.store';

function reducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
  );
}

/**
 * Watches global clicks + cart quantity increases to animate an orb flying
 * along a parabolic arc into the visible Cart control (`CartBar`, bag icon, or `CartPanel`),
 * then triggers a spring bump on that target.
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
    let addedEmoji: string | null = null;
    for (const item of items) {
      const key = `${item.menuItemId}:${item.sizeLabel ?? ''}:${item.addOns.join(',')}`;
      nextMap.set(key, item.quantity);
      if (item.quantity > (prevCountsRef.current.get(key) ?? 0)) {
        addedEmoji = item.emoji || '🍔';
      }
    }
    prevCountsRef.current = nextMap;

    if (!addedEmoji || reducedMotion()) return;
    if (location.pathname === '/cart' || location.pathname === '/checkout') return;

    const rafId = requestAnimationFrame(() => {
      const targets = Array.from(document.querySelectorAll<HTMLElement>('[data-cart-target="true"]'));
      const cartTarget = targets.find((el) => el.getClientRects().length > 0);
      if (!cartTarget) return;

      const bump = () => {
        if (typeof cartTarget.animate !== 'function') return;
        const wide = cartTarget.offsetWidth > 100;
        cartTarget.animate(
          [{ transform: 'scale(1)' }, { transform: `scale(${wide ? 1.05 : 1.24})` }, { transform: 'scale(1)' }],
          { duration: 380, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
        );
      };

      const origin = originRef.current;
      if (!origin || performance.now() - origin.at > 1500) {
        bump();
        return;
      }

      const targetRect = cartTarget.getBoundingClientRect();
      const dx = targetRect.left + targetRect.width / 2 - origin.x;
      const dy = targetRect.top + targetRect.height / 2 - origin.y;

      const orb = document.createElement('div');
      orb.className = 'ff-fly';
      orb.textContent = addedEmoji;
      orb.setAttribute('aria-hidden', 'true');
      orb.style.left = `${origin.x}px`;
      orb.style.top = `${origin.y}px`;
      document.body.appendChild(orb);

      if (typeof orb.animate !== 'function') {
        orb.remove();
        bump();
        return;
      }

      const peakY = Math.min(0, dy) - 72;
      const anim = orb.animate(
        [
          { transform: 'translate(0, 0) scale(1) rotate(0deg)', opacity: 1 },
          { transform: `translate(${dx * 0.48}px, ${peakY}px) scale(1.28) rotate(115deg)`, opacity: 1, offset: 0.46 },
          { transform: `translate(${dx}px, ${dy}px) scale(0.35) rotate(220deg)`, opacity: 0.85 },
        ],
        { duration: 580, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
      );
      anim.onfinish = () => {
        orb.remove();
        bump();
      };
      anim.oncancel = () => {
        orb.remove();
      };
    });

    return () => cancelAnimationFrame(rafId);
  }, [items, location.pathname]);

  return null;
}
