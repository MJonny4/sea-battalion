import { useEffect, useRef, useState, type RefObject } from "react";
import * as THREE from "three";
import { MAP_1_1, SEA, destination, type Point } from "@seebataillon/shared";
import { ModelRegistry } from "./assets/modelLoader";
import type { GameRoom } from "./App";

const MIN_ZOOM = 1.0;
const MAX_ZOOM = 3.2;
const ZOOM_STEP = 0.4;
const WAKE_POOL_SIZE = 160;
const WAKE_LIFETIME = 1.4;

interface ShipView {
  root: THREE.Group;
  hull: THREE.Group;
  ownRing: THREE.Mesh | null;
  label: THREE.Sprite;
  labelTexture: THREE.CanvasTexture;
  labelMaterial: THREE.SpriteMaterial;
  modelMaterials: THREE.Material[];
  usingGlb: boolean;
  own: boolean;
  phase: number;
  yaw: number;
  wakeTimer: number;
}

interface WakePuff {
  active: boolean;
  x: number;
  z: number;
  age: number;
}

function createWaterTextures(): {
  colorMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 256;

  const colorCanvas = document.createElement("canvas");
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cctx = colorCanvas.getContext("2d")!;
  cctx.fillStyle = "#164852";
  cctx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y++) {
    const ny = (y / size) * Math.PI * 2;
    for (let x = 0; x < size; x += 2) {
      const nx = (x / size) * Math.PI * 2;
      const swell =
        Math.sin(ny * 2 + Math.sin(nx) * 0.8) * 0.4 +
        Math.cos(nx * 2 + Math.sin(ny * 2) * 0.6) * 0.25 +
        Math.sin(ny * 3 - Math.cos(nx * 2) * 0.5) * 0.2 +
        Math.cos(nx * 4 + ny * 3) * 0.15;
      const r = Math.round(18 + swell * 6);
      const g = Math.round(68 + swell * 11);
      const b = Math.round(80 + swell * 13);
      cctx.fillStyle = `rgb(${r},${g},${b})`;
      cctx.fillRect(x, y, 2, 1);
    }
  }

  cctx.strokeStyle = "rgba(182, 224, 226, 0.12)";
  cctx.lineWidth = 1.4;
  for (let i = 0; i < 16; i++) {
    const cx = (i * 59) % size;
    const cy = (i * 97) % size;
    const w = 16 + (i % 4) * 8;
    for (const ox of [-size, 0, size]) {
      cctx.beginPath();
      cctx.moveTo(cx + ox, cy);
      cctx.quadraticCurveTo(cx + ox + w * 0.5, cy - 3, cx + ox + w, cy);
      cctx.stroke();
    }
  }

  const colorMap = new THREE.CanvasTexture(colorCanvas);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.wrapS = THREE.RepeatWrapping;
  colorMap.wrapT = THREE.RepeatWrapping;
  colorMap.repeat.set(6, 4);

  const bumpCanvas = document.createElement("canvas");
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext("2d")!;
  const img = bctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    const ny = (y / size) * Math.PI * 2;
    for (let x = 0; x < size; x++) {
      const nx = (x / size) * Math.PI * 2;
      const h =
        Math.sin(nx * 3 + ny * 2) * 0.4 +
        Math.cos(nx * 2 - ny * 4) * 0.35 +
        Math.sin(nx * 5 + ny * 3) * 0.25;
      const v = Math.max(0, Math.min(255, Math.round(128 + h * 90)));
      const idx = (y * size + x) * 4;
      img.data[idx] = v;
      img.data[idx + 1] = v;
      img.data[idx + 2] = v;
      img.data[idx + 3] = 255;
    }
  }
  bctx.putImageData(img, 0, 0);

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(6, 4);

  return { colorMap, bumpMap };
}

