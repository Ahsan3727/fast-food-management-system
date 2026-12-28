import { OrderStatus } from '@fastfood/shared-types';
import { calculateHaversineDistanceKm } from '@fastfood/utils';

export interface LatLng {
  lat: number;
  lng: number;
}

export interface LiveTrackingMetrics {
  start: LatLng;
  end: LatLng;
  rider: LatLng | null;
  remainingKm: number;
  totalRouteKm: number;
  progressRatio: number;
  progressPercent: number;
  distanceLabel: string;
  totalLabel: string;
  hasLiveGps: boolean;
}

/**
 * Tangent-plane projection of (current - start) onto (end - start), clamped to [0, 1].
 * Ensures progress fills monotonically from Rider Start to Customer Home even on street detours.
 */
export function computeRouteProgressRatio(
  start: LatLng,
  end: LatLng,
  current: LatLng | null,
  status?: string,
): number {
  if (status === OrderStatus.DELIVERED) return 1;
  if (!current || !Number.isFinite(current.lat) || !Number.isFinite(current.lng)) return 0;

  const midLatRad = (((start.lat + end.lat) / 2) * Math.PI) / 180;
  const kmPerDegLng = Math.cos(midLatRad) * 111.32;
  const kmPerDegLat = 110.574;

  const endDx = (end.lng - start.lng) * kmPerDegLng;
  const endDy = (end.lat - start.lat) * kmPerDegLat;
  const lenSq = endDx * endDx + endDy * endDy;
  if (lenSq < 1e-6) return 1;

  const curDx = (current.lng - start.lng) * kmPerDegLng;
  const curDy = (current.lat - start.lat) * kmPerDegLat;
  const projected = (curDx * endDx + curDy * endDy) / lenSq;
  return Math.max(0, Math.min(1, projected));
}

export function formatRemainingDistanceLabel(remainingKm: number, status?: string): string {
  if (status === OrderStatus.DELIVERED) return '0.0 km left · Arrived';
  if (!Number.isFinite(remainingKm) || remainingKm < 0) return '0.0 km left';
  if (remainingKm < 0.15) return 'Arriving now (< 150 m)';
  return `${remainingKm.toFixed(1)} km left`;
}

export function computeLiveTrackingMetrics(input: {
  start: LatLng;
  end: LatLng;
  riderPos: LatLng | null;
  status?: string;
}): LiveTrackingMetrics {
  const { start, end, riderPos, status } = input;
  const hasLiveGps = Boolean(riderPos && Number.isFinite(riderPos.lat) && Number.isFinite(riderPos.lng));
  const totalRouteKm = Math.max(0, calculateHaversineDistanceKm(start.lat, start.lng, end.lat, end.lng));
  const activePos = status === OrderStatus.DELIVERED ? end : hasLiveGps ? riderPos! : start;
  const remainingKm =
    status === OrderStatus.DELIVERED
      ? 0
      : Math.max(0, calculateHaversineDistanceKm(activePos.lat, activePos.lng, end.lat, end.lng));
  const progressRatio = computeRouteProgressRatio(start, end, riderPos, status);

  return {
    start,
    end,
    rider: riderPos,
    remainingKm,
    totalRouteKm,
    progressRatio,
    progressPercent: Math.round(progressRatio * 100),
    distanceLabel: formatRemainingDistanceLabel(remainingKm, status),
    totalLabel: `${totalRouteKm.toFixed(1)} km total route`,
    hasLiveGps,
  };
}

/**
 * Generates a gentle curved fallback path when OSRM street geometry is unavailable,
 * or returns the fetched road waypoints unchanged.
 */
export function buildSmoothRouteWaypoints(
  start: LatLng,
  end: LatLng,
  roadCoords?: [number, number][] | null,
  steps = 28,
): [number, number][] {
  if (roadCoords && roadCoords.length >= 2) {
    return roadCoords;
  }
  const count = Math.max(4, steps);
  const dLat = end.lat - start.lat;
  const dLng = end.lng - start.lng;
  const segLen = Math.hypot(dLat, dLng);
  // Subtle perpendicular curve offset proportional to route length
  const curveAmp = Math.min(0.0025, segLen * 0.14);
  const perpLat = segLen > 1e-6 ? (-dLng / segLen) * curveAmp : 0;
  const perpLng = segLen > 1e-6 ? (dLat / segLen) * curveAmp : 0;

  const pts: [number, number][] = [];
  for (let i = 0; i <= count; i++) {
    const t = i / count;
    const arch = Math.sin(t * Math.PI);
    pts.push([start.lat + dLat * t + perpLat * arch, start.lng + dLng * t + perpLng * arch]);
  }
  return pts;
}

