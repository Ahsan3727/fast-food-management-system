const DRAFT_KEY = 'ff:checkout-draft';

export interface CheckoutDraft {
  customerName?: string;
  customerPhone?: string;
  addressLine?: string;
  landmark?: string;
  notes?: string;
  lat?: number;
  lng?: number;
  locConfirmed?: boolean;
  promoCode?: string;
  updatedAt: number;
}

export function readCheckoutDraft(): CheckoutDraft | null {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CheckoutDraft;
    if (!parsed || typeof parsed !== 'object') return null;
    // Expire stale drafts after 24 hours
    if (parsed.updatedAt && Date.now() - parsed.updatedAt > 86_400_000) {
      localStorage.removeItem(DRAFT_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function writeCheckoutDraft(partial: Partial<CheckoutDraft>): void {
  try {
    const current = readCheckoutDraft() ?? ({} as CheckoutDraft);
    const next: CheckoutDraft = { ...current, ...partial, updatedAt: Date.now() };
    localStorage.setItem(DRAFT_KEY, JSON.stringify(next));
  } catch {
    // ignore storage failures
  }
}

export function clearCheckoutDraft(): void {
  try {
    localStorage.removeItem(DRAFT_KEY);
  } catch {
    // ignore
  }
}

export function subscribeCheckoutDraft(onUpdate: (draft: CheckoutDraft | null) => void): () => void {
  const handler = (e: StorageEvent) => {
    if (e.key === DRAFT_KEY) {
      onUpdate(readCheckoutDraft());
    }
  };
  window.addEventListener('storage', handler);
  return () => window.removeEventListener('storage', handler);
}

/** Coordinates same-browser checkout placement across tabs when Web Locks API is supported. */
export async function withCheckoutWebLock<T>(fn: () => Promise<T>): Promise<T> {
  const locks = (navigator as any)?.locks;
  if (locks && typeof locks.request === 'function') {
    return locks.request('ff-checkout-place-order', { ifAvailable: false }, fn);
  }
  return fn();
}
