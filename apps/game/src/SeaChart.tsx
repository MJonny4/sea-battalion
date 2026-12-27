import { useEffect, useRef, useState, type RefObject } from "react";
import * as THREE from "three";
import { SEA, destination, type Point } from "@seebataillon/shared";
import type { GameRoom } from "./App";

interface ShipView {
  root: THREE.Group;
  hull: THREE.Group;
  label: THREE.Sprite;
  labelTexture: THREE.CanvasTexture;
  labelMaterial: THREE.SpriteMaterial;
  displayName: string;
  phase: number;
  yaw: number;
}

function createWaterTextures(): {
  colorMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 256;

  // Seamless ocean albedo texture with layered teal swells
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
      // Soft overlapping ocean swells without sharp diagonal stripes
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

  // Subtle sunlit ripple highlights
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

  // Seamless grayscale wave bump map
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

function createLabelTexture(text: string, own: boolean): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d")!;
  const font = "600 22px 'Public Sans', sans-serif";
  ctx.font = font;
  const padX = 16;
  const textWidth = Math.ceil(ctx.measureText(text).width);
  canvas.width = Math.max(96, textWidth + padX * 2);
  canvas.height = 38;

  ctx.fillStyle = own ? "rgba(64, 48, 36, 0.88)" : "rgba(18, 49, 55, 0.84)";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = own ? "#d8b46f" : "#8eb5b0";
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, canvas.width - 2, canvas.height - 2);

  ctx.font = font;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = own ? "#f7de9e" : "#eef5f2";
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

