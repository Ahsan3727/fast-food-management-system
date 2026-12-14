/**
 * Fixed service area for this single-restaurant deployment.
 *
 * Keep these as the single source of truth for the API and the apps. Existing
 * RESTAURANT_LAT / RESTAURANT_LNG / MAX_DELIVERY_RADIUS_KM environment values
 * are intentionally ignored so a stale deployment setting cannot reject
 * in-area Chiniot addresses.
 */
export const RESTAURANT_ADDRESS = 'Chiniot, Punjab';
export const RESTAURANT_LAT = 31.72;
export const RESTAURANT_LNG = 72.9789;
export const MAX_DELIVERY_RADIUS_KM = 15;
