import { useEffect, useRef, useState } from 'react';

const CONFETTI_COLORS = ['#f4de7a', '#cde88e', '#fb7a3c', '#b8d3ee', '#d1c5f0'];

/** Full-screen Lottie-style order placed SVG draw + confetti celebration overlay. */
export function OrderPlacedCelebration({ onDone }: { onDone?: () => void }) {
  const [visible, setVisible] = useState(true);
  const rootRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const reduced =
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

    if (reduced) {
      const quick = setTimeout(() => {
        setVisible(false);
        onDone?.();
      }, 900);
      return () => clearTimeout(quick);
    }

    const root = rootRef.current;
    const svg = svgRef.current;
    const particles: HTMLSpanElement[] = [];

    if (svg && typeof svg.animate === 'function') {
      svg.animate(
        [{ transform: 'scale(0.35)' }, { transform: 'scale(1.06)' }, { transform: 'scale(1)' }],
        { duration: 480, easing: 'cubic-bezier(0.22, 1.35, 0.36, 1)' },
      );
    }

    if (root) {
      for (let i = 0; i < 32; i++) {
        const piece = document.createElement('span');
        piece.className = 'ff-confetti';
        piece.setAttribute('aria-hidden', 'true');
        piece.style.background = CONFETTI_COLORS[i % CONFETTI_COLORS.length];
        root.appendChild(piece);
        particles.push(piece);

        if (typeof piece.animate === 'function') {
          const angle = (i / 32) * Math.PI * 2;
          const radius = 80 + ((i * 29) % 90);
          const x = Math.cos(angle) * radius;
          const y = Math.sin(angle) * radius;
          piece.animate(
            [
              { transform: 'translate(0, 0) rotate(0deg)', opacity: 1 },
              { transform: `translate(${x}px, ${y}px) rotate(${(i * 47) % 360}deg)`, opacity: 1, offset: 0.65 },
              { transform: `translate(${x}px, ${y + 68}px) rotate(${(i * 83) % 540}deg)`, opacity: 0 },
            ],
            { duration: 1250, easing: 'ease-out', fill: 'forwards' },
          );
        }
      }
    }

    const fadeTimer = setTimeout(() => {
      if (root && typeof root.animate === 'function') {
        root.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 240, fill: 'forwards' });
      }
    }, 1350);

    const hideTimer = setTimeout(() => {
      setVisible(false);
      onDone?.();
    }, 1620);

    return () => {
      clearTimeout(fadeTimer);
      clearTimeout(hideTimer);
      for (const p of particles) p.remove();
    };
  }, [onDone]);

  if (!visible) return null;

  return (
    <div ref={rootRef} className="ff-done" role="status" aria-label="Order placed">
      <svg ref={svgRef} viewBox="0 0 100 100" aria-hidden="true">
        <circle cx="50" cy="50" r="44" pathLength="1" />
        <path d="M30 52l14 14 27-30" pathLength="1" />
      </svg>
      <span>Order placed</span>
    </div>
  );
}
