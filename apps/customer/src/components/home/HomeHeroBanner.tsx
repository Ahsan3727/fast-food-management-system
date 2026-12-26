import { useRef } from 'react';
import { Icon } from '@/components/Icon';
import styles from './HomeHeroBanner.module.css';

interface HomeHeroBannerProps {
  restaurantName?: string;
  onExplore: () => void;
}

/** Signature animated burger hero inspired by APP_PAGES_FEATURES design system. */
export function HomeHeroBanner({ restaurantName, onExplore }: HomeHeroBannerProps) {
  const stackRef = useRef<HTMLDivElement>(null);

  const handleBounce = () => {
    const el = stackRef.current;
    if (!el || typeof el.animate !== 'function') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    el.animate(
      [
        { transform: 'scale(1)' },
        { transform: 'scale(1.09) rotate(-4deg)' },
        { transform: 'scale(1)' },
      ],
      { duration: 360, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
    );
  };

  return (
    <section className={styles.hero} aria-label="Featured highlight">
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

      <button
        type="button"
        className={styles.burgerBtn}
        onClick={handleBounce}
        aria-label="Animate signature burger"
      >
        <div ref={stackRef} className={styles.burger} aria-hidden="true">
          <span>
            <i className={`${styles.layer} ${styles.crown}`} />
            <i className={`${styles.layer} ${styles.tomato}`} />
            <i className={`${styles.layer} ${styles.cheese}`} />
            <i className={`${styles.layer} ${styles.lettuce}`} />
            <i className={`${styles.layer} ${styles.patty}`} />
            <i className={`${styles.layer} ${styles.heel}`} />
          </span>
        </div>
      </button>
    </section>
  );
}
