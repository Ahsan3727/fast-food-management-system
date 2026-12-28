import {
  BoxGeometry,
  CatmullRomCurve3,
  CircleGeometry,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  Material,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  RingGeometry,
  SphereGeometry,
  TubeGeometry,
  Vector3,
} from 'three';

export interface RiderThreePalette {
  isDark: boolean;
  bg: number;
  ground: number;
  trackShadow: number;
  trackBase: number;
  trackFilled: number;
  startBeacon: number;
  homeBeacon: number;
  riderBody: number;
}

export function getRiderThreePalette(): RiderThreePalette {
  const isDark =
    typeof document !== 'undefined' &&
    document.documentElement.getAttribute('data-theme') === 'dark';

  if (isDark) {
    return {
      isDark: true,
      bg: 0x131720,
      ground: 0x161b24,
      trackShadow: 0x020617,
      trackBase: 0x64748b,
      trackFilled: 0xf97316,
      startBeacon: 0x38bdf8,
      homeBeacon: 0x22c55e,
      riderBody: 0xf97316,
    };
  }

  return {
    isDark: false,
    bg: 0xedeae2,
    ground: 0xf1efe9,
    trackShadow: 0x1c1917,
    trackBase: 0x64748b,
    trackFilled: 0xea580c,
    startBeacon: 0x0284c7,
    homeBeacon: 0x16a34a,
    riderBody: 0xf97316,
  };
}

function disposeMaterial(mat: Material | null | undefined): void {
  if (!mat) return;
  const anyMat = mat as Material & { map?: { dispose?: () => void; userData?: { sharedTile?: boolean } } };
  if (anyMat.map && !anyMat.map.userData?.sharedTile) {
    anyMat.map.dispose?.();
  }
  mat.dispose?.();
}

export function disposeObject3D(root: Object3D | null | undefined): void {
  if (!root) return;
  root.traverse((obj) => {
    const mesh = obj as Mesh;
    if (mesh.geometry && typeof mesh.geometry.dispose === 'function') {
      mesh.geometry.dispose();
    }
    const mat = mesh.material;
    if (Array.isArray(mat)) mat.forEach((m) => disposeMaterial(m));
    else if (mat) disposeMaterial(mat as Material);
  });
}

function createGroundShadowDisc(radius: number, opacity = 0.28): Mesh {
  const disc = new Mesh(
    new CircleGeometry(radius, 24),
    new MeshBasicMaterial({ color: 0x090d16, transparent: true, opacity }),
  );
  disc.rotation.x = -Math.PI / 2;
  disc.position.y = 0.03;
  return disc;
}

/** Builds 3D Kitchen Storefront monument + pulsing ring (used as Start in Phase 2 or Destination in Phase 1). */
export function buildStorefrontBeacon(accentColor: number): {
  group: Group;
  pulseRing: Mesh;
  floatingPin: Group;
} {
  const group = new Group();
  group.add(createGroundShadowDisc(0.95, 0.3));

  const pad = new Mesh(new CylinderGeometry(0.68, 0.78, 0.14, 24), new MeshStandardMaterial({ color: accentColor, roughness: 0.35 }));
  pad.position.y = 0.08;
  group.add(pad);

  const kiosk = new Mesh(new BoxGeometry(0.76, 0.62, 0.66), new MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45 }));
  kiosk.position.y = 0.45;
  group.add(kiosk);

  const glass = new Mesh(new BoxGeometry(0.5, 0.26, 0.7), new MeshBasicMaterial({ color: 0xfef08a }));
  glass.position.y = 0.44;
  group.add(glass);

  const awning = new Mesh(new BoxGeometry(0.9, 0.14, 0.82), new MeshStandardMaterial({ color: accentColor, roughness: 0.3 }));
  awning.position.set(0, 0.8, 0.04);
  group.add(awning);

  const floatingPin = new Group();
  const spire = new Mesh(new CylinderGeometry(0.06, 0.08, 0.42, 12), new MeshStandardMaterial({ color: 0x334155, roughness: 0.4 }));
  spire.position.y = 0.2;
  floatingPin.add(spire);
  const orb = new Mesh(new SphereGeometry(0.19, 16, 16), new MeshBasicMaterial({ color: accentColor }));
  orb.position.y = 0.48;
  floatingPin.add(orb);
  floatingPin.position.y = 0.92;
  group.add(floatingPin);

  const pulseRing = new Mesh(
    new RingGeometry(0.84, 1.12, 32),
    new MeshBasicMaterial({ color: accentColor, transparent: true, opacity: 0.6, side: DoubleSide }),
  );
  pulseRing.rotation.x = -Math.PI / 2;
  pulseRing.position.y = 0.04;
  group.add(pulseRing);

  return { group, pulseRing, floatingPin };
}

