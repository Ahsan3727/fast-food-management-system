/**
 * Fixed Chiniot defaults for the single-restaurant deployment.
 * Also provides shared Haversine, store-hours (Asia/Karachi), and ETA helpers.
 */
export const RESTAURANT_ADDRESS = 'Chiniot, Punjab';
export const RESTAURANT_LAT = 31.72;
export const RESTAURANT_LNG = 72.9789;
export const MAX_DELIVERY_RADIUS_KM = 15;

export const CHINIOT_SERVICE_BOX = {
  minLat: 31.5,
  maxLat: 31.95,
  minLng: 72.75,
  maxLng: 73.2,
} as const;

export function isWithinChiniotServiceBox(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= CHINIOT_SERVICE_BOX.minLat &&
    lat <= CHINIOT_SERVICE_BOX.maxLat &&
    lng >= CHINIOT_SERVICE_BOX.minLng &&
    lng <= CHINIOT_SERVICE_BOX.maxLng
  );
}

export function clampDeliveryRadiusKm(raw?: number | null): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return MAX_DELIVERY_RADIUS_KM;
  return Math.min(Math.max(1, n), MAX_DELIVERY_RADIUS_KM);
}

export function calculateHaversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export interface EtaInput {
  distanceKm: number;
  activeKitchenOrders?: number;
  basePrepMinutes?: number;
  busyMode?: boolean;
  busyExtraMinutes?: number;
}

/** Estimate total prep + travel time in minutes (rounded to nearest 5 min). */
export function estimateDeliveryEtaMinutes({
  distanceKm,
  activeKitchenOrders = 0,
  basePrepMinutes = 15,
  busyMode = false,
  busyExtraMinutes = 15,
}: EtaInput): { prepMinutes: number; travelMinutes: number; totalMinutes: number } {
  const queueLoad = Math.min(25, Math.max(0, activeKitchenOrders) * 3);
  const busyAdd = busyMode ? Math.max(0, busyExtraMinutes) : 0;
  const prepMinutes = Math.max(10, Math.round(basePrepMinutes + queueLoad + busyAdd));
  const safeDist = Number.isFinite(distanceKm) && distanceKm > 0 ? distanceKm : 2;
  const travelMinutes = Math.max(8, Math.round(6 + safeDist * 3.5));
  const totalMinutes = Math.ceil((prepMinutes + travelMinutes) / 5) * 5;
  return { prepMinutes, travelMinutes, totalMinutes };
}

function toMinutes(hhmm: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return null;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
  return hh * 60 + mm;
}

/** Check whether a given instant falls inside opening..closing hours in Asia/Karachi (UTC+5). */
export function isWithinStoreHours(
  openingTime = '00:00',
  closingTime = '23:59',
  now: Date = new Date(),
): boolean {
  const openMins = toMinutes(openingTime);
  const closeMins = toMinutes(closingTime);
  if (openMins === null || closeMins === null) return true;
  if (openMins === closeMins) return true;

  // Asia/Karachi is fixed UTC+5 with no DST
  const pkt = new Date(now.getTime() + 5 * 3_600_000);
  const curMins = pkt.getUTCHours() * 60 + pkt.getUTCMinutes();

  if (openMins < closeMins) {
    return curMins >= openMins && curMins <= closeMins;
  }
  // Overnight hours e.g. 11:00 -> 02:00
  return curMins >= openMins || curMins <= closeMins;
}
