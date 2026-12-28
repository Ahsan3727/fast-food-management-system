import { useEffect, useRef } from 'react';
import {
  AmbientLight,
  CylinderGeometry,
  DirectionalLight,
  ExtrudeGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  Scene,
  Shape,
  TorusGeometry,
  WebGLRenderer,
} from 'three';
import { isReducedMotionPreferred, isWebglSupported, observeCanvasActivity } from '@/lib/three-lifecycle';
import { disposeObject3D } from '@/components/track/TrackThreeSceneHelpers';

export type LoyaltyTierName = 'Bronze' | 'Silver' | 'Gold';

const TIER_METALS: Record<
  LoyaltyTierName,
  { main: number; rim: number; star: number; metalness: number; roughness: number }
> = {
  Bronze: { main: 0xb45309, rim: 0xd97706, star: 0xfde68a, metalness: 0.68, roughness: 0.32 },
  Silver: { main: 0x94a3b8, rim: 0xe2e8f0, star: 0xffffff, metalness: 0.82, roughness: 0.2 },
  Gold: { main: 0xd97706, rim: 0xfbbf24, star: 0xfef9c3, metalness: 0.86, roughness: 0.18 },
};

function createStarShape(outerR = 0.48, innerR = 0.21): Shape {
  const shape = new Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const ang = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const x = Math.cos(ang) * r;
    const y = -Math.sin(ang) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  return shape;
}

export function LoyaltyThreeMedallion({
  tier,
  onWebglUnavailable,
}: {
  tier: LoyaltyTierName;
  onWebglUnavailable: () => void;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const spinBoostRef = useRef(0.14);
  const tiltRef = useRef({ x: 0, y: 0 });

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    if (!isWebglSupported()) {
      onWebglUnavailable();
      return;
    }

    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
    } catch {
      onWebglUnavailable();
      return;
    }

    const size = 60;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(size, size);
    renderer.setClearColor(0x000000, 0);
    renderer.domElement.style.display = 'block';
    host.appendChild(renderer.domElement);

    const scene = new Scene();
    const camera = new PerspectiveCamera(34, 1, 0.4, 20);
    camera.position.set(0, 0, 3.85);

    scene.add(new AmbientLight(0xffffff, 1.1));
    const keyLight = new DirectionalLight(0xfffbeb, 1.65);
    keyLight.position.set(3, 4, 5);
    scene.add(keyLight);
    const rimLight = new DirectionalLight(0xf97316, 0.9);
    rimLight.position.set(-4, -2, 3);
    scene.add(rimLight);

    const preset = TIER_METALS[tier] ?? TIER_METALS.Bronze;
    const coin = new Group();
    scene.add(coin);

    const disc = new Mesh(
      new CylinderGeometry(0.95, 0.95, 0.16, 36),
      new MeshStandardMaterial({
        color: preset.main,
        metalness: preset.metalness,
        roughness: preset.roughness,
      }),
    );
    disc.rotation.x = Math.PI / 2;
    coin.add(disc);

    const bezel = new Mesh(
      new TorusGeometry(0.95, 0.085, 14, 36),
      new MeshStandardMaterial({
        color: preset.rim,
        metalness: Math.min(0.95, preset.metalness + 0.08),
        roughness: Math.max(0.12, preset.roughness - 0.06),
      }),
    );
    coin.add(bezel);

    const starGeo = new ExtrudeGeometry(createStarShape(), { depth: 0.1, bevelEnabled: false });
    starGeo.center();
    const starMat = new MeshStandardMaterial({
      color: preset.star,
      metalness: 0.55,
      roughness: 0.22,
    });
    const frontStar = new Mesh(starGeo, starMat);
    frontStar.position.z = 0.1;
    const backStar = new Mesh(starGeo.clone(), starMat);
    backStar.position.z = -0.1;
    coin.add(frontStar, backStar);

    const reduced = isReducedMotionPreferred();
    let isActive = true;
    let frameId = 0;
    let yaw = 0.25;

    const animate = () => {
      if (!isActive) return;
      frameId = requestAnimationFrame(animate);

      spinBoostRef.current *= 0.92;
      yaw += reduced ? 0 : 0.012 + spinBoostRef.current;
      coin.rotation.y = yaw + tiltRef.current.y * 0.45;
      coin.rotation.x += (tiltRef.current.x * 0.35 - coin.rotation.x) * 0.15;

      renderer.render(scene, camera);
    };

    const stopActivity = observeCanvasActivity(host, (active) => {
      isActive = active;
      cancelAnimationFrame(frameId);
      if (active) frameId = requestAnimationFrame(animate);
    });

    return () => {
      stopActivity();
      cancelAnimationFrame(frameId);
      disposeObject3D(scene);
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [tier, onWebglUnavailable]);

  return (
    <div
      ref={hostRef}
      data-testid="loyalty-three-medallion"
      role="button"
      tabIndex={0}
      aria-label={`${tier} tier 3D medallion`}
      style={{ width: 60, height: 60, flexShrink: 0, cursor: 'pointer', touchAction: 'none' }}
      onClick={() => {
        spinBoostRef.current = 0.28;
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          spinBoostRef.current = 0.28;
        }
      }}
      onPointerMove={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        tiltRef.current = {
          x: ((e.clientY - rect.top) / Math.max(1, rect.height) - 0.5) * -1.1,
          y: ((e.clientX - rect.left) / Math.max(1, rect.width) - 0.5) * 1.1,
        };
      }}
      onPointerLeave={() => {
        tiltRef.current = { x: 0, y: 0 };
      }}
    />
  );
}
