import {
  CanvasTexture,
  Group,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  SRGBColorSpace,
  type Texture,
} from 'three';
import type { StreetWorldProjection } from '@/lib/tracking-geo';
import type { ThreeScenePalette } from './TrackThreeSceneHelpers';

const DEFAULT_OSM_URL = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
const SUBDOMAINS = ['a', 'b', 'c'] as const;

const tileTextureCache = new Map<string, Texture>();
const fallbackTextureCache = new Map<string, Texture>();

function buildTileUrl(z: number, x: number, y: number): string {
  const tpl = (import.meta.env?.VITE_MAP_TILE_URL as string | undefined) || DEFAULT_OSM_URL;
  const sub = SUBDOMAINS[Math.abs(x + y) % SUBDOMAINS.length];
  return tpl
    .replace('{s}', sub)
    .replace('{z}', String(z))
    .replace('{x}', String(x))
    .replace('{y}', String(y));
}

function getFallbackStreetTexture(isDark: boolean): Texture {
  const key = isDark ? 'dark' : 'light';
  const existing = fallbackTextureCache.get(key);
  if (existing) return existing;

  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = isDark ? '#181c24' : '#f1efe9';
    ctx.fillRect(0, 0, 256, 256);

    // Subtle urban blocks & avenues while street imagery streams in
    ctx.fillStyle = isDark ? '#1f2430' : '#e7e4dc';
    for (let gx = 12; gx < 256; gx += 64) {
      for (let gy = 12; gy < 256; gy += 64) {
        ctx.fillRect(gx, gy, 46, 46);
      }
    }

    ctx.strokeStyle = isDark ? '#2b3242' : '#ffffff';
    ctx.lineWidth = 4;
    for (let p = 61; p < 256; p += 64) {
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, 256);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, p);
      ctx.lineTo(256, p);
      ctx.stroke();
    }
  }

  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.userData = { sharedTile: true };
  fallbackTextureCache.set(key, tex);
  return tex;
}

function loadTileTexture(
  url: string,
  isDark: boolean,
  maxAnisotropy: number,
  onLoaded?: (tex: Texture) => void,
): Texture | null {
  const cacheKey = `${url}|${isDark ? 'd' : 'l'}`;
  const cached = tileTextureCache.get(cacheKey);
  if (cached) return cached;

  if (typeof Image === 'undefined') return null;
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.decoding = 'async';
  img.onload = () => {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 256;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      if (isDark) {
        // Night-navigation cartography transform: dark charcoal land + bright readable street names
        ctx.filter = 'invert(0.88) hue-rotate(185deg) saturate(0.85) brightness(0.92) contrast(1.08)';
      }
      ctx.drawImage(img, 0, 0, 256, 256);

      const tex = new CanvasTexture(canvas);
      tex.colorSpace = SRGBColorSpace;
      tex.anisotropy = Math.max(1, maxAnisotropy);
      tex.minFilter = LinearMipmapLinearFilter;
      tex.magFilter = LinearFilter;
      tex.generateMipmaps = true;
      tex.userData = { sharedTile: true };

      if (tileTextureCache.size > 96) {
        const oldestKey = tileTextureCache.keys().next().value;
        if (oldestKey) {
          const oldTex = tileTextureCache.get(oldestKey);
          tileTextureCache.delete(oldestKey);
          oldTex?.dispose();
        }
      }
      tileTextureCache.set(cacheKey, tex);
      onLoaded?.(tex);
    } catch {
      // Keep procedural street grid tile on tainted/offline error
    }
  };
  img.src = url;
  return null;
}

/**
 * Builds a Web Mercator-aligned 3D OpenStreetMap tile surface in Three.js
 * so real street names, blocks, and intersections sit directly beneath the 3D route.
 */
export function buildStreetTileGround(
  proj: StreetWorldProjection,
  palette: ThreeScenePalette,
  maxAnisotropy = 4,
): { group: Group; cancelPending: () => void } {
  const group = new Group();
  let disposed = false;

  // Wide surrounding horizon skirt blending smoothly beyond the loaded street tiles
  const skirt = new Mesh(
    new PlaneGeometry(160, 160),
    new MeshBasicMaterial({ color: palette.ground }),
  );
  skirt.rotation.x = -Math.PI / 2;
  skirt.position.y = -0.025;
  group.add(skirt);

  const fallbackTex = getFallbackStreetTexture(palette.isDark);
  const S = proj.tileWorldSize;

  for (let tx = proj.minTileX; tx <= proj.maxTileX; tx++) {
    for (let ty = proj.minTileY; ty <= proj.maxTileY; ty++) {
      const url = buildTileUrl(proj.zoom, tx, ty);
      const mat = new MeshBasicMaterial({
        map: fallbackTex,
        color: palette.isDark ? 0xe2e8f0 : 0xffffff,
      });

      const cached = loadTileTexture(url, palette.isDark, maxAnisotropy, (loadedTex) => {
        if (disposed) return;
        mat.map = loadedTex;
        mat.needsUpdate = true;
      });
      if (cached) {
        mat.map = cached;
      }

      // Slight overlap (1.003) eliminates sub-pixel seam lines between adjacent street tiles
      const tileMesh = new Mesh(new PlaneGeometry(S * 1.003, S * 1.003), mat);
      tileMesh.rotation.x = -Math.PI / 2;
      tileMesh.position.set(
        (tx + 0.5 - proj.centerTileX) * S,
        0,
        (ty + 0.5 - proj.centerTileY) * S,
      );
      group.add(tileMesh);
    }
  }

  return {
    group,
    cancelPending: () => {
      disposed = true;
    },
  };
}
