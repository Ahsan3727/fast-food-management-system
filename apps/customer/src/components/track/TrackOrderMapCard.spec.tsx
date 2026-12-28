/** @vitest-environment jsdom */
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { OrderStatus } from '@fastfood/shared-types';
import { TrackOrderMapCard } from './TrackOrderMapCard';
import * as trackingGeo from '@/lib/tracking-geo';

vi.mock('leaflet', () => ({
  default: {
    divIcon: vi.fn((cfg) => cfg),
    latLngBounds: vi.fn((pts) => pts),
  },
}));

vi.mock('react-leaflet', () => ({
  MapContainer: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="leaflet-street-map">{children}</div>
  ),
  Marker: ({ position, children }: { position: [number, number]; children?: React.ReactNode }) => (
    <div data-testid="leaflet-marker" data-pos={position.join(',')}>
      {children}
    </div>
  ),
  Popup: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
  Polyline: ({
    positions,
    pathOptions,
  }: {
    positions: [number, number][];
    pathOptions?: { color?: string; dashArray?: string };
  }) => (
    <div
      data-testid={pathOptions?.dashArray ? 'polyline-remaining' : 'polyline-completed'}
      data-color={pathOptions?.color ?? ''}
      data-count={positions.length}
    />
  ),
  useMap: () => ({
    fitBounds: vi.fn(),
    setView: vi.fn(),
  }),
}));

vi.mock('@/components/ResilientTileLayer', () => ({
  ResilientTileLayer: () => null,
}));

describe('TrackOrderMapCard', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(trackingGeo, 'fetchRoadRouteCoords').mockResolvedValue(null);
  });

  afterEach(() => {
    cleanup();
  });

  it('displays live remaining km, route progress fill, and falls back to Street Map when WebGL is unavailable', async () => {
    const start = { lat: 31.72, lng: 72.9789 };
    const home = { lat: 31.74, lng: 72.9989 };
    const midRider = { lat: 31.73, lng: 72.9889 };
    const expected = trackingGeo.computeLiveTrackingMetrics({
      start,
      end: home,
      riderPos: midRider,
      status: OrderStatus.PICKED_UP,
    });

    render(
      <TrackOrderMapCard
        restLat={start.lat}
        restLng={start.lng}
        deliveryLat={home.lat}
        deliveryLng={home.lng}
        restaurantName="FastFood Kitchen"
        riderPos={midRider}
        riderStartLocation={start}
        mapPoints={[
          [start.lat, start.lng],
          [home.lat, home.lng],
          [midRider.lat, midRider.lng],
        ]}
        orderStatus={OrderStatus.PICKED_UP}
        etaMinsRemaining={8}
        riderUpdatedAt={Date.now()}
      />,
    );

    expect(screen.getByTestId('remaining-km-pill').textContent).toContain(expected.distanceLabel);
    expect(screen.getByTestId('remaining-km-pill').textContent).toContain('~8m');
    expect(screen.getByTestId('route-progress-percent').textContent).toContain(`${expected.progressPercent}%`);
    expect(screen.getByTestId('route-progress-fill').style.width).toBe(`${expected.progressPercent}%`);
    expect(screen.getByText('Customer Home')).toBeTruthy();
    expect(screen.getByText('Live Rider GPS')).toBeTruthy();

    // jsdom lacks WebGL, so TrackThreeMapCanvas triggers onWebglUnavailable -> Street Map polylines appear
    await waitFor(() => {
      expect(screen.getByTestId('leaflet-street-map')).toBeTruthy();
    });

    const completedLine = screen.getByTestId('polyline-completed');
    const remainingLine = screen.getByTestId('polyline-remaining');
    expect(completedLine.getAttribute('data-color')).toBe('#f97316');
    expect(remainingLine.getAttribute('data-color')).toBe('#78716c');
    expect(Number(completedLine.getAttribute('data-count'))).toBeGreaterThanOrEqual(2);
    expect(Number(remainingLine.getAttribute('data-count'))).toBeGreaterThanOrEqual(2);
  });

  it('shows separate Rider Start label and 100% Arrived state when delivered', async () => {
    render(
      <TrackOrderMapCard
        restLat={31.72}
        restLng={72.9789}
        deliveryLat={31.74}
        deliveryLng={72.9989}
        restaurantName="FastFood Kitchen"
        riderPos={{ lat: 31.74, lng: 72.9989 }}
        riderStartLocation={{ lat: 31.71, lng: 72.968 }}
        mapPoints={[
          [31.71, 72.968],
          [31.74, 72.9989],
        ]}
        orderStatus={OrderStatus.DELIVERED}
      />,
    );

    expect(screen.getByTestId('remaining-km-pill').textContent).toContain('0.0 km left · Arrived');
    expect(screen.getByTestId('route-progress-percent').textContent).toContain('100%');
    expect(screen.getByText('Start: Rider Start')).toBeTruthy();

    await waitFor(() => {
      expect(screen.getByTestId('leaflet-street-map')).toBeTruthy();
    });
  });

  it('renders waiting state cleanly with 0% progress when riderPos is null', async () => {
    render(
      <TrackOrderMapCard
        restLat={31.72}
        restLng={72.9789}
        deliveryLat={31.735}
        deliveryLng={72.992}
        restaurantName="FastFood Kitchen"
        riderPos={null}
        mapPoints={[
          [31.72, 72.9789],
          [31.735, 72.992],
        ]}
      />,
    );

    expect(screen.getByText('Waiting for rider GPS')).toBeTruthy();
    expect(screen.getByTestId('route-progress-percent').textContent).toContain('0%');
    expect(screen.getByTestId('route-progress-fill').style.width).toBe('0%');

    await waitFor(() => {
      expect(screen.getByTestId('leaflet-street-map')).toBeTruthy();
    });
  });
});
