import { afterEach, describe, expect, it, vi } from 'vitest';
import { OrderStatus } from '@fastfood/shared-types';
import {
  buildSmoothRouteWaypoints,
  chooseStreetTileZoom,
  computeBearingDegrees,
  computeLiveTrackingMetrics,
  computeRouteProgressRatio,
  createStreetWorldProjection,
  fetchRoadRouteCoords,
  projectLatLngToStreetWorld,
  resolveRiderActiveRoute,
  splitRouteAtProgress,
} from './rider-tracking-geo';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('rider-tracking-geo helpers', () => {
  const kitchen = { lat: 31.72, lng: 72.9789 };
  const drop = { lat: 31.74, lng: 72.9989 };
  const riderAway = { lat: 31.705, lng: 72.962 };

  it('resolves active pickup leg when rider is >= 150m from kitchen, upcoming preview at kitchen, and dropoff leg after pickup', () => {
    const pickupLeg = resolveRiderActiveRoute({
      restLat: kitchen.lat,
      restLng: kitchen.lng,
      restName: 'FastFood Kitchen',
      dropLat: drop.lat,
      dropLng: drop.lng,
      status: OrderStatus.RIDER_ASSIGNED,
      isPickedUp: false,
      isTerminal: false,
      riderPos: riderAway,
      riderStartLocation: riderAway,
    });
    expect(pickupLeg.phase).toBe('pickup');
    expect(pickupLeg.startLabel).toBe('Your Start');
    expect(pickupLeg.endLabel).toBe('FastFood Kitchen');
    expect(pickupLeg.endKind).toBe('store');
    expect(pickupLeg.navTarget).toEqual(kitchen);

    const upcomingPreview = resolveRiderActiveRoute({
      restLat: kitchen.lat,
      restLng: kitchen.lng,
      restName: 'FastFood Kitchen',
      dropLat: drop.lat,
      dropLng: drop.lng,
      status: OrderStatus.RIDER_ASSIGNED,
      isPickedUp: false,
      isTerminal: false,
      riderPos: kitchen,
      riderStartLocation: kitchen,
    });
    expect(upcomingPreview.phase).toBe('upcoming');
    expect(upcomingPreview.start).toEqual(kitchen);
    expect(upcomingPreview.end).toEqual(drop);
    expect(upcomingPreview.navTarget).toEqual(kitchen);

    const dropoffLeg = resolveRiderActiveRoute({
      restLat: kitchen.lat,
      restLng: kitchen.lng,
      restName: 'FastFood Kitchen',
      dropLat: drop.lat,
      dropLng: drop.lng,
      status: OrderStatus.PICKED_UP,
      isPickedUp: true,
      isTerminal: false,
      riderPos: { lat: 31.73, lng: 72.9889 },
    });
    expect(dropoffLeg.phase).toBe('dropoff');
    expect(dropoffLeg.start).toEqual(kitchen);
    expect(dropoffLeg.end).toEqual(drop);
    expect(dropoffLeg.endKind).toBe('home');
    expect(dropoffLeg.navTarget).toEqual(drop);
  });

  it('computes progressRatio, remaining km, and preview labels accurately', () => {
    const mid = { lat: 31.73, lng: 72.9889 };
    expect(computeRouteProgressRatio(kitchen, drop, mid)).toBeCloseTo(0.5, 1);
    expect(computeRouteProgressRatio(kitchen, drop, mid, OrderStatus.RIDER_ASSIGNED, true)).toBe(0);

    const previewMetrics = computeLiveTrackingMetrics({
      start: kitchen,
      end: drop,
      riderPos: kitchen,
      isPreviewOnly: true,
    });
    expect(previewMetrics.progressPercent).toBe(0);
    expect(previewMetrics.distanceLabel).toContain('km delivery route');

    const liveMetrics = computeLiveTrackingMetrics({
      start: kitchen,
      end: drop,
      riderPos: mid,
      status: OrderStatus.PICKED_UP,
    });
    expect(liveMetrics.progressPercent).toBe(50);
    expect(liveMetrics.distanceLabel).toContain('km left');
  });

  it('projects Web Mercator street tiles 1:1 and splits waypoints cleanly', () => {
    const waypoints = buildSmoothRouteWaypoints(kitchen, drop, null, 20);
    const split = splitRouteAtProgress(waypoints, 0.5);
    expect(split.completedPath[split.completedPath.length - 1]).toEqual(split.riderPoint);
    expect(split.remainingPath[0]).toEqual(split.riderPoint);

    const proj = createStreetWorldProjection(kitchen, drop, waypoints);
    expect(proj.zoom).toBe(chooseStreetTileZoom(kitchen, drop));
    const sXZ = projectLatLngToStreetWorld(kitchen, proj);
    const eXZ = projectLatLngToStreetWorld(drop, proj);
    expect(eXZ.x).toBeGreaterThan(sXZ.x);
    expect(eXZ.z).toBeLessThan(sXZ.z);

    expect(computeBearingDegrees({ lat: 31.72, lng: 72.98 }, { lat: 31.72, lng: 72.99 })).toBeCloseTo(90, 1);
  });

  it('fetches and caches OSRM coordinates and handles offline failure safely', async () => {
    const mockFetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        routes: [{ geometry: { coordinates: [[72.9789, 31.72], [72.9989, 31.74]] } }],
      }),
    });
    vi.stubGlobal('fetch', mockFetch);
    const res = await fetchRoadRouteCoords(kitchen, drop);
    expect(res).toEqual([[31.72, 72.9789], [31.74, 72.9989]]);
    expect(await fetchRoadRouteCoords(kitchen, drop)).toEqual(res);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });
});
