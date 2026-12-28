import { useEffect, useRef } from 'react';
import {
  AmbientLight,
  BoxGeometry,
  CylinderGeometry,
  DirectionalLight,
  Group,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  Scene,
  SphereGeometry,
  WebGLRenderer,
} from 'three';
import { isReducedMotionPreferred, isWebglSupported, observeCanvasActivity } from '@/lib/three-lifecycle';
import { disposeObject3D } from '@/components/track/TrackThreeSceneHelpers';

type PlatterArchetype = 'deal' | 'pizza' | 'fries' | 'drink' | 'burger';

interface ItemThreePlatterStageProps {
  itemName: string;
  isDeal?: boolean;
  sizeLabel?: string;
  addOnsCount: number;
  onWebglUnavailable: () => void;
}

export function resolvePlatterArchetype(itemName: string, isDeal?: boolean): PlatterArchetype {
  const lower = itemName.toLowerCase();
  if (isDeal || /\b(deal|combo|family|platter|feast|box|bundle)\b/.test(lower)) return 'deal';
  if (/\b(pizza|crust|pepperoni|fajita|tikka\s*pie|margherita)\b/.test(lower)) return 'pizza';
  if (/\b(fries|nugget|wing|strip|loaded|wedge)\b/.test(lower)) return 'fries';
  if (/\b(cola|pepsi|sprite|drink|shake|mojito|juice|water|brownie|cake|sundae|dessert)\b/.test(lower)) {
    return 'drink';
  }
  return 'burger';
}

export function resolveSizeScale(sizeLabel?: string): number {
  if (!sizeLabel) return 1;
  const s = sizeLabel.toLowerCase();
  if (/\b(small|sm|kids|junior|single)\b/.test(s)) return 0.88;
  if (/\b(large|lg|xl|xxl|family|jumbo|double)\b/.test(s)) return 1.14;
  return 1;
}

function buildMiniBurger(): Group {
  const g = new Group();
  const bunMat = new MeshStandardMaterial({ color: 0xd97706, roughness: 0.42 });
  const pattyMat = new MeshStandardMaterial({ color: 0x451a03, roughness: 0.68 });
  const cheeseMat = new MeshStandardMaterial({ color: 0xfacc15, roughness: 0.25 });
  const lettuceMat = new MeshStandardMaterial({ color: 0x22c55e, roughness: 0.5 });

  const heel = new Mesh(new CylinderGeometry(0.68, 0.6, 0.2, 24), bunMat);
  heel.position.y = 0.1;
  g.add(heel);

  const patty = new Mesh(new CylinderGeometry(0.72, 0.72, 0.22, 24), pattyMat);
  patty.position.y = 0.3;
  g.add(patty);

  const lettuce = new Mesh(new CylinderGeometry(0.76, 0.74, 0.08, 18), lettuceMat);
  lettuce.position.y = 0.45;
  g.add(lettuce);

  const cheese = new Mesh(new BoxGeometry(1.06, 0.06, 1.06), cheeseMat);
  cheese.rotation.y = Math.PI / 4;
  cheese.position.y = 0.52;
  g.add(cheese);

  const crown = new Mesh(
    new SphereGeometry(0.7, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.52),
    bunMat,
  );
  crown.position.y = 0.54;
  g.add(crown);
  return g;
}

function buildFriesCarton(): Group {
  const g = new Group();
  const carton = new Mesh(
    new BoxGeometry(0.64, 0.72, 0.42),
    new MeshStandardMaterial({ color: 0xdc2626, roughness: 0.35 }),
  );
  carton.position.y = 0.36;
  g.add(carton);

  const fryMat = new MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.38 });
  for (let i = 0; i < 9; i++) {
    const fry = new Mesh(new BoxGeometry(0.09, 0.56, 0.09), fryMat);
    fry.position.set(-0.2 + (i % 5) * 0.1, 0.74 + (i % 2) * 0.08, -0.08 + Math.floor(i / 5) * 0.14);
    fry.rotation.z = (i - 4) * 0.06;
    g.add(fry);
  }
  return g;
}

