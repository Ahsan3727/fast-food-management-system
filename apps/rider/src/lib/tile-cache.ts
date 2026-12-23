export const TILE_CACHE_NAME = 'ff-rider-map-tiles-v1';
export const DEFAULT_MAX_CACHED_TILES = 250;
export const MAX_PREFETCH_TILES_PER_ORDER = 40;
const LRU_INDEX_KEY = 'ff_rider_tile_lru_v1';

export function latLngToTileXY(lat: number, lng: number, zoom: number): { x: number; y: number } {
  const n = 2 ** zoom;
  const x = Math.floor(((lng + 180) / 360) * n);
  const latRad = (lat * Math.PI) / 180;
  const y = Math.floor(
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n,
  );
  return {
    x: Math.max(0, Math.min(n - 1, x)),
    y: Math.max(0, Math.min(n - 1, y)),
  };
}

export function formatTileUrl(templateUrl: string, z: number, x: number, y: number): string {
  const subdomains = ['a', 'b', 'c'];
  const s = subdomains[(x + y) % subdomains.length];
  return templateUrl
    .replace('{s}', s)
    .replace('{z}', String(z))
    .replace('{x}', String(x))
    .replace('{y}', String(y));
}

export function buildCorridorTileUrls(opts: {
  restLat: number;
  restLng: number;
  dropLat: number;
  dropLng: number;
  templateUrl?: string;
  zooms?: number[];
  limit?: number;
}): string[] {
  const templateUrl =
    opts.templateUrl ||
    import.meta.env.VITE_MAP_TILE_URL ||
    'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
  const zooms = opts.zooms ?? [13, 14, 15];
  const limit = Math.max(1, Math.min(opts.limit ?? MAX_PREFETCH_TILES_PER_ORDER, MAX_PREFETCH_TILES_PER_ORDER));
  const urls = new Set<string>();

  for (const z of zooms) {
    const p1 = latLngToTileXY(opts.restLat, opts.restLng, z);
    const p2 = latLngToTileXY(opts.dropLat, opts.dropLng, z);
    const minX = Math.max(0, Math.min(p1.x, p2.x) - 1);
    const maxX = Math.min(2 ** z - 1, Math.max(p1.x, p2.x) + 1);
    const minY = Math.max(0, Math.min(p1.y, p2.y) - 1);
    const maxY = Math.min(2 ** z - 1, Math.max(p1.y, p2.y) + 1);

    for (let x = minX; x <= maxX; x += 1) {
      for (let y = minY; y <= maxY; y += 1) {
        if (urls.size >= limit) return [...urls];
        urls.add(formatTileUrl(templateUrl, z, x, y));
      }
    }
  }
  return [...urls];
}

function readLruOrder(): string[] {
  try {
    const raw = window.localStorage.getItem(LRU_INDEX_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function writeLruOrder(urls: string[]): void {
  try {
    window.localStorage.setItem(LRU_INDEX_KEY, JSON.stringify(urls));
  } catch {
    // non-fatal under private storage
  }
}

export async function recordCachedTile(
  url: string,
  cache?: Cache | null,
  maxTiles = DEFAULT_MAX_CACHED_TILES,
): Promise<string[]> {
  const next = readLruOrder().filter((u) => u !== url);
  next.push(url);

  while (next.length > maxTiles) {
    const evicted = next.shift();
    if (evicted && cache) {
      await cache.delete(evicted).catch(() => false);
    }
  }
  writeLruOrder(next);
  return next;
}

export async function prefetchCorridorTiles(opts: {
  restLat: number;
  restLng: number;
  dropLat: number;
  dropLng: number;
  templateUrl?: string;
  maxTiles?: number;
  fetchImpl?: typeof fetch;
}): Promise<number> {
  if (typeof window === 'undefined' || typeof caches === 'undefined') return 0;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return 0;

  const urls = buildCorridorTileUrls({
    restLat: opts.restLat,
    restLng: opts.restLng,
    dropLat: opts.dropLat,
    dropLng: opts.dropLng,
    templateUrl: opts.templateUrl,
  });
  if (urls.length === 0) return 0;

  const doFetch = opts.fetchImpl ?? globalThis.fetch;
  if (typeof doFetch !== 'function') return 0;

  const cache = await caches.open(TILE_CACHE_NAME).catch(() => null);
  if (!cache) return 0;

  let cached = 0;
  for (const url of urls) {
    try {
      const existing = await cache.match(url);
      if (existing) {
        await recordCachedTile(url, cache, opts.maxTiles ?? DEFAULT_MAX_CACHED_TILES);
        cached += 1;
        continue;
      }
      const res = await doFetch(url);
      if (res && res.ok) {
        await cache.put(url, res.clone());
        await recordCachedTile(url, cache, opts.maxTiles ?? DEFAULT_MAX_CACHED_TILES);
        cached += 1;
      }
    } catch {
      // swallow per-tile network failure so offline/blocked tile servers remain non-fatal
    }
  }
  return cached;
}

export function getTileCacheCount(): number {
  return readLruOrder().length;
}

export async function clearTileCache(): Promise<void> {
  writeLruOrder([]);
  if (typeof caches !== 'undefined') {
    await caches.delete(TILE_CACHE_NAME).catch(() => false);
  }
}
