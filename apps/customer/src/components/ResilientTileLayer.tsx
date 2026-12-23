import { useState } from 'react';
import { TileLayer } from 'react-leaflet';

const DEFAULT_TILE_URL = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
const DEFAULT_ATTRIBUTION = '&copy; OpenStreetMap contributors';

/**
 * Env-configurable Leaflet tile layer (`WP-16`) with calm offline fallback banner.
 * Set `VITE_MAP_TILE_URL` and `VITE_MAP_ATTRIBUTION` for MapTiler/commercial tiles in production.
 */
export function ResilientTileLayer() {
  const [tileErrors, setTileErrors] = useState(0);
  const url = import.meta.env.VITE_MAP_TILE_URL || DEFAULT_TILE_URL;
  const attribution = import.meta.env.VITE_MAP_ATTRIBUTION || DEFAULT_ATTRIBUTION;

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
      {tileErrors >= 3 && (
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
          Map imagery temporarily unavailable — delivery pins still work accurately
        </div>
      )}
    </>
  );
}
