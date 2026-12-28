import { useEffect } from 'react';
import { MapContainer, Marker, Popup, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { openUrl, googleMapsDirectionsUrl } from '@/lib/platform';
import { Icon } from '@/components/Icon';
import { ResilientTileLayer } from '@/components/ResilientTileLayer';
import { prefetchCorridorTiles } from '@/lib/tile-cache';

function MapFitBounds({ points }: { points: [number, number][] }) {
  const map = useMap();
  const key = points.map((p) => `${p[0].toFixed(4)},${p[1].toFixed(4)}`).join('|');
  useEffect(() => {
    if (points.length >= 2) {
      map.fitBounds(L.latLngBounds(points), { padding: [32, 32], maxZoom: 15 });
    }
  }, [map, key]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

const restaurantIcon = L.divIcon({
  html: '<div class="ff-map-marker ff-map-marker--store" aria-hidden="true"><span>HQ</span></div>',
  iconSize: [34, 34],
  iconAnchor: [17, 17],
  className: '',
});

const dropIcon = L.divIcon({
  html: '<div class="ff-map-marker ff-map-marker--home" aria-hidden="true"><span>DROP</span></div>',
  iconSize: [38, 38],
  iconAnchor: [19, 38],
  className: '',
});

interface RiderOrderMapProps {
  restLat: number;
  restLng: number;
  restName: string;
  dropLat: number;
  dropLng: number;
  status: string;
  isPickedUp: boolean;
  isTerminal: boolean;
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
}: RiderOrderMapProps) {
  useEffect(() => {
    if (!isTerminal && Number.isFinite(dropLat) && Number.isFinite(dropLng)) {
      void prefetchCorridorTiles({ restLat, restLng, dropLat, dropLng });
    }
  }, [restLat, restLng, dropLat, dropLng, isTerminal]);

  return (
    <div
      style={{
        position: 'relative',
        height: 200,
        borderRadius: 16,
        overflow: 'hidden',
        border: '1px solid var(--border)',
        marginBottom: 16,
      }}
    >
      <MapContainer center={[restLat, restLng]} zoom={13} style={{ height: '100%', width: '100%' }} zoomControl={false}>
        <ResilientTileLayer />
        <MapFitBounds points={[[restLat, restLng], [dropLat, dropLng]]} />
        <Marker position={[restLat, restLng]} icon={restaurantIcon}>
          <Popup>Pickup: {restName}</Popup>
        </Marker>
        <Marker position={[dropLat, dropLng]} icon={dropIcon}>
          <Popup>Drop: Customer</Popup>
        </Marker>
      </MapContainer>

      <div
        style={{
          position: 'absolute',
          top: 10,
          left: 10,
          zIndex: 450,
          background: 'var(--toast-bg)',
          color: 'var(--toast-fg)',
          padding: '4px 10px',
          borderRadius: 8,
          fontSize: 11,
          fontWeight: 600,
          display: 'flex',
          alignItems: 'center',
          gap: 6,
        }}
      >
        <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--ok)' }} />
        {isTerminal
          ? `Order ${String(status).replace(/_/g, ' ')}`
          : isPickedUp
            ? 'Heading to Customer Drop'
            : 'Heading to Kitchen Pickup'}
      </div>

      {!isTerminal && (
        <button
          type="button"
          onClick={() => void openUrl(googleMapsDirectionsUrl(isPickedUp ? dropLat : restLat, isPickedUp ? dropLng : restLng))}
          style={{
            position: 'absolute',
            bottom: 10,
            right: 10,
            zIndex: 450,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            padding: '6px 12px',
            borderRadius: 10,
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
  );
}
