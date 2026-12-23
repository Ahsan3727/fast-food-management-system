import api from './api';

const STORAGE_KEY = 'ff:pending-ratings';

export interface PendingRating {
  orderId: string;
  foodRating: number;
  riderRating?: number;
  comment?: string;
  queuedAt: string;
}

export function listPendingRatings(): PendingRating[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function getPendingRating(orderId: string): PendingRating | null {
  return listPendingRatings().find((r) => r.orderId === orderId) ?? null;
}

export function enqueuePendingRating(entry: Omit<PendingRating, 'queuedAt'>): void {
  const existing = listPendingRatings().filter((r) => r.orderId !== entry.orderId);
  existing.push({ ...entry, queuedAt: new Date().toISOString() });
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(existing));
  } catch {
    // ignore quota errors
  }
}

export function removePendingRating(orderId: string): void {
  const remaining = listPendingRatings().filter((r) => r.orderId !== orderId);
  try {
    if (remaining.length === 0) localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, JSON.stringify(remaining));
  } catch {
    // ignore
  }
}

export async function flushPendingRatings(): Promise<number> {
  const queue = listPendingRatings();
  if (queue.length === 0) return 0;

  let flushed = 0;
  for (const item of queue) {
    try {
      await api.post(`/orders/${item.orderId}/rate`, {
        foodRating: item.foodRating,
        ...(item.riderRating != null ? { riderRating: item.riderRating } : {}),
        ...(item.comment ? { comment: item.comment } : {}),
      });
      removePendingRating(item.orderId);
      flushed++;
    } catch (err: any) {
      const status = err?.response?.status;
      // Drop permanently on conflict/already rated or invalid 4xx (not network offline)
      if (status && status >= 400 && status < 500 && status !== 429) {
        removePendingRating(item.orderId);
      }
    }
  }
  return flushed;
}
