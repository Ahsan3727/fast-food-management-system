import { calculateHaversineDistanceKm, RESTAURANT_LAT, RESTAURANT_LNG } from '@fastfood/utils';

export interface DispatchCandidate {
  userId: string;
  name?: string;
  lat?: number;
  lng?: number;
  activeOrderCount?: number;
  lastOfferAt?: Date | string | number | null;
  offersToday?: number;
  onShift?: boolean;
}

export interface ScoredDispatchCandidate extends DispatchCandidate {
  score: number;
  distanceKm: number | null;
}

export function scoreCandidateRider(
  candidate: DispatchCandidate,
  restaurant: { lat: number; lng: number } = { lat: RESTAURANT_LAT, lng: RESTAURANT_LNG },
  nowMs = Date.now(),
): { score: number; distanceKm: number | null } {
  const hasCoords =
    typeof candidate.lat === 'number' &&
    typeof candidate.lng === 'number' &&
    Number.isFinite(candidate.lat) &&
    Number.isFinite(candidate.lng);

  const distanceKm = hasCoords
    ? Number(
        calculateHaversineDistanceKm(
          restaurant.lat,
          restaurant.lng,
          candidate.lat as number,
          candidate.lng as number,
        ).toFixed(2),
      )
    : null;

  const distancePenalty = distanceKm !== null ? distanceKm * 10 : 50;
  const loadPenalty = Math.max(0, candidate.activeOrderCount ?? 0) * 40;
  const fairnessPenalty = Math.max(0, candidate.offersToday ?? 0) * 3;
  const offShiftPenalty = candidate.onShift === false ? 25 : 0;

  let idleBonus = 0;
  if (candidate.lastOfferAt) {
    const lastMs =
      candidate.lastOfferAt instanceof Date
        ? candidate.lastOfferAt.getTime()
        : typeof candidate.lastOfferAt === 'number'
          ? candidate.lastOfferAt
          : Date.parse(String(candidate.lastOfferAt));
    if (Number.isFinite(lastMs) && nowMs > lastMs) {
      const idleMinutes = Math.min(20, (nowMs - lastMs) / 60_000);
      idleBonus = Number(idleMinutes.toFixed(2));
    }
  } else {
    idleBonus = 15; // prioritize riders who have not yet received an offer today
  }

  const score = Number(
    (distancePenalty + loadPenalty + fairnessPenalty + offShiftPenalty - idleBonus).toFixed(2),
  );
  return { score, distanceKm };
}

export function rankDispatchCandidates<T extends DispatchCandidate>(
  candidates: T[],
  restaurant: { lat: number; lng: number } = { lat: RESTAURANT_LAT, lng: RESTAURANT_LNG },
  opts?: { smartDispatchEnabled?: boolean; nowMs?: number },
): (T & { score: number; distanceKm: number | null })[] {
  const smart = opts?.smartDispatchEnabled !== false;
  const nowMs = opts?.nowMs ?? Date.now();
  if (!smart) {
    return candidates.map((c, idx) => ({
      ...c,
      score: idx,
      distanceKm: null,
    }));
  }
  return candidates
    .map((c) => {
      const { score, distanceKm } = scoreCandidateRider(c, restaurant, nowMs);
      return { ...c, score, distanceKm };
    })
    .sort((a, b) => a.score - b.score || String(a.userId).localeCompare(String(b.userId)));
}

export function estimateFleetEtaMinutes(
  onlineRiders: number,
  activeOrdersCount: number,
  basePrepMinutes = 15,
): number {
  const safeRiders = Math.max(1, onlineRiders);
  const queueDepth = Math.max(0, activeOrdersCount);
  const dispatchWait = queueDepth > safeRiders ? Math.ceil(((queueDepth - safeRiders) / safeRiders) * 10) : 2;
  return Math.max(10, Math.round(basePrepMinutes + 10 + dispatchWait));
}
