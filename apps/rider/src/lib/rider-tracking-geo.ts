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

export interface StreetWorldProjection {
  zoom: number;
  centerTileX: number;
  centerTileY: number;
  tileWorldSize: number;
  minTileX: number;
  maxTileX: number;
  minTileY: number;
  maxTileY: number;
}

export interface RiderResolvedRoute {
  phase: 'pickup' | 'dropoff' | 'upcoming';
  start: LatLng;
  end: LatLng;
  startLabel: string;
  endLabel: string;
  endKind: 'store' | 'home';
  headingBanner: string;
  navTarget: LatLng;
}

export function resolveRiderActiveRoute(input: {
  restLat: number;
  restLng: number;
  restName: string;
  dropLat: number;
  dropLng: number;
  status: string;
  isPickedUp: boolean;
  isTerminal: boolean;
  riderPos: LatLng | null;
  riderStartLocation?: LatLng | null;
}): RiderResolvedRoute {
  const kitchen: LatLng = { lat: input.restLat, lng: input.restLng };
  const drop: LatLng = { lat: input.dropLat, lng: input.dropLng };
  const kitchenLabel = input.restName || 'Kitchen Pickup';

  if (input.isPickedUp || input.status === OrderStatus.DELIVERED || input.isTerminal) {
    return {
      phase: 'dropoff',
      start: kitchen,
      end: drop,
      startLabel: kitchenLabel,
      endLabel: 'Customer Drop',
      endKind: 'home',
      headingBanner: input.isTerminal
        ? `Order ${String(input.status).replace(/_/g, ' ')}`
        : 'Heading to Customer Drop',
      navTarget: drop,
    };
  }

  const pickupOrigin = input.riderStartLocation ?? input.riderPos;
  const distToKitchen =
    pickupOrigin && Number.isFinite(pickupOrigin.lat) && Number.isFinite(pickupOrigin.lng)
      ? calculateHaversineDistanceKm(pickupOrigin.lat, pickupOrigin.lng, kitchen.lat, kitchen.lng)
      : 0;

  if (pickupOrigin && distToKitchen >= 0.15) {
    return {
      phase: 'pickup',
      start: pickupOrigin,
      end: kitchen,
      startLabel: 'Your Start',
      endLabel: kitchenLabel,
      endKind: 'store',
      headingBanner: 'Heading to Kitchen Pickup',
      navTarget: kitchen,
    };
  }

  return {
    phase: 'upcoming',
    start: kitchen,
    end: drop,
    startLabel: kitchenLabel,
    endLabel: 'Customer Drop',
    endKind: 'home',
    headingBanner: 'Heading to Kitchen Pickup',
    navTarget: kitchen,
  };
}

export function computeRouteProgressRatio(
  start: LatLng,
  end: LatLng,
  current: LatLng | null,
  status?: string,
  forceZero = false,
): number {
  if (status === OrderStatus.DELIVERED) return 1;
  if (forceZero) return 0;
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
  isPreviewOnly?: boolean;
}): LiveTrackingMetrics {
  const { start, end, riderPos, status, isPreviewOnly = false } = input;
  const hasLiveGps = Boolean(riderPos && Number.isFinite(riderPos.lat) && Number.isFinite(riderPos.lng));
  const totalRouteKm = Math.max(0, calculateHaversineDistanceKm(start.lat, start.lng, end.lat, end.lng));
  const activePos =
    status === OrderStatus.DELIVERED
      ? end
      : !isPreviewOnly && hasLiveGps
        ? riderPos!
        : start;
  const remainingKm =
    status === OrderStatus.DELIVERED
      ? 0
      : Math.max(0, calculateHaversineDistanceKm(activePos.lat, activePos.lng, end.lat, end.lng));
  const progressRatio = computeRouteProgressRatio(start, end, riderPos, status, isPreviewOnly);

  return {
    start,
    end,
    rider: riderPos,
    remainingKm,
    totalRouteKm,
    progressRatio,
    progressPercent: Math.round(progressRatio * 100),
    distanceLabel: isPreviewOnly
      ? `${totalRouteKm.toFixed(1)} km delivery route`
      : formatRemainingDistanceLabel(remainingKm, status),
    totalLabel: `${totalRouteKm.toFixed(1)} km total route`,
    hasLiveGps,
  };
}

