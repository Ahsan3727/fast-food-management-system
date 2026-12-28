import { useEffect, useRef } from 'react';
import {
  AmbientLight,
  BoxGeometry,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  Group,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  WebGLRenderer,
} from 'three';
import { isWebglSupported } from '@/lib/three-lifecycle';
import { disposeObject3D } from '@/components/track/TrackThreeSceneHelpers';

const RIBBON_COLORS = [0xfbbf24, 0xf97316, 0x22c55e, 0x38bdf8, 0xf43f5e];

export function OrderPlacedThreeStage({ onWebglUnavailable }: { onWebglUnavailable: () => void }) {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    if (!isWebglSupported()) {
      onWebglUnavailable();
      return;
    }

    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    } catch {
      onWebglUnavailable();
      return;
    }

    const width = 164;
    const height = 148;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.setClearColor(0x000000, 0);
    renderer.domElement.style.display = 'block';
    host.appendChild(renderer.domElement);

    const scene = new Scene();
    const camera = new PerspectiveCamera(36, width / height, 0.4, 30);
    camera.position.set(0, 1.15, 5.1);
    camera.lookAt(0, 0.1, 0);

    scene.add(new AmbientLight(0xfff7ed, 1.15));
    const keyLight = new DirectionalLight(0xffffff, 1.4);
    keyLight.position.set(4, 6, 5);
    scene.add(keyLight);

    // 3D Branded Kraft/Ember Takeout Bag
    const bagGroup = new Group();
    scene.add(bagGroup);

    const bagMat = new MeshStandardMaterial({ color: 0xd97706, roughness: 0.62 });
    const bagBody = new Mesh(new BoxGeometry(1.38, 1.52, 0.92), bagMat);
    bagBody.position.y = -0.18;
    bagGroup.add(bagBody);

    // Folding top flap crease
    const flapPivot = new Group();
    flapPivot.position.set(0, 0.58, -0.46);
    const flapMesh = new Mesh(
      new BoxGeometry(1.4, 0.42, 0.92),
      new MeshStandardMaterial({ color: 0xb45309, roughness: 0.58 }),
    );
    flapMesh.position.set(0, 0.04, 0.46);
    flapPivot.add(flapMesh);
    bagGroup.add(flapPivot);

    // Warm food parcel dropping inside the bag
    const parcel = new Mesh(
      new BoxGeometry(0.88, 0.52, 0.62),
      new MeshStandardMaterial({ color: 0xea580c, roughness: 0.35 }),
    );
    parcel.position.set(0, 1.65, 0);
    bagGroup.add(parcel);

    // Emerald confirmation wax/sticker seal on front of folded bag
    const seal = new Mesh(
      new CylinderGeometry(0.28, 0.28, 0.08, 24),
      new MeshStandardMaterial({
        color: 0x16a34a,
        emissive: 0x15803d,
        emissiveIntensity: 0.3,
        roughness: 0.25,
      }),
    );
    seal.rotation.x = Math.PI / 2;
    seal.position.set(0, 0.42, 0.5);
    seal.scale.setScalar(0.01);
    bagGroup.add(seal);

    // 26 3D lit metallic confetti ribbons
    const ribbons: Array<{
      mesh: Mesh;
      vx: number;
      vy: number;
      vz: number;
      rx: number;
      ry: number;
    }> = [];
    const ribGeo = new PlaneGeometry(0.16, 0.28);
    for (let i = 0; i < 26; i++) {
      const ang = (i / 26) * Math.PI * 2;
      const speed = 1.9 + (i % 4) * 0.45;
      const mat = new MeshStandardMaterial({
        color: RIBBON_COLORS[i % RIBBON_COLORS.length],
        roughness: 0.25,
        metalness: 0.45,
        side: DoubleSide,
      });
      const mesh = new Mesh(ribGeo, mat);
      mesh.visible = false;
      scene.add(mesh);
      ribbons.push({
        mesh,
        vx: Math.cos(ang) * speed,
        vy: 2.3 + (i % 3) * 0.55,
        vz: Math.sin(ang) * speed * 0.65,
        rx: 4 + (i % 5),
        ry: 3 + (i % 4),
      });
    }

    let frameId = 0;
    let burstStarted = false;
    let prevTs = performance.now();
    const startTs = prevTs;

    const animate = (now: number) => {
      frameId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, (now - prevTs) / 1000);
      prevTs = now;
      const ms = now - startTs;

      // Phase A (0 - 380 ms): Food parcel drops into bag + bag catch squash
      if (ms < 380) {
        const t = ms / 380;
        parcel.position.y = 1.65 - t * t * 1.65;
        flapPivot.rotation.x = -0.85;
      } else {
        parcel.visible = false;
        // Phase B (380 - 760 ms): Top crease folds shut + emerald seal pops in
        const foldT = Math.min(1, (ms - 380) / 340);
        flapPivot.rotation.x = -0.85 * (1 - foldT);
        const squash = ms < 540 ? 1 - Math.sin(((ms - 380) / 160) * Math.PI) * 0.09 : 1;
        bagGroup.scale.set(2 - squash, squash, 2 - squash);

        const sealT = Math.max(0, Math.min(1, (ms - 520) / 220));
        const overshoot = sealT < 1 ? Math.sin(sealT * Math.PI * 0.85) * 1.15 : 1;
        seal.scale.setScalar(Math.max(0.01, overshoot));

        if (!burstStarted) {
          burstStarted = true;
          for (const r of ribbons) {
            r.mesh.position.set(0, 0.5, 0);
            r.mesh.visible = true;
          }
        }
      }

      bagGroup.rotation.y = Math.sin(ms * 0.0035) * 0.28;

      if (burstStarted) {
        for (const r of ribbons) {
          r.vy -= 5.6 * dt;
          r.mesh.position.x += r.vx * dt;
          r.mesh.position.y += r.vy * dt;
          r.mesh.position.z += r.vz * dt;
          r.mesh.rotation.x += r.rx * dt;
          r.mesh.rotation.y += r.ry * dt;
        }
      }

      renderer.render(scene, camera);
    };

    frameId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(frameId);
      disposeObject3D(scene);
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [onWebglUnavailable]);

  return (
    <div
      ref={hostRef}
      data-testid="order-placed-three-bag"
      style={{ width: 164, height: 148, display: 'grid', placeItems: 'center' }}
      aria-hidden="true"
    />
  );
}
