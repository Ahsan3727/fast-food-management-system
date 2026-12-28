import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Circle, MapContainer, Marker, useMap, useMapEvents } from 'react-leaflet';
import { RESTAURANT_LAT, RESTAURANT_LNG } from '@fastfood/utils';
import { Icon } from '@/components/Icon';
import { ResilientTileLayer } from '@/components/ResilientTileLayer';
import type { SavedAddress } from '@/store/auth.store';

const LazyCheckoutThreePinCanvas = lazy(() =>
  import('./CheckoutThreePinCanvas').then((m) => ({ default: m.CheckoutThreePinCanvas })),
);

const homeDropSvgIcon = L.divIcon({
  html: `<div data-symbol="checkout-home-pin" aria-hidden="true" style="width:28px;height:31px;filter:drop-shadow(0 3px 6px rgba(15,23,42,0.3));">
    <svg viewBox="0 0 40 44" width="28" height="31" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M20 2C10.61 2 3 9.61 3 19c0 11.2 15.1 21.9 16.1 22.6a1.6 1.6 0 0 0 1.8 0C21.9 40.9 37 30.2 37 19 37 9.61 29.39 2 20 2Z" fill="#ea580c" stroke="#ffffff" stroke-width="2.5"/>
      <path d="M20 11.2 11.8 18h2.2v7.2h12V18h2.2L20 11.2Z" fill="#ffffff"/>
      <rect x="18.2" y="20.2" width="3.6" height="5" rx="0.8" fill="#ea580c"/>
    </svg>
  </div>`,
  iconSize: [28, 31],
  iconAnchor: [14, 30],
  className: '',
});

const storeSvgIcon = L.divIcon({
  html: `<div data-symbol="checkout-store-pin" aria-hidden="true" style="width:26px;height:29px;filter:drop-shadow(0 3px 6px rgba(15,23,42,0.26));">
    <svg viewBox="0 0 38 42" width="26" height="29" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M19 2C10.16 2 3 9.16 3 18c0 10.6 14.1 20.9 15.1 21.6a1.5 1.5 0 0 0 1.8 0C20.9 38.9 35 28.6 35 18 35 9.16 27.84 2 19 2Z" fill="#0284c7" stroke="#ffffff" stroke-width="2.4"/>
      <path d="M11.5 15.5h15l-1.3-3.5h-12.4l-1.3 3.5Z" fill="#ffffff"/>
      <rect x="12.5" y="16" width="13" height="8.5" rx="1.4" fill="#ffffff"/>
    </svg>
  </div>`,
  iconSize: [26, 29],
  iconAnchor: [13, 28],
  className: '',
});