export function SeaChart({
  room,
  onMove,
}: {
  room: RefObject<GameRoom | null>;
  onMove: (point: Point) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const lastKey = useRef(0);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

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

    // Locked isometric orthographic camera centered on the 2D sea table
    const centerX = SEA.width / 2;
    const centerZ = SEA.height / 2;
    const camHeight = 850;
    const camOffsetZ = 650;
    const camera = new THREE.OrthographicCamera(-800, 800, 500, -500, 1, 4000);
    camera.position.set(centerX, camHeight, centerZ + camOffsetZ);
    camera.lookAt(centerX, 0, centerZ);

    // Lighting: sky/sea bounce + warm directional sun
    const hemiLight = new THREE.HemisphereLight(0xd4ebf2, 0x10333b, 1.15);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xfff1d0, 1.45);
    sunLight.position.set(centerX + 520, 1300, centerZ + 380);
    sunLight.target.position.set(centerX, 0, centerZ);
    scene.add(sunLight, sunLight.target);

    // Disposable resource tracking
    const sharedGeometries: THREE.BufferGeometry[] = [];
    const sharedMaterials: THREE.Material[] = [];
    const sharedTextures: THREE.Texture[] = [];

    // Outer abyss plane underneath the playable sea table
    const abyssGeo = new THREE.PlaneGeometry(SEA.width * 2.4, SEA.height * 2.4);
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
      metalness: 0.08,
    });
    const ocean = new THREE.Mesh(oceanGeo, oceanMat);
    ocean.position.set(centerX, 0, centerZ);
    scene.add(ocean);
    sharedGeometries.push(oceanGeo);
    sharedMaterials.push(oceanMat);

    // Sector coordinate grid (every 200 units, slightly above water)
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
      opacity: 0.28,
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

    // Destination marker ring (visible when own ship is moving)
    const markerGeo = new THREE.RingGeometry(12, 18, 28);
    markerGeo.rotateX(-Math.PI / 2);
    const markerMat = new THREE.MeshBasicMaterial({
      color: 0xf1d082,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
    });
    const destMarker = new THREE.Mesh(markerGeo, markerMat);
    destMarker.position.set(centerX, 0.55, centerZ);
    destMarker.visible = false;
    scene.add(destMarker);
    sharedGeometries.push(markerGeo);
    sharedMaterials.push(markerMat);

    // Shared procedural 3D blockout ship geometries & materials (+Z forward, waterline y = 0)
    const hullShape = new THREE.Shape();
    hullShape.moveTo(0, 20); // bow (+Z after rotateX)
    hullShape.quadraticCurveTo(9, 8, 8.5, -14);
    hullShape.lineTo(5, -19); // stern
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

    const bowspritGeo = new THREE.CylinderGeometry(0.45, 0.85, 14, 6);
    bowspritGeo.rotateX(Math.PI / 2 - 0.25);
    bowspritGeo.translate(0, 6.8, 22);

    const mastGeo = new THREE.CylinderGeometry(0.65, 1.0, 29, 8);
    mastGeo.translate(0, 19.5, 0);

    const sailGeo = new THREE.BoxGeometry(19, 15, 1.2);
    sailGeo.translate(0, 20.5, 2.2);

    const pennantGeo = new THREE.ConeGeometry(2.4, 8, 4);
    pennantGeo.rotateX(-Math.PI / 2);
    pennantGeo.translate(0, 33.5, -4);

    const shadowGeo = new THREE.CircleGeometry(18, 18);
    shadowGeo.rotateX(-Math.PI / 2);
    shadowGeo.scale(0.85, 1, 1.25);

    const ownHullMat = new THREE.MeshStandardMaterial({ color: 0x8f6232, roughness: 0.72 });
    const otherHullMat = new THREE.MeshStandardMaterial({ color: 0x5c3e26, roughness: 0.78 });
    const deckMat = new THREE.MeshStandardMaterial({ color: 0xb99260, roughness: 0.85 });
    const ownSailMat = new THREE.MeshStandardMaterial({ color: 0xf7e6be, roughness: 0.68 });
    const otherSailMat = new THREE.MeshStandardMaterial({ color: 0xd6e6e1, roughness: 0.74 });
    const ownPennantMat = new THREE.MeshStandardMaterial({ color: 0xe8b954, roughness: 0.5 });
    const otherPennantMat = new THREE.MeshStandardMaterial({ color: 0x7eb3ad, roughness: 0.55 });
    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0x071a20,
      transparent: true,
      opacity: 0.35,
    });

    sharedGeometries.push(hullGeo, deckGeo, bowspritGeo, mastGeo, sailGeo, pennantGeo, shadowGeo);
    sharedMaterials.push(
      ownHullMat,
      otherHullMat,
      deckMat,
      ownSailMat,
      otherSailMat,
      ownPennantMat,
      otherPennantMat,
      shadowMat,
    );

    const views = new Map<string, ShipView>();
    let shipCounter = 0;

    function createShipView(name: string, own: boolean, x: number, z: number): ShipView {
      const root = new THREE.Group();
      root.position.set(x, 0, z);

      const shadow = new THREE.Mesh(shadowGeo, shadowMat);
      shadow.position.y = 0.2;
      root.add(shadow);

      const hull = new THREE.Group();
      hull.scale.setScalar(1.25);
      hull.add(
        new THREE.Mesh(hullGeo, own ? ownHullMat : otherHullMat),
        new THREE.Mesh(deckGeo, deckMat),
        new THREE.Mesh(bowspritGeo, deckMat),
        new THREE.Mesh(mastGeo, deckMat),
        new THREE.Mesh(sailGeo, own ? ownSailMat : otherSailMat),
        new THREE.Mesh(pennantGeo, own ? ownPennantMat : otherPennantMat),
      );
      root.add(hull);

      const displayText = `${name}${own ? " · You" : ""}`;
      const labelTexture = createLabelTexture(displayText, own);
      const labelMaterial = new THREE.SpriteMaterial({
        map: labelTexture,
        depthTest: false,
      });
      const label = new THREE.Sprite(labelMaterial);
      const img = labelTexture.image as HTMLCanvasElement;
      const labelHeight = 30;
      label.scale.set((img.width / img.height) * labelHeight, labelHeight, 1);
      label.position.set(0, 62, 0);
      label.renderOrder = 10;
      root.add(label);

      scene.add(root);
      return {
        root,
        hull,
        label,
        labelTexture,
        labelMaterial,
        displayName: displayText,
        phase: shipCounter++ * 1.7,
        yaw: Math.PI / 2,
      };
    }

    function disposeShipView(view: ShipView) {
      scene.remove(view.root);
      view.labelTexture.dispose();
      view.labelMaterial.dispose();
    }

    const sinTheta = camHeight / Math.hypot(camHeight, camOffsetZ);
    function layout() {
      const width = Math.max(1, target!.clientWidth);
      const height = Math.max(1, target!.clientHeight);
      const aspect = width / height;
      const neededW = SEA.width * 1.06;
      const neededH = SEA.height * sinTheta * 1.12;
      const halfH = Math.max(neededH / 2, neededW / 2 / aspect);
      const halfW = halfH * aspect;

      camera.left = -halfW;
      camera.right = halfW;
      camera.top = halfH;
      camera.bottom = -halfH;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
    }

    const observer = new ResizeObserver(layout);
    observer.observe(target);
    layout();

    // Click-to-sail: analytical raycast against y = 0 sea plane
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

    renderer.domElement.addEventListener("pointerdown", handlePointerDown);

    // Real-time render loop independent of React state
    let lastTime = performance.now();
    let elapsed = 0;
    renderer.setAnimationLoop(now => {
      const delta = Math.min(Math.max((now - lastTime) / 1000, 0), 0.1);
      lastTime = now;
      elapsed += delta;

      // Scroll water surface subtly
      colorMap.offset.x = (colorMap.offset.x + delta * 0.014) % 1;
      colorMap.offset.y = (colorMap.offset.y + delta * 0.008) % 1;
      bumpMap.offset.x = (bumpMap.offset.x - delta * 0.012) % 1;
      bumpMap.offset.y = (bumpMap.offset.y + delta * 0.011) % 1;

      const active = room.current;
      const ships = active?.state?.ships;

      for (const [id, view] of views) {
        if (!ships?.has(id)) {
          disposeShipView(view);
          views.delete(id);
        }
      }

      let ownShipVisible = false;
      if (ships && active) {
        const blend = Math.min(1, delta / 0.07);
        for (const [id, ship] of ships) {
          const own = id === active.sessionId;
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
          }
          view.hull.rotation.y = view.yaw;
          view.hull.position.y = Math.sin(elapsed * 2.2 + view.phase) * 0.6;
          view.hull.rotation.z = Math.sin(elapsed * 1.8 + view.phase) * 0.045;

          if (own) {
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

      renderer.render(scene, camera);
    });

    setReady(true);

    return () => {
      renderer.setAnimationLoop(null);
      observer.disconnect();
      renderer.domElement.removeEventListener("pointerdown", handlePointerDown);
      for (const view of views.values()) disposeShipView(view);
      views.clear();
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
      aria-label="Sea chart. Click or tap to sail. Arrow keys steer your ship."
      aria-describedby="chart-help"
      onKeyDown={event => {
        const active = room.current;
        const ship = active?.state?.ships?.get(active.sessionId);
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
      <p id="chart-help" className="chart-help">
        {failed
          ? "Sea chart unavailable. You can still sail using the coordinate controls."
          : ready
            ? "Your ship flies gold. Other captains sail in canvas white."
            : "Preparing the sea chart…"}
      </p>
    </div>
  );
}
