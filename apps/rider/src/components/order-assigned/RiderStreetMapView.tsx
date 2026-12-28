import { useEffect, useMemo, useRef } from 'react';
import { MapContainer, Marker, Polyline, Popup, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { ResilientTileLayer } from '@/components/ResilientTileLayer';
import { computeBearingDegrees, type LatLng } from '@/lib/rider-tracking-geo';

function MapFitBounds({ points, routeKey }: { points: [number, number][]; routeKey: string }) {
  const map = useMap();
  const fittedKeyRef = useRef<string | null>(null);
  useEffect(() => {
    if (fittedKeyRef.current === routeKey || points.length === 0) return;
    if (points.length >= 2) {
      map.fitBounds(L.latLngBounds(points), { padding: [32, 32], maxZoom: 15 });
    } else {
      map.setView(points[0], 14);
    }
    fittedKeyRef.current = routeKey;
  }, [map, points, routeKey]);
  return null;
}

function buildStoreSvgIcon(accentHex: string, symbolId: string) {
  return L.divIcon({
    html: `<div data-symbol="${symbolId}" aria-hidden="true" style="width:28px;height:31px;filter:drop-shadow(0 3px 6px rgba(15,23,42,0.28));">
      <svg viewBox="0 0 38 42" width="28" height="31" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M19 2C10.16 2 3 9.16 3 18c0 10.6 14.1 20.9 15.1 21.6a1.5 1.5 0 0 0 1.8 0C20.9 38.9 35 28.6 35 18 35 9.16 27.84 2 19 2Z" fill="${accentHex}" stroke="#ffffff" stroke-width="2.4"/>
        <path d="M11.5 15.5h15l-1.3-3.5h-12.4l-1.3 3.5Z" fill="#ffffff"/>
        <rect x="12.5" y="16" width="13" height="8.5" rx="1.4" fill="#ffffff"/>
        <rect x="17" y="19" width="4" height="5.5" rx="0.8" fill="${accentHex}"/>
      </svg>
    </div>`,
    iconSize: [28, 31],
    iconAnchor: [14, 30],
    className: '',
  });
}

function buildOriginSvgIcon() {
  return L.divIcon({
    html: `<div data-symbol="rider-origin" aria-hidden="true" style="width:25px;height:28px;filter:drop-shadow(0 3px 5px rgba(15,23,42,0.26));">
      <svg viewBox="0 0 34 38" width="25" height="28" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M17 2C9.27 2 3 8.27 3 16c0 9.4 12.4 18.4 13.2 19a1.4 1.4 0 0 0 1.6 0C18.6 34.4 31 25.4 31 16 31 8.27 24.73 2 17 2Z" fill="#0284c7" stroke="#ffffff" stroke-width="2.4"/>
        <circle cx="17" cy="16" r="5" fill="#ffffff"/>
      </svg>
    </div>`,
    iconSize: [25, 28],
    iconAnchor: [12, 27],
    className: '',
  });
}

function buildHomeSvgIcon() {
  return L.divIcon({
    html: `<div data-symbol="customer-home" aria-hidden="true" style="width:28px;height:31px;filter:drop-shadow(0 3px 6px rgba(15,23,42,0.3));">
      <svg viewBox="0 0 40 44" width="28" height="31" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M20 2C10.61 2 3 9.61 3 19c0 11.2 15.1 21.9 16.1 22.6a1.6 1.6 0 0 0 1.8 0C21.9 40.9 37 30.2 37 19 37 9.61 29.39 2 20 2Z" fill="#16a34a" stroke="#ffffff" stroke-width="2.5"/>
        <path d="M20 11.2 11.8 18h2.2v7.2h12V18h2.2L20 11.2Z" fill="#ffffff"/>
        <rect x="18.2" y="20.2" width="3.6" height="5" rx="0.8" fill="#16a34a"/>
      </svg>
    </div>`,
    iconSize: [28, 31],
    iconAnchor: [14, 30],
    className: '',
  });
}

function buildRiderScooterSvgIcon(bearingDeg: number) {
  const rot = Number.isFinite(bearingDeg) ? Math.round(bearingDeg) : 0;
  return L.divIcon({
    html: `<div data-symbol="rider-scooter" aria-hidden="true" style="width:32px;height:32px;display:grid;place-items:center;filter:drop-shadow(0 3px 7px rgba(234,88,12,0.38));">
      <svg viewBox="0 0 44 44" width="32" height="32" fill="none" xmlns="http://www.w3.org/2000/svg">
        <circle cx="22" cy="22" r="19" fill="rgba(249,115,22,0.18)"/>
        <circle cx="22" cy="22" r="15" fill="#18181b" stroke="#ffffff" stroke-width="2.3"/>
        <g transform="rotate(${rot} 22 22)">
          <path d="M22 6.5 26 13h-8l4-6.5Z" fill="#fef08a" opacity="0.9"/>
          <rect x="19.5" y="12" width="5" height="17" rx="2.5" fill="#f97316"/>
          <rect x="16.5" y="14.5" width="11" height="2.2" rx="1.1" fill="#e2e8f0"/>
          <circle cx="22" cy="19.5" r="3.2" fill="#ffffff"/>
          <rect x="17.8" y="23.5" width="8.4" height="7" rx="1.6" fill="#ea580c" stroke="#fef3c7" stroke-width="1.1"/>
        </g>
      </svg>
    </div>`,
    iconSize: [32, 32],
    iconAnchor: [16, 16],
    className: '',
  });
}

const originPinIcon = buildOriginSvgIcon();
const storeStartPinIcon = buildStoreSvgIcon('#0284c7', 'kitchen-pickup');
const storeDestPinIcon = buildStoreSvgIcon('#16a34a', 'kitchen-pickup');
const homePinIcon = buildHomeSvgIcon();

interface RiderStreetMapViewProps {
  startLatLng: LatLng;
  endLatLng: LatLng;
  endKind: 'store' | 'home';
  startLabel: string;
  endLabel: string;
  riderPos: LatLng | null;
  boundsPoints: [number, number][];
  routeKey: string;
  completedPath: [number, number][];
  remainingPath: [number, number][];
}

export function RiderStreetMapView({
  startLatLng,
  endLatLng,
  endKind,
  startLabel,
  endLabel,
  riderPos,
  boundsPoints,
  routeKey,
  completedPath,
  remainingPath,
}: RiderStreetMapViewProps) {
  const fullShadowPath = useMemo<[number, number][]>(
    () =>
      completedPath.length >= 2 && remainingPath.length >= 2
        ? [...completedPath, ...remainingPath.slice(1)]
        : remainingPath.length >= 2
          ? remainingPath
          : completedPath,
    [completedPath, remainingPath],
  );

  const riderIcon = useMemo(() => {
    const from = riderPos ?? startLatLng;
    const nextPt =
      remainingPath.length >= 2
        ? { lat: remainingPath[1][0], lng: remainingPath[1][1] }
        : endLatLng;
    return buildRiderScooterSvgIcon(computeBearingDegrees(from, nextPt));
  }, [riderPos, startLatLng, remainingPath, endLatLng]);

  const startIcon = endKind === 'store' ? originPinIcon : storeStartPinIcon;
  const destIcon = endKind === 'store' ? storeDestPinIcon : homePinIcon;

  return (
    <MapContainer
      center={[endLatLng.lat, endLatLng.lng]}
      zoom={14}
      style={{ height: '100%', width: '100%' }}
      zoomControl={false}
    >
      <ResilientTileLayer />
      <MapFitBounds points={boundsPoints} routeKey={routeKey} />
      {fullShadowPath.length >= 2 && (
        <Polyline
          positions={fullShadowPath}
          pathOptions={{ color: '#0f172a', weight: 6, opacity: 0.2, lineCap: 'round', lineJoin: 'round' }}
        />
      )}
      {remainingPath.length >= 2 && (
        <Polyline
          positions={remainingPath}
          pathOptions={{ color: '#64748b', weight: 3.5, opacity: 0.78, dashArray: '7 7' }}
        />
      )}
      {completedPath.length >= 2 && (
        <Polyline
          positions={completedPath}
          pathOptions={{ color: '#f97316', weight: 4.5, opacity: 0.96, lineCap: 'round', lineJoin: 'round' }}
        />
      )}
      <Marker position={[startLatLng.lat, startLatLng.lng]} icon={startIcon}>
        <Popup>{startLabel}</Popup>
      </Marker>
      <Marker position={[endLatLng.lat, endLatLng.lng]} icon={destIcon}>
        <Popup>{endLabel}</Popup>
      </Marker>
      {riderPos && (
        <Marker position={[riderPos.lat, riderPos.lng]} icon={riderIcon}>
          <Popup>Your live location</Popup>
        </Marker>
      )}
    </MapContainer>
  );
}
