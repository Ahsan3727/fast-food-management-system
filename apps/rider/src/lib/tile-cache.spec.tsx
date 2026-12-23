// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import {
  buildCorridorTileUrls,
  clearTileCache,
  getTileCacheCount,
  latLngToTileXY,
  prefetchCorridorTiles,
  recordCachedTile,
} from './tile-cache';
import { ResilientTileLayer } from '@/components/ResilientTileLayer';

vi.mock('react-leaflet', () => ({
  TileLayer: () => <div data-testid="tile-layer" />,
}));

describe('WP-24 Rider Offline Map Tile Cache', () => {
  beforeEach(async () => {
    cleanup();
    window.localStorage.clear();
    await clearTileCache();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('computes slippy tile X/Y coordinates and caps corridor tiles at 40', () => {
    const tile = latLngToTileXY(31.72, 72.9789, 14);
    expect(tile.x).toBeGreaterThan(10_000);
    expect(tile.y).toBeGreaterThan(6_000);

    const urls = buildCorridorTileUrls({
      restLat: 31.72,
      restLng: 72.9789,
      dropLat: 31.75,
      dropLng: 73.01,
      templateUrl: 'https://tiles.example/{z}/{x}/{y}.png',
    });
    expect(urls.length).toBeGreaterThan(0);
    expect(urls.length).toBeLessThanOrEqual(40);
    expect(urls[0]).toMatch(/^https:\/\/tiles\.example\/\d+\/\d+\/\d+\.png$/);
  });

  it('evicts oldest cached tiles when LRU cap is exceeded and warms cache cleanly', async () => {
    const deleted: string[] = [];
    const store = new Map<string, any>();
    const fakeCache: any = {
      match: jestOrViFn(async (u: string) => store.get(u)),
      put: jestOrViFn(async (u: string, v: any) => void store.set(u, v)),
      delete: jestOrViFn(async (u: string) => {
        deleted.push(u);
        return store.delete(u);
      }),
    };

    await recordCachedTile('u1', fakeCache, 2);
    await recordCachedTile('u2', fakeCache, 2);
    await recordCachedTile('u3', fakeCache, 2);
    expect(deleted).toEqual(['u1']);
    expect(getTileCacheCount()).toBe(2);

    (globalThis as any).caches = {
      open: vi.fn().mockResolvedValue(fakeCache),
      delete: vi.fn().mockResolvedValue(true),
    };
    const fetchImpl = vi.fn().mockResolvedValue({ ok: true, clone: () => ({ ok: true }) } as any);
    const warmed = await prefetchCorridorTiles({
      restLat: 31.72,
      restLng: 72.9789,
      dropLat: 31.725,
      dropLng: 72.982,
      templateUrl: 'https://tiles.example/{z}/{x}/{y}.png',
      maxTiles: 250,
      fetchImpl,
    });
    expect(warmed).toBeGreaterThan(0);
    expect(fetchImpl).toHaveBeenCalled();

    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
    render(<ResilientTileLayer />);
    expect(screen.getByText(/Map offline/i)).toBeTruthy();
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
  });
});

function jestOrViFn<T extends (...args: any[]) => any>(fn: T) {
  return vi.fn(fn);
}
