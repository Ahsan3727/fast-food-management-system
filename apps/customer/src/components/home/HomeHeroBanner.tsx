import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/Icon';
import { isReducedMotionPreferred, isWebglSupported, scheduleIdleUpgrade } from '@/lib/three-lifecycle';
import styles from './HomeHeroBanner.module.css';

const LazyHomeThreeBurgerStage = lazy(() =>
  import('./HomeThreeBurgerStage').then((m) => ({ default: m.HomeThreeBurgerStage })),
);

interface HomeHeroBannerProps {
  restaurantName?: string;
  onExplore: () => void;
}

/** Signature animated burger hero with zero-LCP-cost idle upgrade to interactive Three.js 3D burger. */
export function HomeHeroBanner({ restaurantName, onExplore }: HomeHeroBannerProps) {
  const layersHostRef = useRef<HTMLSpanElement>(null);
  const [stage3dReady, setStage3dReady] = useState(false);
  const [webglFailed, setWebglFailed] = useState(false);

  useEffect(() => {
    if (isReducedMotionPreferred() || !isWebglSupported()) return;
    return scheduleIdleUpgrade(() => setStage3dReady(true), 900);
  }, []);

  const handleWebglUnavailable = useCallback(() => {
    setWebglFailed(true);
    setStage3dReady(false);
  }, []);

  const handleBounce = () => {
    const host = layersHostRef.current;
    if (!host) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const layers = Array.from(host.children) as HTMLElement[];
    layers.forEach((layer, i) => {
      if (typeof layer.animate !== 'function') return;
      const dy = (i - 2.5) * 9;
      const rot = i % 2 ? 6 : -6;
      layer.animate(
        [
          { transform: 'translateX(-50%)' },
          { transform: `translateX(-50%) translateY(${dy}px) rotate(${rot}deg)` },
          { transform: 'translateX(-50%)' },
        ],
        { duration: 600, easing: 'cubic-bezier(0.3, 1.5, 0.5, 1)' },
      );
    });
  };

  const cssBurgerButton = (
    <button
      type="button"
      className={styles.burgerBtn}
      onClick={handleBounce}
      aria-label="Animate signature burger"
    >
      <div className={styles.burger} aria-hidden="true">
        <span ref={layersHostRef}>
          <i className={`${styles.layer} ${styles.crown}`} />
          <i className={`${styles.layer} ${styles.tomato}`} />
          <i className={`${styles.layer} ${styles.cheese}`} />
          <i className={`${styles.layer} ${styles.lettuce}`} />
          <i className={`${styles.layer} ${styles.patty}`} />
          <i className={`${styles.layer} ${styles.heel}`} />
        </span>
      </div>
    </button>
  );

  return (
    <section className={`ff-row ${styles.hero}`} aria-label="Featured highlight">
      <div className={styles.copy}>
        <span className={styles.eyebrow}>
          <Icon name="flame" size={12} />
          <span>{restaurantName || 'Fresh Kitchen'}</span>
        </span>
        <h2 className={styles.title}>
          Hot. Fresh.
          <br />
          Delivered fast.
        </h2>
        <p className={styles.subtitle}>
          Flame-grilled burgers, crispy fries &amp; chilled drinks at your door.
        </p>
        <button type="button" className={styles.cta} onClick={onExplore}>
          <span>Explore Menu</span>
          <Icon name="right" size={14} />
        </button>
      </div>

      {stage3dReady && !webglFailed ? (
        <Suspense fallback={cssBurgerButton}>
          <LazyHomeThreeBurgerStage onWebglUnavailable={handleWebglUnavailable} />
        </Suspense>
      ) : (
        cssBurgerButton
      )}
    </section>
  );
}
