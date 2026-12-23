import { useEffect, useState } from 'react';
import { TileLayer } from 'react-leaflet';
import { getTileCacheCount } from '@/lib/tile-cache';

const DEFAULT_TILE_URL = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
const DEFAULT_ATTRIBUTION = '&copy; OpenStreetMap contributors';

export function ResilientTileLayer() {
  const [tileErrors, setTileErrors] = useState(0);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine !== false : true,
  );
  const cachedTiles = getTileCacheCount();
  const url = import.meta.env.VITE_MAP_TILE_URL || DEFAULT_TILE_URL;
  const attribution = import.meta.env.VITE_MAP_ATTRIBUTION || DEFAULT_ATTRIBUTION;

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const showOfflineBanner = !isOnline || tileErrors >= 3;

  return (
    <>
      <TileLayer
        attribution={attribution}
        url={url}
        eventHandlers={{
          tileerror: () => setTileErrors((c) => c + 1),
          tileload: () => {
            if (tileErrors > 0) setTileErrors(0);
          },
        }}
      />
      {showOfflineBanner && (
        <div
          style={{
            position: 'absolute',
            bottom: 8,
            left: 8,
            right: 8,
            zIndex: 500,
            background: 'rgba(15, 23, 42, 0.85)',
            color: '#fff',
            fontSize: 11,
            fontWeight: 600,
            padding: '6px 10px',
            borderRadius: 8,
            textAlign: 'center',
            pointerEvents: 'none',
          }}
        >
          Map offline{cachedTiles > 0 ? ` (${cachedTiles} cached corridor tiles)` : ''} — Google Maps navigation still available below
        </div>
      )}
    </>
  );
}
