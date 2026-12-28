import { useEffect, useRef, useState } from 'react';
import {
  AmbientLight,
  Color,
  DirectionalLight,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  Scene,
  SphereGeometry,
  Vector3,
  WebGLRenderer,
} from 'three';
import {
  buildSmoothRouteWaypoints,
  latLngToWorldXZ,
  splitRouteAtProgress,
  type LatLng,
} from '@/lib/tracking-geo';
import {
  buildCourierVehicle,
  buildEnvironmentGrid,
  buildHomeBeacon,
  buildRouteTubeMesh,
  buildStartBeacon,
  disposeObject3D,
  getThreeThemePalette,
} from './TrackThreeSceneHelpers';

interface TrackThreeMapCanvasProps {
  start: LatLng;
  end: LatLng;
  riderPos: LatLng | null;
  roadCoords: [number, number][] | null;
  progressRatio: number;
  startLabel?: string;
  onWebglUnavailable: () => void;
}

interface PinScreenPos {
  x: number;
  y: number;
  visible: boolean;
}

export function TrackThreeMapCanvas({
  start,
  end,
  riderPos,
  roadCoords,
  progressRatio,
  startLabel = 'Rider Start',
  onWebglUnavailable,
}: TrackThreeMapCanvasProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const targetRatioRef = useRef(progressRatio);
  const routeWaypointsRef = useRef<[number, number][]>([]);
  const latestRiderRef = useRef<LatLng | null>(riderPos);
  const orbitRef = useRef({ yaw: 0.35, zoom: 1, dragging: false, lastX: 0 });
  const cameraResetRef = useRef<() => void>(() => {});

  const [pins, setPins] = useState<{
    start: PinScreenPos;
    home: PinScreenPos;
    rider: PinScreenPos;
  }>({
    start: { x: 20, y: 70, visible: false },
    home: { x: 80, y: 30, visible: false },
    rider: { x: 50, y: 50, visible: false },
  });

  useEffect(() => {
    targetRatioRef.current = progressRatio;
  }, [progressRatio]);

  useEffect(() => {
    latestRiderRef.current = riderPos;
  }, [riderPos]);

  useEffect(() => {
    routeWaypointsRef.current = buildSmoothRouteWaypoints(start, end, roadCoords, 32);
  }, [start, end, roadCoords]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    if (typeof WebGLRenderingContext === 'undefined') {
      onWebglUnavailable();
      return;
    }

    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    } catch {
      onWebglUnavailable();
      return;
    }

    const palette = getThreeThemePalette();
    const width = Math.max(280, host.clientWidth || 360);
    const height = Math.max(220, host.clientHeight || 280);

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    host.appendChild(renderer.domElement);

    const scene = new Scene();
    scene.background = new Color(palette.bg);

    const camera = new PerspectiveCamera(42, width / height, 0.5, 160);
    scene.add(new AmbientLight(0xffffff, 0.88));
    const dirLight = new DirectionalLight(0xfff7ed, 0.95);
    dirLight.position.set(14, 24, 14);
    scene.add(dirLight);

    const envGrid = buildEnvironmentGrid(palette);
    scene.add(envGrid);

    const origin: LatLng = {
      lat: (start.lat + end.lat) / 2,
      lng: (start.lng + end.lng) / 2,
    };
    const spanLatKm = Math.abs(end.lat - start.lat) * 110.574;
    const spanLngKm = Math.abs(end.lng - start.lng) * Math.cos((origin.lat * Math.PI) / 180) * 111.32;
    const routeSpanKm = Math.max(0.25, Math.hypot(spanLatKm, spanLngKm));
    const worldScale = Math.max(2.2, Math.min(24, 17 / routeSpanKm));

    const startXZ = latLngToWorldXZ(start, origin, worldScale);
    const endXZ = latLngToWorldXZ(end, origin, worldScale);

    const { group: startGroup, pulseRing: startRing } = buildStartBeacon(palette);
    startGroup.position.set(startXZ.x, 0, startXZ.z);
    scene.add(startGroup);

    const { group: homeGroup, pulseRing: homeRing } = buildHomeBeacon(palette);
    homeGroup.position.set(endXZ.x, 0, endXZ.z);
    scene.add(homeGroup);

    const courier = buildCourierVehicle(palette);
    courier.position.set(startXZ.x, 0, startXZ.z);
    scene.add(courier);

    const pulseBead = new Mesh(
      new SphereGeometry(0.18, 12, 12),
      new MeshBasicMaterial({ color: 0xfef08a }),
    );
    pulseBead.position.set(startXZ.x, 0.18, startXZ.z);
    scene.add(pulseBead);

    const waypoints = buildSmoothRouteWaypoints(start, end, roadCoords, 32);
    routeWaypointsRef.current = waypoints;
    const baseXZ = waypoints.map(([lat, lng]) => latLngToWorldXZ({ lat, lng }, origin, worldScale));

    const baseTube = buildRouteTubeMesh(baseXZ, palette.trackBase, 0.65, 0.14, 0.08);
    if (baseTube) scene.add(baseTube);

    let filledTube: Mesh | null = null;
    let lastBuiltRatio = targetRatioRef.current;

    const rebuildFilledTube = (ratio: number) => {
      const split = splitRouteAtProgress(routeWaypointsRef.current, ratio);
      const completedXZ = split.completedPath.map(([lat, lng]) =>
        latLngToWorldXZ({ lat, lng }, origin, worldScale),
      );
      if (filledTube) {
        scene.remove(filledTube);
        disposeObject3D(filledTube);
        filledTube = null;
      }
      if (completedXZ.length >= 2 && ratio > 0.005) {
        filledTube = buildRouteTubeMesh(completedXZ, palette.trackFilled, 1, 0.21, 0.13);
        if (filledTube) scene.add(filledTube);
      }
      return split;
    };

    const initialSplit = rebuildFilledTube(targetRatioRef.current);
    let displayRatio = targetRatioRef.current;
    let curXZ = latLngToWorldXZ(
      { lat: initialSplit.riderPoint[0], lng: initialSplit.riderPoint[1] },
      origin,
      worldScale,
    );
    courier.position.set(curXZ.x, 0, curXZ.z);

    cameraResetRef.current = () => {
      orbitRef.current.yaw = 0.35;
      orbitRef.current.zoom = 1;
    };

    const reducedMotion =
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

    let frameId = 0;
    let startTs = performance.now();
    let frameCount = 0;

    const projectPin = (wx: number, wy: number, wz: number): PinScreenPos => {
      const v = new Vector3(wx, wy, wz).project(camera);
      const px = ((v.x + 1) / 2) * 100;
      const py = ((-v.y + 1) / 2) * 100;
      const visible = v.z < 1 && px >= -8 && px <= 108 && py >= -8 && py <= 108;
      return { x: px, y: py, visible };
    };

    const animate = (now: number) => {
      frameId = requestAnimationFrame(animate);
      const elapsed = (now - startTs) / 1000;

      // Smoothly ease progress & rider position between GPS updates
      const target = targetRatioRef.current;
      displayRatio += (target - displayRatio) * (reducedMotion ? 1 : 0.09);
      if (Math.abs(displayRatio - lastBuiltRatio) >= 0.008 || (target >= 0.999 && lastBuiltRatio < 0.999)) {
        lastBuiltRatio = displayRatio;
        rebuildFilledTube(displayRatio);
      }

      const split = splitRouteAtProgress(routeWaypointsRef.current, displayRatio);
      const riderTargetXZ = latestRiderRef.current && displayRatio > 0.01 && displayRatio < 0.99
        ? latLngToWorldXZ(
            { lat: split.riderPoint[0], lng: split.riderPoint[1] },
            origin,
            worldScale,
          )
        : latLngToWorldXZ(
            { lat: split.riderPoint[0], lng: split.riderPoint[1] },
            origin,
            worldScale,
          );

      const dx = riderTargetXZ.x - curXZ.x;
      const dz = riderTargetXZ.z - curXZ.z;
      curXZ = {
        x: curXZ.x + dx * (reducedMotion ? 1 : 0.12),
        z: curXZ.z + dz * (reducedMotion ? 1 : 0.12),
      };
      courier.position.set(curXZ.x, 0, curXZ.z);

      const lookDx = Math.abs(dx) + Math.abs(dz) > 0.01 ? dx : endXZ.x - curXZ.x;
      const lookDz = Math.abs(dx) + Math.abs(dz) > 0.01 ? dz : endXZ.z - curXZ.z;
      if (Math.abs(lookDx) + Math.abs(lookDz) > 0.001) {
        courier.rotation.y = Math.atan2(lookDx, lookDz);
      }

      // Pulse beacon rings + traveling progress pulse dot along filled line
      if (!reducedMotion) {
        const sPulse = 1 + 0.35 * ((elapsed * 0.8) % 1);
        startRing.scale.set(sPulse, sPulse, 1);
        (startRing.material as MeshBasicMaterial).opacity = 0.55 * (1 - ((elapsed * 0.8) % 1));

        const hPulse = 1 + 0.4 * ((elapsed * 0.9 + 0.4) % 1);
        homeRing.scale.set(hPulse, hPulse, 1);
        (homeRing.material as MeshBasicMaterial).opacity = 0.65 * (1 - ((elapsed * 0.9 + 0.4) % 1));

        const flowRatio = displayRatio > 0.03 ? ((elapsed * 0.55) % 1) * displayRatio : 0;
        const beadSplit = splitRouteAtProgress(routeWaypointsRef.current, flowRatio);
        const beadXZ = latLngToWorldXZ(
          { lat: beadSplit.riderPoint[0], lng: beadSplit.riderPoint[1] },
          origin,
          worldScale,
        );
        pulseBead.position.set(beadXZ.x, 0.2, beadXZ.z);
        pulseBead.visible = displayRatio > 0.03;
      } else {
        pulseBead.visible = false;
      }

      const camRadius = 21.5 * orbitRef.current.zoom;
      const camYaw = orbitRef.current.yaw;
      camera.position.set(
        Math.sin(camYaw) * camRadius * 0.72,
        16.5 * orbitRef.current.zoom,
        Math.cos(camYaw) * camRadius * 0.95,
      );
      camera.lookAt(0, 0.3, 0);

      renderer.render(scene, camera);

      frameCount += 1;
      if (frameCount % 6 === 0) {
        setPins({
          start: projectPin(startXZ.x, 1.85, startXZ.z),
          home: projectPin(endXZ.x, 1.75, endXZ.z),
          rider: projectPin(curXZ.x, 1.5, curXZ.z),
        });
      }
    };

    startTs = performance.now();
    frameId = requestAnimationFrame(animate);

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver((entries) => {
            const box = entries[0]?.contentRect;
            if (!box || box.width < 10 || box.height < 10) return;
            camera.aspect = box.width / box.height;
            camera.updateProjectionMatrix();
            renderer.setSize(box.width, box.height);
          })
        : null;
    resizeObserver?.observe(host);

    return () => {
      cancelAnimationFrame(frameId);
      resizeObserver?.disconnect();
      disposeObject3D(scene);
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [start.lat, start.lng, end.lat, end.lng, roadCoords, onWebglUnavailable]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div
      style={{ position: 'relative', width: '100%', height: '100%', touchAction: 'none', userSelect: 'none' }}
      onPointerDown={(e) => {
        orbitRef.current.dragging = true;
        orbitRef.current.lastX = e.clientX;
      }}
      onPointerMove={(e) => {
        if (!orbitRef.current.dragging) return;
        const deltaX = e.clientX - orbitRef.current.lastX;
        orbitRef.current.lastX = e.clientX;
        orbitRef.current.yaw = Math.max(-1.4, Math.min(1.4, orbitRef.current.yaw - deltaX * 0.008));
      }}
      onPointerUp={() => {
        orbitRef.current.dragging = false;
      }}
      onPointerCancel={() => {
        orbitRef.current.dragging = false;
      }}
      onWheel={(e) => {
        orbitRef.current.zoom = Math.max(0.65, Math.min(1.6, orbitRef.current.zoom + e.deltaY * 0.0008));
      }}
    >
      <div ref={hostRef} style={{ width: '100%', height: '100%' }} />

      {([
        { key: 'start', pos: pins.start, text: startLabel, bg: 'var(--bg-surface)', fg: 'var(--info)', bd: '1px solid var(--info)', sh: 'var(--shadow-1)' },
        { key: 'home', pos: pins.home, text: 'Customer Home', bg: 'var(--success-bg)', fg: 'var(--success)', bd: '1px solid var(--success)', sh: 'var(--shadow-1)' },
        { key: 'rider', pos: pins.rider, text: 'Rider', bg: 'var(--action-bg)', fg: 'var(--action-fg)', bd: 'none', sh: 'var(--shadow-2)' },
      ] as const).map(
        (pin) =>
          pin.pos.visible && (
            <div
              key={pin.key}
              style={{
                position: 'absolute',
                left: `${pin.pos.x}%`,
                top: `${pin.pos.y}%`,
                transform: 'translate(-50%, -100%)',
                pointerEvents: 'none',
                background: pin.bg,
                color: pin.fg,
                border: pin.bd,
                padding: '2px 8px',
                borderRadius: 999,
                fontSize: 10,
                fontWeight: 800,
                whiteSpace: 'nowrap',
                boxShadow: pin.sh,
              }}
            >
              {pin.text}
            </div>
          ),
      )}

      <button
        type="button"
        onClick={() => cameraResetRef.current()}
        style={{
          position: 'absolute',
          right: 10,
          bottom: 10,
          zIndex: 5,
          background: 'var(--bg-surface)',
          color: 'var(--text)',
          border: '1px solid var(--border)',
          borderRadius: 999,
          padding: '4px 10px',
          fontSize: 11,
          fontWeight: 700,
          cursor: 'pointer',
          boxShadow: 'var(--shadow-1)',
        }}
      >
        Recenter 3D
      </button>
    </div>
  );
}