function buildDrinkCup(): Group {
  const g = new Group();
  const cup = new Mesh(
    new CylinderGeometry(0.42, 0.32, 0.96, 22),
    new MeshStandardMaterial({ color: 0xea580c, roughness: 0.28 }),
  );
  cup.position.y = 0.48;
  g.add(cup);

  const lid = new Mesh(
    new CylinderGeometry(0.45, 0.44, 0.09, 22),
    new MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 }),
  );
  lid.position.y = 0.98;
  g.add(lid);

  const straw = new Mesh(
    new CylinderGeometry(0.035, 0.035, 0.52, 10),
    new MeshStandardMaterial({ color: 0xfef08a, roughness: 0.3 }),
  );
  straw.position.set(0.08, 1.2, 0);
  straw.rotation.z = -0.22;
  g.add(straw);
  return g;
}

function buildPizzaPie(): Group {
  const g = new Group();
  const crust = new Mesh(
    new CylinderGeometry(1.18, 1.14, 0.14, 32),
    new MeshStandardMaterial({ color: 0xd97706, roughness: 0.5 }),
  );
  crust.position.y = 0.07;
  g.add(crust);

  const cheese = new Mesh(
    new CylinderGeometry(1.04, 1.04, 0.06, 32),
    new MeshStandardMaterial({ color: 0xfde047, roughness: 0.32 }),
  );
  cheese.position.y = 0.15;
  g.add(cheese);

  const pepMat = new MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.4 });
  const herbMat = new MeshStandardMaterial({ color: 0x16a34a, roughness: 0.45 });
  for (let i = 0; i < 7; i++) {
    const ang = (i / 7) * Math.PI * 2;
    const r = i === 0 ? 0 : 0.6;
    const pep = new Mesh(new CylinderGeometry(0.16, 0.16, 0.04, 16), pepMat);
    pep.position.set(Math.cos(ang) * r, 0.19, Math.sin(ang) * r);
    g.add(pep);
    if (i > 0 && i % 2 === 0) {
      const herb = new Mesh(new BoxGeometry(0.12, 0.04, 0.08), herbMat);
      herb.position.set(Math.cos(ang + 0.45) * 0.42, 0.19, Math.sin(ang + 0.45) * 0.42);
      g.add(herb);
    }
  }
  return g;
}

