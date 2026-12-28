import {
  BoxGeometry,
  CatmullRomCurve3,
  CylinderGeometry,
  DoubleSide,
  GridHelper,
  Group,
  Material,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  RingGeometry,
  SphereGeometry,
  TubeGeometry,
  Vector3,
} from 'three';

export interface ThreeScenePalette {
  bg: number;
  ground: number;
  gridMajor: number;
  gridMinor: number;
  block: number;
  trackBase: number;
  trackFilled: number;
  startBeacon: number;
  homeBeacon: number;
  riderBody: number;
}

export function getThreeThemePalette(): ThreeScenePalette {
  const isDark =
    typeof document !== 'undefined' &&
    document.documentElement.getAttribute('data-theme') === 'dark';

  if (isDark) {
    return {
      bg: 0x0c0a09,
      ground: 0x151210,
      gridMajor: 0x3b3531,
      gridMinor: 0x26211e,
      block: 0x24201d,
      trackBase: 0x44403c,
      trackFilled: 0xf97316,
      startBeacon: 0x38bdf8,
      homeBeacon: 0x22c55e,
      riderBody: 0xfb923c,
    };
  }

  return {
    bg: 0xf5f5f4,
    ground: 0xfafaf9,
    gridMajor: 0xd6d3d1,
    gridMinor: 0xe7e5e4,
    block: 0xe7e5e4,
    trackBase: 0xd6d3d1,
    trackFilled: 0xc2410c,
    startBeacon: 0x0369a1,
    homeBeacon: 0x15803d,
    riderBody: 0xf97316,
  };
}

export function disposeObject3D(root: Object3D | null | undefined): void {
  if (!root) return;
  root.traverse((obj) => {
    const mesh = obj as Mesh;
    if (mesh.geometry && typeof mesh.geometry.dispose === 'function') {
      mesh.geometry.dispose();
    }
    const mat = mesh.material;
    if (Array.isArray(mat)) {
      mat.forEach((m: Material) => m?.dispose?.());
    } else if (mat && typeof (mat as Material).dispose === 'function') {
      (mat as Material).dispose();
    }
  });
}