function createLabelTexture(
  text: string,
  style: "own" | "other" | "harbor",
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d")!;
  const font = style === "harbor" ? "700 22px Cinzel, Georgia, serif" : "600 22px 'Public Sans', sans-serif";
  ctx.font = font;
  const padX = 16;
  const textWidth = Math.ceil(ctx.measureText(text).width);
  canvas.width = Math.max(96, textWidth + padX * 2);
  canvas.height = 40;

  ctx.fillStyle =
    style === "own"
      ? "rgba(64, 48, 36, 0.90)"
      : style === "harbor"
        ? "rgba(38, 31, 22, 0.88)"
        : "rgba(18, 49, 55, 0.84)";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = style === "own" || style === "harbor" ? "#d8b46f" : "#8eb5b0";
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, canvas.width - 2, canvas.height - 2);

  ctx.font = font;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = style === "own" || style === "harbor" ? "#f7de9e" : "#eef5f2";
  ctx.fillText(text, canvas.width / 2, canvas.height / 2 + 1);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function shortestAngleDiff(from: number, to: number): number {
  let diff = (to - from) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

function clampZoom(value: number): number {
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.round(value * 100) / 100));
}

export function SeaChart({
  room,
  onMove,
}: {
  room: RefObject<GameRoom | null>;
  onMove: (point: Point) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const lastKey = useRef(0);
  const targetZoomRef = useRef(MIN_ZOOM);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [zoomLabel, setZoomLabel] = useState("1.0×");

  function setZoom(next: number) {
    const clamped = clampZoom(next);
    targetZoomRef.current = clamped;
    setZoomLabel(`${clamped.toFixed(1)}×`);
  }

  useEffect(() => {
    const target = host.current;
    if (!target) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: "high-performance",
      });
    } catch {
      setFailed(true);
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x0d2b32);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.setAttribute("aria-hidden", "true");
    target.append(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0d2b32);

    const centerX = SEA.width / 2;
    const centerZ = SEA.height / 2;
    const camHeight = 850;
    const camOffsetZ = 650;
    const camera = new THREE.OrthographicCamera(-800, 800, 500, -500, 1, 4000);
    let focusX = centerX;
    let focusZ = centerZ;
    let baseHalfW = 800;
    let baseHalfH = 500;
    camera.position.set(focusX, camHeight, focusZ + camOffsetZ);
    camera.lookAt(focusX, 0, focusZ);

    // Balanced daylight for 3D hulls, cream sails, and Port Alder stone/terracotta
    const hemiLight = new THREE.HemisphereLight(0xd9eff6, 0x164149, 1.35);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xfff1d2, 1.55);
    sunLight.position.set(centerX + 560, 1300, centerZ + 440);
    sunLight.target.position.set(centerX, 0, centerZ);
    scene.add(sunLight, sunLight.target);

    const sharedGeometries: THREE.BufferGeometry[] = [];
    const sharedMaterials: THREE.Material[] = [];
    const sharedTextures: THREE.Texture[] = [];

    // Outer abyss plane underneath the playable sea table
    const abyssGeo = new THREE.PlaneGeometry(SEA.width * 2.6, SEA.height * 2.6);
    abyssGeo.rotateX(-Math.PI / 2);
    const abyssMat = new THREE.MeshBasicMaterial({ color: 0x0b252b });
    const abyss = new THREE.Mesh(abyssGeo, abyssMat);
    abyss.position.set(centerX, -2, centerZ);
    scene.add(abyss);
    sharedGeometries.push(abyssGeo);
    sharedMaterials.push(abyssMat);

    // Playable 2D ocean plane (y = 0)
    const { colorMap, bumpMap } = createWaterTextures();
    sharedTextures.push(colorMap, bumpMap);

    const oceanGeo = new THREE.PlaneGeometry(SEA.width, SEA.height);
    oceanGeo.rotateX(-Math.PI / 2);
    const oceanMat = new THREE.MeshStandardMaterial({
      map: colorMap,
      bumpMap,
      bumpScale: 1.8,
      roughness: 0.48,
      metalness: 0.06,
    });
    const ocean = new THREE.Mesh(oceanGeo, oceanMat);
    ocean.position.set(centerX, 0, centerZ);
    scene.add(ocean);
    sharedGeometries.push(oceanGeo);
    sharedMaterials.push(oceanMat);

    // Coordinate sector grid (every 200 units)
    const gridPoints: number[] = [];
    for (let x = 200; x < SEA.width; x += 200) {
      gridPoints.push(x, 0.25, 0, x, 0.25, SEA.height);
    }
    for (let z = 200; z < SEA.height; z += 200) {
      gridPoints.push(0, 0.25, z, SEA.width, 0.25, z);
    }
    const gridGeo = new THREE.BufferGeometry();
    gridGeo.setAttribute("position", new THREE.Float32BufferAttribute(gridPoints, 3));
    const gridMat = new THREE.LineBasicMaterial({
      color: 0x99c6c1,
      transparent: true,
      opacity: 0.26,
    });
    scene.add(new THREE.LineSegments(gridGeo, gridMat));
    sharedGeometries.push(gridGeo);
    sharedMaterials.push(gridMat);

    // Brass outer boundary matching SEA.width × SEA.height
    const borderPoints = [
      new THREE.Vector3(0, 0.4, 0),
      new THREE.Vector3(SEA.width, 0.4, 0),
      new THREE.Vector3(SEA.width, 0.4, SEA.height),
      new THREE.Vector3(0, 0.4, SEA.height),
    ];
    const borderGeo = new THREE.BufferGeometry().setFromPoints(borderPoints);
    const borderMat = new THREE.LineBasicMaterial({ color: 0xd8b46f });
    scene.add(new THREE.LineLoop(borderGeo, borderMat));
    sharedGeometries.push(borderGeo);
    sharedMaterials.push(borderMat);

    // Destination marker ring
    const markerGeo = new THREE.RingGeometry(12, 18, 28);
    markerGeo.rotateX(-Math.PI / 2);
    const markerMat = new THREE.MeshBasicMaterial({
      color: 0xf1d082,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
    });
    const destMarker = new THREE.Mesh(markerGeo, markerMat);
    destMarker.position.set(centerX, 0.55, centerZ);
    destMarker.visible = false;
    scene.add(destMarker);
    sharedGeometries.push(markerGeo);
    sharedMaterials.push(markerMat);

    // Own-ship selection halo ring
    const ownRingGeo = new THREE.RingGeometry(23, 27, 32);
    ownRingGeo.rotateX(-Math.PI / 2);
    const ownRingMat = new THREE.MeshBasicMaterial({
      color: 0xf1d082,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
    });
    sharedGeometries.push(ownRingGeo);
    sharedMaterials.push(ownRingMat);

    // Wake trail InstancedMesh pool
    const wakeGeo = new THREE.CircleGeometry(7, 12);
    wakeGeo.rotateX(-Math.PI / 2);
    const wakeMat = new THREE.MeshBasicMaterial({
      color: 0xcbe8e6,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    });
    const wakeMesh = new THREE.InstancedMesh(wakeGeo, wakeMat, WAKE_POOL_SIZE);
    wakeMesh.frustumCulled = false;
    const hiddenMatrix = new THREE.Matrix4().makeScale(0, 0, 0);
    const wakePool: WakePuff[] = [];
    for (let i = 0; i < WAKE_POOL_SIZE; i++) {
      wakePool.push({ active: false, x: 0, z: 0, age: 0 });
      wakeMesh.setMatrixAt(i, hiddenMatrix);
    }
    wakeMesh.instanceMatrix.needsUpdate = true;
    scene.add(wakeMesh);
    sharedGeometries.push(wakeGeo);
    sharedMaterials.push(wakeMat);

    let wakeCursor = 0;
    const tempMatrix = new THREE.Matrix4();
    const tempPos = new THREE.Vector3();
    const tempQuat = new THREE.Quaternion();
    const tempScale = new THREE.Vector3();

    function spawnWake(x: number, z: number) {
      const puff = wakePool[wakeCursor];
      wakeCursor = (wakeCursor + 1) % WAKE_POOL_SIZE;
      puff.active = true;
      puff.x = x;
      puff.z = z;
      puff.age = 0;
    }

    // Islands / Harbor Towns (Port Alder on Map 1/1)
    const fallbackIslandGeo = new THREE.ConeGeometry(80, 26, 16);
    const fallbackIslandMat = new THREE.MeshStandardMaterial({ color: 0x566b46, roughness: 0.9 });
    sharedGeometries.push(fallbackIslandGeo);
    sharedMaterials.push(fallbackIslandMat);

    const islandGroups = new Map<string, { root: THREE.Group; fallback: THREE.Mesh }>();
    for (const island of MAP_1_1.islands) {
      const root = new THREE.Group();
      root.position.set(island.x, 0, island.y);

      // Safe-harbor ring
      const safeGeo = new THREE.RingGeometry(
        island.safeZoneRadius - 4,
        island.safeZoneRadius,
        64,
      );
      safeGeo.rotateX(-Math.PI / 2);
      const safeMat = new THREE.MeshBasicMaterial({
        color: 0xd8b46f,
        transparent: true,
        opacity: 0.45,
        side: THREE.DoubleSide,
      });
      const safeRing = new THREE.Mesh(safeGeo, safeMat);
      safeRing.position.y = 0.35;
      root.add(safeRing);
      sharedGeometries.push(safeGeo);
      sharedMaterials.push(safeMat);

      // Shore collision outline subtly framing the pier/island boundary
      const shoreGeo = new THREE.RingGeometry(island.collisionRadius - 2, island.collisionRadius + 1, 48);
      shoreGeo.rotateX(-Math.PI / 2);
      const shoreMat = new THREE.MeshBasicMaterial({
        color: 0xcfe8e4,
        transparent: true,
        opacity: 0.3,
        side: THREE.DoubleSide,
      });
      const shoreRing = new THREE.Mesh(shoreGeo, shoreMat);
      shoreRing.position.y = 0.38;
      root.add(shoreRing);
      sharedGeometries.push(shoreGeo);
      sharedMaterials.push(shoreMat);

      const fallback = new THREE.Mesh(fallbackIslandGeo, fallbackIslandMat);
      fallback.position.y = 10;
      root.add(fallback);

      const labelTex = createLabelTexture(`${island.name} · Safe Harbor`, "harbor");
      const labelMat = new THREE.SpriteMaterial({ map: labelTex, depthTest: false });
      const label = new THREE.Sprite(labelMat);
      const img = labelTex.image as HTMLCanvasElement;
      const lh = 26;
      label.scale.set((img.width / img.height) * lh, lh, 1);
      label.position.set(0, 74, 0);
      label.renderOrder = 9;
      root.add(label);
      sharedTextures.push(labelTex);
      sharedMaterials.push(labelMat);

      scene.add(root);
      islandGroups.set(island.id, { root, fallback });
    }

    // Fallback blockout ship geometries (used briefly while ship_cutter.glb loads)
    const hullShape = new THREE.Shape();
    hullShape.moveTo(0, 20);
    hullShape.quadraticCurveTo(9, 8, 8.5, -14);
    hullShape.lineTo(5, -19);
    hullShape.lineTo(-5, -19);
    hullShape.lineTo(-8.5, -14);
    hullShape.quadraticCurveTo(-9, 8, 0, 20);
    const hullGeo = new THREE.ExtrudeGeometry(hullShape, {
      depth: 7,
      bevelEnabled: true,
      bevelThickness: 0.8,
      bevelSize: 0.6,
      bevelSegments: 1,
    });
    hullGeo.rotateX(Math.PI / 2);
    hullGeo.translate(0, 4.5, 0);
    const deckGeo = new THREE.BoxGeometry(10, 1.4, 24);
    deckGeo.translate(0, 5.2, -2);
    const mastGeo = new THREE.CylinderGeometry(0.65, 1.0, 29, 8);
    mastGeo.translate(0, 19.5, 0);
    const sailGeo = new THREE.BoxGeometry(19, 15, 1.2);
    sailGeo.translate(0, 20.5, 2.2);
    const shadowGeo = new THREE.CircleGeometry(21, 18);
    shadowGeo.rotateX(-Math.PI / 2);
    shadowGeo.scale(0.85, 1, 1.25);

    const ownHullMat = new THREE.MeshStandardMaterial({ color: 0x8f6232, roughness: 0.72 });
    const otherHullMat = new THREE.MeshStandardMaterial({ color: 0x5c3e26, roughness: 0.78 });
    const deckMat = new THREE.MeshStandardMaterial({ color: 0xb99260, roughness: 0.85 });
    const ownSailMat = new THREE.MeshStandardMaterial({ color: 0xf7e6be, roughness: 0.68 });
    const otherSailMat = new THREE.MeshStandardMaterial({ color: 0xd6e6e1, roughness: 0.74 });
    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0x071a20,
      transparent: true,
      opacity: 0.34,
    });

    sharedGeometries.push(hullGeo, deckGeo, mastGeo, sailGeo, shadowGeo);
    sharedMaterials.push(ownHullMat, otherHullMat, deckMat, ownSailMat, otherSailMat, shadowMat);

    function createBlockoutHull(own: boolean): THREE.Group {
      const hull = new THREE.Group();
      hull.scale.setScalar(1.25);
      hull.add(
        new THREE.Mesh(hullGeo, own ? ownHullMat : otherHullMat),
        new THREE.Mesh(deckGeo, deckMat),
        new THREE.Mesh(mastGeo, deckMat),
        new THREE.Mesh(sailGeo, own ? ownSailMat : otherSailMat),
      );
      return hull;
    }

    const registry = new ModelRegistry();
    const views = new Map<string, ShipView>();
    let shipCounter = 0;
    let active = true;

    function attachShipModel(view: ShipView, prototype: THREE.Group) {
      const { group, ownedMaterials } = registry.cloneShipAsset(prototype, view.own);
      view.root.remove(view.hull);
      for (const mat of view.modelMaterials) mat.dispose();
      view.hull = group;
      view.hull.rotation.y = view.yaw;
      view.modelMaterials = ownedMaterials;
      view.usingGlb = true;
      view.root.add(view.hull);
    }

    function createShipView(name: string, own: boolean, x: number, z: number): ShipView {
      const root = new THREE.Group();
      root.position.set(x, 0, z);

      const shadow = new THREE.Mesh(shadowGeo, shadowMat);
      shadow.position.y = 0.2;
      root.add(shadow);

      let ownRing: THREE.Mesh | null = null;
      if (own) {
        ownRing = new THREE.Mesh(ownRingGeo, ownRingMat);
        ownRing.position.y = 0.42;
        root.add(ownRing);
      }

      const hull = createBlockoutHull(own);
      root.add(hull);

      const displayText = `${name}${own ? " · You" : ""}`;
      const labelTexture = createLabelTexture(displayText, own ? "own" : "other");
      const labelMaterial = new THREE.SpriteMaterial({
        map: labelTexture,
        depthTest: false,
      });
      const label = new THREE.Sprite(labelMaterial);
      const img = labelTexture.image as HTMLCanvasElement;
      const labelHeight = 28;
      label.scale.set((img.width / img.height) * labelHeight, labelHeight, 1);
      label.position.set(0, 62, 0);
      label.renderOrder = 10;
      root.add(label);

      scene.add(root);

      const view: ShipView = {
        root,
        hull,
        ownRing,
        label,
        labelTexture,
        labelMaterial,
        modelMaterials: [],
        usingGlb: false,
        own,
        phase: shipCounter++ * 1.7,
        yaw: Math.PI / 2,
        wakeTimer: 0,
      };

      const cachedShip = registry.getCached("ship_cutter");
      if (cachedShip) attachShipModel(view, cachedShip);
      return view;
    }

    function disposeShipView(view: ShipView) {
      scene.remove(view.root);
      for (const mat of view.modelMaterials) mat.dispose();
      view.labelTexture.dispose();
      view.labelMaterial.dispose();
    }

    // Load Blender-authored .glb models asynchronously and swap in cleanly
    void registry.load("town_haven").then(proto => {
      if (!active || !proto) return;
      for (const { root, fallback } of islandGroups.values()) {
        root.remove(fallback);
        root.add(proto.clone(true));
      }
    });

    void registry.load("ship_cutter").then(proto => {
      if (!active || !proto) return;
      for (const view of views.values()) {
        if (!view.usingGlb) attachShipModel(view, proto);
      }
    });

    const sinTheta = camHeight / Math.hypot(camHeight, camOffsetZ);
    function layout() {
      const width = Math.max(1, target!.clientWidth);
      const height = Math.max(1, target!.clientHeight);
      const aspect = width / height;
      const neededW = SEA.width * 1.06;
      const neededH = SEA.height * sinTheta * 1.12;
      baseHalfH = Math.max(neededH / 2, neededW / 2 / aspect);
      baseHalfW = baseHalfH * aspect;

      camera.left = -baseHalfW;
      camera.right = baseHalfW;
      camera.top = baseHalfH;
      camera.bottom = -baseHalfH;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
    }

    const observer = new ResizeObserver(layout);
    observer.observe(target);
    layout();

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const seaPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const hitPoint = new THREE.Vector3();

    function handlePointerDown(event: PointerEvent) {
      if (event.button !== 0) return;
      target!.focus();
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      if (!raycaster.ray.intersectPlane(seaPlane, hitPoint)) return;
      const parsed = destination({ x: Math.round(hitPoint.x), y: Math.round(hitPoint.z) });
      if (parsed) onMove(parsed);
    }

    function handleWheel(event: WheelEvent) {
      event.preventDefault();
      const deltaZoom = event.deltaY < 0 ? 0.25 : -0.25;
      setZoom(targetZoomRef.current + deltaZoom);
    }

    renderer.domElement.addEventListener("pointerdown", handlePointerDown);
    renderer.domElement.addEventListener("wheel", handleWheel, { passive: false });

    let lastTime = performance.now();
    let elapsed = 0;

    renderer.setAnimationLoop(now => {
      const delta = Math.min(Math.max((now - lastTime) / 1000, 0), 0.1);
      lastTime = now;
      elapsed += delta;

      // Scroll water texture gently
      colorMap.offset.x = (colorMap.offset.x + delta * 0.014) % 1;
      colorMap.offset.y = (colorMap.offset.y + delta * 0.008) % 1;
      bumpMap.offset.x = (bumpMap.offset.x - delta * 0.012) % 1;
      bumpMap.offset.y = (bumpMap.offset.y + delta * 0.011) % 1;

      const gameRoom = room.current;
      const ships = gameRoom?.state?.ships;

      for (const [id, view] of views) {
        if (!ships?.has(id)) {
          disposeShipView(view);
          views.delete(id);
        }
      }

      let ownShipVisible = false;
      let ownX = centerX;
      let ownZ = centerZ;
      let hasOwn = false;

      if (ships && gameRoom) {
        const blend = Math.min(1, delta / 0.07);
        for (const [id, ship] of ships) {
          const own = id === gameRoom.sessionId;
          let view = views.get(id);
          if (!view) {
            view = createShipView(ship.name, own, ship.x, ship.y);
            views.set(id, view);
          }

          const moveDx = ship.destinationX - view.root.position.x;
          const moveDz = ship.destinationY - view.root.position.z;
          const dist = Math.hypot(moveDx, moveDz);

          view.root.position.x += (ship.x - view.root.position.x) * blend;
          view.root.position.z += (ship.y - view.root.position.z) * blend;

          if (dist > 2) {
            const targetYaw = Math.atan2(moveDx, moveDz);
            view.yaw += shortestAngleDiff(view.yaw, targetYaw) * Math.min(1, delta * 8);
            view.wakeTimer += delta;
            if (view.wakeTimer >= 0.13) {
              view.wakeTimer = 0;
              spawnWake(
                view.root.position.x - Math.sin(view.yaw) * 20,
                view.root.position.z - Math.cos(view.yaw) * 20,
              );
            }
          } else {
            view.wakeTimer = 0;
          }

          view.hull.rotation.y = view.yaw;
          view.hull.position.y = Math.sin(elapsed * 2.2 + view.phase) * 0.65;
          view.hull.rotation.z = Math.sin(elapsed * 1.8 + view.phase) * 0.04;

          if (own) {
            hasOwn = true;
            ownX = view.root.position.x;
            ownZ = view.root.position.z;
            const remaining = Math.hypot(ship.destinationX - ship.x, ship.destinationY - ship.y);
            if (remaining > 4) {
              ownShipVisible = true;
              destMarker.position.set(ship.destinationX, 0.55, ship.destinationY);
              const pulse = 1 + Math.sin(elapsed * 4) * 0.12;
              destMarker.scale.set(pulse, pulse, 1);
            }
          }
        }
      }
      destMarker.visible = ownShipVisible;

      // Update instanced wake foam trail
      let wakesDirty = false;
      for (let i = 0; i < WAKE_POOL_SIZE; i++) {
        const puff = wakePool[i];
        if (!puff.active) continue;
        puff.age += delta;
        wakesDirty = true;
        if (puff.age >= WAKE_LIFETIME) {
          puff.active = false;
          wakeMesh.setMatrixAt(i, hiddenMatrix);
          continue;
        }
        const t = puff.age / WAKE_LIFETIME;
        const scale = 0.65 + t * 1.6;
        const fade = Math.max(0.01, (1 - t) * scale);
        tempPos.set(puff.x, 0.3, puff.z);
        tempScale.set(fade, 1, fade);
        tempMatrix.compose(tempPos, tempQuat, tempScale);
        wakeMesh.setMatrixAt(i, tempMatrix);
      }
      if (wakesDirty) wakeMesh.instanceMatrix.needsUpdate = true;

      // Smooth zoom + camera follow
      const targetZoom = targetZoomRef.current;
      const zoomBlend = Math.min(1, delta * 9);
      let projectionChanged = false;
      if (Math.abs(camera.zoom - targetZoom) > 0.002) {
        camera.zoom += (targetZoom - camera.zoom) * zoomBlend;
        if (Math.abs(camera.zoom - targetZoom) <= 0.002) camera.zoom = targetZoom;
        projectionChanged = true;
      }

      let desiredX = centerX;
      let desiredZ = centerZ;
      if (targetZoom > 1.02 && hasOwn) {
        const visibleHalfW = baseHalfW / camera.zoom;
        const visibleHalfZ = baseHalfH / camera.zoom / sinTheta;
        const maxOffsetX = Math.max(0, SEA.width / 2 - visibleHalfW * 0.72);
        const maxOffsetZ = Math.max(0, SEA.height / 2 - visibleHalfZ * 0.72);
        desiredX = Math.max(centerX - maxOffsetX, Math.min(centerX + maxOffsetX, ownX));
        desiredZ = Math.max(centerZ - maxOffsetZ, Math.min(centerZ + maxOffsetZ, ownZ));
      }

      const camBlend = Math.min(1, delta * 6);
      focusX += (desiredX - focusX) * camBlend;
      focusZ += (desiredZ - focusZ) * camBlend;
      camera.position.set(focusX, camHeight, focusZ + camOffsetZ);
      camera.lookAt(focusX, 0, focusZ);
      if (projectionChanged) camera.updateProjectionMatrix();

      renderer.render(scene, camera);
    });

    setReady(true);

    return () => {
      active = false;
      renderer.setAnimationLoop(null);
      observer.disconnect();
      renderer.domElement.removeEventListener("pointerdown", handlePointerDown);
      renderer.domElement.removeEventListener("wheel", handleWheel);
      for (const view of views.values()) disposeShipView(view);
      views.clear();
      registry.dispose();
      for (const geo of sharedGeometries) geo.dispose();
      for (const mat of sharedMaterials) mat.dispose();
      for (const tex of sharedTextures) tex.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [room, onMove]);

  return (
    <div
      id="ocean-chart"
      ref={host}
      tabIndex={0}
      role="application"
      aria-label="Sea chart. Click or tap to sail. Arrow keys steer your ship. Scroll or use zoom buttons to inspect."
      aria-describedby="chart-help"
      onKeyDown={event => {
        const gameRoom = room.current;
        const ship = gameRoom?.state?.ships?.get(gameRoom.sessionId);
        if (!ship || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) {
          return;
        }
        event.preventDefault();
        if (performance.now() - lastKey.current < 100) return;
        lastKey.current = performance.now();
        onMove({
          x: Math.max(
            SEA.radius,
            Math.min(
              SEA.width - SEA.radius,
              ship.x + (event.key === "ArrowLeft" ? -100 : event.key === "ArrowRight" ? 100 : 0),
            ),
          ),
          y: Math.max(
            SEA.radius,
            Math.min(
              SEA.height - SEA.radius,
              ship.y + (event.key === "ArrowUp" ? -100 : event.key === "ArrowDown" ? 100 : 0),
            ),
          ),
        });
      }}
    >
      <div
        className="zoom-controls"
        role="group"
        aria-label="Camera zoom controls"
        onPointerDown={event => event.stopPropagation()}
        onClick={event => event.stopPropagation()}
      >
        <button
          type="button"
          aria-label="Zoom out"
          onClick={() => setZoom(targetZoomRef.current - ZOOM_STEP)}
        >
          −
        </button>
        <span id="zoom-level" aria-live="polite">
          {zoomLabel}
        </span>
        <button
          type="button"
          aria-label="Zoom in"
          onClick={() => setZoom(targetZoomRef.current + ZOOM_STEP)}
        >
          +
        </button>
        <button type="button" aria-label="Reset zoom to fit map" onClick={() => setZoom(MIN_ZOOM)}>
          Fit
        </button>
      </div>
      <p id="chart-help" className="chart-help">
        {failed
          ? "Sea chart unavailable. You can still sail using the coordinate controls."
          : ready
            ? "Your Alder Cutter flies gold. Port Alder is a safe harbor."
            : "Preparing the sea chart…"}
      </p>
    </div>
  );
}
