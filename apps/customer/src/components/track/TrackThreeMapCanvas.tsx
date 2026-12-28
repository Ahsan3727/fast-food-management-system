import { useEffect, useRef, useState } from 'react';
import {
  AmbientLight,
  Color,
  DirectionalLight,
  FogExp2,
  Group,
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
  createStreetWorldProjection,
  projectLatLngToStreetWorld,
  splitRouteAtProgress,
  type LatLng,
} from '@/lib/tracking-geo';
import {
  buildCourierVehicle,
  buildHomeBeacon,
  buildRouteTubeMesh,
  buildStartBeacon,
  disposeObject3D,
  getThreeThemePalette,
} from './TrackThreeSceneHelpers';
import { buildStreetTileGround } from './TrackThreeStreetTiles';
import { TrackThreeStreetOverlay, type PinScreenPos } from './TrackThreeStreetOverlay';

interface TrackThreeMapCanvasProps {
  start: LatLng;
  end: LatLng;
  riderPos: LatLng | null;
  roadCoords: [number, number][] | null;
  progressRatio: number;
  distanceLabel: string;
  startLabel?: string;
  onWebglUnavailable: () => void;
}

export function TrackThreeMapCanvas({
  start,
  end,
  riderPos,
  roadCoords,
  progressRatio,
  distanceLabel,
  startLabel = 'Rider Start',
  onWebglUnavailable,
}: TrackThreeMapCanvasProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const targetRatioRef = useRef(progressRatio);
  const routeWaypointsRef = useRef<[number, number][]>([]);
  const followRiderRef = useRef(false);
  const topViewRef = useRef(false);
  const orbitRef = useRef({
    yaw: 0.12,
    targetYaw: 0.12,
    pitch: 0.8,
    targetPitch: 0.8,
    zoom: 1,
    dragging: false,
    lastX: 0,
    lastY: 0,
  });

  const [followRider, setFollowRider] = useState(false);
  const [isTopView, setIsTopView] = useState(false);
  const [themeVersion, setThemeVersion] = useState(0);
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
    followRiderRef.current = followRider;
  }, [followRider]);

  useEffect(() => {
    topViewRef.current = isTopView;
    orbitRef.current.targetPitch = isTopView ? 1.45 : 0.8;
    if (isTopView) orbitRef.current.targetYaw = 0;
    else if (Math.abs(orbitRef.current.targetYaw) < 0.02) orbitRef.current.targetYaw = 0.12;
  }, [isTopView]);

  useEffect(() => {
    if (typeof MutationObserver === 'undefined' || typeof document === 'undefined') return;
    const obs = new MutationObserver(() => setThemeVersion((v) => v + 1));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => obs.disconnect();
  }, []);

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
    const height = Math.max(240, host.clientHeight || 285);

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    host.appendChild(renderer.domElement);

    const scene = new Scene();
    scene.background = new Color(palette.bg);
    scene.fog = new FogExp2(palette.bg, 0.011);

    const camera = new PerspectiveCamera(40, width / height, 0.4, 180);
    scene.add(new AmbientLight(0xffffff, 1.05));
    const dirLight = new DirectionalLight(0xfffbeb, 1.05);
    dirLight.position.set(12, 26, 16);
    scene.add(dirLight);

    const waypoints = buildSmoothRouteWaypoints(start, end, roadCoords, 36);
    routeWaypointsRef.current = waypoints;

    const proj = createStreetWorldProjection(start, end, waypoints);
    const maxAniso = renderer.capabilities?.getMaxAnisotropy?.() ?? 4;
    const streetTiles = buildStreetTileGround(proj, palette, maxAniso);
    scene.add(streetTiles.group);

    const startXZ = projectLatLngToStreetWorld(start, proj);
    const endXZ = projectLatLngToStreetWorld(end, proj);

    const { group: startGroup, pulseRing: startRing } = buildStartBeacon(palette);
    startGroup.position.set(startXZ.x, 0, startXZ.z);
    scene.add(startGroup);

    const { group: homeGroup, pulseRing: homeRing, floatingPin } = buildHomeBeacon(palette);
    homeGroup.position.set(endXZ.x, 0, endXZ.z);
    scene.add(homeGroup);

    const { group: courier, radarRing } = buildCourierVehicle(palette);
    scene.add(courier);

    const pulseGroup = new Group();
    pulseGroup.add(new Mesh(new SphereGeometry(0.17, 12, 12), new MeshBasicMaterial({ color: 0xfef08a })));
    pulseGroup.add(
      new Mesh(
        new SphereGeometry(0.28, 12, 12),
        new MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.42 }),
      ),
    );
    scene.add(pulseGroup);

    const baseXZ = waypoints.map(([lat, lng]) => projectLatLngToStreetWorld({ lat, lng }, proj));
    const shadowTube = buildRouteTubeMesh(baseXZ, palette.trackShadow, 0.28, 0.27, 0.035);
    if (shadowTube) scene.add(shadowTube);
    const baseTube = buildRouteTubeMesh(baseXZ, palette.trackBase, 0.78, 0.14, 0.11);
    if (baseTube) scene.add(baseTube);

    let filledTube: Mesh | null = null;
    let lastBuiltRatio = targetRatioRef.current;

    const rebuildFilledTube = (ratio: number) => {
      const split = splitRouteAtProgress(routeWaypointsRef.current, ratio);
      const completedXZ = split.completedPath.map(([lat, lng]) =>
        projectLatLngToStreetWorld({ lat, lng }, proj),
      );
      if (filledTube) {
        scene.remove(filledTube);
        disposeObject3D(filledTube);
        filledTube = null;
      }
      if (completedXZ.length >= 2 && ratio > 0.005) {
        filledTube = buildRouteTubeMesh(completedXZ, palette.trackFilled, 1, 0.21, 0.16);
        if (filledTube) scene.add(filledTube);
      }
      return split;
    };

    const initialSplit = rebuildFilledTube(targetRatioRef.current);
    let displayRatio = targetRatioRef.current;
    let curXZ = projectLatLngToStreetWorld(
      { lat: initialSplit.riderPoint[0], lng: initialSplit.riderPoint[1] },
      proj,
    );
    let curBikeYaw = Math.atan2(endXZ.x - startXZ.x, endXZ.z - startXZ.z);
    let camFocusX = 0;
    let camFocusZ = 0;
    courier.position.set(curXZ.x, 0, curXZ.z);
    courier.rotation.y = curBikeYaw;

    const reducedMotion =
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

    let frameId = 0;
    const startTs = performance.now();
    let frameCount = 0;

    const projectPin = (wx: number, wy: number, wz: number): PinScreenPos => {
      const v = new Vector3(wx, wy, wz).project(camera);
      const px = ((v.x + 1) / 2) * 100;
      const py = ((-v.y + 1) / 2) * 100;
      const visible = v.z < 1 && px >= -6 && px <= 106 && py >= 6 && py <= 98;
      return { x: px, y: py, visible };
    };

    const animate = (now: number) => {
      frameId = requestAnimationFrame(animate);
      const elapsed = (now - startTs) / 1000;
      const lerpFactor = reducedMotion ? 1 : 0.11;

      const target = targetRatioRef.current;
      displayRatio += (target - displayRatio) * (reducedMotion ? 1 : 0.09);
      if (Math.abs(displayRatio - lastBuiltRatio) >= 0.007 || (target >= 0.999 && lastBuiltRatio < 0.999)) {
        lastBuiltRatio = displayRatio;
        rebuildFilledTube(displayRatio);
      }

      const split = splitRouteAtProgress(routeWaypointsRef.current, displayRatio);
      const riderTargetXZ = projectLatLngToStreetWorld(
        { lat: split.riderPoint[0], lng: split.riderPoint[1] },
        proj,
      );
      const dx = riderTargetXZ.x - curXZ.x;
      const dz = riderTargetXZ.z - curXZ.z;
      curXZ = { x: curXZ.x + dx * lerpFactor, z: curXZ.z + dz * lerpFactor };
      courier.position.set(curXZ.x, 0, curXZ.z);

      // Compute forward road tangent ahead on the street for smooth realistic scooter steering
      const aheadSplit = splitRouteAtProgress(routeWaypointsRef.current, Math.min(1, displayRatio + 0.03));
      const aheadXZ = projectLatLngToStreetWorld(
        { lat: aheadSplit.riderPoint[0], lng: aheadSplit.riderPoint[1] },
        proj,
      );
      const lookDx = Math.abs(aheadXZ.x - curXZ.x) + Math.abs(aheadXZ.z - curXZ.z) > 0.02 ? aheadXZ.x - curXZ.x : endXZ.x - curXZ.x;
      const lookDz = Math.abs(aheadXZ.x - curXZ.x) + Math.abs(aheadXZ.z - curXZ.z) > 0.02 ? aheadXZ.z - curXZ.z : endXZ.z - curXZ.z;
      if (Math.abs(lookDx) + Math.abs(lookDz) > 0.001) {
        const desiredYaw = Math.atan2(lookDx, lookDz);
        const yawDiff = ((desiredYaw - curBikeYaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
        curBikeYaw += yawDiff * (reducedMotion ? 1 : 0.16);
        courier.rotation.y = curBikeYaw;
        courier.rotation.z = reducedMotion ? 0 : Math.max(-0.2, Math.min(0.2, -yawDiff * 0.4));
      }

      if (!reducedMotion) {
        const t1 = (elapsed * 0.8) % 1;
        startRing.scale.set(1 + 0.35 * t1, 1 + 0.35 * t1, 1);
        (startRing.material as MeshBasicMaterial).opacity = 0.6 * (1 - t1);

        const t2 = (elapsed * 0.85 + 0.35) % 1;
        homeRing.scale.set(1 + 0.4 * t2, 1 + 0.4 * t2, 1);
        (homeRing.material as MeshBasicMaterial).opacity = 0.68 * (1 - t2);
        floatingPin.position.y = 1.42 + Math.sin(elapsed * 2.8) * 0.1;

        const t3 = (elapsed * 1.15) % 1;
        radarRing.scale.set(1 + 0.45 * t3, 1 + 0.45 * t3, 1);
        (radarRing.material as MeshBasicMaterial).opacity = 0.65 * (1 - t3);

        const flowRatio = displayRatio > 0.025 ? ((elapsed * 0.52) % 1) * displayRatio : 0;
        const beadSplit = splitRouteAtProgress(routeWaypointsRef.current, flowRatio);
        const beadXZ = projectLatLngToStreetWorld(
          { lat: beadSplit.riderPoint[0], lng: beadSplit.riderPoint[1] },
          proj,
        );
        pulseGroup.position.set(beadXZ.x, 0.22, beadXZ.z);
        pulseGroup.visible = displayRatio > 0.025;
      } else {
        pulseGroup.visible = false;
      }

      orbitRef.current.yaw += (orbitRef.current.targetYaw - orbitRef.current.yaw) * lerpFactor;
      orbitRef.current.pitch += (orbitRef.current.targetPitch - orbitRef.current.pitch) * lerpFactor;

      const wantFocusX = followRiderRef.current ? curXZ.x : 0;
      const wantFocusZ = followRiderRef.current ? curXZ.z : 0;
      camFocusX += (wantFocusX - camFocusX) * lerpFactor;
      camFocusZ += (wantFocusZ - camFocusZ) * lerpFactor;

      const baseDist = followRiderRef.current ? 14.5 : 22.5;
      const camDist = baseDist * orbitRef.current.zoom;
      const horiz = Math.cos(orbitRef.current.pitch) * camDist;
      const camY = Math.sin(orbitRef.current.pitch) * camDist;

      camera.position.set(
        camFocusX + Math.sin(orbitRef.current.yaw) * horiz,
        camY,
        camFocusZ + Math.cos(orbitRef.current.yaw) * horiz,
      );
      camera.lookAt(camFocusX, 0.22, camFocusZ);

      renderer.render(scene, camera);

      if (frameCount % 5 === 0) {
        setPins({
          start: projectPin(startXZ.x, 1.75, startXZ.z),
          home: projectPin(endXZ.x, 1.98, endXZ.z),
          rider: projectPin(curXZ.x, 1.55, curXZ.z),
        });
      }
      frameCount += 1;
    };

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
      streetTiles.cancelPending();
      resizeObserver?.disconnect();
      disposeObject3D(scene);
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [start.lat, start.lng, end.lat, end.lng, roadCoords, themeVersion, onWebglUnavailable]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div
      data-testid="three-unified-street-map"
      style={{ position: 'relative', width: '100%', height: '100%', touchAction: 'none', userSelect: 'none' }}
      onPointerDown={(e) => {
        orbitRef.current.dragging = true;
        orbitRef.current.lastX = e.clientX;
        orbitRef.current.lastY = e.clientY;
      }}
      onPointerMove={(e) => {
        if (!orbitRef.current.dragging) return;
        const dx = e.clientX - orbitRef.current.lastX;
        const dy = e.clientY - orbitRef.current.lastY;
        orbitRef.current.lastX = e.clientX;
        orbitRef.current.lastY = e.clientY;
        orbitRef.current.targetYaw = Math.max(-1.6, Math.min(1.6, orbitRef.current.targetYaw - dx * 0.008));
        orbitRef.current.targetPitch = Math.max(0.56, Math.min(1.48, orbitRef.current.targetPitch + dy * 0.006));
      }}
      onPointerUp={() => {
        orbitRef.current.dragging = false;
      }}
      onPointerCancel={() => {
        orbitRef.current.dragging = false;
      }}
      onWheel={(e) => {
        orbitRef.current.zoom = Math.max(0.58, Math.min(1.55, orbitRef.current.zoom + e.deltaY * 0.0008));
      }}
    >
      <div ref={hostRef} style={{ width: '100%', height: '100%' }} />

      <TrackThreeStreetOverlay
        pins={pins}
        startLabel={startLabel}
        hasRiderPos={Boolean(riderPos)}
        distanceLabel={distanceLabel}
        followRider={followRider}
        isTopView={isTopView}
        onToggleFollow={() => {
          setFollowRider((f) => !f);
          orbitRef.current.zoom = 1;
        }}
        onToggleTopView={() => {
          setIsTopView((v) => !v);
          orbitRef.current.zoom = 1;
        }}
      />
    </div>
  );
}
