import { useEffect, useId, useState } from 'react';
import './FoodLoader.css';

export const DEFAULT_LOADER_HINTS = ['Firing up the grill', 'Stacking fresh layers', 'Almost ready'];

interface FoodLoaderProps {
  /** Visible + screen-reader status text */
  label?: string;
  /** Rotating visual sub-lines (paused under reduced-motion) */
  hints?: string[];
  /** Fill standalone viewport (boot / Suspense fallback) */
  full?: boolean;
  /** Fill remaining flex column height under an active page header */
  fill?: boolean;
  size?: 'sm' | 'md' | 'lg';
  /** Show the two-stage Ember indeterminate progress bar */
  showBar?: boolean;
  /** Wait 150ms before appearing so ultra-fast inline reloads don't flicker */
  delayed?: boolean;
  /** Show subtle FastFood brand badge above the burger stage */
  brandMark?: boolean;
  /** Friendly copy shown when loading exceeds `slowAfterMs` */
  slowHint?: string;
  slowAfterMs?: number;
}

/**
 * Gourmet burger-stack loader: ambient Ember aura, impact-synced ground shadow,
 * grill-marked patty, curved cheese melt with tomato accent, and steamed crown bun.
 * Pure CSS + SVG (zero runtime JS animation dependencies) with reduced-motion support.
 */
export function FoodLoader({
  label = 'Loading…',
  hints = DEFAULT_LOADER_HINTS,
  full = false,
  fill = false,
  size = 'md',
  showBar = true,
  delayed = false,
  brandMark = false,
  slowHint = 'Still connecting — hang tight…',
  slowAfterMs = 6000,
}: FoodLoaderProps) {
  const labelId = useId();
  const [hintIdx, setHintIdx] = useState(0);
  const [isSlow, setIsSlow] = useState(false);

  const hintsKey = hints.join('|');
  useEffect(() => {
    setHintIdx(0);
    setIsSlow(false);
    const reduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const hintTimer =
      !reduced && hints.length >= 2
        ? window.setInterval(() => setHintIdx((i) => (i + 1) % hints.length), 2400)
        : null;
    const slowTimer =
      slowAfterMs > 0
        ? window.setTimeout(() => setIsSlow(true), slowAfterMs)
        : null;

    return () => {
      if (hintTimer !== null) window.clearInterval(hintTimer);
      if (slowTimer !== null) window.clearTimeout(slowTimer);
    };
  }, [hintsKey, hints.length, slowAfterMs]);

  const cls = [
    'ff-loader',
    full ? 'ff-loader--full' : '',
    fill ? 'ff-loader--fill' : '',
    size !== 'md' ? `ff-loader--${size}` : '',
    delayed ? 'ff-loader--delayed' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const activeHint = isSlow ? slowHint : hints.length > 0 ? hints[hintIdx % hints.length] : null;

  return (
    <div
      className={cls}
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-labelledby={labelId}
      data-testid="food-loader"
    >
      {brandMark && size !== 'sm' && (
        <span className="ff-loader__brand" aria-hidden="true">
          <span className="ff-loader__brand-dot" />
          FastFood
        </span>
      )}
      <div className="ff-loader__stage">
        <span className="ff-loader__aura" aria-hidden="true" />
        <svg className="ff-loader__art" viewBox="0 0 120 120" aria-hidden="true" focusable="false">
          <ellipse className="ff-loader__plate" cx="60" cy="105" rx="38" ry="5" fill="var(--food-shadow)" />
          <g className="ff-loader__steam-group">
            <path className="ff-loader__steam ff-loader__steam--1" pathLength={1} strokeDasharray="1" d="M46 21c-4-5 4-8 0-14" />
            <path className="ff-loader__steam ff-loader__steam--2" pathLength={1} strokeDasharray="1" d="M60 17c-4-5 4-8 0-14" />
            <path className="ff-loader__steam ff-loader__steam--3" pathLength={1} strokeDasharray="1" d="M74 21c-4-5 4-8 0-14" />
          </g>
          <g className="ff-loader__stack">
            <g className="ff-loader__layer ff-loader__layer--1">
              <path d="M22 86h76v5a9 9 0 0 1-9 9H31a9 9 0 0 1-9-9v-5z" fill="var(--food-bun)" />
              <path d="M25 94h70a5 5 0 0 1-5 5H30a5 5 0 0 1-5-5z" fill="var(--food-crust)" opacity="0.45" />
            </g>
            <g className="ff-loader__layer ff-loader__layer--2">
              <rect x="18" y="73" width="84" height="13.5" rx="6.75" fill="var(--food-patty)" />
              <path d="M29 76.5l5 6M48 76l5 6.5M67 76l5 6.5M85 76.5l4.5 5.5" stroke="var(--food-grill)" strokeWidth="2.4" strokeLinecap="round" opacity="0.55" />
            </g>
            <g className="ff-loader__layer ff-loader__layer--3">
              <rect x="25" y="64" width="70" height="4.5" rx="2.25" fill="var(--food-tomato)" />
              <path
                d="M20 67.5h80v3.5c0 1.4-1.2 2.4-2.6 2.2-5.4-.8-8.2 5.4-12.6 5.4-4.2 0-5.8-5.2-11.2-5.2-6 0-8 8.4-13.2 8.4-5.2 0-7.2-8.4-13.4-8.4-6.4 0-9.2 4.6-15.4 3.4-4.4-.8-6.4-3.6-11.6-3.6z"
                fill="var(--food-cheese)"
              />
            </g>
            <g className="ff-loader__layer ff-loader__layer--4">
              <path
                d="M17 61c3.5-4.5 7.5-4.5 11 0s7.5 4.5 11 0 7.5-4.5 11 0 7.5 4.5 11 0 7.5-4.5 11 0 7.5 4.5 11 0 7.5-4.5 11 0c2 2.4 5 2 8 0v4.8H17z"
                fill="var(--food-lettuce)"
              />
            </g>
            <g className="ff-loader__layer ff-loader__layer--5">
              <path d="M20 59c0-21 18-31 40-31s40 10 40 31z" fill="var(--food-bun-top)" />
              <path
                d="M27 51c3.5-11 14-18 27-19"
                fill="none"
                stroke="var(--food-highlight)"
                strokeWidth="3"
                strokeLinecap="round"
                opacity="0.7"
              />
              <g fill="var(--food-sesame)">
                <ellipse cx="42" cy="43" rx="2.6" ry="1.4" transform="rotate(-20 42 43)" />
                <ellipse cx="58" cy="36" rx="2.6" ry="1.4" />
                <ellipse cx="75" cy="44" rx="2.6" ry="1.4" transform="rotate(20 75 44)" />
                <ellipse cx="52" cy="50" rx="2.6" ry="1.4" transform="rotate(10 52 50)" />
                <ellipse cx="67" cy="51" rx="2.6" ry="1.4" transform="rotate(-10 67 51)" />
              </g>
            </g>
          </g>
        </svg>
      </div>
      <span id={labelId} className="ff-loader__label">{label}</span>
      {activeHint && size !== 'sm' && (
        <span className="ff-loader__hint" aria-hidden="true">
          <span key={activeHint}>{activeHint}</span>
        </span>
      )}
      {showBar && <span className="ff-loader__bar" aria-hidden="true" />}
    </div>
  );
}

export default FoodLoader;