export function ItemThreePlatterStage({
  itemName,
  isDeal,
  sizeLabel,
  addOnsCount,
  onWebglUnavailable,
}: ItemThreePlatterStageProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const targetScaleRef = useRef(resolveSizeScale(sizeLabel));
  const addOnsRef = useRef(addOnsCount);
  const addOnBounceRef = useRef(0);
  const dragRef = useRef({ active: false, lastX: 0, spinVel: 0.009 });

  useEffect(() => {
    targetScaleRef.current = resolveSizeScale(sizeLabel);
  }, [sizeLabel]);

  useEffect(() => {
    addOnsRef.current = addOnsCount;
    addOnBounceRef.current = 1;
  }, [addOnsCount]);

  const archetype = resolvePlatterArchetype(itemName, isDeal);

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

    const width = Math.max(260, host.clientWidth || 340);
    const height = Math.max(150, host.clientHeight || 168);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.setClearColor(0x000000, 0);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    host.appendChild(renderer.domElement);

    const scene = new Scene();
    const camera = new PerspectiveCamera(34, width / height, 0.4, 30);
    camera.position.set(0, 2.35, 4.9);
    camera.lookAt(0, 0.35, 0);

    scene.add(new AmbientLight(0xfff7ed, 1.15));
    const keyLight = new DirectionalLight(0xffffff, 1.35);
    keyLight.position.set(4, 7, 5);
    scene.add(keyLight);
    const rim = new DirectionalLight(0xf97316, 0.65);
    rim.position.set(-4, 3, -3);
    scene.add(rim);

    const platter = new Group();
    scene.add(platter);

    // Warm dark-slate serving board + subtle rim
    const board = new Mesh(
      new CylinderGeometry(1.68, 1.6, 0.12, 36),
      new MeshStandardMaterial({ color: 0x292524, roughness: 0.48 }),
    );
    board.position.y = -0.06;
    platter.add(board);

    const mainFood = new Group();
    if (archetype === 'deal') {
      const b = buildMiniBurger();
      b.position.set(-0.48, 0, 0.22);
      const f = buildFriesCarton();
      f.position.set(0.62, 0, 0.25);
      const d = buildDrinkCup();
      d.position.set(0.18, 0, -0.56);
      mainFood.add(b, f, d);
    } else if (archetype === 'pizza') {
      mainFood.add(buildPizzaPie());
    } else if (archetype === 'fries') {
      const f = buildFriesCarton();
      f.scale.setScalar(1.22);
      mainFood.add(f);
    } else if (archetype === 'drink') {
      const d = buildDrinkCup();
      d.scale.setScalar(1.18);
      mainFood.add(d);
    } else {
      const b = buildMiniBurger();
      b.scale.setScalar(1.24);
      mainFood.add(b);
    }
    platter.add(mainFood);

    // Dynamic 3D Add-on extras toggled live by customer selections
    const extraCheese = new Mesh(
      new BoxGeometry(1.08, 0.06, 1.08),
      new MeshStandardMaterial({ color: 0xf97316, roughness: 0.28 }),
    );
    extraCheese.position.set(0, 0.88, 0);
    platter.add(extraCheese);

    const sauceCup = new Group();
    const cupMesh = new Mesh(
      new CylinderGeometry(0.24, 0.19, 0.18, 18),
      new MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 }),
    );
    cupMesh.position.y = 0.09;
    const dip = new Mesh(
      new CylinderGeometry(0.21, 0.21, 0.04, 18),
      new MeshStandardMaterial({ color: 0xea580c, roughness: 0.22 }),
    );
    dip.position.y = 0.18;
    sauceCup.add(cupMesh, dip);
    sauceCup.position.set(1.12, 0, 0.56);
    platter.add(sauceCup);

    const sideBonus = new Mesh(
      new SphereGeometry(0.2, 14, 14),
      new MeshStandardMaterial({ color: 0xd97706, roughness: 0.45 }),
    );
    sideBonus.scale.set(1.2, 0.75, 0.95);
    sideBonus.position.set(-1.1, 0.15, 0.52);
    platter.add(sideBonus);

    const reduced = isReducedMotionPreferred();
    let curScale = targetScaleRef.current;
    let yaw = 0.35;
    let isActive = true;
    let frameId = 0;

    const animate = () => {
      if (!isActive) return;
      frameId = requestAnimationFrame(animate);

      curScale += (targetScaleRef.current - curScale) * (reduced ? 1 : 0.14);
      mainFood.scale.setScalar(curScale);

      addOnBounceRef.current = Math.max(0, addOnBounceRef.current - (reduced ? 1 : 0.06));
      const dropOffset = addOnBounceRef.current * 0.45;
      const count = addOnsRef.current;

      extraCheese.visible = count >= 1;
      extraCheese.position.y = 0.84 + dropOffset;
      sauceCup.visible = count >= 2;
      sauceCup.position.y = dropOffset * 0.7;
      sideBonus.visible = count >= 3;
      sideBonus.position.y = 0.15 + dropOffset * 0.8;

      if (!dragRef.current.active) {
        dragRef.current.spinVel += (0.008 - dragRef.current.spinVel) * 0.05;
        yaw += reduced ? 0 : dragRef.current.spinVel;
      }
      platter.rotation.y = yaw;
      renderer.render(scene, camera);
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
      resizeObserver?.disconnect();
      disposeObject3D(scene);
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [archetype, onWebglUnavailable]);

  return (
    <div
      ref={hostRef}
      data-testid="item-three-platter"
      style={{ position: 'relative', zIndex: 1, width: '100%', height: '100%', cursor: 'grab', touchAction: 'none', userSelect: 'none' }}
      onPointerDown={(e) => {
        dragRef.current.active = true;
        dragRef.current.lastX = e.clientX;
      }}
      onPointerMove={(e) => {
        if (!dragRef.current.active) return;
        const dx = e.clientX - dragRef.current.lastX;
        dragRef.current.lastX = e.clientX;
        dragRef.current.spinVel = dx * 0.015;
      }}
      onPointerUp={() => {
        dragRef.current.active = false;
      }}
      onPointerCancel={() => {
        dragRef.current.active = false;
      }}
    />
  );
}
