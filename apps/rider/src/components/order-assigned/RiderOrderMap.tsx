import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { openUrl, googleMapsDirectionsUrl } from '@/lib/platform';
import { Icon } from '@/components/Icon';
import { prefetchCorridorTiles } from '@/lib/tile-cache';
import {
  buildSmoothRouteWaypoints,
  computeLiveTrackingMetrics,
  fetchRoadRouteCoords,
  resolveRiderActiveRoute,
  splitRouteAtProgress,
  type LatLng,
} from '@/lib/rider-tracking-geo';
import { RiderStreetMapView } from './RiderStreetMapView';

const LazyRiderThreeMapCanvas = lazy(() =>
  import('./RiderThreeMapCanvas').then((m) => ({ default: m.RiderThreeMapCanvas })),
);

export interface RiderOrderMapProps {
  restLat: number;
  restLng: number;
  restName: string;
  dropLat: number;
  dropLng: number;
  status: string;
  isPickedUp: boolean;
  isTerminal: boolean;
  riderPos?: LatLng | null;
  riderStartLocation?: LatLng | null;
}

export function RiderOrderMap({
  restLat,
  restLng,
  restName,
  dropLat,
  dropLng,
  status,
  isPickedUp,
  isTerminal,
  riderPos = null,
  riderStartLocation = null,
}: RiderOrderMapProps) {
  const [webglAvailable, setWebglAvailable] = useState(true);
  const [roadCoords, setRoadCoords] = useState<[number, number][] | null>(null);

  useEffect(() => {
    if (!isTerminal && Number.isFinite(dropLat) && Number.isFinite(dropLng)) {
      void prefetchCorridorTiles({ restLat, restLng, dropLat, dropLng });
    }
  }, [restLat, restLng, dropLat, dropLng, isTerminal]);

  const resolved = useMemo(
    () =>
      resolveRiderActiveRoute({
        restLat,
        restLng,
        restName,
        dropLat,
        dropLng,
        status,
        isPickedUp,
        isTerminal,
        riderPos,
        riderStartLocation,
      }),
    [restLat, restLng, restName, dropLat, dropLng, status, isPickedUp, isTerminal, riderPos, riderStartLocation],
  );

  const routeKey = `${resolved.phase}:${resolved.start.lat.toFixed(4)},${resolved.start.lng.toFixed(4)}->${resolved.end.lat.toFixed(4)},${resolved.end.lng.toFixed(4)}`;

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    fetchRoadRouteCoords(resolved.start, resolved.end, controller.signal)
      .then((coords) => {
        if (!cancelled) setRoadCoords(coords);
      })
      .catch(() => {
        if (!cancelled) setRoadCoords(null);
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [routeKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleWebglUnavailable = useCallback(() => {
    setWebglAvailable(false);
  }, []);

  const metrics = useMemo(
    () =>
      computeLiveTrackingMetrics({
        start: resolved.start,
        end: resolved.end,
        riderPos,
        status,
        isPreviewOnly: resolved.phase === 'upcoming',
      }),
    [resolved.start, resolved.end, resolved.phase, riderPos, status],
  );

  const waypoints = useMemo(
    () => buildSmoothRouteWaypoints(resolved.start, resolved.end, roadCoords, 36),
    [resolved.start, resolved.end, roadCoords],
  );

  const routeSplit = useMemo(
    () => splitRouteAtProgress(waypoints, metrics.progressRatio),
    [waypoints, metrics.progressRatio],
  );

  const boundsPoints = useMemo<[number, number][]>(
    () => [
      [resolved.start.lat, resolved.start.lng],
      [resolved.end.lat, resolved.end.lng],
      ...(riderPos ? [[riderPos.lat, riderPos.lng] as [number, number]] : []),
    ],
    [resolved.start.lat, resolved.start.lng, resolved.end.lat, resolved.end.lng, riderPos],
  );

  return (
    <section
      aria-label="Rider live 3D street route"
      style={{
        borderRadius: 16,
        overflow: 'hidden',
        border: '1px solid var(--border)',
        background: 'var(--bg-surface)',
        marginBottom: 16,
        boxShadow: 'var(--shadow-1)',
      }}
    >
      <div style={{ position: 'relative', height: 265, background: 'var(--bg-sunken)' }}>
        {webglAvailable ? (
          <Suspense
            fallback={
              <div
                data-testid="rider-map-3d-loading"
                style={{
                  height: '100%',
                  display: 'grid',
                  placeItems: 'center',
                  color: 'var(--text-muted)',
                  fontSize: 13,
                  fontWeight: 600,
                }}
              >
                Loading 3D street route...
              </div>
            }
          >
            <LazyRiderThreeMapCanvas
              start={resolved.start}
              end={resolved.end}
              endKind={resolved.endKind}
              riderPos={riderPos}
              roadCoords={roadCoords}
              progressRatio={metrics.progressRatio}
              distanceLabel={metrics.distanceLabel}
              startLabel={resolved.startLabel}
              endLabel={resolved.endLabel}
              onWebglUnavailable={handleWebglUnavailable}
            />
          </Suspense>
        ) : (
          <RiderStreetMapView
            startLatLng={resolved.start}
            endLatLng={resolved.end}
            endKind={resolved.endKind}
            startLabel={resolved.startLabel}
            endLabel={resolved.endLabel}
            riderPos={riderPos}
            boundsPoints={boundsPoints}
            routeKey={routeKey}
            completedPath={routeSplit.completedPath}
            remainingPath={routeSplit.remainingPath}
          />
        )}

        <div
          style={{
            position: 'absolute',
            top: 10,
            left: 10,
            right: 10,
            zIndex: 450,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            flexWrap: 'wrap',
            pointerEvents: 'none',
          }}
        >
          <div
            style={{
              background: 'var(--toast-bg)',
              color: 'var(--toast-fg)',
              padding: '5px 10px',
              borderRadius: 999,
              fontSize: 11,
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              boxShadow: 'var(--shadow-2)',
            }}
          >
            <span
              style={{
                width: 7,
                height: 7,
                borderRadius: '50%',
                background: riderPos ? 'var(--success)' : 'var(--warning)',
              }}
            />
            <span>{resolved.headingBanner}</span>
          </div>

          <div
            data-testid="rider-remaining-km-pill"
            style={{
              background: 'var(--action-bg)',
              color: 'var(--action-fg)',
              fontSize: 12,
              fontWeight: 800,
              padding: '5px 12px',
              borderRadius: 999,
              boxShadow: 'var(--shadow-2)',
              whiteSpace: 'nowrap',
            }}
          >
            {metrics.distanceLabel}
          </div>
        </div>

        {!isTerminal && (
          <button
            type="button"
            onClick={() =>
              void openUrl(googleMapsDirectionsUrl(resolved.navTarget.lat, resolved.navTarget.lng))
            }
            style={{
              position: 'absolute',
              bottom: 10,
              right: 10,
              zIndex: 450,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '6px 12px',
              borderRadius: 999,
              border: 'none',
              background: 'var(--action-bg)',
              color: 'var(--action-fg)',
              fontSize: 12,
              fontWeight: 700,
              cursor: 'pointer',
              boxShadow: 'var(--shadow-2)',
            }}
          >
            <Icon name="nav" size={14} />
            <span>Navigate</span>
          </button>
        )}
      </div>

      <div
        data-testid="rider-route-progress-strip"
        style={{
          padding: '10px 14px 12px',
          borderTop: '1px solid var(--border)',
          background: 'var(--bg-surface)',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontSize: 11,
            fontWeight: 700,
            color: 'var(--text-muted)',
            marginBottom: 6,
            gap: 8,
          }}
        >
          <span style={{ color: 'var(--info)' }}>Start: {resolved.startLabel}</span>
          <span data-testid="rider-route-progress-percent" style={{ color: 'var(--text)' }}>
            {metrics.progressPercent}% of {metrics.totalLabel} covered
          </span>
          <span style={{ color: 'var(--success)' }}>{resolved.endLabel}</span>
        </div>

        <div
          role="progressbar"
          aria-label="Active leg route completion"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={metrics.progressPercent}
          style={{
            position: 'relative',
            height: 8,
            borderRadius: 999,
            background: 'var(--bg-sunken)',
            overflow: 'hidden',
          }}
        >
          <div
            data-testid="rider-route-progress-fill"
            style={{
              width: `${metrics.progressPercent}%`,
              height: '100%',
              borderRadius: 999,
              background: 'linear-gradient(90deg, var(--info) 0%, var(--flame) 65%, var(--success) 100%)',
              transition: 'width 400ms ease',
            }}
          />
        </div>
      </div>
    </section>
  );
}
