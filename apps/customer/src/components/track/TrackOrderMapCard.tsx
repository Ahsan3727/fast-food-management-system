import { useEffect, useRef } from 'react';
import { MapContainer, Marker, Popup, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { ResilientTileLayer } from '@/components/ResilientTileLayer';

function MapFitBounds({ points }: { points: [number, number][] }) {
  const map = useMap();
  const initialFitDoneRef = useRef(false);
  useEffect(() => {
    if (initialFitDoneRef.current || points.length === 0) return;
    if (points.length >= 2) {
      map.fitBounds(L.latLngBounds(points), { padding: [36, 36], maxZoom: 15 });
      initialFitDoneRef.current = true;
    } else {
      map.setView(points[0], 14);
      initialFitDoneRef.current = true;
    }
  }, [map, points]);
  return null;
}

const storeIcon = L.divIcon({
  html: '<div class="ff-map-marker ff-map-marker--store" aria-hidden="true"><span>HQ</span></div>',
  iconSize: [34, 34],
  iconAnchor: [17, 17],
  className: '',
});

const riderIcon = L.divIcon({
  html: '<div class="ff-map-marker ff-map-marker--rider" aria-hidden="true"><span>R</span></div>',
  iconSize: [34, 34],
  iconAnchor: [17, 17],
  className: '',
});

const homeIcon = L.divIcon({
  html: '<div class="ff-map-marker ff-map-marker--home" aria-hidden="true"><span>HOME</span></div>',
  iconSize: [38, 38],
  iconAnchor: [19, 38],
  className: '',
});

interface TrackOrderMapCardProps {
  restLat: number;
  restLng: number;
  deliveryLat: number;
  deliveryLng: number;
  restaurantName: string;
  riderPos: { lat: number; lng: number } | null;
  mapPoints: [number, number][];
}

export function TrackOrderMapCard({
  restLat,
  restLng,
  deliveryLat,
  deliveryLng,
  restaurantName,
  riderPos,
  mapPoints,
}: TrackOrderMapCardProps) {
  return (
    <div
      style={{
        position: 'relative',
        height: 220,
        borderRadius: 16,
        overflow: 'hidden',
        border: '1px solid var(--border)',
        marginBottom: 16,
      }}
    >
      <MapContainer
        center={[deliveryLat, deliveryLng]}
        zoom={14}
        style={{ height: '100%', width: '100%' }}
        zoomControl={false}
      >
        <ResilientTileLayer />
        <MapFitBounds points={mapPoints} />
        <Marker position={[restLat, restLng]} icon={storeIcon}>
          <Popup>{restaurantName}</Popup>
        </Marker>
        <Marker position={[deliveryLat, deliveryLng]} icon={homeIcon}>
          <Popup>Your delivery address</Popup>
        </Marker>
        {riderPos && (
          <Marker position={[riderPos.lat, riderPos.lng]} icon={riderIcon}>
            <Popup>Rider is here</Popup>
          </Marker>
        )}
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
        <span
          style={{
            width: 6,
            height: 6,
            borderRadius: '50%',
            background: riderPos ? 'var(--ok)' : 'var(--warning)',
          }}
        />
        {riderPos ? 'Live Rider GPS Connected' : 'Waiting for live rider GPS'}
      </div>
    </div>
  );
}
