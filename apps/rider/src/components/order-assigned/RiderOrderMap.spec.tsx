/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { OrderStatus } from '@fastfood/shared-types';
import { RiderOrderMap } from './RiderOrderMap';
import * as riderGeo from '@/lib/rider-tracking-geo';
import * as platform from '@/lib/platform';

vi.mock('@/lib/tile-cache', () => ({
  prefetchCorridorTiles: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('leaflet', () => ({
  default: {
    divIcon: vi.fn((cfg) => cfg),
    latLngBounds: vi.fn((pts) => pts),
  },
}));

vi.mock('react-leaflet', () => ({
  MapContainer: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="rider-leaflet-street-map">{children}</div>
  ),
  Marker: ({
    position,
    icon,
    children,
  }: {
    position: [number, number];
    icon?: { html?: string };
    children?: React.ReactNode;
  }) => (
    <div data-testid="rider-leaflet-marker" data-pos={position.join(',')} data-icon-html={icon?.html ?? ''}>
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
  }) => {
    const testId = pathOptions?.dashArray
      ? 'rider-polyline-remaining'
      : pathOptions?.color === '#f97316'
        ? 'rider-polyline-completed'
        : 'rider-polyline-shadow';
    return (
      <div
        data-testid={testId}
        data-color={pathOptions?.color ?? ''}
        data-count={positions.length}
      />
    );
  },
  useMap: () => ({
    fitBounds: vi.fn(),
    setView: vi.fn(),
  }),
}));

vi.mock('@/components/ResilientTileLayer', () => ({
  ResilientTileLayer: () => null,
}));

describe('RiderOrderMap (Unified 3D Street Route)', () => {
  const kitchen = { lat: 31.72, lng: 72.9789 };
  const drop = { lat: 31.74, lng: 72.9989 };

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(riderGeo, 'fetchRoadRouteCoords').mockResolvedValue(null);
  });

  afterEach(() => {
    cleanup();
  });

  it('tracks Phase 1 pickup leg (Your Start -> Kitchen Pickup) with live km left and kitchen navigation', async () => {
    const openSpy = vi.spyOn(platform, 'openUrl').mockResolvedValue(undefined);
    const startOrigin = { lat: 31.7, lng: 72.9589 };
    const midToKitchen = { lat: 31.71, lng: 72.9689 };

    render(
      <RiderOrderMap
        restLat={kitchen.lat}
        restLng={kitchen.lng}
        restName="FastFood Kitchen"
        dropLat={drop.lat}
        dropLng={drop.lng}
        status={OrderStatus.RIDER_ASSIGNED}
        isPickedUp={false}
        isTerminal={false}
        riderPos={midToKitchen}
        riderStartLocation={startOrigin}
      />,
    );

    expect(screen.getByText('Heading to Kitchen Pickup')).toBeTruthy();
    expect(screen.getByText('Start: Your Start')).toBeTruthy();
    expect(screen.getAllByText('FastFood Kitchen').length).toBeGreaterThan(0);
    expect(screen.getByTestId('rider-remaining-km-pill').textContent).toContain('km left');
    expect(screen.getByTestId('rider-route-progress-percent').textContent).toContain('50%');

    fireEvent.click(screen.getByRole('button', { name: /Navigate/i }));
    expect(openSpy).toHaveBeenCalledWith(
      platform.googleMapsDirectionsUrl(kitchen.lat, kitchen.lng),
    );

    await waitFor(() => {
      expect(screen.getByTestId('rider-leaflet-street-map')).toBeTruthy();
    });

    const markerHtmls = screen
      .getAllByTestId('rider-leaflet-marker')
      .map((el) => el.getAttribute('data-icon-html') ?? '')
      .join('\n');
    expect(markerHtmls).toContain('data-symbol="rider-origin"');
    expect(markerHtmls).toContain('data-symbol="kitchen-pickup"');
    expect(markerHtmls).toContain('data-symbol="rider-scooter"');
  });

  it('tracks Phase 2 dropoff leg (Kitchen -> Customer Drop) with 3-layer route polylines and rotated SVG symbols', async () => {
    const openSpy = vi.spyOn(platform, 'openUrl').mockResolvedValue(undefined);
    const midToCustomer = { lat: 31.73, lng: 72.9889 };

    render(
      <RiderOrderMap
        restLat={kitchen.lat}
        restLng={kitchen.lng}
        restName="FastFood Kitchen"
        dropLat={drop.lat}
        dropLng={drop.lng}
        status={OrderStatus.PICKED_UP}
        isPickedUp
        isTerminal={false}
        riderPos={midToCustomer}
      />,
    );

    expect(screen.getByText('Heading to Customer Drop')).toBeTruthy();
    expect(screen.getByText('Start: FastFood Kitchen')).toBeTruthy();
    expect(screen.getAllByText('Customer Drop').length).toBeGreaterThan(0);
    expect(screen.getByTestId('rider-route-progress-percent').textContent).toContain('50%');
    expect(screen.getByTestId('rider-route-progress-fill').style.width).toBe('50%');

    fireEvent.click(screen.getByRole('button', { name: /Navigate/i }));
    expect(openSpy).toHaveBeenCalledWith(platform.googleMapsDirectionsUrl(drop.lat, drop.lng));

    await waitFor(() => {
      expect(screen.getByTestId('rider-leaflet-street-map')).toBeTruthy();
    });

    expect(screen.getByTestId('rider-polyline-shadow').getAttribute('data-color')).toBe('#0f172a');
    expect(screen.getByTestId('rider-polyline-completed').getAttribute('data-color')).toBe('#f97316');
    expect(screen.getByTestId('rider-polyline-remaining').getAttribute('data-color')).toBe('#64748b');

    const markerHtmls = screen
      .getAllByTestId('rider-leaflet-marker')
      .map((el) => el.getAttribute('data-icon-html') ?? '')
      .join('\n');
    expect(markerHtmls).toContain('data-symbol="kitchen-pickup"');
    expect(markerHtmls).toContain('data-symbol="customer-home"');
    expect(markerHtmls).toContain('data-symbol="rider-scooter"');
    expect(markerHtmls).toContain('rotate(');
  });

  it('shows 100% Arrived state and hides Navigate button when delivered', async () => {
    render(
      <RiderOrderMap
        restLat={kitchen.lat}
        restLng={kitchen.lng}
        restName="FastFood Kitchen"
        dropLat={drop.lat}
        dropLng={drop.lng}
        status={OrderStatus.DELIVERED}
        isPickedUp={false}
        isTerminal
        riderPos={drop}
      />,
    );

    expect(screen.getByTestId('rider-remaining-km-pill').textContent).toContain('0.0 km left · Arrived');
    expect(screen.getByTestId('rider-route-progress-percent').textContent).toContain('100%');
    expect(screen.queryByRole('button', { name: /Navigate/i })).toBeNull();

    await waitFor(() => {
      expect(screen.getByTestId('rider-leaflet-street-map')).toBeTruthy();
    });
  });
});
