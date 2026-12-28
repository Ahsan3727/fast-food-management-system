import { Link } from 'react-router-dom';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { MapContainer, TileLayer, Marker, Popup } from 'react-leaflet';
import { RESTAURANT_LAT, RESTAURANT_LNG } from '@fastfood/utils';
import { Icon } from '@/components/Icon';

const storePinIcon = L.divIcon({
  html: '<div style="width:30px;height:30px;border-radius:50%;background:#c2410c;color:#fff;display:grid;place-items:center;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,0.35);font-size:10px;font-weight:800;letter-spacing:0.03em;">HQ</div>',
  iconSize: [30, 30],
  iconAnchor: [15, 15],
  className: '',
});

const riderPinIcon = L.divIcon({
  html: '<div style="width:28px;height:28px;border-radius:50%;background:#15803d;color:#fff;display:grid;place-items:center;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,0.35);font-size:10px;font-weight:800;">R</div>',
  iconSize: [28, 28],
  iconAnchor: [14, 14],
  className: '',
});

interface FleetMapPanelProps {
  appConfig: any;
  riderLocations: any[];
  liveCoords: Record<string, { lat: number; lng: number; orderId?: string; ts: number }>;
  capacityReport?: {
    onlineRiders: number;
    activeShiftRiders: number;
    activeDeliveriesCount: number;
    estimatedHourlyCapacity: number;
    recommendedFleetSizeForTarget: number;
    utilizationPercent: number;
    estimatedFleetEtaMinutes: number;
  };
  onRefresh: () => void;
}

export function FleetMapPanel({
  appConfig,
  riderLocations,
  liveCoords,
  capacityReport,
  onRefresh,
}: FleetMapPanelProps) {
  const tileUrl = import.meta.env.VITE_MAP_TILE_URL || 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
  const restLat = appConfig?.restaurantLat ?? RESTAURANT_LAT;
  const restLng = appConfig?.restaurantLng ?? RESTAURANT_LNG;

  return (
    <div className="card" style={{ padding: 'var(--space-5)', display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h2 style={{ fontSize: 16, fontWeight: 800, margin: 0 }}>Live GPS Fleet Map</h2>
          <p style={{ fontSize: 12, color: 'var(--text-muted)', margin: '2px 0 0' }}>
            Online riders broadcasting GPS coordinates in real time
          </p>
        </div>
        <button type="button" onClick={onRefresh} className="btn btn-ghost btn-sm">
          <Icon name="refresh" size={14} />
          <span>Refresh GPS</span>
        </button>
      </div>

      {capacityReport && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8, padding: 10, borderRadius: 'var(--r-md)', background: 'var(--bg-sunken)', border: '1px solid var(--border)' }}>
          <div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>Fleet Est. ETA</div>
            <div style={{ fontSize: 15, fontWeight: 800 }}>{capacityReport.estimatedFleetEtaMinutes} min</div>
          </div>
          <div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>Hourly Capacity</div>
            <div style={{ fontSize: 15, fontWeight: 800 }}>{capacityReport.estimatedHourlyCapacity} ord/hr</div>
          </div>
          <div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>Shift Utilization</div>
            <div style={{ fontSize: 15, fontWeight: 800 }}>{capacityReport.utilizationPercent}% ({capacityReport.activeShiftRiders} on shift)</div>
          </div>
        </div>
      )}

      <div style={{ height: 380, borderRadius: 'var(--r-md)', overflow: 'hidden', border: '1px solid var(--border)' }}>
        <MapContainer center={[restLat, restLng]} zoom={13} style={{ height: '100%', width: '100%' }}>
          <TileLayer url={tileUrl} attribution="&copy; OpenStreetMap" />
          <Marker position={[restLat, restLng]} icon={storePinIcon}>
            <Popup>{appConfig?.restaurantName || 'Restaurant Kitchen'}</Popup>
          </Marker>
          {riderLocations.map((r) => {
            const live = liveCoords[r.riderId] || r.location;
            if (!live) return null;
            return (
              <Marker key={r.riderId} position={[live.lat, live.lng]} icon={riderPinIcon}>
                <Popup>
                  <strong>{r.name}</strong>
                  <br />
                  {r.isOnline ? 'Online' : 'Offline'}
                  {r.activeOrder ? (
                    <>
                      <br />
                      Active Order #{r.activeOrder.orderNumber}
                    </>
                  ) : null}
                </Popup>
              </Marker>
            );
          })}
        </MapContainer>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
        {riderLocations.map((r) => {
          const live = liveCoords[r.riderId] || r.location;
          return (
            <div key={r.riderId} style={{ padding: 12, borderRadius: 'var(--r-md)', background: 'var(--bg-sunken)', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontWeight: 700, fontSize: 13 }}>{r.name}</span>
                <span style={{ fontSize: 11, fontWeight: 700, color: r.isOnline ? 'var(--success)' : 'var(--text-muted)' }}>
                  {r.isOnline ? 'ONLINE' : 'OFFLINE'}
                </span>
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                {live ? `${live.lat.toFixed(4)}, ${live.lng.toFixed(4)}` : 'No recent GPS signal'}
              </div>
              {r.activeOrder && (
                <Link to={`/orders/${r.activeOrder.orderId}`} style={{ fontSize: 12, fontWeight: 700, color: 'var(--link)', textDecoration: 'none' }}>
                  Order #{r.activeOrder.orderNumber} ({r.activeOrder.status.replace(/_/g, ' ')}) →
                </Link>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
