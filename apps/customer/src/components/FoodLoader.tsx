import { useEffect, useState } from 'react';
import './FoodLoader.css';

export const DEFAULT_LOADER_HINTS = ['Firing up the grill', 'Stacking fresh layers', 'Almost ready'];

interface FoodLoaderProps {
  /** Visible + announced status text */
  label?: string;
  /** Rotating sub-lines (visual only, not re-announced to screen readers) */
  hints?: string[];
  /** Fill the viewport (route / boot fallback) */
  full?: boolean;
  size?: 'sm' | 'md' | 'lg';
  /** Show the indeterminate ember progress bar */
  showBar?: boolean;
}

/**
 * Burger-stack loader: bun, patty, cheese, lettuce and top bun drop in on one shared
 * timeline with squash-and-stretch, steam rises, then the stack lifts off and repeats.
 * Token-driven colours, delayed 150ms to avoid flashes, static under reduced motion.
 */
export function FoodLoader({
  label = 'Loading…',
  hints = DEFAULT_LOADER_HINTS,
  full = false,
  size = 'md',
  showBar = true,
}: FoodLoaderProps) {
  const [hintIdx, setHintIdx] = useState(0);

  useEffect(() => {
    if (hints.length < 2) return;
    const t = window.setInterval(() => setHintIdx((i) => (i + 1) % hints.length), 1600);
    return () => window.clearInterval(t);
  }, [hints.length]);

  const cls = ['ff-loader', full ? 'ff-loader--full' : '', size !== 'md' ? `ff-loader--${size}` : '']
    .filter(Boolean)
    .join(' ');

  return (
    <div className={cls} role="status" aria-live="polite" aria-label={label} data-testid="food-loader">
      <svg className="ff-loader__art" viewBox="0 0 120 120" aria-hidden="true" focusable="false">
        <ellipse className="ff-loader__plate" cx="60" cy="104" rx="38" ry="5" fill="var(--food-shadow)" />
        <path className="ff-loader__steam" pathLength={1} strokeDasharray="1" d="M46 22c-4-5 4-8 0-14" />
        <path className="ff-loader__steam" pathLength={1} strokeDasharray="1" d="M60 18c-4-5 4-8 0-14" />
        <path className="ff-loader__steam" pathLength={1} strokeDasharray="1" d="M74 22c-4-5 4-8 0-14" />
        <rect className="ff-loader__layer ff-loader__layer--1" x="22" y="86" width="76" height="14" rx="7" fill="var(--food-bun)" />
        <rect className="ff-loader__layer ff-loader__layer--2" x="18" y="73" width="84" height="13" rx="6.5" fill="var(--food-patty)" />
        <path
          className="ff-loader__layer ff-loader__layer--3"
          d="M20 66h80v7H72l-6 8-6-8H20z"
          fill="var(--food-cheese)"
        />
        <path
          className="ff-loader__layer ff-loader__layer--4"
          d="M17 62q5-5 10 0t10 0t10 0t10 0t10 0t10 0t10 0t10 0t9 0v5H17z"
          fill="var(--food-lettuce)"
        />
        <g className="ff-loader__layer ff-loader__layer--5">
          <path d="M20 60c0-21 18-31 40-31s40 10 40 31z" fill="var(--food-bun-top)" />
          <g fill="var(--food-sesame)">
            <ellipse cx="42" cy="44" rx="2.6" ry="1.4" transform="rotate(-20 42 44)" />
            <ellipse cx="58" cy="38" rx="2.6" ry="1.4" />
            <ellipse cx="75" cy="45" rx="2.6" ry="1.4" transform="rotate(20 75 45)" />
            <ellipse cx="52" cy="51" rx="2.6" ry="1.4" transform="rotate(10 52 51)" />
            <ellipse cx="67" cy="52" rx="2.6" ry="1.4" transform="rotate(-10 67 52)" />
          </g>
        </g>
      </svg>
      <span className="ff-loader__label">{label}</span>
      {hints.length > 0 && size !== 'sm' && (
        <span className="ff-loader__hint" aria-hidden="true">
          <span key={hintIdx}>{hints[hintIdx % hints.length]}</span>
        </span>
      )}
      {showBar && <span className="ff-loader__bar" aria-hidden="true" />}
    </div>
  );
}

export default FoodLoader;