/** Splits an ordered polyline into completed [Start..Rider] and remaining [Rider..Home] paths. */
export function splitRouteAtProgress(
  waypoints: [number, number][],
  progressRatio: number,
): {
  riderPoint: [number, number];
  completedPath: [number, number][];
  remainingPath: [number, number][];
} {
  if (waypoints.length === 0) {
    return { riderPoint: [0, 0], completedPath: [], remainingPath: [] };
  }
  if (waypoints.length === 1) {
    return { riderPoint: waypoints[0], completedPath: [waypoints[0]], remainingPath: [waypoints[0]] };
  }

  const ratio = Math.max(0, Math.min(1, progressRatio));
  const cumLen: number[] = [0];
  let total = 0;
  for (let i = 1; i < waypoints.length; i++) {
    const seg = Math.hypot(
      waypoints[i][0] - waypoints[i - 1][0],
      waypoints[i][1] - waypoints[i - 1][1],
    );
    total += seg;
    cumLen.push(total);
  }

  if (total < 1e-9 || ratio <= 0) {
    return {
      riderPoint: waypoints[0],
      completedPath: [waypoints[0]],
      remainingPath: [...waypoints],
    };
  }
  if (ratio >= 1) {
    const last = waypoints[waypoints.length - 1];
    return {
      riderPoint: last,
      completedPath: [...waypoints],
      remainingPath: [last],
    };
  }

  const targetDist = total * ratio;
  for (let i = 1; i < waypoints.length; i++) {
    if (cumLen[i] >= targetDist) {
      const segLen = cumLen[i] - cumLen[i - 1];
      const localT = segLen > 1e-9 ? (targetDist - cumLen[i - 1]) / segLen : 0;
      const a = waypoints[i - 1];
      const b = waypoints[i];
      const splitPt: [number, number] = [
        a[0] + (b[0] - a[0]) * localT,
        a[1] + (b[1] - a[1]) * localT,
      ];
      return {
        riderPoint: splitPt,
        completedPath: [...waypoints.slice(0, i), splitPt],
        remainingPath: [splitPt, ...waypoints.slice(i)],
      };
    }
  }

  const last = waypoints[waypoints.length - 1];
  return { riderPoint: last, completedPath: [...waypoints], remainingPath: [last] };
}

/** Projects (lat, lng) into scaled Three.js world XZ coordinates (East = +X, North = -Z). */
export function latLngToWorldXZ(
  point: LatLng,
  origin: LatLng,
  worldScalePerKm = 10,
): { x: number; z: number } {
  const cosLat = Math.cos((origin.lat * Math.PI) / 180);
  const kmEast = (point.lng - origin.lng) * cosLat * 111.32;
  const kmNorth = (point.lat - origin.lat) * 110.574;
  return {
    x: kmEast * worldScalePerKm,
    z: -kmNorth * worldScalePerKm,
  };
}

const roadRouteCache = new Map<string, [number, number][]>();

export async function fetchRoadRouteCoords(
  start: LatLng,
  end: LatLng,
  signal?: AbortSignal,
): Promise<[number, number][] | null> {
  const key = `${start.lat.toFixed(4)},${start.lng.toFixed(4)}->${end.lat.toFixed(4)},${end.lng.toFixed(4)}`;
  const cached = roadRouteCache.get(key);
  if (cached) return cached;

  if (calculateHaversineDistanceKm(start.lat, start.lng, end.lat, end.lng) < 0.03) {
    return null;
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    const onExternalAbort = () => controller.abort();
    signal?.addEventListener('abort', onExternalAbort, { once: true });

    const url = `https://router.project-osrm.org/route/v1/driving/${start.lng},${start.lat};${end.lng},${end.lat}?overview=full&geometries=geojson`;
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    signal?.removeEventListener('abort', onExternalAbort);

    if (!res.ok) return null;
    const json = await res.json();
    const rawCoords: unknown = json?.routes?.[0]?.geometry?.coordinates;
    if (!Array.isArray(rawCoords) || rawCoords.length < 2) return null;

    const mapped = rawCoords
      .filter((c): c is [number, number] => Array.isArray(c) && c.length >= 2 && Number.isFinite(c[0]) && Number.isFinite(c[1]))
      .map(([lng, lat]) => [lat, lng] as [number, number]);

    if (mapped.length < 2) return null;
    roadRouteCache.set(key, mapped);
    return mapped;
  } catch {
    return null;
  }
}
