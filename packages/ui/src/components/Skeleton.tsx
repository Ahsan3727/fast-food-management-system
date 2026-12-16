import '../styles/skeleton.css';
import type { CSSProperties } from 'react';

interface SkeletonProps {
  width?: string | number;
  height?: string | number;
  radius?: string;
  style?: CSSProperties;
  className?: string;
}

export function Skeleton({ width = '100%', height = 16, radius = 'var(--r-sm)', style, className = '' }: SkeletonProps) {
  return (
    <div
      className={className}
      aria-hidden="true"
      style={{
        width,
        height,
        borderRadius: radius,
        background: 'linear-gradient(90deg, var(--bg-sunken) 25%, var(--bg-hover, rgba(0,0,0,0.04)) 50%, var(--bg-sunken) 75%)',
        backgroundSize: '200% 100%',
        animation: 'ff-shimmer 1.4s infinite',
        border: '1px solid var(--border)',
        ...style,
      }}
    />
  );
}