/** Builds sleek 3D origin dispatch pin when rider starts away from kitchen in Phase 1. */
export function buildOriginPinBeacon(accentColor: number): { group: Group; pulseRing: Mesh } {
  const group = new Group();
  group.add(createGroundShadowDisc(0.76, 0.28));

  const pad = new Mesh(new CylinderGeometry(0.52, 0.62, 0.12, 24), new MeshStandardMaterial({ color: accentColor, roughness: 0.35 }));
  pad.position.y = 0.07;
  group.add(pad);

  const stem = new Mesh(new CylinderGeometry(0.08, 0.1, 0.72, 12), new MeshStandardMaterial({ color: accentColor, roughness: 0.35 }));
  stem.position.y = 0.48;
  group.add(stem);

  const head = new Mesh(new SphereGeometry(0.26, 16, 16), new MeshStandardMaterial({ color: accentColor, emissive: accentColor, emissiveIntensity: 0.2, roughness: 0.25 }));
  head.position.y = 0.95;
  group.add(head);

  const pulseRing = new Mesh(
    new RingGeometry(0.68, 0.95, 28),
    new MeshBasicMaterial({ color: accentColor, transparent: true, opacity: 0.58, side: DoubleSide }),
  );
  pulseRing.rotation.x = -Math.PI / 2;
  pulseRing.position.y = 0.04;
  group.add(pulseRing);

  return { group, pulseRing };
}

/** Builds 3D Customer Home symbol (pitched-roof house + floating 3D pin + emerald arrival ring). */
export function buildHomeBeacon(palette: RiderThreePalette): {
  group: Group;
  pulseRing: Mesh;
  floatingPin: Group;
} {
  const group = new Group();
  group.add(createGroundShadowDisc(1.05, 0.32));

  const pad = new Mesh(new CylinderGeometry(0.76, 0.86, 0.12, 24), new MeshStandardMaterial({ color: palette.homeBeacon, roughness: 0.38 }));
  pad.position.y = 0.07;
  group.add(pad);

  const walls = new Mesh(new BoxGeometry(0.92, 0.68, 0.86), new MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 }));
  walls.position.y = 0.46;
  group.add(walls);

  const door = new Mesh(new BoxGeometry(0.22, 0.38, 0.9), new MeshStandardMaterial({ color: 0x334155, roughness: 0.6 }));
  door.position.set(-0.14, 0.32, 0);
  group.add(door);

  const windowGlow = new Mesh(new BoxGeometry(0.24, 0.22, 0.9), new MeshBasicMaterial({ color: 0xfef08a }));
  windowGlow.position.set(0.22, 0.48, 0);
  group.add(windowGlow);

  const roof = new Mesh(new CylinderGeometry(0.08, 0.82, 0.58, 4), new MeshStandardMaterial({ color: palette.homeBeacon, roughness: 0.35 }));
  roof.rotation.y = Math.PI / 4;
  roof.position.y = 1.06;
  group.add(roof);

  const floatingPin = new Group();
  const pinHead = new Mesh(
    new SphereGeometry(0.24, 16, 16),
    new MeshStandardMaterial({ color: palette.homeBeacon, emissive: palette.homeBeacon, emissiveIntensity: 0.25, roughness: 0.25 }),
  );
  pinHead.position.y = 0.34;
  floatingPin.add(pinHead);

  const pinTip = new Mesh(new ConeGeometry(0.18, 0.32, 16), new MeshStandardMaterial({ color: palette.homeBeacon, roughness: 0.3 }));
  pinTip.rotation.x = Math.PI;
  pinTip.position.y = 0.12;
  floatingPin.add(pinTip);

  const pinCenter = new Mesh(new SphereGeometry(0.1, 12, 12), new MeshBasicMaterial({ color: 0xffffff }));
  pinCenter.position.set(0, 0.34, 0.17);
  floatingPin.add(pinCenter);

  floatingPin.position.y = 1.42;
  group.add(floatingPin);

  const pulseRing = new Mesh(
    new RingGeometry(0.92, 1.24, 32),
    new MeshBasicMaterial({ color: palette.homeBeacon, transparent: true, opacity: 0.68, side: DoubleSide }),
  );
  pulseRing.rotation.x = -Math.PI / 2;
  pulseRing.position.y = 0.04;
  group.add(pulseRing);

  return { group, pulseRing, floatingPin };
}

