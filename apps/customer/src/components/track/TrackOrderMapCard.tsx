import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import {
  buildSmoothRouteWaypoints,
  computeLiveTrackingMetrics,
  fetchRoadRouteCoords,
  splitRouteAtProgress,
  type LatLng,
} from '@/lib/tracking-geo';
import { TrackStreetMapView } from './TrackStreetMapView';

const LazyTrackThreeMapCanvas = lazy(() =>
  import('./TrackThreeMapCanvas').then((m) => ({ default: m.TrackThreeMapCanvas })),
);

export interface TrackOrderMapCardProps {
  restLat: number;
  restLng: number;
  deliveryLat: number;
  deliveryLng: number;
  restaurantName: string;
  riderPos: LatLng | null;
  riderStartLocation?: LatLng | null;
  mapPoints: [number, number][];
  orderStatus?: string;
  etaMinsRemaining?: number | null;
  riderUpdatedAt?: number | null;
}

export function TrackOrderMapCard({
  restLat,
  restLng,
  deliveryLat,
  deliveryLng,
  restaurantName,
  riderPos,
  riderStartLocation,
  mapPoints,
  orderStatus,
  etaMinsRemaining,
  riderUpdatedAt,
}: TrackOrderMapCardProps) {
  const [viewMode, setViewMode] = useState<'3d' | 'street'>('3d');
  const [webglAvailable, setWebglAvailable] = useState(true);
  const [roadCoords, setRoadCoords] = useState<[number, number][] | null>(null);
  const [isSyncStale, setIsSyncStale] = useState(false);

  const startLatLng = useMemo<LatLng>(
    () => riderStartLocation ?? { lat: restLat, lng: restLng },
    [riderStartLocation?.lat, riderStartLocation?.lng, restLat, restLng], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const endLatLng = useMemo<LatLng>(
    () => ({ lat: deliveryLat, lng: deliveryLng }),
    [deliveryLat, deliveryLng],
  );

  const hasSeparateOrigin =
    Math.abs(startLatLng.lat - restLat) > 0.001 || Math.abs(startLatLng.lng - restLng) > 0.001;
  const startLabel = hasSeparateOrigin ? 'Rider Start' : restaurantName || 'Kitchen HQ';
  const routeKey = `${startLatLng.lat.toFixed(4)},${startLatLng.lng.toFixed(4)}->${endLatLng.lat.toFixed(4)},${endLatLng.lng.toFixed(4)}`;

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    fetchRoadRouteCoords(startLatLng, endLatLng, controller.signal)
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

  useEffect(() => {
    if (!riderUpdatedAt) {
      setIsSyncStale(false);
      return;
    }
    const checkStale = () => setIsSyncStale(Date.now() - riderUpdatedAt > 20_000);
    checkStale();
    const timer = setInterval(checkStale, 5_000);
    return () => clearInterval(timer);
  }, [riderUpdatedAt]);

  const handleWebglUnavailable = useCallback(() => {
    setWebglAvailable(false);
    setViewMode('street');
  }, []);

  const metrics = useMemo(
    () =>
      computeLiveTrackingMetrics({
        start: startLatLng,
        end: endLatLng,
        riderPos,
        status: orderStatus,
      }),
    [startLatLng, endLatLng, riderPos, orderStatus],
  );

  const waypoints = useMemo(
    () => buildSmoothRouteWaypoints(startLatLng, endLatLng, roadCoords, 28),
    [startLatLng, endLatLng, roadCoords],
  );

  const routeSplit = useMemo(
    () => splitRouteAtProgress(waypoints, metrics.progressRatio),
    [waypoints, metrics.progressRatio],
  );

  const boundsPoints = useMemo<[number, number][]>(
    () => [[startLatLng.lat, startLatLng.lng], [deliveryLat, deliveryLng], ...mapPoints],
    [startLatLng.lat, startLatLng.lng, deliveryLat, deliveryLng, mapPoints],
  );

  const effectiveMode = viewMode === '3d' && webglAvailable ? '3d' : 'street';

  return (
    <section
      aria-label="Live delivery tracking map"
      style={{
        borderRadius: 16,
        overflow: 'hidden',
        border: '1px solid var(--border)',
        background: 'var(--bg-surface)',
        marginBottom: 16,
        boxShadow: 'var(--shadow-1)',
      }}
    >
      <div style={{ position: 'relative', height: 260, background: 'var(--bg-sunken)' }}>
        {effectiveMode === '3d' ? (
          <Suspense
            fallback={
              <div
                data-testid="map-3d-loading"
                style={{
                  height: '100%',
                  display: 'grid',
                  placeItems: 'center',
                  color: 'var(--text-muted)',
                  fontSize: 13,
                  fontWeight: 600,
                }}
              >
                Loading interactive 3D route...
              </div>
            }
          >
            <LazyTrackThreeMapCanvas
              start={startLatLng}
              end={endLatLng}
              riderPos={riderPos}
              roadCoords={roadCoords}
              progressRatio={metrics.progressRatio}
              startLabel={startLabel}
              onWebglUnavailable={handleWebglUnavailable}
            />
          </Suspense>
        ) : (
          <TrackStreetMapView
            restLat={restLat}
            restLng={restLng}
            deliveryLat={deliveryLat}
            deliveryLng={deliveryLng}
            restaurantName={restaurantName}
            startLatLng={startLatLng}
            startLabel={startLabel}
            hasSeparateOrigin={hasSeparateOrigin}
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
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <div
              style={{
                background: 'var(--toast-bg)',
                color: 'var(--toast-fg)',
                fontSize: 11,
                fontWeight: 700,
                padding: '5px 10px',
                borderRadius: 999,
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                boxShadow: 'var(--shadow-2)',
              }}
            >
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: '50%',
                  background: riderPos ? 'var(--success)' : 'var(--warning)',
                }}
              />
              <span>
                {riderPos
                  ? isSyncStale
                    ? 'Location updating...'
                    : 'Live Rider GPS'
                  : 'Waiting for rider GPS'}
              </span>
            </div>

            <div
              data-testid="remaining-km-pill"
              style={{
                background: 'var(--action-bg)',
                color: 'var(--action-fg)',
                fontSize: 12,
                fontWeight: 800,
                padding: '5px 11px',
                borderRadius: 999,
                boxShadow: 'var(--shadow-2)',
                whiteSpace: 'nowrap',
              }}
            >
              {metrics.distanceLabel}
              {etaMinsRemaining != null ? ` · ~${etaMinsRemaining}m` : ''}
            </div>
          </div>

          <div
            role="group"
            aria-label="Map view mode"
            style={{
              display: 'inline-flex',
              background: 'var(--bg-surface)',
              border: '1px solid var(--border)',
              borderRadius: 999,
              padding: 2,
              gap: 2,
              pointerEvents: 'auto',
              boxShadow: 'var(--shadow-1)',
            }}
          >
            {webglAvailable && (
              <button
                type="button"
                aria-pressed={effectiveMode === '3d'}
                onClick={() => setViewMode('3d')}
                style={{
                  border: 'none',
                  borderRadius: 999,
                  padding: '4px 9px',
                  fontSize: 11,
                  fontWeight: 700,
                  cursor: 'pointer',
                  background: effectiveMode === '3d' ? 'var(--action-bg)' : 'transparent',
                  color: effectiveMode === '3d' ? 'var(--action-fg)' : 'var(--text-muted)',
                }}
              >
                3D Route
              </button>
            )}
            <button
              type="button"
              aria-pressed={effectiveMode === 'street'}
              onClick={() => setViewMode('street')}
              style={{
                border: 'none',
                borderRadius: 999,
                padding: '4px 9px',
                fontSize: 11,
                fontWeight: 700,
                cursor: 'pointer',
                background: effectiveMode === 'street' ? 'var(--action-bg)' : 'transparent',
                color: effectiveMode === 'street' ? 'var(--action-fg)' : 'var(--text-muted)',
              }}
            >
              Street Map
            </button>
          </div>
        </div>
      </div>

      <div
        data-testid="route-progress-strip"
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
          <span style={{ color: 'var(--info)' }}>Start: {startLabel}</span>
          <span data-testid="route-progress-percent" style={{ color: 'var(--text)' }}>
            {metrics.progressPercent}% of {metrics.totalLabel} covered
          </span>
          <span style={{ color: 'var(--success)' }}>Customer Home</span>
        </div>

        <div
          role="progressbar"
          aria-label="Rider route completion"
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
            data-testid="route-progress-fill"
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
