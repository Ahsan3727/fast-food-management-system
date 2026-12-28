/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { CheckoutMapSection } from './CheckoutMapSection';
import { resetWebglSupportCacheForTests } from '@/lib/three-lifecycle';

vi.mock('leaflet', () => ({
  default: {
    divIcon: vi.fn((cfg) => cfg),
  },
}));

vi.mock('react-leaflet', () => ({
  MapContainer: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="checkout-leaflet-fallback">{children}</div>
  ),
  Marker: ({ position, icon }: { position: [number, number]; icon?: { html?: string } }) => (
    <div data-testid="checkout-marker" data-pos={position.join(',')} data-icon-html={icon?.html ?? ''} />
  ),
  Circle: ({ radius, pathOptions }: { radius: number; pathOptions?: { color?: string } }) => (
    <div data-testid="checkout-zone-circle" data-radius={radius} data-color={pathOptions?.color ?? ''} />
  ),
  useMap: () => ({ setView: vi.fn() }),
  useMapEvents: () => null,
}));

vi.mock('@/components/ResilientTileLayer', () => ({
  ResilientTileLayer: () => null,
}));

describe('CheckoutMapSection (3D Street Pin Picker & Zone Ring)', () => {
  beforeEach(() => {
    resetWebglSupportCacheForTests();
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('renders saved address chips, zone badge, GPS trigger, and SVG pin + zone circle fallback', async () => {
    const onFillSaved = vi.fn();
    const onUseMyLocation = vi.fn();
    const onSelectCoords = vi.fn();

    const { rerender } = render(
      <CheckoutMapSection
        savedAddresses={[
          { id: 'a1', label: 'Home', addressLine: 'House 12, Railway Road, Chiniot', lat: 31.725, lng: 72.982 },
        ]}
        onFillSaved={onFillSaved}
        markerPos={[31.725, 72.982]}
        onSelectCoords={onSelectCoords}
        detectingGps={false}
        onUseMyLocation={onUseMyLocation}
        locConfirmed
        outOfRadius={false}
        maxRadiusKm={15}
        distKm={2.3}
        restLat={31.72}
        restLng={72.9789}
        restaurantName="FastFood Kitchen"
      />,
    );

    expect(screen.getByTestId('checkout-zone-pill').textContent).toContain('2.3 km · Inside zone');
    fireEvent.click(screen.getByRole('button', { name: /Home: House 12/i }));
    expect(onFillSaved).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /Use my location/i }));
    expect(onUseMyLocation).toHaveBeenCalledTimes(1);

    await waitFor(() => {
      expect(screen.getByTestId('checkout-leaflet-fallback')).toBeTruthy();
    });

    expect(screen.getByTestId('checkout-zone-circle').getAttribute('data-radius')).toBe('15000');
    expect(screen.getByTestId('checkout-zone-circle').getAttribute('data-color')).toBe('#16a34a');

    const iconsHtml = screen
      .getAllByTestId('checkout-marker')
      .map((m) => m.getAttribute('data-icon-html') ?? '')
      .join('\n');
    expect(iconsHtml).toContain('data-symbol="checkout-home-pin"');
    expect(iconsHtml).toContain('data-symbol="checkout-store-pin"');

    // Out-of-radius state flips zone ring and pill warning
    rerender(
      <CheckoutMapSection
        savedAddresses={[]}
        onFillSaved={onFillSaved}
        markerPos={[31.92, 73.18]}
        onSelectCoords={onSelectCoords}
        detectingGps={false}
        onUseMyLocation={onUseMyLocation}
        locConfirmed
        outOfRadius
        maxRadiusKm={15}
        distKm={24.6}
        restLat={31.72}
        restLng={72.9789}
      />,
    );

    expect(screen.getByTestId('checkout-zone-pill').textContent).toContain('24.6 km · Max 15 km');
    expect(screen.getByTestId('checkout-zone-circle').getAttribute('data-color')).toBe('#dc2626');
  });
});