/** Builds 3D delivery motorbike/scooter with rider, insulated food box, headlamp cone & radar halo. */
export function buildCourierVehicle(palette: RiderThreePalette): { group: Group; radarRing: Mesh } {
  const group = new Group();
  group.add(createGroundShadowDisc(0.88, 0.36));

  const tireMat = new MeshStandardMaterial({ color: 0x18181b, roughness: 0.7 });
  const rimMat = new MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.3 });

  for (const zPos of [0.48, -0.46]) {
    const tire = new Mesh(new CylinderGeometry(0.25, 0.25, 0.15, 16), tireMat);
    tire.rotation.z = Math.PI / 2;
    tire.position.set(0, 0.26, zPos);
    group.add(tire);

    const rim = new Mesh(new CylinderGeometry(0.12, 0.12, 0.17, 12), rimMat);
    rim.rotation.z = Math.PI / 2;
    rim.position.set(0, 0.26, zPos);
    group.add(rim);
  }

  const bodyMat = new MeshStandardMaterial({ color: palette.riderBody, roughness: 0.28 });
  const chassis = new Mesh(new BoxGeometry(0.4, 0.26, 0.96), bodyMat);
  chassis.position.set(0, 0.44, -0.02);
  group.add(chassis);

  const frontShield = new Mesh(new BoxGeometry(0.38, 0.52, 0.18), bodyMat);
  frontShield.rotation.x = -0.24;
  frontShield.position.set(0, 0.64, 0.36);
  group.add(frontShield);

  const handlebar = new Mesh(new CylinderGeometry(0.035, 0.035, 0.66, 10), new MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4 }));
  handlebar.rotation.z = Math.PI / 2;
  handlebar.position.set(0, 0.88, 0.3);
  group.add(handlebar);

  const riderTorso = new Mesh(new CylinderGeometry(0.16, 0.19, 0.44, 12), new MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55 }));
  riderTorso.rotation.x = 0.18;
  riderTorso.position.set(0, 0.78, 0.04);
  group.add(riderTorso);

  const helmet = new Mesh(new SphereGeometry(0.19, 16, 16), new MeshStandardMaterial({ color: 0xffffff, roughness: 0.25 }));
  helmet.position.set(0, 1.1, 0.1);
  group.add(helmet);

  const visor = new Mesh(new BoxGeometry(0.24, 0.1, 0.18), new MeshStandardMaterial({ color: 0x0f172a, roughness: 0.2 }));
  visor.position.set(0, 1.1, 0.21);
  group.add(visor);

  const foodBox = new Mesh(
    new BoxGeometry(0.54, 0.44, 0.48),
    new MeshStandardMaterial({ color: 0xea580c, emissive: 0xc2410c, emissiveIntensity: 0.2, roughness: 0.3 }),
  );
  foodBox.position.set(0, 0.78, -0.34);
  group.add(foodBox);

  const boxLid = new Mesh(new BoxGeometry(0.56, 0.08, 0.5), new MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.35 }));
  boxLid.position.set(0, 1.02, -0.34);
  group.add(boxLid);

  const headlamp = new Mesh(new SphereGeometry(0.1, 12, 12), new MeshBasicMaterial({ color: 0xfef08a }));
  headlamp.position.set(0, 0.72, 0.47);
  group.add(headlamp);

  const beamCone = new Mesh(
    new ConeGeometry(0.42, 1.45, 16, 1, true),
    new MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.2, side: DoubleSide }),
  );
  beamCone.rotation.x = -Math.PI / 2;
  beamCone.position.set(0, 0.14, 1.18);
  group.add(beamCone);

  const radarRing = new Mesh(
    new RingGeometry(0.68, 0.96, 32),
    new MeshBasicMaterial({ color: palette.trackFilled, transparent: true, opacity: 0.65, side: DoubleSide }),
  );
  radarRing.rotation.x = -Math.PI / 2;
  radarRing.position.y = 0.045;
  group.add(radarRing);

  return { group, radarRing };
}

export function buildRouteTubeMesh(
  pointsXZ: Array<{ x: number; z: number }>,
  color: number,
  opacity: number,
  radius: number,
  yOffset: number,
): Mesh | null {
  if (pointsXZ.length < 2) return null;
  const vecs = pointsXZ.map((p) => new Vector3(p.x, yOffset, p.z));
  const deduped: Vector3[] = [vecs[0]];
  for (let i = 1; i < vecs.length; i++) {
    if (vecs[i].distanceTo(deduped[deduped.length - 1]) > 0.02) deduped.push(vecs[i]);
  }
  if (deduped.length < 2) deduped.push(vecs[vecs.length - 1].clone().add(new Vector3(0.05, 0, 0.05)));

  const curve = new CatmullRomCurve3(deduped);
  const segs = Math.max(14, deduped.length * 3);
  const geo = new TubeGeometry(curve, segs, radius, 10, false);
  const mat =
    opacity < 1
      ? new MeshBasicMaterial({ color, transparent: true, opacity })
      : new MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.36, roughness: 0.22 });
  return new Mesh(geo, mat);
}
