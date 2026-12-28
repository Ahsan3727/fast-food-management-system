let cachedWebglSupport: boolean | null = null;
let openModalSheetCount = 0;

const MODAL_EVENT = 'ff:modal-sheet-state';

export function isReducedMotionPreferred(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return Boolean(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}

/**
 * Memoized, stderr-free WebGL capability check.
 * Avoids throwing inside jsdom or headless environments that lack WebGLRenderingContext.
 */
export function isWebglSupported(): boolean {
  if (cachedWebglSupport !== null) return cachedWebglSupport;
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    cachedWebglSupport = false;
    return false;
  }
  if (typeof WebGLRenderingContext === 'undefined') {
    cachedWebglSupport = false;
    return false;
  }
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    cachedWebglSupport = Boolean(gl);
    const loseExt = (gl as WebGLRenderingContext | null)?.getExtension?.('WEBGL_lose_context');
    loseExt?.loseContext();
  } catch {
    cachedWebglSupport = false;
  }
  return cachedWebglSupport;
}

/** Test-only reset for cached WebGL detection. */
export function resetWebglSupportCacheForTests(): void {
  cachedWebglSupport = null;
  openModalSheetCount = 0;
}

/**
 * Schedules a non-blocking upgrade after first paint using requestIdleCallback
 * (or a timeout fallback) so eager entry routes keep 0 ms LCP overhead.
 */
export function scheduleIdleUpgrade(callback: () => void, timeoutMs = 900): () => void {
  if (typeof window === 'undefined') return () => {};
  let cancelled = false;
  const ric = (window as Window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
    cancelIdleCallback?: (id: number) => void;
  }).requestIdleCallback;
  const cic = (window as Window & {
    cancelIdleCallback?: (id: number) => void;
  }).cancelIdleCallback;

  if (typeof ric === 'function') {
    const id = ric(
      () => {
        if (!cancelled) callback();
      },
      { timeout: timeoutMs },
    );
    return () => {
      cancelled = true;
      cic?.(id);
    };
  }

  const timer = window.setTimeout(() => {
    if (!cancelled) callback();
  }, Math.min(timeoutMs, 380));
  return () => {
    cancelled = true;
    window.clearTimeout(timer);
  };
}

/** Notifies background 3D stages (e.g. Home hero) to pause while a modal sheet is open. */
export function retainModalSheetForeground(): () => void {
  openModalSheetCount += 1;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(MODAL_EVENT));
  }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    openModalSheetCount = Math.max(0, openModalSheetCount - 1);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(MODAL_EVENT));
    }
  };
}

/**
 * Observes viewport intersection, tab visibility, and foreground modal state
 * so off-screen or backgrounded Three.js stages pause their rAF loops completely.
 */
export function observeCanvasActivity(
  element: HTMLElement,
  onActiveChange: (active: boolean) => void,
  options?: { pauseWhenModalOpen?: boolean },
): () => void {
  const pauseOnModal = Boolean(options?.pauseWhenModalOpen);
  let inViewport = true;
  let lastActive: boolean | null = null;

  const evaluate = () => {
    const docVisible = typeof document === 'undefined' || document.visibilityState !== 'hidden';
    const modalClear = !pauseOnModal || openModalSheetCount === 0;
    const next = inViewport && docVisible && modalClear;
    if (next !== lastActive) {
      lastActive = next;
      onActiveChange(next);
    }
  };

  const io =
    typeof IntersectionObserver !== 'undefined'
      ? new IntersectionObserver(
          (entries) => {
            const entry = entries[0];
            if (entry) {
              inViewport = entry.isIntersecting;
              evaluate();
            }
          },
          { threshold: 0.05 },
        )
      : null;

  io?.observe(element);
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', evaluate);
  }
  if (typeof window !== 'undefined' && pauseOnModal) {
    window.addEventListener(MODAL_EVENT, evaluate);
  }
  evaluate();

  return () => {
    io?.disconnect();
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', evaluate);
    }
    if (typeof window !== 'undefined' && pauseOnModal) {
      window.removeEventListener(MODAL_EVENT, evaluate);
    }
  };
}
