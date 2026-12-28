import { describe, expect, it, vi, afterEach } from 'vitest';
import { OrderStatus } from '@fastfood/shared-types';
import {
  buildSmoothRouteWaypoints,
  chooseStreetTileZoom,
  computeBearingDegrees,
  computeLiveTrackingMetrics,
  computeRouteProgressRatio,
  createStreetWorldProjection,
  fetchRoadRouteCoords,
  formatRemainingDistanceLabel,
  latLngToWorldXZ,
  latToTileY,
  lngToTileX,
  projectLatLngToStreetWorld,
  splitRouteAtProgress,
  streetWorldToLatLng,
} from './tracking-geo';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('tracking-geo helpers', () => {
  const start = { lat: 31.72, lng: 72.9789 };
  const end = { lat: 31.74, lng: 72.9989 };

  it('computes progressRatio cleanly along route and clamps detours', () => {
    expect(computeRouteProgressRatio(start, end, null)).toBe(0);
    expect(computeRouteProgressRatio(start, end, start)).toBe(0);

    const mid = { lat: 31.73, lng: 72.9889 };
    expect(computeRouteProgressRatio(start, end, mid)).toBeCloseTo(0.5, 1);

    const pastHome = { lat: 31.76, lng: 73.02 };
    expect(computeRouteProgressRatio(start, end, pastHome)).toBe(1);

    const behindStart = { lat: 31.7, lng: 72.95 };
    expect(computeRouteProgressRatio(start, end, behindStart)).toBe(0);

    expect(computeRouteProgressRatio(start, end, start, OrderStatus.DELIVERED)).toBe(1);
  });

  it('calculates remaining km and formatted distance labels', () => {
    expect(formatRemainingDistanceLabel(0, OrderStatus.DELIVERED)).toBe('0.0 km left · Arrived');
    expect(formatRemainingDistanceLabel(0.1)).toBe('Arriving now (< 150 m)');
    expect(formatRemainingDistanceLabel(2.36)).toBe('2.4 km left');

    const metricsAtStart = computeLiveTrackingMetrics({ start, end, riderPos: null });
    expect(metricsAtStart.hasLiveGps).toBe(false);
    expect(metricsAtStart.progressPercent).toBe(0);
    expect(metricsAtStart.remainingKm).toBeCloseTo(metricsAtStart.totalRouteKm, 3);
    expect(metricsAtStart.distanceLabel).toContain('km left');

    const mid = { lat: 31.73, lng: 72.9889 };
    const metricsMid = computeLiveTrackingMetrics({ start, end, riderPos: mid });
    expect(metricsMid.hasLiveGps).toBe(true);
    expect(metricsMid.progressPercent).toBe(50);
    expect(metricsMid.remainingKm).toBeLessThan(metricsAtStart.remainingKm);
  });

  it('builds curved fallback waypoints and splits completed vs remaining segments', () => {
    const waypoints = buildSmoothRouteWaypoints(start, end, null, 20);
    expect(waypoints.length).toBe(21);
    expect(waypoints[0][0]).toBeCloseTo(start.lat, 5);
    expect(waypoints[20][0]).toBeCloseTo(end.lat, 5);

    const atStart = splitRouteAtProgress(waypoints, 0);
    expect(atStart.completedPath).toHaveLength(1);
    expect(atStart.remainingPath.length).toBe(21);

    const atMid = splitRouteAtProgress(waypoints, 0.5);
    expect(atMid.completedPath.length).toBeGreaterThan(2);
    expect(atMid.remainingPath.length).toBeGreaterThan(2);
    expect(atMid.completedPath[atMid.completedPath.length - 1]).toEqual(atMid.riderPoint);
    expect(atMid.remainingPath[0]).toEqual(atMid.riderPoint);

    const atEnd = splitRouteAtProgress(waypoints, 1);
    expect(atEnd.completedPath.length).toBe(21);
    expect(atEnd.remainingPath).toHaveLength(1);
  });

  it('aligns Web Mercator slippy tiles 1:1 with Three.js street world coordinates and compass bearing', () => {
    const origin = { lat: 31.72, lng: 72.9789 };
    const northEast = { lat: 31.73, lng: 72.9889 };
    const originXZ = latLngToWorldXZ(origin, origin, 10);
    const neXZ = latLngToWorldXZ(northEast, origin, 10);
    expect(originXZ.x).toBe(0);
    expect(neXZ.x).toBeGreaterThan(0);
    expect(neXZ.z).toBeLessThan(0);

    const proj = createStreetWorldProjection(start, end);
    expect(proj.zoom).toBe(chooseStreetTileZoom(start, end));
    expect(proj.maxTileX - proj.minTileX).toBeGreaterThanOrEqual(2);
    expect(proj.maxTileY - proj.minTileY).toBeGreaterThanOrEqual(2);

    const sWorld = projectLatLngToStreetWorld(start, proj);
    const eWorld = projectLatLngToStreetWorld(end, proj);
    // End is North-East of Start => +X (East), -Z (North)
    expect(eWorld.x).toBeGreaterThan(sWorld.x);
    expect(eWorld.z).toBeLessThan(sWorld.z);

    // Exact tile center consistency check & inverse Mercator round-trip
    expect(lngToTileX(0, 2)).toBeCloseTo(2, 6);
    expect(latToTileY(0, 2)).toBeCloseTo(2, 6);
    const roundTrip = streetWorldToLatLng(eWorld.x, eWorld.z, proj);
    expect(roundTrip.lat).toBeCloseTo(end.lat, 4);
    expect(roundTrip.lng).toBeCloseTo(end.lng, 4);

    // Compass bearing checks (0 = N, 90 = E, 180 = S, 270 = W)
    expect(computeBearingDegrees({ lat: 31.72, lng: 72.98 }, { lat: 31.73, lng: 72.98 })).toBeCloseTo(0, 1);
    expect(computeBearingDegrees({ lat: 31.72, lng: 72.98 }, { lat: 31.72, lng: 72.99 })).toBeCloseTo(90, 1);
    expect(computeBearingDegrees({ lat: 31.73, lng: 72.98 }, { lat: 31.72, lng: 72.98 })).toBeCloseTo(180, 1);
  });

  it('fetches and caches OSRM coordinates and returns null safely on HTTP errors', async () => {
    const mockFetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        routes: [
          {
            geometry: {
              coordinates: [
                [72.9789, 31.72],
                [72.985, 31.728],
                [72.9989, 31.74],
              ],
            },
          },
        ],
      }),
    });
    vi.stubGlobal('fetch', mockFetch);

    const coords = await fetchRoadRouteCoords({ lat: 31.721, lng: 72.979 }, { lat: 31.741, lng: 72.999 });
    expect(coords).toEqual([
      [31.72, 72.9789],
      [31.728, 72.985],
      [31.74, 72.9989],
    ]);

    const cached = await fetchRoadRouteCoords({ lat: 31.721, lng: 72.979 }, { lat: 31.741, lng: 72.999 });
    expect(cached).toEqual(coords);
    expect(mockFetch).toHaveBeenCalledTimes(1);

    vi.stubGlobal('fetch', vi.fn().mockRejectedValueOnce(new Error('offline')));
    const errRes = await fetchRoadRouteCoords({ lat: 31.71, lng: 72.97 }, { lat: 31.75, lng: 73.01 });
    expect(errRes).toBeNull();
  });
});