function MapRecenter({ pos }: { pos: [number, number] }) {
  const map = useMap();
  useEffect(() => {
    map.setView(pos);
  }, [map, pos[0], pos[1]]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

function MapClickHandler({ onSelect }: { onSelect: (lat: number, lng: number) => void }) {
  useMapEvents({
    click(e) {
      onSelect(e.latlng.lat, e.latlng.lng);
    },
  });
  return null;
}

export interface CheckoutMapSectionProps {
  savedAddresses: SavedAddress[];
  onFillSaved: (addr: SavedAddress) => void;
  markerPos: [number, number];
  onSelectCoords: (lat: number, lng: number) => void;
  detectingGps: boolean;
  onUseMyLocation: () => void;
  locConfirmed: boolean;
  outOfRadius: boolean;
  maxRadiusKm: number;
  distKm: number;
  restLat?: number;
  restLng?: number;
  restaurantName?: string;
}

export function CheckoutMapSection({
  savedAddresses,
  onFillSaved,
  markerPos,
  onSelectCoords,
  detectingGps,
  onUseMyLocation,
  locConfirmed,
  outOfRadius,
  maxRadiusKm,
  distKm,
  restLat = RESTAURANT_LAT,
  restLng = RESTAURANT_LNG,
}: CheckoutMapSectionProps) {
  const [webglAvailable, setWebglAvailable] = useState(true);
  const handleWebglUnavailable = useCallback(() => setWebglAvailable(false), []);

  return (
    <>
      {savedAddresses.length > 0 && (
        <div style={{ display: 'flex', gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
          {savedAddresses.map((addr, idx) => (
            <button
              key={addr.id || addr._id || `${addr.addressLine}-${idx}`}
              type="button"
              onClick={() => onFillSaved(addr)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '6px 12px',
                borderRadius: 999,
                border: '1px solid var(--border)',
                background: 'var(--bg-surface)',
                color: 'var(--text)',
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              <Icon name={addr.label === 'Work' ? 'store' : 'home'} size={14} />
              {addr.label || 'Saved'}: {addr.addressLine.slice(0, 24)}
              {addr.addressLine.length > 24 ? '…' : ''}
            </button>
          ))}
        </div>
      )}

      <div
        style={{
          borderRadius: 16,
          overflow: 'hidden',
          marginBottom: 10,
          border: '1px solid var(--border)',
          background: 'var(--bg-surface)',
          boxShadow: 'var(--shadow-1)',
        }}
      >
        {/* Slim Header Strip OUTSIDE map glass so zone badges never cover streets */}
        <div
          style={{
            padding: '7px 12px',
            borderBottom: '1px solid var(--border)',
            background: 'var(--bg-surface)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
          }}
        >
          <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted)' }}>
            Tap street or drag pin
          </span>

          <span
            data-testid="checkout-zone-pill"
            style={{
              background: outOfRadius ? 'var(--danger-bg)' : 'var(--bg-sunken)',
              color: outOfRadius ? 'var(--danger)' : 'var(--text)',
              border: `1px solid ${outOfRadius ? 'var(--danger)' : 'var(--border)'}`,
              fontSize: 11,
              fontWeight: 800,
              padding: '3px 9px',
              borderRadius: 999,
              whiteSpace: 'nowrap',
            }}
          >
            {locConfirmed
              ? outOfRadius
                ? `${distKm.toFixed(1)} km · Max ${maxRadiusKm} km`
                : `${distKm.toFixed(1)} km · Inside zone`
              : `Max ${maxRadiusKm} km zone`}
          </span>
        </div>

        {/* Unobstructed 295px 3D Street Pin Picker Viewport */}
        <div style={{ position: 'relative', height: 295, background: 'var(--bg-sunken)' }}>
          {webglAvailable ? (
            <Suspense
              fallback={
                <div
                  data-testid="checkout-map-3d-loading"
                  style={{
                    height: '100%',
                    display: 'grid',
                    placeItems: 'center',
                    color: 'var(--text-muted)',
                    fontSize: 13,
                    fontWeight: 600,
                  }}
                >
                  Loading 3D street pin picker...
                </div>
              }
            >
              <LazyCheckoutThreePinCanvas
                restLat={restLat}
                restLng={restLng}
                markerPos={markerPos}
                maxRadiusKm={maxRadiusKm}
                outOfRadius={outOfRadius}
                onSelectCoords={onSelectCoords}
                onWebglUnavailable={handleWebglUnavailable}
              />
            </Suspense>
          ) : (
            <MapContainer
              center={markerPos}
              zoom={14}
              style={{ height: '100%', width: '100%' }}
              scrollWheelZoom={false}
              zoomControl={false}
            >
              <ResilientTileLayer />
              <MapRecenter pos={markerPos} />
              <MapClickHandler onSelect={onSelectCoords} />
              <Circle
                center={[restLat, restLng]}
                radius={maxRadiusKm * 1000}
                pathOptions={{
                  color: outOfRadius ? '#dc2626' : '#16a34a',
                  weight: 1.8,
                  dashArray: '6 6',
                  fillOpacity: 0.04,
                }}
              />
              <Marker position={[restLat, restLng]} icon={storeSvgIcon} />
              <Marker
                position={markerPos}
                icon={homeDropSvgIcon}
                draggable
                eventHandlers={{
                  dragend: (e: any) => {
                    const latlng = e.target.getLatLng();
                    onSelectCoords(latlng.lat, latlng.lng);
                  },
                }}
              />
            </MapContainer>
          )}
        </div>
      </div>

      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <button
          type="button"
          onClick={onUseMyLocation}
          disabled={detectingGps}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            padding: '8px 14px',
            borderRadius: 10,
            border: '1px solid var(--border)',
            background: 'var(--bg-surface)',
            color: 'var(--text)',
            fontSize: 13,
            fontWeight: 600,
            cursor: detectingGps ? 'wait' : 'pointer',
          }}
        >
          <Icon name="locate" size={16} />
          {detectingGps ? 'Locating…' : 'Use my location'}
        </button>
        {locConfirmed ? (
          outOfRadius ? (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12, color: 'var(--bad)', fontWeight: 700 }}>
              <Icon name="alert" size={14} /> Outside {maxRadiusKm} km delivery area ({distKm.toFixed(1)} km away)
            </span>
          ) : (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12, color: 'var(--ok)', fontWeight: 600 }}>
              <Icon name="check" size={14} /> Pin set ({distKm.toFixed(1)} km away)
            </span>
          )
        ) : (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12, color: 'var(--bad)', fontWeight: 600 }}>
            Tap map, drag pin, or use GPS to confirm
          </span>
        )}
      </div>
    </>
  );
}
