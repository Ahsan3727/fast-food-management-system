import { useEffect, useRef } from 'react';
import { MapContainer, Marker, Polyline, Popup, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { ResilientTileLayer } from '@/components/ResilientTileLayer';
import type { LatLng } from '@/lib/tracking-geo';

function MapFitBounds({ points, routeKey }: { points: [number, number][]; routeKey: string }) {
  const map = useMap();
  const fittedKeyRef = useRef<string | null>(null);
  useEffect(() => {
    if (fittedKeyRef.current === routeKey || points.length === 0) return;
    if (points.length >= 2) {
      map.fitBounds(L.latLngBounds(points), { padding: [36, 36], maxZoom: 15 });
    } else {
      map.setView(points[0], 14);
    }
    fittedKeyRef.current = routeKey;
  }, [map, points, routeKey]);
  return null;
}

const startIcon = L.divIcon({
  html: '<div class="ff-map-marker ff-map-marker--store" aria-hidden="true"><span>START</span></div>',
  iconSize: [38, 34],
  iconAnchor: [19, 17],
  className: '',
});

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

interface TrackStreetMapViewProps {
  restLat: number;
  restLng: number;
  deliveryLat: number;
  deliveryLng: number;
  restaurantName: string;
  startLatLng: LatLng;
  startLabel: string;
  hasSeparateOrigin: boolean;
  riderPos: LatLng | null;
  boundsPoints: [number, number][];
  routeKey: string;
  completedPath: [number, number][];
  remainingPath: [number, number][];
}

export function TrackStreetMapView({
  restLat,
  restLng,
  deliveryLat,
  deliveryLng,
  restaurantName,
  startLatLng,
  startLabel,
  hasSeparateOrigin,
  riderPos,
  boundsPoints,
  routeKey,
  completedPath,
  remainingPath,
}: TrackStreetMapViewProps) {
  return (
    <MapContainer
      center={[deliveryLat, deliveryLng]}
      zoom={14}
      style={{ height: '100%', width: '100%' }}
      zoomControl={false}
    >
      <ResilientTileLayer />
      <MapFitBounds points={boundsPoints} routeKey={routeKey} />
      {remainingPath.length >= 2 && (
        <Polyline
          positions={remainingPath}
          pathOptions={{ color: '#78716c', weight: 4, opacity: 0.65, dashArray: '6 8' }}
        />
      )}
      {completedPath.length >= 2 && (
        <Polyline
          positions={completedPath}
          pathOptions={{
            color: '#f97316',
            weight: 6,
            opacity: 0.95,
            lineCap: 'round',
            lineJoin: 'round',
          }}
        />
      )}
      <Marker position={[startLatLng.lat, startLatLng.lng]} icon={startIcon}>
        <Popup>{startLabel}</Popup>
      </Marker>
      {hasSeparateOrigin && (
        <Marker position={[restLat, restLng]} icon={storeIcon}>
          <Popup>{restaurantName}</Popup>
        </Marker>
      )}
      <Marker position={[deliveryLat, deliveryLng]} icon={homeIcon}>
        <Popup>Customer Home</Popup>
      </Marker>
      {riderPos && (
        <Marker position={[riderPos.lat, riderPos.lng]} icon={riderIcon}>
          <Popup>Rider live location</Popup>
        </Marker>
      )}
    </MapContainer>
  );
}