/** Builds ground plane, subtle street grid, and deterministic city blocks framing the route. */
export function buildEnvironmentGrid(palette: ThreeScenePalette): Group {
  const group = new Group();

  const ground = new Mesh(
    new PlaneGeometry(72, 72),
    new MeshLambertMaterial({ color: palette.ground }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.02;
  group.add(ground);

  const grid = new GridHelper(64, 24, palette.gridMajor, palette.gridMinor);
  grid.position.y = 0;
  group.add(grid);

  // Subtle low-poly city blocks along perimeter (outside core corridor)
  const blockMat = new MeshLambertMaterial({
    color: palette.block,
    transparent: true,
    opacity: 0.72,
  });
  const coords: Array<[number, number, number, number, number]> = [
    [-16, -15, 2.8, 1.5, 2.4],
    [-18, 4, 2.4, 2.1, 2.8],
    [-15, 16, 3.0, 1.4, 2.2],
    [16, -15, 2.6, 1.9, 2.6],
    [18, 2, 2.8, 1.5, 3.0],
    [15, 15, 2.5, 2.0, 2.5],
    [-5, -18, 3.2, 1.6, 2.2],
    [6, -18, 2.4, 1.3, 2.4],
    [-6, 18, 2.8, 1.5, 2.3],
    [7, 18, 2.6, 1.8, 2.6],
  ];
  for (const [bx, bz, w, h, d] of coords) {
    const b = new Mesh(new BoxGeometry(w, h, d), blockMat);
    b.position.set(bx, h / 2, bz);
    group.add(b);
  }

  return group;
}

/** Builds Start beacon pillar + pulsing base ring. */
export function buildStartBeacon(palette: ThreeScenePalette): {
  group: Group;
  pulseRing: Mesh;
} {
  const group = new Group();

  const pad = new Mesh(
    new CylinderGeometry(0.65, 0.75, 0.14, 20),
    new MeshStandardMaterial({ color: palette.startBeacon, roughness: 0.4 }),
  );
  pad.position.y = 0.07;
  group.add(pad);

  const mast = new Mesh(
    new CylinderGeometry(0.14, 0.18, 1.35, 14),
    new MeshStandardMaterial({ color: palette.startBeacon, roughness: 0.35 }),
  );
  mast.position.y = 0.75;
  group.add(mast);

  const cap = new Mesh(
    new SphereGeometry(0.28, 16, 16),
    new MeshBasicMaterial({ color: palette.startBeacon }),
  );
  cap.position.y = 1.5;
  group.add(cap);

  const pulseRing = new Mesh(
    new RingGeometry(0.8, 1.05, 28),
    new MeshBasicMaterial({
      color: palette.startBeacon,
      transparent: true,
      opacity: 0.55,
      side: DoubleSide,
    }),
  );
  pulseRing.rotation.x = -Math.PI / 2;
  pulseRing.position.y = 0.03;
  group.add(pulseRing);

  return { group, pulseRing };
}

/** Builds Destination Home pin (minimalist low-poly house + landing ring). */
export function buildHomeBeacon(palette: ThreeScenePalette): {
  group: Group;
  pulseRing: Mesh;
} {
  const group = new Group();

  const base = new Mesh(
    new BoxGeometry(1.05, 0.75, 1.05),
    new MeshStandardMaterial({ color: 0xfafaf9, roughness: 0.55 }),
  );
  base.position.y = 0.38;
  group.add(base);

  const roof = new Mesh(
    new CylinderGeometry(0.1, 0.88, 0.68, 4),
    new MeshStandardMaterial({ color: palette.homeBeacon, roughness: 0.4 }),
  );
  roof.rotation.y = Math.PI / 4;
  roof.position.y = 1.08;
  group.add(roof);

  const pulseRing = new Mesh(
    new RingGeometry(0.9, 1.2, 32),
    new MeshBasicMaterial({
      color: palette.homeBeacon,
      transparent: true,
      opacity: 0.65,
      side: DoubleSide,
    }),
  );
  pulseRing.rotation.x = -Math.PI / 2;
  pulseRing.position.y = 0.03;
  group.add(pulseRing);

  return { group, pulseRing };
}

/** Builds low-poly animated delivery scooter facing +Z. */
export function buildCourierVehicle(palette: ThreeScenePalette): Group {
  const group = new Group();

  const wheelMat = new MeshStandardMaterial({ color: 0x1c1917, roughness: 0.7 });
  const frontWheel = new Mesh(new CylinderGeometry(0.24, 0.24, 0.14, 14), wheelMat);
  frontWheel.rotation.z = Math.PI / 2;
  frontWheel.position.set(0, 0.24, 0.44);
  group.add(frontWheel);

  const rearWheel = new Mesh(new CylinderGeometry(0.24, 0.24, 0.14, 14), wheelMat);
  rearWheel.rotation.z = Math.PI / 2;
  rearWheel.position.set(0, 0.24, -0.42);
  group.add(rearWheel);

  const chassis = new Mesh(
    new BoxGeometry(0.42, 0.32, 0.96),
    new MeshStandardMaterial({ color: palette.riderBody, roughness: 0.35 }),
  );
  chassis.position.set(0, 0.46, 0);
  group.add(chassis);

  const deliveryBox = new Mesh(
    new BoxGeometry(0.48, 0.38, 0.44),
    new MeshStandardMaterial({ color: palette.trackFilled, roughness: 0.3 }),
  );
  deliveryBox.position.set(0, 0.76, -0.26);
  group.add(deliveryBox);

  const riderHead = new Mesh(
    new SphereGeometry(0.18, 14, 14),
    new MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 }),
  );
  riderHead.position.set(0, 1.02, 0.14);
  group.add(riderHead);

  const headlamp = new Mesh(
    new SphereGeometry(0.1, 10, 10),
    new MeshBasicMaterial({ color: 0xfef08a }),
  );
  headlamp.position.set(0, 0.56, 0.54);
  group.add(headlamp);

  const halo = new Mesh(
    new RingGeometry(0.62, 0.85, 28),
    new MeshBasicMaterial({
      color: palette.trackFilled,
      transparent: true,
      opacity: 0.48,
      side: DoubleSide,
    }),
  );
  halo.rotation.x = -Math.PI / 2;
  halo.position.y = 0.04;
  group.add(halo);

  return group;
}

/** Creates a 3D curved TubeGeometry mesh from ordered XZ coordinates. */
export function buildRouteTubeMesh(
  pointsXZ: Array<{ x: number; z: number }>,
  color: number,
  opacity: number,
  radius: number,
  yOffset: number,
): Mesh | null {
  if (pointsXZ.length < 2) return null;
  const vecs = pointsXZ.map((p) => new Vector3(p.x, yOffset, p.z));
  // Guard identical consecutive vertices so CatmullRomCurve3 never generates NaN tangents
  const deduped: Vector3[] = [vecs[0]];
  for (let i = 1; i < vecs.length; i++) {
    if (vecs[i].distanceTo(deduped[deduped.length - 1]) > 0.02) {
      deduped.push(vecs[i]);
    }
  }
  if (deduped.length < 2) {
    deduped.push(vecs[vecs.length - 1].clone().add(new Vector3(0.05, 0, 0.05)));
  }

  const curve = new CatmullRomCurve3(deduped);
  const segs = Math.max(12, deduped.length * 3);
  const geo = new TubeGeometry(curve, segs, radius, 8, false);
  const mat =
    opacity < 1
      ? new MeshBasicMaterial({ color, transparent: true, opacity })
      : new MeshStandardMaterial({
          color,
          emissive: color,
          emissiveIntensity: 0.32,
          roughness: 0.25,
        });
  return new Mesh(geo, mat);
}