export function buildSmoothRouteWaypoints(
  start: LatLng,
  end: LatLng,
  roadCoords?: [number, number][] | null,
  steps = 28,
): [number, number][] {
  if (roadCoords && roadCoords.length >= 2) return roadCoords;
  const count = Math.max(4, steps);
  const dLat = end.lat - start.lat;
  const dLng = end.lng - start.lng;
  const segLen = Math.hypot(dLat, dLng);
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

export function splitRouteAtProgress(
  waypoints: [number, number][],
  progressRatio: number,
): {
  riderPoint: [number, number];
  completedPath: [number, number][];
  remainingPath: [number, number][];
} {
  if (waypoints.length === 0) return { riderPoint: [0, 0], completedPath: [], remainingPath: [] };
  if (waypoints.length === 1) {
    return { riderPoint: waypoints[0], completedPath: [waypoints[0]], remainingPath: [waypoints[0]] };
  }

  const ratio = Math.max(0, Math.min(1, progressRatio));
  const cumLen: number[] = [0];
  let total = 0;
  for (let i = 1; i < waypoints.length; i++) {
    total += Math.hypot(waypoints[i][0] - waypoints[i - 1][0], waypoints[i][1] - waypoints[i - 1][1]);
    cumLen.push(total);
  }

  if (total < 1e-9 || ratio <= 0) {
    return { riderPoint: waypoints[0], completedPath: [waypoints[0]], remainingPath: [...waypoints] };
  }
  if (ratio >= 1) {
    const last = waypoints[waypoints.length - 1];
    return { riderPoint: last, completedPath: [...waypoints], remainingPath: [last] };
  }

  const targetDist = total * ratio;
  for (let i = 1; i < waypoints.length; i++) {
    if (cumLen[i] >= targetDist) {
      const segLen = cumLen[i] - cumLen[i - 1];
      const localT = segLen > 1e-9 ? (targetDist - cumLen[i - 1]) / segLen : 0;
      const a = waypoints[i - 1];
      const b = waypoints[i];
      const splitPt: [number, number] = [a[0] + (b[0] - a[0]) * localT, a[1] + (b[1] - a[1]) * localT];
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

export function lngToTileX(lng: number, zoom: number): number {
  return ((lng + 180) / 360) * Math.pow(2, zoom);
}

export function latToTileY(lat: number, zoom: number): number {
  const clampedLat = Math.max(-85.0511, Math.min(85.0511, lat));
  const rad = (clampedLat * Math.PI) / 180;
  return ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * Math.pow(2, zoom);
}

export function chooseStreetTileZoom(start: LatLng, end: LatLng): number {
  const distKm = calculateHaversineDistanceKm(start.lat, start.lng, end.lat, end.lng);
  if (distKm < 1.1) return 16;
  if (distKm < 2.5) return 15;
  if (distKm < 5.5) return 14;
  if (distKm < 11.5) return 13;
  return 12;
}

export function createStreetWorldProjection(
  start: LatLng,
  end: LatLng,
  extraPoints?: Array<[number, number]> | null,
): StreetWorldProjection {
  const zoom = chooseStreetTileZoom(start, end);
  let minX = Math.min(lngToTileX(start.lng, zoom), lngToTileX(end.lng, zoom));
  let maxX = Math.max(lngToTileX(start.lng, zoom), lngToTileX(end.lng, zoom));
  let minY = Math.min(latToTileY(start.lat, zoom), latToTileY(end.lat, zoom));
  let maxY = Math.max(latToTileY(start.lat, zoom), latToTileY(end.lat, zoom));

  if (extraPoints && extraPoints.length > 0) {
    const stride = Math.max(1, Math.floor(extraPoints.length / 16));
    for (let i = 0; i < extraPoints.length; i += stride) {
      const [lat, lng] = extraPoints[i];
      const tx = lngToTileX(lng, zoom);
      const ty = latToTileY(lat, zoom);
      if (tx < minX) minX = tx;
      if (tx > maxX) maxX = tx;
      if (ty < minY) minY = ty;
      if (ty > maxY) maxY = ty;
    }
  }

  const centerTileX = (minX + maxX) / 2;
  const centerTileY = (minY + maxY) / 2;
  const spanTiles = Math.max(0.4, Math.hypot(maxX - minX, maxY - minY));
  const tileWorldSize = Math.max(4.8, Math.min(18, 13.5 / spanTiles));

  const cIx = Math.floor(centerTileX);
  const cIy = Math.floor(centerTileY);
  const maxIdx = Math.pow(2, zoom) - 1;
  const rawMinX = Math.max(cIx - 2, Math.floor(minX) - 1);
  const rawMaxX = Math.min(cIx + 2, Math.floor(maxX) + 1);
  const rawMinY = Math.max(cIy - 2, Math.floor(minY) - 1);
  const rawMaxY = Math.min(cIy + 2, Math.floor(maxY) + 1);

  return {
    zoom,
    centerTileX,
    centerTileY,
    tileWorldSize,
    minTileX: Math.max(0, Math.min(rawMinX, cIx - 1)),
    maxTileX: Math.min(maxIdx, Math.max(rawMaxX, cIx + 1)),
    minTileY: Math.max(0, Math.min(rawMinY, cIy - 1)),
    maxTileY: Math.min(maxIdx, Math.max(rawMaxY, cIy + 1)),
  };
}

export function projectLatLngToStreetWorld(
  point: LatLng,
  proj: StreetWorldProjection,
): { x: number; z: number } {
  return {
    x: (lngToTileX(point.lng, proj.zoom) - proj.centerTileX) * proj.tileWorldSize,
    z: (latToTileY(point.lat, proj.zoom) - proj.centerTileY) * proj.tileWorldSize,
  };
}

export function computeBearingDegrees(from: LatLng, to: LatLng): number {
  const lat1 = (from.lat * Math.PI) / 180;
  const lat2 = (to.lat * Math.PI) / 180;
  const dLng = ((to.lng - from.lng) * Math.PI) / 180;
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  if (Math.abs(x) < 1e-9 && Math.abs(y) < 1e-9) return 0;
  return (((Math.atan2(y, x) * 180) / Math.PI) + 360) % 360;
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
  if (calculateHaversineDistanceKm(start.lat, start.lng, end.lat, end.lng) < 0.03) return null;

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
