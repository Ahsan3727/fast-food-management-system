import { useEffect, useRef, useState } from 'react';
import {
  AmbientLight, CatmullRomCurve3, Color, DirectionalLight, DoubleSide, FogExp2,
  Mesh, MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera, Plane,
  Raycaster, RingGeometry, Scene, TubeGeometry, Vector2, Vector3, WebGLRenderer,
} from 'three';
import {
  createStreetWorldProjection, projectLatLngToStreetWorld, streetWorldToLatLng,
  type LatLng, type StreetWorldProjection,
} from '@/lib/tracking-geo';
import { isReducedMotionPreferred, isWebglSupported, observeCanvasActivity } from '@/lib/three-lifecycle';
import { buildHomeBeacon, buildStartBeacon, disposeObject3D, getThreeThemePalette } from '@/components/track/TrackThreeSceneHelpers';
import { buildStreetTileGround } from '@/components/track/TrackThreeStreetTiles';

interface CheckoutThreePinCanvasProps {
  restLat: number;
  restLng: number;
  restaurantName: string;
  markerPos: [number, number];
  maxRadiusKm: number;
  outOfRadius: boolean;
  onSelectCoords: (lat: number, lng: number) => void;
  onWebglUnavailable: () => void;
}

export function CheckoutThreePinCanvas({
  restLat,
  restLng,
  restaurantName,
  markerPos,
  maxRadiusKm,
  outOfRadius,
  onSelectCoords,
  onWebglUnavailable,
}: CheckoutThreePinCanvasProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const projRef = useRef<StreetWorldProjection | null>(null);
  const cameraRef = useRef<PerspectiveCamera | null>(null);
  const markerRef = useRef<[number, number]>(markerPos);
  const outOfRadiusRef = useRef(outOfRadius);
  const bounceRef = useRef(1);
  const draggingPinRef = useRef(false);
  const livePinWorldRef = useRef<{ x: number; z: number } | null>(null);
  const orbitRef = useRef({
    yaw: 0.1,
    targetYaw: 0.1,
    pitch: 0.88,
    targetPitch: 0.88,
    zoom: 1,
    pointerDown: false,
    movedPx: 0,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
  });

  const [isTopView, setIsTopView] = useState(false);
  const [themeVersion, setThemeVersion] = useState(0);
  const [pinLabels, setPinLabels] = useState({
    store: { x: 30, y: 60, visible: false },
    home: { x: 65, y: 40, visible: false },
  });

  useEffect(() => { markerRef.current = markerPos; bounceRef.current = 1; }, [markerPos[0], markerPos[1]]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { outOfRadiusRef.current = outOfRadius; }, [outOfRadius]);
  useEffect(() => {
    orbitRef.current.targetPitch = isTopView ? 1.46 : 0.88;
    orbitRef.current.targetYaw = isTopView ? 0 : 0.1;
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
    if (!isWebglSupported()) {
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
    const height = Math.max(200, host.clientHeight || 235);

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
    cameraRef.current = camera;
    scene.add(new AmbientLight(0xffffff, 1.08));
    const dirLight = new DirectionalLight(0xfffbeb, 1.05);
    dirLight.position.set(12, 26, 16);
    scene.add(dirLight);

    const kitchen: LatLng = { lat: restLat, lng: restLng };
    const initPin: LatLng = { lat: markerRef.current[0], lng: markerRef.current[1] };
    const nearKitchen = Math.hypot(initPin.lat - kitchen.lat, initPin.lng - kitchen.lng) < 0.0012;
    const frameTarget: LatLng = nearKitchen
      ? { lat: kitchen.lat + 0.009, lng: kitchen.lng + 0.009 }
      : initPin;

    const proj = createStreetWorldProjection(kitchen, frameTarget);
    projRef.current = proj;
    const maxAniso = renderer.capabilities?.getMaxAnisotropy?.() ?? 4;
    const streetTiles = buildStreetTileGround(proj, palette, maxAniso);
    scene.add(streetTiles.group);

    const kitchenXZ = projectLatLngToStreetWorld(kitchen, proj);
    const { group: storeGroup, pulseRing: storeRing } = buildStartBeacon(palette);
    storeGroup.position.set(kitchenXZ.x, 0, kitchenXZ.z);
    scene.add(storeGroup);

    const { group: homeGroup, pulseRing: homeRing, floatingPin } = buildHomeBeacon(palette);
    const initPinXZ = projectLatLngToStreetWorld(initPin, proj);
    homeGroup.position.set(initPinXZ.x, 0, initPinXZ.z);
    scene.add(homeGroup);

    // 3D Delivery Service Zone Perimeter Ring around Kitchen
    const oneKmNorthXZ = projectLatLngToStreetWorld({ lat: restLat + 1 / 110.574, lng: restLng }, proj);
    const worldPerKm = Math.max(0.5, Math.abs(oneKmNorthXZ.z - kitchenXZ.z));
    const zoneRadius = Math.min(48, Math.max(2.6, maxRadiusKm * worldPerKm));
    const zoneMat = new MeshBasicMaterial({
      color: outOfRadiusRef.current ? 0xdc2626 : 0x16a34a,
      transparent: true,
      opacity: 0.52,
      side: DoubleSide,
    });
    const zoneRing = new Mesh(new RingGeometry(zoneRadius - 0.16, zoneRadius + 0.16, 64), zoneMat);
    zoneRing.rotation.x = -Math.PI / 2;
    zoneRing.position.set(kitchenXZ.x, 0.045, kitchenXZ.z);
    scene.add(zoneRing);

    let previewArc: Mesh | null = null;
    let lastArcKey = '';

    const updateArcMesh = (px: number, pz: number, isOut: boolean) => {
      const key = `${px.toFixed(2)},${pz.toFixed(2)},${isOut ? 1 : 0}`;
      if (key === lastArcKey) return;
      lastArcKey = key;
      if (previewArc) {
        scene.remove(previewArc);
        disposeObject3D(previewArc);
        previewArc = null;
      }
      const dist = Math.hypot(px - kitchenXZ.x, pz - kitchenXZ.z);
      if (dist < 0.25) return;
      const midX = (kitchenXZ.x + px) / 2;
      const midZ = (kitchenXZ.z + pz) / 2;
      const archH = Math.min(1.4, 0.25 + dist * 0.08);
      const curve = new CatmullRomCurve3([
        new Vector3(kitchenXZ.x, 0.12, kitchenXZ.z),
        new Vector3(midX, archH, midZ),
        new Vector3(px, 0.12, pz),
      ]);
      const col = isOut ? 0xdc2626 : palette.trackFilled;
      previewArc = new Mesh(
        new TubeGeometry(curve, 24, 0.13, 8, false),
        new MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.3, roughness: 0.25 }),
      );
      scene.add(previewArc);
    };

    const reducedMotion = isReducedMotionPreferred();
    let isActive = true;
    let frameId = 0;
    let frameCount = 0;
    const startTs = performance.now();
    let curPinXZ = { ...initPinXZ };

    const projectScreen = (wx: number, wy: number, wz: number) => {
      const v = new Vector3(wx, wy, wz).project(camera);
      const x = ((v.x + 1) / 2) * 100;
      const y = ((-v.y + 1) / 2) * 100;
      return { x, y, visible: v.z < 1 && x >= -4 && x <= 104 && y >= 8 && y <= 96 };
    };

    const animate = (now: number) => {
      if (!isActive) return;
      frameId = requestAnimationFrame(animate);
      const elapsed = (now - startTs) / 1000;
      const lerp = reducedMotion ? 1 : 0.16;

      const targetPinXZ =
        livePinWorldRef.current ??
        projectLatLngToStreetWorld({ lat: markerRef.current[0], lng: markerRef.current[1] }, proj);
      curPinXZ = {
        x: curPinXZ.x + (targetPinXZ.x - curPinXZ.x) * lerp,
        z: curPinXZ.z + (targetPinXZ.z - curPinXZ.z) * lerp,
      };

      bounceRef.current = Math.max(0, bounceRef.current - (reducedMotion ? 1 : 0.045));
      const dropY = Math.sin(bounceRef.current * Math.PI) * 0.75;
      homeGroup.position.set(curPinXZ.x, dropY, curPinXZ.z);

      const isOut = outOfRadiusRef.current;
      zoneMat.color.setHex(isOut ? 0xdc2626 : 0x16a34a);
      updateArcMesh(curPinXZ.x, curPinXZ.z, isOut);

      if (!reducedMotion) {
        const t1 = (elapsed * 0.85) % 1;
        storeRing.scale.set(1 + 0.35 * t1, 1 + 0.35 * t1, 1);
        (storeRing.material as MeshBasicMaterial).opacity = 0.55 * (1 - t1);

        const t2 = (elapsed * 1.05) % 1;
        homeRing.scale.set(1 + 0.45 * t2, 1 + 0.45 * t2, 1);
        (homeRing.material as MeshBasicMaterial).opacity = 0.68 * (1 - t2);
        floatingPin.position.y = 1.42 + Math.sin(elapsed * 3.1) * 0.1;
      }

      orbitRef.current.yaw += (orbitRef.current.targetYaw - orbitRef.current.yaw) * 0.14;
      orbitRef.current.pitch += (orbitRef.current.targetPitch - orbitRef.current.pitch) * 0.14;

      const camDist = 20.5 * orbitRef.current.zoom;
      const horiz = Math.cos(orbitRef.current.pitch) * camDist;
      const camY = Math.sin(orbitRef.current.pitch) * camDist;
      const focusX = (kitchenXZ.x + curPinXZ.x) * 0.35;
      const focusZ = (kitchenXZ.z + curPinXZ.z) * 0.35;

      camera.position.set(
        focusX + Math.sin(orbitRef.current.yaw) * horiz,
        camY,
        focusZ + Math.cos(orbitRef.current.yaw) * horiz,
      );
      camera.lookAt(focusX, 0.18, focusZ);
      renderer.render(scene, camera);

      if (frameCount % 5 === 0) {
        setPinLabels({
          store: projectScreen(kitchenXZ.x, 1.7, kitchenXZ.z),
          home: projectScreen(curPinXZ.x, 2.0 + dropY, curPinXZ.z),
        });
      }
      frameCount += 1;
    };

    const stopActivity = observeCanvasActivity(host, (active) => {
      isActive = active;
      cancelAnimationFrame(frameId);
      if (active) frameId = requestAnimationFrame(animate);
    });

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
      stopActivity();
      cancelAnimationFrame(frameId);
      streetTiles.cancelPending();
      resizeObserver?.disconnect();
      disposeObject3D(scene);
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [restLat, restLng, maxRadiusKm, themeVersion, onWebglUnavailable]);

  const raycastGround = (clientX: number, clientY: number): { x: number; z: number } | null => {
    const host = hostRef.current;
    const cam = cameraRef.current;
    if (!host || !cam) return null;
    const rect = host.getBoundingClientRect();
    if (rect.width < 4 || rect.height < 4) return null;
    const ndc = new Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    const raycaster = new Raycaster();
    raycaster.setFromCamera(ndc, cam);
    const hit = new Vector3();
    const groundPlane = new Plane(new Vector3(0, 1, 0), 0);
    return raycaster.ray.intersectPlane(groundPlane, hit) ? { x: hit.x, z: hit.z } : null;
  };

  return (
    <div
      data-testid="checkout-three-pin-map"
      style={{ position: 'relative', width: '100%', height: '100%', touchAction: 'none', userSelect: 'none', cursor: 'crosshair' }}
      onPointerDown={(e) => {
        orbitRef.current.pointerDown = true;
        orbitRef.current.movedPx = 0;
        orbitRef.current.startX = e.clientX;
        orbitRef.current.startY = e.clientY;
        orbitRef.current.lastX = e.clientX;
        orbitRef.current.lastY = e.clientY;

        const hit = raycastGround(e.clientX, e.clientY);
        const proj = projRef.current;
        if (hit && proj) {
          const curPin = projectLatLngToStreetWorld({ lat: markerRef.current[0], lng: markerRef.current[1] }, proj);
          if (Math.hypot(hit.x - curPin.x, hit.z - curPin.z) < 1.8) {
            draggingPinRef.current = true;
            livePinWorldRef.current = hit;
          }
        }
      }}
      onPointerMove={(e) => {
        if (!orbitRef.current.pointerDown) return;
        const dx = e.clientX - orbitRef.current.lastX;
        const dy = e.clientY - orbitRef.current.lastY;
        orbitRef.current.lastX = e.clientX;
        orbitRef.current.lastY = e.clientY;
        orbitRef.current.movedPx = Math.hypot(e.clientX - orbitRef.current.startX, e.clientY - orbitRef.current.startY);

        if (draggingPinRef.current) {
          const hit = raycastGround(e.clientX, e.clientY);
          if (hit) livePinWorldRef.current = hit;
        } else if (orbitRef.current.movedPx > 5) {
          orbitRef.current.targetYaw = Math.max(-1.5, Math.min(1.5, orbitRef.current.targetYaw - dx * 0.008));
          orbitRef.current.targetPitch = Math.max(0.6, Math.min(1.48, orbitRef.current.targetPitch + dy * 0.006));
        }
      }}
      onPointerUp={(e) => {
        const proj = projRef.current;
        if (draggingPinRef.current && livePinWorldRef.current && proj) {
          const coords = streetWorldToLatLng(livePinWorldRef.current.x, livePinWorldRef.current.z, proj);
          livePinWorldRef.current = null;
          draggingPinRef.current = false;
          orbitRef.current.pointerDown = false;
          onSelectCoords(coords.lat, coords.lng);
          return;
        }
        if (orbitRef.current.pointerDown && orbitRef.current.movedPx <= 6 && proj) {
          const hit = raycastGround(e.clientX, e.clientY);
          if (hit) {
            const coords = streetWorldToLatLng(hit.x, hit.z, proj);
            onSelectCoords(coords.lat, coords.lng);
          }
        }
        draggingPinRef.current = false;
        livePinWorldRef.current = null;
        orbitRef.current.pointerDown = false;
      }}
      onPointerCancel={() => { draggingPinRef.current = false; livePinWorldRef.current = null; orbitRef.current.pointerDown = false; }}
      onWheel={(e) => { orbitRef.current.zoom = Math.max(0.6, Math.min(1.5, orbitRef.current.zoom + e.deltaY * 0.0008)); }}
    >
      <div ref={hostRef} style={{ width: '100%', height: '100%' }} />

      {pinLabels.store.visible && (
        <div style={{ position: 'absolute', left: `${pinLabels.store.x}%`, top: `${pinLabels.store.y}%`, transform: 'translate(-50%, -100%)', pointerEvents: 'none', background: 'var(--bg-surface)', color: 'var(--info)', border: '1px solid var(--info)', borderRadius: 999, padding: '2px 8px', fontSize: 10, fontWeight: 800, whiteSpace: 'nowrap', boxShadow: 'var(--shadow-1)' }}>
          {restaurantName}
        </div>
      )}
      {pinLabels.home.visible && (
        <div style={{ position: 'absolute', left: `${pinLabels.home.x}%`, top: `${pinLabels.home.y}%`, transform: 'translate(-50%, -100%)', pointerEvents: 'none', background: outOfRadius ? 'var(--danger-bg)' : 'var(--success-bg)', color: outOfRadius ? 'var(--danger)' : 'var(--success)', border: `1px solid ${outOfRadius ? 'var(--danger)' : 'var(--success)'}`, borderRadius: 999, padding: '2px 8px', fontSize: 10, fontWeight: 800, whiteSpace: 'nowrap', boxShadow: 'var(--shadow-1)' }}>
          Drop Pin
        </div>
      )}

      <button
        type="button"
        aria-pressed={isTopView}
        onClick={() => { setIsTopView((v) => !v); orbitRef.current.zoom = 1; }}
        style={{ position: 'absolute', right: 8, bottom: 8, zIndex: 5, border: '1px solid var(--border)', borderRadius: 999, padding: '4px 10px', fontSize: 11, fontWeight: 700, cursor: 'pointer', background: 'var(--bg-surface)', color: 'var(--text)', boxShadow: 'var(--shadow-1)' }}
      >
        {isTopView ? '3D Tilt' : 'Top View'}
      </button>
    </div>
  );
}
