import { useEffect, useRef } from 'react';
import {
  AmbientLight,
  BoxGeometry,
  CylinderGeometry,
  DirectionalLight,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  Scene,
  SphereGeometry,
  WebGLRenderer,
} from 'three';
import { isReducedMotionPreferred, isWebglSupported, observeCanvasActivity } from '@/lib/three-lifecycle';
import { disposeObject3D } from '@/components/track/TrackThreeSceneHelpers';

interface HomeThreeBurgerStageProps {
  onWebglUnavailable: () => void;
}

export function HomeThreeBurgerStage({ onWebglUnavailable }: HomeThreeBurgerStageProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const popImpulseRef = useRef(0.85);
  const spinVelRef = useRef(0.012);
  const dragRef = useRef({ active: false, startX: 0, lastX: 0, moved: 0 });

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

    const width = Math.max(108, host.clientWidth || 116);
    const height = Math.max(104, host.clientHeight || 114);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.setClearColor(0x000000, 0);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    host.appendChild(renderer.domElement);

    const scene = new Scene();
    const camera = new PerspectiveCamera(36, width / height, 0.4, 30);
    camera.position.set(0, 1.35, 4.55);
    camera.lookAt(0, 0.12, 0);

    scene.add(new AmbientLight(0xfff7ed, 1.15));
    const keyLight = new DirectionalLight(0xffffff, 1.35);
    keyLight.position.set(3.5, 6, 4.5);
    scene.add(keyLight);
    const rimLight = new DirectionalLight(0xfb923c, 0.75);
    rimLight.position.set(-4, 2, -3);
    scene.add(rimLight);

    const burger = new Group();
    scene.add(burger);

    const bunMat = new MeshStandardMaterial({ color: 0xd97706, roughness: 0.42, metalness: 0.04 });
    const seedMat = new MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.35 });
    const pattyMat = new MeshStandardMaterial({ color: 0x451a03, roughness: 0.68 });
    const cheeseMat = new MeshStandardMaterial({ color: 0xfacc15, roughness: 0.25, metalness: 0.05 });
    const lettuceMat = new MeshStandardMaterial({ color: 0x22c55e, roughness: 0.5 });
    const tomatoMat = new MeshStandardMaterial({ color: 0xdc2626, roughness: 0.28 });

    // Layer 0: Toasted heel bun
    const heel = new Mesh(new CylinderGeometry(0.92, 0.82, 0.26, 28), bunMat);
    burger.add(heel);

    // Layer 1: Seared patty
    const patty = new Mesh(new CylinderGeometry(0.98, 0.96, 0.28, 28), pattyMat);
    burger.add(patty);

    // Layer 2: Ruffled lettuce group
    const lettuceGroup = new Group();
    for (let i = 0; i < 7; i++) {
      const ang = (i / 7) * Math.PI * 2;
      const leaf = new Mesh(new CylinderGeometry(0.46, 0.44, 0.08, 14), lettuceMat);
      leaf.position.set(Math.cos(ang) * 0.54, 0, Math.sin(ang) * 0.54);
      leaf.rotation.z = Math.sin(ang) * 0.14;
      lettuceGroup.add(leaf);
    }
    burger.add(lettuceGroup);

    // Layer 3: Melted cheddar cheese square rotated 45 deg
    const cheese = new Mesh(new BoxGeometry(1.44, 0.07, 1.44), cheeseMat);
    cheese.rotation.y = Math.PI / 4;
    burger.add(cheese);

    // Layer 4: Juicy tomato slice
    const tomato = new Mesh(new CylinderGeometry(0.82, 0.82, 0.12, 24), tomatoMat);
    burger.add(tomato);

    // Layer 5: Domed sesame crown bun
    const crownGroup = new Group();
    const dome = new Mesh(
      new SphereGeometry(0.95, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.52),
      bunMat,
    );
    crownGroup.add(dome);
    for (let s = 0; s < 10; s++) {
      const phi = 0.22 + (s % 3) * 0.16;
      const theta = s * 2.39996;
      const seed = new Mesh(new SphereGeometry(0.052, 8, 8), seedMat);
      seed.scale.set(1, 0.5, 1.65);
      seed.position.set(
        Math.sin(phi) * Math.cos(theta) * 0.95,
        Math.cos(phi) * 0.95,
        Math.sin(phi) * Math.sin(theta) * 0.95,
      );
      seed.lookAt(0, 0, 0);
      crownGroup.add(seed);
    }
    burger.add(crownGroup);

    const layers = [
      { obj: heel, baseY: -0.62, spread: -0.34, spinFactor: -0.3 },
      { obj: patty, baseY: -0.34, spread: -0.16, spinFactor: 0.25 },
      { obj: lettuceGroup, baseY: -0.12, spread: 0.04, spinFactor: -0.45 },
      { obj: cheese, baseY: -0.02, spread: 0.18, spinFactor: 0.55 },
      { obj: tomato, baseY: 0.1, spread: 0.34, spinFactor: -0.35 },
      { obj: crownGroup, baseY: 0.18, spread: 0.56, spinFactor: 0.3 },
    ];

    // Subtle rising warm ember/steam motes
    const motes: Array<{ mesh: Mesh; phase: number; radius: number }> = [];
    const moteGeo = new SphereGeometry(0.045, 8, 8);
    for (let m = 0; m < 5; m++) {
      const mat = new MeshBasicMaterial({ color: 0xfde68a, transparent: true, opacity: 0.55 });
      const mesh = new Mesh(moteGeo, mat);
      scene.add(mesh);
      motes.push({ mesh, phase: m * 0.2, radius: 0.55 + (m % 3) * 0.2 });
    }

    const reduced = isReducedMotionPreferred();
    let isActive = true;
    let frameId = 0;
    let yaw = 0.4;
    let popVal = 0;
    let popVel = 0;
    const startTs = performance.now();

    const animate = (now: number) => {
      if (!isActive) return;
      frameId = requestAnimationFrame(animate);
      const elapsed = (now - startTs) / 1000;

      // Damped spring physics for ingredient pop / slam-together
      if (popImpulseRef.current > 0) {
        popVel += popImpulseRef.current * 0.22;
        popImpulseRef.current = 0;
      }
      const springForce = -popVal * 0.14;
      popVel = (popVel + springForce) * 0.82;
      popVal = Math.max(-0.08, popVal + (reduced ? 0 : popVel));

      if (!dragRef.current.active) {
        spinVelRef.current += (0.011 - spinVelRef.current) * 0.05;
        yaw += reduced ? 0 : spinVelRef.current;
      }

      burger.rotation.y = yaw;
      burger.rotation.x = 0.12 + Math.sin(elapsed * 1.6) * (reduced ? 0 : 0.04);
      burger.position.y = (reduced ? 0 : Math.sin(elapsed * 2.1) * 0.06) + 0.05;

      for (const layer of layers) {
        layer.obj.position.y = layer.baseY + layer.spread * popVal;
        if (layer.obj !== cheese) {
          layer.obj.rotation.y = layer.spinFactor * popVal;
        } else {
          layer.obj.rotation.y = Math.PI / 4 + layer.spinFactor * popVal;
        }
      }

      for (const m of motes) {
        if (reduced) {
          m.mesh.visible = false;
          continue;
        }
        const cycle = (elapsed * 0.45 + m.phase) % 1;
        const ang = elapsed * 0.9 + m.phase * Math.PI * 2;
        m.mesh.position.set(
          Math.cos(ang) * m.radius,
          -0.3 + cycle * 1.85,
          Math.sin(ang) * m.radius,
        );
        (m.mesh.material as MeshBasicMaterial).opacity = Math.sin(cycle * Math.PI) * 0.55;
      }

      renderer.render(scene, camera);
    };

    const stopActivity = observeCanvasActivity(
      host,
      (active) => {
        isActive = active;
        cancelAnimationFrame(frameId);
        if (active) frameId = requestAnimationFrame(animate);
      },
      { pauseWhenModalOpen: true },
    );

    return () => {
      stopActivity();
      cancelAnimationFrame(frameId);
      disposeObject3D(scene);
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [onWebglUnavailable]);

  return (
    <div
      ref={hostRef}
      data-testid="home-three-burger"
      role="button"
      tabIndex={0}
      aria-label="Animate 3D signature burger"
      style={{ width: 116, height: 114, cursor: 'grab', touchAction: 'none', userSelect: 'none' }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          popImpulseRef.current = 1.1;
          spinVelRef.current = 0.14;
        }
      }}
      onPointerDown={(e) => {
        dragRef.current = { active: true, startX: e.clientX, lastX: e.clientX, moved: 0 };
      }}
      onPointerMove={(e) => {
        if (!dragRef.current.active) return;
        const dx = e.clientX - dragRef.current.lastX;
        dragRef.current.lastX = e.clientX;
        dragRef.current.moved += Math.abs(dx);
        spinVelRef.current = dx * 0.018;
      }}
      onPointerUp={() => {
        if (dragRef.current.active && dragRef.current.moved < 6) {
          popImpulseRef.current = 1.15;
          spinVelRef.current = 0.12;
        }
        dragRef.current.active = false;
      }}
      onPointerCancel={() => {
        dragRef.current.active = false;
      }}
    />
  );
}
