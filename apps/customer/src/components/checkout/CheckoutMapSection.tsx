import { useEffect } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { MapContainer, Marker, useMap, useMapEvents } from 'react-leaflet';
import { Icon } from '@/components/Icon';
import { ResilientTileLayer } from '@/components/ResilientTileLayer';
import type { SavedAddress } from '@/store/auth.store';

const pinIcon = L.divIcon({
  html: '<div class="ff-map-marker ff-map-marker--home" aria-hidden="true"><span>PIN</span></div>',
  iconSize: [34, 34],
  iconAnchor: [17, 34],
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

interface CheckoutMapSectionProps {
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
}: CheckoutMapSectionProps) {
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

      <div style={{ borderRadius: 14, overflow: 'hidden', marginBottom: 10, border: '1px solid var(--border)' }}>
        <MapContainer
          center={markerPos}
          zoom={14}
          style={{ height: 200, width: '100%' }}
          scrollWheelZoom={false}
          zoomControl={false}
        >
          <ResilientTileLayer />
          <MapRecenter pos={markerPos} />
          <MapClickHandler onSelect={onSelectCoords} />
          <Marker
            position={markerPos}
            icon={pinIcon}
            draggable
            eventHandlers={{
              dragend: (e: any) => {
                const latlng = e.target.getLatLng();
                onSelectCoords(latlng.lat, latlng.lng);
              },
            }}
          />
        </MapContainer>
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
