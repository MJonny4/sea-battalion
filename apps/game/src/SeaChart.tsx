import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import * as THREE from "three";
import {
  COMBAT,
  MAPS,
  SEA,
  destination,
  formatTargetId,
  getHullDamageStage,
  isValidMapId,
  parseTargetId,
  type AmmoTypeId,
  type CombatEvent,
  type CombatMode,
  type HullDamageStage,
  type MapId,
  type Point,
} from "@seebataillon/shared";
import { ModelRegistry, type ModelAssetId } from "./assets/modelLoader";
import { seaAudio } from "./audio";
import type { GameRoom } from "./App";

const MIN_ZOOM = 0.78;
const MAX_ZOOM = 2.0;
const ZOOM_STEP = 0.2;
const WAKE_POOL_SIZE = 160;
const WAKE_LIFETIME = 1.4;
const GLITTER_POOL_SIZE = 48;
const PROJ_POOL_SIZE = 32;
const SPLASH_POOL_SIZE = 32;
const SMOKE_POOL_SIZE = 140;
const FIRE_POOL_SIZE = 72;

export interface LockedTargetBadge {
  name: string;
  hp: number;
  maxHp: number;
  kind: "ship" | "npc" | "monster" | "tower";
}

interface MainRigNode {
  node: THREE.Object3D;
  baseRotX: number;
  baseRotZ: number;
  baseScaleY: number;
}

interface ShipView {
  root: THREE.Group;
  hull: THREE.Group;
  shadow: THREE.Mesh;
  baseShadowScale: number;
  foreRigNodes: THREE.Object3D[];
  mainRigNodes: MainRigNode[];
  damageStage: HullDamageStage;
  ownRing: THREE.Mesh | null;
  label: THREE.Sprite;
  labelTexture: THREE.CanvasTexture;
  labelMaterial: THREE.SpriteMaterial;
  modelMaterials: THREE.Material[];
  usingGlb: boolean;
  assetId: ModelAssetId;
  own: boolean;
  phase: number;
  yaw: number;
  wakeTimer: number;
  fireTimer: number;
  lastHp: number;
  lastMaxHp: number;
  lastVp: number;
  lastMaxVp: number;
  name: string;
  guildTag: string;
  spawnAge: number;
}

interface TowerView {
  root: THREE.Group;
  label: THREE.Sprite;
  labelTexture: THREE.CanvasTexture;
  labelMaterial: THREE.SpriteMaterial;
  towerMaterials: THREE.Material[];
  towerGeometries: THREE.BufferGeometry[];
  lastHp: number;
  lastMaxHp: number;
  towerType: string;
}

interface MineView {
  root: THREE.Group;
  ring: THREE.Mesh;
  materials: THREE.Material[];
  geometries: THREE.BufferGeometry[];
}

interface NpcView {
  root: THREE.Group;
  hull: THREE.Group;
  shadow: THREE.Mesh;
  baseShadowScale: number;
  foreRigNodes: THREE.Object3D[];
  mainRigNodes: MainRigNode[];
  damageStage: HullDamageStage;
  hostileRing: THREE.Mesh | null;
  label: THREE.Sprite;
  labelTexture: THREE.CanvasTexture;
  labelMaterial: THREE.SpriteMaterial;
  modelMaterials: THREE.Material[];
  usingGlb: boolean;
  assetId: ModelAssetId;
  tier: number;
  name: string;
  phase: number;
  yaw: number;
  wakeTimer: number;
  fireTimer: number;
  lastHp: number;
  lastMaxHp: number;
  spawnAge: number;
}

interface MonsterView {
  root: THREE.Group;
  body: THREE.Group;
  rippleA: THREE.Mesh;
  rippleB: THREE.Mesh;
  baseRippleScale: number;
  wakeTimer: number;
  label: THREE.Sprite;
  labelTexture: THREE.CanvasTexture;
  labelMaterial: THREE.SpriteMaterial;
  modelMaterials: THREE.Material[];
  usingGlb: boolean;
  assetId: ModelAssetId;
  name: string;
  phase: number;
  yaw: number;
  lastHp: number;
  lastMaxHp: number;
  spawnAge: number;
}

interface WakePuff {
  active: boolean;
  x: number;
  z: number;
  age: number;
}

interface ProjectileState {
  active: boolean;
  kind: "cannon" | "harpoon";
  colorHex: number;
  fromX: number;
  fromZ: number;
  toX: number;
  toZ: number;
  age: number;
  duration: number;
  smokeAccum: number;
}

interface SmokePuff {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vy: number;
  age: number;
  duration: number;
  startScale: number;
  endScale: number;
  colorHex: number;
}

interface FirePuff {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vy: number;
  age: number;
  duration: number;
  startScale: number;
  colorHex: number;
}

function ammoColorHex(ammoType?: string): number {
  if (ammoType === "ap_shot") return 0x38d8ff;
  if (ammoType === "incendiary_shot") return 0xff5c1a;
  if (ammoType === "chain_shot") return 0xc8eeff;
  if (ammoType === "grapeshot") return 0xff7a40;
  if (ammoType === "hollow_shot") return 0xe3cf9d;
  if (ammoType === "frostflame_shot") return 0x70f0ff;
  if (ammoType === "shrapnel_shot") return 0xffa83c;
  if (ammoType === "wardbreaker_shot") return 0xc76bff;
  if (ammoType === "repair_shot") return 0x56eb84;
  return 0xffc252;
}

interface SplashState {
  active: boolean;
  x: number;
  z: number;
  age: number;
  duration: number;
  color: "hit" | "loot";
}

interface FloatingPopup {
  sprite: THREE.Sprite;
  texture: THREE.CanvasTexture;
  material: THREE.SpriteMaterial;
  age: number;
  duration: number;
  startY: number;
}

function createWaterTextures(): {
  colorMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
} {
  const size = 512;

  // Seamless deep marine-navy ocean albedo with layered swell troughs & subtle sunlit glints
  const colorCanvas = document.createElement("canvas");
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cctx = colorCanvas.getContext("2d")!;
  const cimg = cctx.createImageData(size, size);

  const heights = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const ny = (y / size) * Math.PI * 2;
    for (let x = 0; x < size; x++) {
      const nx = (x / size) * Math.PI * 2;
      const h =
        Math.sin(ny * 2 + Math.sin(nx) * 0.9) * 0.34 +
        Math.cos(nx * 2 + Math.sin(ny * 2) * 0.7) * 0.24 +
        Math.sin(ny * 4 - Math.cos(nx * 2) * 0.55) * 0.19 +
        Math.cos(nx * 5 + ny * 3) * 0.13 +
        Math.sin(nx * 9 - ny * 7) * 0.08 +
        Math.cos(nx * 14 + ny * 11) * 0.05;
      heights[y * size + x] = h;
      const crest = Math.max(0, Math.sin(nx * 6 - ny * 5 + h * 1.9)) * 0.18;
      const r = Math.max(10, Math.min(80, Math.round(24 + h * 18 + crest * 54)));
      const g = Math.max(38, Math.min(138, Math.round(70 + h * 28 + crest * 76)));
      const b = Math.max(76, Math.min(182, Math.round(118 + h * 34 + crest * 88)));
      const idx = (y * size + x) * 4;
      cimg.data[idx] = r;
      cimg.data[idx + 1] = g;
      cimg.data[idx + 2] = b;
      cimg.data[idx + 3] = 255;
    }
  }
  cctx.putImageData(cimg, 0, 0);

  const colorMap = new THREE.CanvasTexture(colorCanvas);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.wrapS = THREE.RepeatWrapping;
  colorMap.wrapT = THREE.RepeatWrapping;
  colorMap.repeat.set(46.3, 46.3);

  // Seamless tangent-space normal map from wave height gradients
  const normCanvas = document.createElement("canvas");
  normCanvas.width = size;
  normCanvas.height = size;
  const nctx = normCanvas.getContext("2d")!;
  const nimg = nctx.createImageData(size, size);
  const strength = 2.6;
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dx = (heights[y * size + xp] - heights[y * size + xm]) * strength;
      const dy = (heights[yp * size + x] - heights[ym * size + x]) * strength;
      const invLen = 1 / Math.hypot(dx, dy, 1);
      const idx = (y * size + x) * 4;
      nimg.data[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      nimg.data[idx + 1] = Math.round((dy * invLen * 0.5 + 0.5) * 255);
      nimg.data[idx + 2] = Math.round((invLen * 0.5 + 0.5) * 255);
      nimg.data[idx + 3] = 255;
    }
  }
  nctx.putImageData(nimg, 0, 0);

  const normalMap = new THREE.CanvasTexture(normCanvas);
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.repeat.set(37.5, 37.5);

  return { colorMap, normalMap };
}

function createShipShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 10, size / 2, size / 2, size / 2);
  grad.addColorStop(0, "rgba(4, 16, 22, 0.56)");
  grad.addColorStop(0.6, "rgba(4, 16, 22, 0.30)");
  grad.addColorStop(1, "rgba(4, 16, 22, 0.0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createWaterRippleTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const c = size / 2;
  ctx.strokeStyle = "rgba(225, 252, 250, 0.72)";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(c, c, 32, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = "rgba(182, 240, 238, 0.48)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(c, c, 48, 0, Math.PI * 2);
  ctx.stroke();
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createDashedRingTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const cx = size / 2;
  const cy = size / 2;
  const radius = 104;
  const dashes = 24;
  const step = (Math.PI * 2) / dashes;
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 16;
  ctx.lineCap = "round";
  for (let i = 0; i < dashes; i++) {
    const start = i * step + 0.05;
    const end = start + step * 0.46;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, start, end);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function hpBarColor(ratio: number): string {
  if (ratio > 0.55) return "#3ce052";
  if (ratio > 0.25) return "#f2b632";
  return "#e8382c";
}

function createLabelTexture(
  text: string,
  style: "own" | "other" | "harbor" | "npc" | "npc_aggro" | "boss" | "monster" | "portal",
  hpRatio?: number,
  vpRatio?: number,
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d")!;
  const isPlaque = style === "harbor" || style === "portal";
  const font =
    style === "harbor" || style === "boss"
      ? "700 22px Cinzel, Georgia, serif"
      : "700 20px 'Public Sans', sans-serif";
  ctx.font = font;

  if (isPlaque) {
    const padX = 14;
    const textWidth = Math.ceil(ctx.measureText(text).width);
    canvas.width = Math.max(108, textWidth + padX * 2);
    canvas.height = 40;
    ctx.fillStyle =
      style === "harbor" ? "rgba(38, 28, 19, 0.90)" : "rgba(12, 42, 58, 0.92)";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = style === "harbor" ? "#d8b46f" : "#6fdbf0";
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, canvas.width - 2, canvas.height - 2);
    ctx.font = font;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = style === "harbor" ? "#f7de9e" : "#b7f3ff";
    ctx.fillText(text, canvas.width / 2, 21);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }

  // Classic Seafight transparent outlined nameplate + razor-sharp HP bar
  const padX = 14;
  const textWidth = Math.ceil(ctx.measureText(text).width);
  const hasBar = typeof hpRatio === "number";
  const barW = Math.max(82, Math.min(138, textWidth + 10));
  canvas.width = Math.max(114, textWidth + padX * 2, barW + 16);
  canvas.height = style === "boss" ? 56 : hasBar ? 48 : 34;

  const cx = canvas.width / 2;
  if (style === "boss") {
    ctx.fillStyle = "#b82d1f";
    ctx.fillRect(cx - barW / 2, 3, barW, 4);
    ctx.fillStyle = "#f2c65e";
    ctx.fillRect(cx - barW / 4, 2, barW / 2, 3);
  }

  ctx.font = font;
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.lineWidth = 5;
  ctx.strokeStyle = "rgba(8, 12, 16, 0.96)";

  const textY = style === "boss" ? 24 : 18;
  const tagMatch =
    (style === "own" || style === "other") ? /^(\[[A-Z0-9]{2,4}\] )(.*)$/.exec(text) : null;

  if (tagMatch) {
    const tagPart = tagMatch[1];
    const namePart = tagMatch[2];
    const totalW = ctx.measureText(text).width;
    const tagW = ctx.measureText(tagPart).width;
    const startX = cx - totalW / 2;
    ctx.textAlign = "left";
    ctx.strokeText(tagPart, startX, textY);
    ctx.fillStyle = "#ffda5c";
    ctx.fillText(tagPart, startX, textY);
    ctx.strokeText(namePart, startX + tagW, textY);
    ctx.fillStyle = style === "own" ? "#fff6d6" : "#ffffff";
    ctx.fillText(namePart, startX + tagW, textY);
  } else {
    ctx.textAlign = "center";
    ctx.strokeText(text, cx, textY);
    ctx.fillStyle =
      style === "own"
        ? "#ffe896"
        : style === "other"
          ? "#ffffff"
          : style === "boss"
            ? "#ffb067"
            : style === "monster"
              ? "#6ff7c5"
              : "#7be8f2";
    ctx.fillText(text, cx, textY);
  }

  if (hasBar) {
    const hasVpBar = typeof vpRatio === "number";
    const ratio = Math.max(0, Math.min(1, hpRatio));
    const bx = Math.round(cx - barW / 2);
    const by = style === "boss" ? 41 : 33;
    if (hasVpBar) {
      const vpR = Math.max(0, Math.min(1, vpRatio));
      ctx.fillStyle = "#080c10";
      ctx.fillRect(bx - 2, by - 7, barW + 4, 6);
      ctx.fillStyle = "rgba(18, 28, 36, 0.9)";
      ctx.fillRect(bx, by - 6, barW, 4);
      ctx.fillStyle = "#3dd2ff";
      ctx.fillRect(bx, by - 6, Math.round(barW * vpR), 4);
    }
    ctx.fillStyle = "#080c10";
    ctx.fillRect(bx - 2, by - 2, barW + 4, 12);
    ctx.fillStyle = "rgba(22, 26, 30, 0.85)";
    ctx.fillRect(bx, by, barW, 8);
    ctx.fillStyle = hpBarColor(ratio);
    ctx.fillRect(bx, by, Math.round(barW * ratio), 8);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createPopupTexture(text: string, color: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d")!;
  ctx.font = "700 28px 'Public Sans', sans-serif";
  const w = Math.max(72, Math.ceil(ctx.measureText(text).width) + 20);
  canvas.width = w;
  canvas.height = 42;
  ctx.font = "700 28px 'Public Sans', sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineWidth = 5;
  ctx.strokeStyle = "rgba(12, 18, 22, 0.9)";
  ctx.strokeText(text, w / 2, 22);
  ctx.fillStyle = color;
  ctx.fillText(text, w / 2, 22);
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

const HOTKEY_AMMO: readonly AmmoTypeId[] = [
  "round_shot",
  "chain_shot",
  "grapeshot",
  "incendiary_shot",
  "ap_shot",
  "copper_harpoon",
  "barbed_harpoon",
];
const RULER_CELL_SIZE = 100;
const PAN_BAR_PX = 26;

function formatRowLabel(index: number): string {
  const clamped = Math.max(0, Math.min(77, index));
  const first = String.fromCharCode(65 + Math.floor(clamped / 26));
  const second = String.fromCharCode(65 + (clamped % 26));
  return `${first}${second}`;
}

function formatColLabel(index: number): string {
  return String(Math.max(1, index + 1)).padStart(2, "0");
}

export function SeaChart({
  room,
  combatEvents,
  lockedTarget,
  viewportRectRef,
  coordBadgeRef,
  minimalFrame = false,
  initialZoom = MIN_ZOOM,
  onSelectAmmo,
  leftDrawerOverlay,
  topRightOverlay,
  bottomCenterOverlay,
  bottomRightOverlay,
  onMove,
  onSelectTarget,
  onSetCombatMode,
  onBoardTarget,
  onToggleRepair,
}: {
  room: RefObject<GameRoom | null>;
  combatEvents: RefObject<CombatEvent[]>;
  lockedTarget?: LockedTargetBadge | null;
  viewportRectRef?: RefObject<SVGRectElement | null>;
  coordBadgeRef?: RefObject<HTMLSpanElement | null>;
  minimalFrame?: boolean;
  initialZoom?: number;
  onSelectAmmo?: (ammoType: AmmoTypeId) => void;
  leftDrawerOverlay?: ReactNode;
  topRightOverlay?: ReactNode;
  bottomCenterOverlay?: ReactNode;
  bottomRightOverlay?: ReactNode;
  onMove: (point: Point) => void;
  onSelectTarget: (targetId: string | null) => void;
  onSetCombatMode: (mode: CombatMode) => void;
  onBoardTarget: () => void;
  onToggleRepair: () => void;
}) {
  const clampedInitialZoom = clampZoom(initialZoom);
  const chartRef = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const topRulerRef = useRef<HTMLCanvasElement>(null);
  const leftRulerRef = useRef<HTMLCanvasElement>(null);
  const viewportRefHolder = useRef(viewportRectRef);
  viewportRefHolder.current = viewportRectRef;
  const coordBadgeRefHolder = useRef(coordBadgeRef);
  coordBadgeRefHolder.current = coordBadgeRef;
  const lastKey = useRef(0);
  const targetZoomRef = useRef(clampedInitialZoom);
  const minZoomRef = useRef(MIN_ZOOM);
  const panDirRef = useRef({ x: 0, z: 0 });
  const freeCameraRef = useRef({ active: false, x: 840, z: 1380 });
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [zoomLabel, setZoomLabel] = useState(`${clampedInitialZoom.toFixed(1)}×`);

  function setZoom(next: number) {
    const floor = minZoomRef.current;
    const rounded = Math.round(next * 100) / 100;
    const clamped = next <= floor ? floor : Math.max(floor, Math.min(MAX_ZOOM, rounded));
    targetZoomRef.current = clamped;
    setZoomLabel(`${clamped.toFixed(1)}×`);
  }

  function startPan(dx: number, dz: number) {
    freeCameraRef.current.active = true;
    freeCameraRef.current.x = Math.max(0, Math.min(SEA.width, freeCameraRef.current.x + dx * 220));
    freeCameraRef.current.z = Math.max(0, Math.min(SEA.height, freeCameraRef.current.z + dz * 220));
    panDirRef.current = { x: dx, z: dz };
  }

  function stopPan() {
    panDirRef.current = { x: 0, z: 0 };
  }

  function recenterCamera() {
    panDirRef.current = { x: 0, z: 0 };
    freeCameraRef.current.active = false;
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
    renderer.setClearColor(0x092440);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.04;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.domElement.setAttribute("aria-hidden", "true");
    target.append(renderer.domElement);
    const maxAnisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());

    // Shared GPU Fog-of-War uniforms (vibrant inside ship vision, cool grey-blue outside)
    const fowUniforms = {
      uVisionPos: { value: new THREE.Vector3(840, 0, 1380) },
      uVisionRadius: { value: 520 },
    };

    function applyFogOfWarShader(mat: THREE.Material): void {
      if (!(mat instanceof THREE.MeshStandardMaterial) && !(mat instanceof THREE.MeshBasicMaterial)) {
        return;
      }
      if (mat.userData.fowApplied) return;
      mat.userData.fowApplied = true;
      const prevKey = mat.customProgramCacheKey?.() ?? "";
      mat.customProgramCacheKey = () => `${prevKey}_fow`;
      mat.onBeforeCompile = shader => {
        shader.uniforms.uVisionPos = fowUniforms.uVisionPos;
        shader.uniforms.uVisionRadius = fowUniforms.uVisionRadius;
        shader.vertexShader = shader.vertexShader
          .replace(
            "#include <common>",
            "#include <common>\nvarying vec3 vFowWorldPos;",
          )
          .replace(
            "#include <worldpos_vertex>",
            "#include <worldpos_vertex>\nvFowWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;",
          );
        shader.fragmentShader = shader.fragmentShader
          .replace(
            "#include <common>",
            "#include <common>\nuniform vec3 uVisionPos;\nuniform float uVisionRadius;\nvarying vec3 vFowWorldPos;",
          )
          .replace(
            "#include <dithering_fragment>",
            `float fowDist = length(vFowWorldPos.xz - uVisionPos.xz);
float fowMask = smoothstep(uVisionRadius - 75.0, uVisionRadius + 95.0, fowDist);
float fowLuma = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));
vec3 fowMuted = vec3(fowLuma) * vec3(0.64, 0.73, 0.83);
gl_FragColor.rgb = mix(gl_FragColor.rgb, fowMuted, fowMask * 0.78);
#include <dithering_fragment>`,
          );
      };
      mat.needsUpdate = true;
    }

    function enhanceModelForGpu(root: THREE.Object3D, withFog: boolean): THREE.Material[] {
      const clonedMats: THREE.Material[] = [];
      root.traverse(child => {
        if (!(child instanceof THREE.Mesh)) return;
        child.castShadow = true;
        child.receiveShadow = true;
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        const nextMats = mats.map(src => {
          const mat = withFog ? src.clone() : src;
          if (mat instanceof THREE.MeshStandardMaterial) {
            if (mat.map) mat.map.anisotropy = maxAnisotropy;
            if (mat.normalMap) mat.normalMap.anisotropy = maxAnisotropy;
            if (mat.roughnessMap) mat.roughnessMap.anisotropy = maxAnisotropy;
          }
          if (withFog) {
            applyFogOfWarShader(mat);
            clonedMats.push(mat);
          }
          return mat;
        });
        child.material = Array.isArray(child.material) ? nextMats : nextMats[0];
      });
      return clonedMats;
    }

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x092440);

    // Procedural sky/sea IBL environment (self-hosted, zero external HDRs, CSP-safe)
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x4b7ba8);
    const envSunGeo = new THREE.SphereGeometry(20, 12, 12);
    const envSunMat = new THREE.MeshBasicMaterial({ color: 0xfff0cc });
    const envSun = new THREE.Mesh(envSunGeo, envSunMat);
    envSun.position.set(120, 140, 90);
    const envSeaGeo = new THREE.PlaneGeometry(400, 400);
    envSeaGeo.rotateX(-Math.PI / 2);
    const envSeaMat = new THREE.MeshBasicMaterial({ color: 0x0b2e52 });
    const envSea = new THREE.Mesh(envSeaGeo, envSeaMat);
    envSea.position.y = -40;
    envScene.add(envSun, envSea);
    const envRT = pmremGenerator.fromScene(envScene, 0.04);
    scene.environment = envRT.texture;
    envSunGeo.dispose();
    envSunMat.dispose();
    envSeaGeo.dispose();
    envSeaMat.dispose();
    pmremGenerator.dispose();

    const centerX = SEA.width / 2;
    const centerZ = SEA.height / 2;
    const camHeight = 850;
    const camOffsetZ = 650;
    const camera = new THREE.OrthographicCamera(-800, 800, 500, -500, 1, 4000);
    let focusX = 840;
    let focusZ = 1380;
    let baseHalfW = 800;
    let baseHalfH = 500;
    camera.position.set(focusX, camHeight, focusZ + camOffsetZ);
    camera.lookAt(focusX, 0, focusZ);

    const hemiLight = new THREE.HemisphereLight(0xcfe8f8, 0x123244, 1.15);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xfff0cf, 2.15);
    sunLight.position.set(focusX + 540, 1180, focusZ + 440);
    sunLight.target.position.set(focusX, 0, focusZ);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(2048, 2048);
    sunLight.shadow.bias = -0.0004;
    sunLight.shadow.normalBias = 1.1;
    sunLight.shadow.camera.left = -950;
    sunLight.shadow.camera.right = 950;
    sunLight.shadow.camera.top = 950;
    sunLight.shadow.camera.bottom = -950;
    sunLight.shadow.camera.near = 200;
    sunLight.shadow.camera.far = 3200;
    scene.add(sunLight, sunLight.target);

    const rimLight = new THREE.DirectionalLight(0x88cfff, 0.45);
    rimLight.position.set(centerX - 520, 900, centerZ - 480);
    rimLight.target.position.set(centerX, 0, centerZ);
    scene.add(rimLight, rimLight.target);

    const sharedGeometries: THREE.BufferGeometry[] = [];
    const sharedMaterials: THREE.Material[] = [];
    const sharedTextures: THREE.Texture[] = [];

    // Outer abyss plane
    const abyssGeo = new THREE.PlaneGeometry(SEA.width * 2.6, SEA.height * 2.6);
    abyssGeo.rotateX(-Math.PI / 2);
    const abyssMat = new THREE.MeshBasicMaterial({ color: 0x091c30 });
    const abyss = new THREE.Mesh(abyssGeo, abyssMat);
    abyss.position.set(centerX, -2, centerZ);
    scene.add(abyss);
    sharedGeometries.push(abyssGeo);
    sharedMaterials.push(abyssMat);

    // Pure grid-free deep marine ocean plane (y = 0) with normal map + fog-of-war
    const { colorMap, normalMap } = createWaterTextures();
    colorMap.anisotropy = maxAnisotropy;
    normalMap.anisotropy = maxAnisotropy;
    sharedTextures.push(colorMap, normalMap);

    const oceanGeo = new THREE.PlaneGeometry(SEA.width + 800, SEA.height + 800);
    oceanGeo.rotateX(-Math.PI / 2);
    const oceanMat = new THREE.MeshStandardMaterial({
      map: colorMap,
      normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.24,
      metalness: 0.14,
      envMapIntensity: 0.95,
    });
    applyFogOfWarShader(oceanMat);
    const ocean = new THREE.Mesh(oceanGeo, oceanMat);
    ocean.position.set(centerX, 0, centerZ);
    ocean.receiveShadow = true;
    scene.add(ocean);
    sharedGeometries.push(oceanGeo);
    sharedMaterials.push(oceanMat);

    // Brass outer boundary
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

    // Classic dashed selection & target rings
    const dashedRingTex = createDashedRingTexture();
    sharedTextures.push(dashedRingTex);

    const ownRingGeo = new THREE.PlaneGeometry(66, 66);
    ownRingGeo.rotateX(-Math.PI / 2);
    const ownRingMat = new THREE.MeshBasicMaterial({
      map: dashedRingTex,
      color: 0x63e878,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    });
    const aggroRingGeo = new THREE.PlaneGeometry(66, 66);
    aggroRingGeo.rotateX(-Math.PI / 2);
    const aggroRingMat = new THREE.MeshBasicMaterial({
      map: dashedRingTex,
      color: 0xf23828,
      transparent: true,
      opacity: 0.86,
      depthWrite: false,
    });
    const passiveNpcRingMat = new THREE.MeshBasicMaterial({
      map: dashedRingTex,
      color: 0xe8a840,
      transparent: true,
      opacity: 0.6,
      depthWrite: false,
    });
    const targetLockGeo = new THREE.PlaneGeometry(76, 76);
    targetLockGeo.rotateX(-Math.PI / 2);
    const targetLockMat = new THREE.MeshBasicMaterial({
      map: dashedRingTex,
      color: 0xffe347,
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
    });
    const targetLockRing = new THREE.Mesh(targetLockGeo, targetLockMat);
    targetLockRing.visible = false;
    scene.add(targetLockRing);

    const rangeRingGeo = new THREE.RingGeometry(0.985, 1, 64);
    rangeRingGeo.rotateX(-Math.PI / 2);
    const rangeRingMat = new THREE.MeshBasicMaterial({
      color: 0xd8b46f,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
    });
    const rangeRing = new THREE.Mesh(rangeRingGeo, rangeRingMat);
    rangeRing.visible = false;
    scene.add(rangeRing);

    sharedGeometries.push(ownRingGeo, aggroRingGeo, targetLockGeo, rangeRingGeo);
    sharedMaterials.push(
      ownRingMat,
      aggroRingMat,
      passiveNpcRingMat,
      targetLockMat,
      rangeRingMat,
    );

    // Wake foam trail InstancedMesh pool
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

    // Grounded floating timber salvage chests & golden water-glint halo
    const glitterGeo = new THREE.BoxGeometry(11, 7.2, 8.5);
    const glitterMat = new THREE.MeshStandardMaterial({
      color: 0xb8813f,
      emissive: 0x5c390c,
      emissiveIntensity: 0.42,
      roughness: 0.56,
      metalness: 0.25,
    });
    const glitterMesh = new THREE.InstancedMesh(glitterGeo, glitterMat, GLITTER_POOL_SIZE);
    glitterMesh.frustumCulled = false;
    for (let i = 0; i < GLITTER_POOL_SIZE; i++) glitterMesh.setMatrixAt(i, hiddenMatrix);
    glitterMesh.instanceMatrix.needsUpdate = true;

    const haloGeo = new THREE.RingGeometry(8, 12.5, 20);
    haloGeo.rotateX(-Math.PI / 2);
    const glitterHaloMat = new THREE.MeshBasicMaterial({
      color: 0xffe066,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const glitterHaloMesh = new THREE.InstancedMesh(haloGeo, glitterHaloMat, GLITTER_POOL_SIZE);
    glitterHaloMesh.frustumCulled = false;
    for (let i = 0; i < GLITTER_POOL_SIZE; i++) glitterHaloMesh.setMatrixAt(i, hiddenMatrix);
    glitterHaloMesh.instanceMatrix.needsUpdate = true;
    scene.add(glitterMesh, glitterHaloMesh);
    sharedGeometries.push(glitterGeo, haloGeo);
    sharedMaterials.push(glitterMat, glitterHaloMat);

    const lockboxGeo = new THREE.BoxGeometry(14.5, 10.5, 11.5);
    const lockboxMat = new THREE.MeshStandardMaterial({
      color: 0x8f46d1,
      emissive: 0x4f1f80,
      emissiveIntensity: 0.65,
      roughness: 0.32,
      metalness: 0.62,
    });
    const lockboxMesh = new THREE.InstancedMesh(lockboxGeo, lockboxMat, GLITTER_POOL_SIZE);
    lockboxMesh.frustumCulled = false;
    for (let i = 0; i < GLITTER_POOL_SIZE; i++) lockboxMesh.setMatrixAt(i, hiddenMatrix);
    lockboxMesh.instanceMatrix.needsUpdate = true;

    const lockboxHaloMat = new THREE.MeshBasicMaterial({
      color: 0xc97eff,
      transparent: true,
      opacity: 0.58,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const lockboxHaloMesh = new THREE.InstancedMesh(haloGeo, lockboxHaloMat, GLITTER_POOL_SIZE);
    lockboxHaloMesh.frustumCulled = false;
    for (let i = 0; i < GLITTER_POOL_SIZE; i++) lockboxHaloMesh.setMatrixAt(i, hiddenMatrix);
    lockboxHaloMesh.instanceMatrix.needsUpdate = true;
    scene.add(lockboxMesh, lockboxHaloMesh);
    sharedGeometries.push(lockboxGeo);
    sharedMaterials.push(lockboxMat, lockboxHaloMat);

    // Cannonball & Harpoon InstancedMesh pools (ammo-colored volleys)
    const cannonballGeo = new THREE.SphereGeometry(4.2, 8, 8);
    const cannonballMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xcccccc,
      emissiveIntensity: 0.45,
      roughness: 0.35,
    });
    const cannonballMesh = new THREE.InstancedMesh(cannonballGeo, cannonballMat, PROJ_POOL_SIZE);
    cannonballMesh.frustumCulled = false;

    const harpoonGeo = new THREE.ConeGeometry(2.4, 17, 6);
    harpoonGeo.rotateX(Math.PI / 2);
    const harpoonMat = new THREE.MeshStandardMaterial({
      color: 0x72f0c3,
      emissive: 0x1c7d5e,
      emissiveIntensity: 0.75,
      roughness: 0.28,
    });
    const harpoonMesh = new THREE.InstancedMesh(harpoonGeo, harpoonMat, PROJ_POOL_SIZE);
    harpoonMesh.frustumCulled = false;

    const tempColor = new THREE.Color(0xffc252);
    const projPool: ProjectileState[] = [];
    for (let i = 0; i < PROJ_POOL_SIZE; i++) {
      projPool.push({
        active: false,
        kind: "cannon",
        colorHex: 0xffc252,
        fromX: 0,
        fromZ: 0,
        toX: 0,
        toZ: 0,
        age: 0,
        duration: 0.45,
        smokeAccum: 0,
      });
      cannonballMesh.setMatrixAt(i, hiddenMatrix);
      cannonballMesh.setColorAt(i, tempColor);
      harpoonMesh.setMatrixAt(i, hiddenMatrix);
    }
    cannonballMesh.instanceMatrix.needsUpdate = true;
    if (cannonballMesh.instanceColor) cannonballMesh.instanceColor.needsUpdate = true;
    harpoonMesh.instanceMatrix.needsUpdate = true;
    scene.add(cannonballMesh, harpoonMesh);
    sharedGeometries.push(cannonballGeo, harpoonGeo);
    sharedMaterials.push(cannonballMat, harpoonMat);

    // Broadside smoke & muzzle flash InstancedMesh pool
    const smokeGeo = new THREE.SphereGeometry(5.2, 7, 6);
    const smokeMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    const smokeMesh = new THREE.InstancedMesh(smokeGeo, smokeMat, SMOKE_POOL_SIZE);
    smokeMesh.frustumCulled = false;
    const smokePool: SmokePuff[] = [];
    tempColor.setHex(0xeaf0f4);
    for (let i = 0; i < SMOKE_POOL_SIZE; i++) {
      smokePool.push({
        active: false,
        x: 0,
        y: 0,
        z: 0,
        vy: 0,
        age: 0,
        duration: 0.75,
        startScale: 0.5,
        endScale: 1.8,
        colorHex: 0xeaf0f4,
      });
      smokeMesh.setMatrixAt(i, hiddenMatrix);
      smokeMesh.setColorAt(i, tempColor);
    }
    smokeMesh.instanceMatrix.needsUpdate = true;
    if (smokeMesh.instanceColor) smokeMesh.instanceColor.needsUpdate = true;
    scene.add(smokeMesh);
    sharedGeometries.push(smokeGeo);
    sharedMaterials.push(smokeMat);

    // Hull fire InstancedMesh pool
    const fireGeo = new THREE.ConeGeometry(4.2, 11, 6);
    const fireMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    const fireMesh = new THREE.InstancedMesh(fireGeo, fireMat, FIRE_POOL_SIZE);
    fireMesh.frustumCulled = false;
    const firePool: FirePuff[] = [];
    tempColor.setHex(0xff6a1a);
    for (let i = 0; i < FIRE_POOL_SIZE; i++) {
      firePool.push({
        active: false,
        x: 0,
        y: 0,
        z: 0,
        vy: 0,
        age: 0,
        duration: 0.55,
        startScale: 1,
        colorHex: 0xff6a1a,
      });
      fireMesh.setMatrixAt(i, hiddenMatrix);
      fireMesh.setColorAt(i, tempColor);
    }
    fireMesh.instanceMatrix.needsUpdate = true;
    if (fireMesh.instanceColor) fireMesh.instanceColor.needsUpdate = true;
    scene.add(fireMesh);
    sharedGeometries.push(fireGeo);
    sharedMaterials.push(fireMat);

    // Hit / Splash expanding ring bursts InstancedMesh pool
    const splashGeo = new THREE.RingGeometry(8, 12, 20);
    splashGeo.rotateX(-Math.PI / 2);
    const splashMat = new THREE.MeshBasicMaterial({
      color: 0xf7dca0,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const splashMesh = new THREE.InstancedMesh(splashGeo, splashMat, SPLASH_POOL_SIZE);
    splashMesh.frustumCulled = false;
    const splashPool: SplashState[] = [];
    for (let i = 0; i < SPLASH_POOL_SIZE; i++) {
      splashPool.push({ active: false, x: 0, z: 0, age: 0, duration: 0.5, color: "hit" });
      splashMesh.setMatrixAt(i, hiddenMatrix);
    }
    splashMesh.instanceMatrix.needsUpdate = true;
    scene.add(splashMesh);
    sharedGeometries.push(splashGeo);
    sharedMaterials.push(splashMat);

    let wakeCursor = 0;
    let projCursor = 0;
    let splashCursor = 0;
    let smokeCursor = 0;
    let fireCursor = 0;
    const tempMatrix = new THREE.Matrix4();
    const tempPos = new THREE.Vector3();
    const tempQuat = new THREE.Quaternion();
    const tempEuler = new THREE.Euler();
    const tempScale = new THREE.Vector3();

    const popups: FloatingPopup[] = [];

    function spawnWake(x: number, z: number) {
      const puff = wakePool[wakeCursor];
      wakeCursor = (wakeCursor + 1) % WAKE_POOL_SIZE;
      puff.active = true;
      puff.x = x;
      puff.z = z;
      puff.age = 0;
    }

    function spawnSmoke(
      x: number,
      y: number,
      z: number,
      colorHex: number,
      startScale = 0.55,
      endScale = 1.9,
      duration = 0.75,
      vy = 14,
    ) {
      const s = smokePool[smokeCursor];
      smokeCursor = (smokeCursor + 1) % SMOKE_POOL_SIZE;
      s.active = true;
      s.x = x;
      s.y = y;
      s.z = z;
      s.vy = vy;
      s.age = 0;
      s.duration = duration;
      s.startScale = startScale;
      s.endScale = endScale;
      s.colorHex = colorHex;
    }

    function spawnFire(x: number, y: number, z: number, colorHex: number, startScale = 1.0) {
      const f = firePool[fireCursor];
      fireCursor = (fireCursor + 1) % FIRE_POOL_SIZE;
      f.active = true;
      f.x = x;
      f.y = y;
      f.z = z;
      f.vy = 22;
      f.age = 0;
      f.duration = 0.45 + Math.random() * 0.25;
      f.startScale = startScale;
      f.colorHex = colorHex;
    }

    function spawnProjectile(
      kind: "cannon" | "harpoon",
      fromX: number,
      fromZ: number,
      toX: number,
      toZ: number,
      ammoType?: string,
    ) {
      const p = projPool[projCursor];
      const slot = projCursor;
      projCursor = (projCursor + 1) % PROJ_POOL_SIZE;
      p.active = true;
      p.kind = kind;
      p.colorHex = ammoColorHex(ammoType);
      p.fromX = fromX;
      p.fromZ = fromZ;
      p.toX = toX;
      p.toZ = toZ;
      p.age = 0;
      p.smokeAccum = 0;
      const dist = Math.hypot(toX - fromX, toZ - fromZ);
      p.duration = kind === "harpoon" ? Math.max(0.18, dist / 650) : Math.max(0.24, dist / 460);
      if (kind === "cannon") {
        tempColor.setHex(p.colorHex);
        cannonballMesh.setColorAt(slot, tempColor);
        if (cannonballMesh.instanceColor) cannonballMesh.instanceColor.needsUpdate = true;
        spawnSmoke(fromX + (Math.random() - 0.5) * 10, 12, fromZ + (Math.random() - 0.5) * 10, 0xffe28a, 0.7, 1.8, 0.32, 10);
        spawnSmoke(fromX + (Math.random() - 0.5) * 14, 14, fromZ + (Math.random() - 0.5) * 14, 0xf2f4f5, 0.6, 2.1, 0.62, 16);
      }
    }

    function spawnSplash(x: number, z: number, color: "hit" | "loot") {
      const s = splashPool[splashCursor];
      splashCursor = (splashCursor + 1) % SPLASH_POOL_SIZE;
      s.active = true;
      s.x = x;
      s.z = z;
      s.age = 0;
      s.duration = color === "loot" ? 0.65 : 0.45;
      s.color = color;
    }

    function spawnPopup(x: number, z: number, text: string, color: string, startY = 74) {
      if (popups.length >= 24) {
        const oldest = popups.shift()!;
        scene.remove(oldest.sprite);
        oldest.texture.dispose();
        oldest.material.dispose();
      }
      const texture = createPopupTexture(text, color);
      const material = new THREE.SpriteMaterial({
        map: texture,
        depthTest: false,
        transparent: true,
      });
      const sprite = new THREE.Sprite(material);
      const img = texture.image as HTMLCanvasElement;
      const h = 24;
      sprite.scale.set((img.width / img.height) * h, h, 1);
      sprite.position.set(x, startY, z);
      sprite.renderOrder = 20;
      scene.add(sprite);
      popups.push({ sprite, texture, material, age: 0, duration: 1.15, startY });
    }

    // Dynamic Map Scenery (Islands, Safe Harbors & Sea-Gate Portals)
    const fallbackIslandGeo = new THREE.ConeGeometry(80, 26, 16);
    const fallbackIslandMat = new THREE.MeshStandardMaterial({ color: 0x566b46, roughness: 0.9 });
    sharedGeometries.push(fallbackIslandGeo);
    sharedMaterials.push(fallbackIslandMat);

    const mapGroup = new THREE.Group();
    scene.add(mapGroup);
    let currentMapId: MapId | null = null;
    let mapGeometries: THREE.BufferGeometry[] = [];
    let mapMaterials: THREE.Material[] = [];
    let mapTextures: THREE.Texture[] = [];
    const islandGroups = new Map<
      string,
      {
        root: THREE.Group;
        fallback: THREE.Mesh;
        assetId: ModelAssetId;
        scale: number;
        rotation: number;
        loaded: boolean;
      }
    >();
    const portalRings: THREE.Mesh[] = [];
    const surfRings: THREE.Mesh[] = [];
    let territoryRingMat: THREE.MeshBasicMaterial | null = null;
    let territoryLanternMat: THREE.MeshStandardMaterial | null = null;
    let territoryLabelSprite: THREE.Sprite | null = null;
    let territoryLabelTex: THREE.CanvasTexture | null = null;
    let territoryLabelMat: THREE.SpriteMaterial | null = null;
    let lastTerritoryLabelText = "";

    function clearMapScenery() {
      while (mapGroup.children.length > 0) mapGroup.remove(mapGroup.children[0]);
      islandGroups.clear();
      portalRings.length = 0;
      surfRings.length = 0;
      territoryRingMat = null;
      territoryLanternMat = null;
      territoryLabelSprite = null;
      if (territoryLabelTex) {
        territoryLabelTex.dispose();
        territoryLabelTex = null;
      }
      if (territoryLabelMat) {
        territoryLabelMat.dispose();
        territoryLabelMat = null;
      }
      lastTerritoryLabelText = "";
      for (const geo of mapGeometries) geo.dispose();
      for (const mat of mapMaterials) mat.dispose();
      for (const tex of mapTextures) tex.dispose();
      mapGeometries = [];
      mapMaterials = [];
      mapTextures = [];
    }

    function buildMapScenery(mapId: MapId) {
      clearMapScenery();
      currentMapId = mapId;
      const mapDef = MAPS[mapId];
      oceanMat.color.setHex(mapDef.waterTintHex);
      const deepBg = new THREE.Color(mapDef.waterTintHex).multiplyScalar(0.32);
      scene.background = deepBg;
      abyssMat.color.copy(deepBg);
      sunLight.color.setHex(
        mapId === "2-2" ? 0xdff2ff : mapId === "3-1" ? 0xffd9b0 : 0xfff1d2,
      );

      if (mapId === "2-2") {
        const floeGeo = new THREE.CylinderGeometry(28, 32, 3, 6);
        const floeMat = new THREE.MeshStandardMaterial({
          color: 0xe6f4fb,
          roughness: 0.72,
          metalness: 0.04,
        });
        const floeSpots: Array<[number, number, number]> = [
          [460, 140, 1.05],
          [960, 140, 0.85],
          [1380, 170, 1.2],
          [1450, 340, 0.78],
          [420, 700, 1.0],
          [720, 860, 1.1],
          [1100, 880, 0.9],
          [1410, 820, 1.15],
        ];
        for (let i = 0; i < floeSpots.length; i++) {
          const [fx, fz, fs] = floeSpots[i];
          const floe = new THREE.Mesh(floeGeo, floeMat);
          floe.position.set(fx, 0.45, fz);
          floe.scale.set(fs, 1, fs * 0.85);
          floe.rotation.y = i * 0.72;
          mapGroup.add(floe);
        }
        mapGeometries.push(floeGeo);
        mapMaterials.push(floeMat);
      }

      for (const island of mapDef.islands) {
        const root = new THREE.Group();
        root.position.set(island.x, 0, island.y);
        const islandScale = island.scale ?? 1;
        const islandRot = island.rotation ?? 0;

        // Pure organic shoreline — zero safe-zone circles and zero coastal surf rings
        const fallback = new THREE.Mesh(fallbackIslandGeo, fallbackIslandMat);
        fallback.position.y = 10;
        fallback.scale.setScalar(islandScale * 0.85);
        const islandAssetId: ModelAssetId = island.assetId;
        const cachedTown = registry.getCached(islandAssetId);
        let loaded = false;
        if (cachedTown) {
          const clone = cachedTown.clone(true);
          clone.scale.setScalar(islandScale);
          clone.rotation.y = islandRot;
          mapMaterials.push(...enhanceModelForGpu(clone, true));
          root.add(clone);
          loaded = true;
        } else {
          root.add(fallback);
        }

        if (island.safeZoneRadius > 0 && island.name) {
          const labelTex = createLabelTexture(`${island.name} · Safe Harbor`, "harbor");
          const labelMat = new THREE.SpriteMaterial({ map: labelTex, depthTest: false });
          const label = new THREE.Sprite(labelMat);
          const img = labelTex.image as HTMLCanvasElement;
          const lh = 28;
          label.scale.set((img.width / img.height) * lh, lh, 1);
          label.position.set(0, 128, 0);
          label.renderOrder = 9;
          root.add(label);
          mapTextures.push(labelTex);
          mapMaterials.push(labelMat);
        }

        mapGroup.add(root);
        islandGroups.set(island.id, {
          root,
          fallback,
          assetId: islandAssetId,
          scale: islandScale,
          rotation: islandRot,
          loaded,
        });
      }

      for (const portal of mapDef.portals) {
        const root = new THREE.Group();
        root.position.set(portal.x, 0, portal.y);

        const outerGeo = new THREE.RingGeometry(portal.radius - 6, portal.radius, 40);
        outerGeo.rotateX(-Math.PI / 2);
        const outerMat = new THREE.MeshBasicMaterial({
          color: 0x6fdbf0,
          transparent: true,
          opacity: 0.85,
          side: THREE.DoubleSide,
        });
        const outerRing = new THREE.Mesh(outerGeo, outerMat);
        outerRing.position.y = 0.6;
        root.add(outerRing);
        portalRings.push(outerRing);

        const innerGeo = new THREE.CircleGeometry(portal.radius - 8, 32);
        innerGeo.rotateX(-Math.PI / 2);
        const innerMat = new THREE.MeshBasicMaterial({
          color: 0x20a4c4,
          transparent: true,
          opacity: 0.28,
          side: THREE.DoubleSide,
        });
        const innerDisc = new THREE.Mesh(innerGeo, innerMat);
        innerDisc.position.y = 0.5;
        root.add(innerDisc);

        const labelTex = createLabelTexture(portal.label, "portal");
        const labelMat = new THREE.SpriteMaterial({ map: labelTex, depthTest: false });
        const label = new THREE.Sprite(labelMat);
        const img = labelTex.image as HTMLCanvasElement;
        const lh = 24;
        label.scale.set((img.width / img.height) * lh, lh, 1);
        label.position.set(0, 44, 0);
        label.renderOrder = 11;
        root.add(label);

        mapGeometries.push(outerGeo, innerGeo);
        mapMaterials.push(outerMat, innerMat, labelMat);
        mapTextures.push(labelTex);
        mapGroup.add(root);
      }

      if (mapDef.territory) {
        const t = mapDef.territory;
        const root = new THREE.Group();
        root.position.set(t.x, 0, t.y);

        const capGeo = new THREE.RingGeometry(t.captureRadius - 5, t.captureRadius, 56);
        capGeo.rotateX(-Math.PI / 2);
        territoryRingMat = new THREE.MeshBasicMaterial({
          color: 0xf1d082,
          transparent: true,
          opacity: 0.7,
          side: THREE.DoubleSide,
        });
        const capRing = new THREE.Mesh(capGeo, territoryRingMat);
        capRing.position.y = 0.52;
        root.add(capRing);

        const baseGeo = new THREE.CylinderGeometry(14, 18, 12, 8);
        const baseMat = new THREE.MeshStandardMaterial({ color: 0x6b6458, roughness: 0.85 });
        const base = new THREE.Mesh(baseGeo, baseMat);
        base.position.y = 5;
        root.add(base);

        const towerGeo = new THREE.CylinderGeometry(6, 10, 34, 8);
        const towerMat = new THREE.MeshStandardMaterial({
          color: 0xb89352,
          roughness: 0.45,
          metalness: 0.55,
        });
        const tower = new THREE.Mesh(towerGeo, towerMat);
        tower.position.y = 26;
        root.add(tower);

        const lanternGeo = new THREE.SphereGeometry(7.5, 12, 12);
        territoryLanternMat = new THREE.MeshStandardMaterial({
          color: 0xf7de9e,
          emissive: 0xd49a2a,
          emissiveIntensity: 0.9,
          roughness: 0.25,
        });
        const lantern = new THREE.Mesh(lanternGeo, territoryLanternMat);
        lantern.position.y = 46;
        root.add(lantern);

        const initialText = `${t.name} · Unclaimed`;
        lastTerritoryLabelText = initialText;
        territoryLabelTex = createLabelTexture(initialText, "harbor");
        territoryLabelMat = new THREE.SpriteMaterial({
          map: territoryLabelTex,
          depthTest: false,
        });
        territoryLabelSprite = new THREE.Sprite(territoryLabelMat);
        applyLabelScale(territoryLabelSprite, territoryLabelTex, 26);
        territoryLabelSprite.position.set(0, 70, 0);
        territoryLabelSprite.renderOrder = 12;
        root.add(territoryLabelSprite);

        mapGeometries.push(capGeo, baseGeo, towerGeo, lanternGeo);
        mapMaterials.push(territoryRingMat, baseMat, towerMat, territoryLanternMat);
        mapGroup.add(root);
      }
    }

    const registry = new ModelRegistry();
    buildMapScenery("1-1");

    // Fallback blockout geometries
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
    const shadowGeo = new THREE.PlaneGeometry(58, 72);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowTex = createShipShadowTexture();
    const rippleGeo = new THREE.PlaneGeometry(52, 52);
    rippleGeo.rotateX(-Math.PI / 2);
    const rippleTex = createWaterRippleTexture();
    sharedTextures.push(shadowTex, rippleTex);

    const serpentFallbackGeo = new THREE.TorusKnotGeometry(9, 2.8, 32, 6, 2, 3);
    serpentFallbackGeo.translate(0, 8, 0);

    const ownHullMat = new THREE.MeshStandardMaterial({ color: 0x8f6232, roughness: 0.72 });
    const otherHullMat = new THREE.MeshStandardMaterial({ color: 0x5c3e26, roughness: 0.78 });
    const npcHullMat = new THREE.MeshStandardMaterial({ color: 0x2e2119, roughness: 0.8 });
    const deckMat = new THREE.MeshStandardMaterial({ color: 0xb99260, roughness: 0.85 });
    const ownSailMat = new THREE.MeshStandardMaterial({ color: 0xf7e6be, roughness: 0.68 });
    const otherSailMat = new THREE.MeshStandardMaterial({ color: 0xd6e6e1, roughness: 0.74 });
    const npcSailMat = new THREE.MeshStandardMaterial({ color: 0x5d2520, roughness: 0.76 });
    const serpentFallbackMat = new THREE.MeshStandardMaterial({ color: 0x1e6b43, roughness: 0.45 });
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    const rippleMat = new THREE.MeshBasicMaterial({
      map: rippleTex,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    });

    sharedGeometries.push(hullGeo, deckGeo, mastGeo, sailGeo, shadowGeo, rippleGeo, serpentFallbackGeo);
    sharedMaterials.push(
      ownHullMat,
      otherHullMat,
      npcHullMat,
      deckMat,
      ownSailMat,
      otherSailMat,
      npcSailMat,
      serpentFallbackMat,
      shadowMat,
      rippleMat,
    );

    function createBlockoutHull(variant: "own" | "other" | "npc"): THREE.Group {
      const hull = new THREE.Group();
      hull.scale.setScalar(1.25);
      const rig = new THREE.Group();
      rig.name = "RigMain_Fallback";
      rig.add(
        new THREE.Mesh(mastGeo, deckMat),
        new THREE.Mesh(
          sailGeo,
          variant === "own" ? ownSailMat : variant === "npc" ? npcSailMat : otherSailMat,
        ),
      );
      hull.add(
        new THREE.Mesh(
          hullGeo,
          variant === "own" ? ownHullMat : variant === "npc" ? npcHullMat : otherHullMat,
        ),
        new THREE.Mesh(deckGeo, deckMat),
        rig,
      );
      return hull;
    }

    function extractRigNodes(group: THREE.Group): {
      foreRigNodes: THREE.Object3D[];
      mainRigNodes: MainRigNode[];
    } {
      const foreRigNodes: THREE.Object3D[] = [];
      const mainRigNodes: MainRigNode[] = [];
      group.traverse(child => {
        if (child.name === "RigFore_Group") {
          foreRigNodes.push(child);
        } else if (/^RigMain_Group_\d+$/.test(child.name) || child.name === "RigMain_Fallback") {
          mainRigNodes.push({
            node: child,
            baseRotX: child.rotation.x,
            baseRotZ: child.rotation.z,
            baseScaleY: child.scale.y,
          });
        }
      });
      return { foreRigNodes, mainRigNodes };
    }

    function applyHullDamageVisuals(
      view: {
        foreRigNodes: THREE.Object3D[];
        mainRigNodes: MainRigNode[];
        shadow: THREE.Mesh;
        baseShadowScale: number;
        damageStage: HullDamageStage;
      },
      stage: HullDamageStage,
    ) {
      if (view.damageStage === stage) return;
      view.damageStage = stage;
      for (const fore of view.foreRigNodes) {
        fore.visible = stage !== "demasted";
      }
      for (const entry of view.mainRigNodes) {
        if (stage === "demasted") {
          entry.node.rotation.z = entry.baseRotZ + 0.64;
          entry.node.rotation.x = entry.baseRotX + 0.22;
          entry.node.scale.y = entry.baseScaleY * 0.7;
        } else if (stage === "damaged") {
          entry.node.rotation.z = entry.baseRotZ + 0.09;
          entry.node.rotation.x = entry.baseRotX;
          entry.node.scale.y = entry.baseScaleY * 0.94;
        } else {
          entry.node.rotation.z = entry.baseRotZ;
          entry.node.rotation.x = entry.baseRotX;
          entry.node.scale.y = entry.baseScaleY;
        }
      }
      const sMult = stage === "demasted" ? 0.66 : stage === "damaged" ? 0.9 : 1.0;
      view.shadow.scale.setScalar(view.baseShadowScale * sMult);
    }

    function applyLabelScale(label: THREE.Sprite, texture: THREE.CanvasTexture, height = 28) {
      const img = texture.image as HTMLCanvasElement;
      label.scale.set((img.width / img.height) * height, height, 1);
    }

    const shipViews = new Map<string, ShipView>();
    const npcViews = new Map<string, NpcView>();
    const monsterViews = new Map<string, MonsterView>();
    const towerViews = new Map<string, TowerView>();
    const mineViews = new Map<string, MineView>();
    let entityCounter = 0;
    let active = true;

    function toShipAssetId(raw: string): ModelAssetId {
      if (raw === "ship_corvette" || raw === "ship_frigate" || raw === "ship_dreadnought") {
        return raw;
      }
      return "ship_cutter";
    }

    function toNpcAssetId(raw: string): ModelAssetId {
      if (raw === "boss_adelheid") return "boss_adelheid";
      if (raw === "ship_frigate") return "ship_frigate";
      return "npc_raider";
    }

    function toMonsterAssetId(raw: string): ModelAssetId {
      if (raw === "monster_octopod" || raw === "monster_leviathan") return raw;
      return "monster_serpent";
    }

    function formatShipLabel(name: string, guildTag: string, own: boolean): string {
      const prefix = guildTag ? `[${guildTag}] ` : "";
      return `${prefix}${name}${own ? " · You" : ""}`;
    }

    function attachShipModel(view: ShipView, prototype: THREE.Group, assetId: ModelAssetId) {
      const { group, ownedMaterials } = registry.cloneShipAsset(prototype, view.own);
      view.root.remove(view.hull);
      for (const mat of view.modelMaterials) mat.dispose();
      view.hull = group;
      view.hull.rotation.y = view.yaw;
      view.modelMaterials = ownedMaterials;
      view.usingGlb = true;
      view.assetId = assetId;
      const rigs = extractRigNodes(group);
      view.foreRigNodes = rigs.foreRigNodes;
      view.mainRigNodes = rigs.mainRigNodes;
      view.baseShadowScale =
        assetId === "ship_dreadnought" ? 1.32 : assetId === "ship_frigate" ? 1.16 : 1.0;
      const targetStage = getHullDamageStage(view.lastHp, view.lastMaxHp);
      view.damageStage = "normal";
      applyHullDamageVisuals(view, targetStage);
      view.shadow.scale.setScalar(
        view.baseShadowScale * (targetStage === "demasted" ? 0.66 : targetStage === "damaged" ? 0.9 : 1.0),
      );
      view.root.add(view.hull);
    }

    function attachNpcModel(view: NpcView, prototype: THREE.Group) {
      const { group, ownedMaterials } = registry.cloneNpcAsset(prototype, view.tier);
      view.root.remove(view.hull);
      for (const mat of view.modelMaterials) mat.dispose();
      view.hull = group;
      view.hull.rotation.y = view.yaw;
      view.modelMaterials = ownedMaterials;
      view.usingGlb = true;
      const rigs = extractRigNodes(group);
      view.foreRigNodes = rigs.foreRigNodes;
      view.mainRigNodes = rigs.mainRigNodes;
      view.baseShadowScale = view.tier >= 3 ? 1.42 : view.tier >= 2 ? 1.12 : 0.94;
      const targetStage = getHullDamageStage(view.lastHp, view.lastMaxHp);
      view.damageStage = "normal";
      applyHullDamageVisuals(view, targetStage);
      view.shadow.scale.setScalar(
        view.baseShadowScale * (targetStage === "demasted" ? 0.66 : targetStage === "damaged" ? 0.9 : 1.0),
      );
      view.root.add(view.hull);
    }

    function attachMonsterModel(view: MonsterView, prototype: THREE.Group) {
      const { group, ownedMaterials } = registry.cloneMonsterAsset(prototype);
      view.root.remove(view.body);
      for (const mat of view.modelMaterials) mat.dispose();
      view.body = group;
      view.body.rotation.y = view.yaw;
      view.modelMaterials = ownedMaterials;
      view.usingGlb = true;
      view.root.add(view.body);
    }

    function createShipView(
      name: string,
      guildTag: string,
      own: boolean,
      x: number,
      z: number,
      hp: number,
      maxHp: number,
      vp: number,
      maxVp: number,
      assetId: ModelAssetId,
    ): ShipView {
      const root = new THREE.Group();
      root.position.set(x, 0, z);

      const shadow = new THREE.Mesh(shadowGeo, shadowMat);
      shadow.position.set(11, 0.22, -13);
      const baseShadowScale =
        assetId === "ship_dreadnought" ? 1.32 : assetId === "ship_frigate" ? 1.16 : 1.0;
      shadow.scale.setScalar(baseShadowScale);
      root.add(shadow);

      let ownRing: THREE.Mesh | null = null;
      if (own) {
        ownRing = new THREE.Mesh(ownRingGeo, ownRingMat);
        ownRing.position.y = 0.42;
        root.add(ownRing);
      }

      const hull = createBlockoutHull(own ? "own" : "other");
      const fallbackRigs = extractRigNodes(hull);
      root.add(hull);

      const displayText = formatShipLabel(name, guildTag, own);
      const labelTexture = createLabelTexture(
        displayText,
        own ? "own" : "other",
        maxHp > 0 ? hp / maxHp : 1,
        maxVp > 0 ? vp / maxVp : undefined,
      );
      const labelMaterial = new THREE.SpriteMaterial({ map: labelTexture, depthTest: false });
      const label = new THREE.Sprite(labelMaterial);
      applyLabelScale(label, labelTexture, 28);
      label.position.set(0, 6, 30);
      label.renderOrder = 10;
      root.add(label);

      scene.add(root);

      const view: ShipView = {
        root,
        hull,
        shadow,
        baseShadowScale,
        foreRigNodes: fallbackRigs.foreRigNodes,
        mainRigNodes: fallbackRigs.mainRigNodes,
        damageStage: "normal",
        ownRing,
        label,
        labelTexture,
        labelMaterial,
        modelMaterials: [],
        usingGlb: false,
        assetId,
        own,
        phase: entityCounter++ * 1.7,
        yaw: Math.PI / 2,
        wakeTimer: 0,
        fireTimer: 0,
        lastHp: Math.round(hp),
        lastMaxHp: Math.round(maxHp),
        lastVp: Math.round(vp),
        lastMaxVp: Math.round(maxVp),
        name,
        guildTag,
        spawnAge: own ? 1 : 0,
      };
      const cachedShip = registry.getCached(assetId);
      if (cachedShip) attachShipModel(view, cachedShip, assetId);
      else applyHullDamageVisuals(view, getHullDamageStage(hp, maxHp));
      return view;
    }

    function createTowerView(
      towerType: string,
      guildTag: string,
      x: number,
      z: number,
      hp: number,
      maxHp: number,
    ): TowerView {
      const root = new THREE.Group();
      root.position.set(x, 0, z);
      const roofColor =
        towerType === "defensive" ? 0x3b86c4 : towerType === "offensive" ? 0xc43b3b : 0xd4a23b;
      const baseGeo = new THREE.CylinderGeometry(11, 14, 10, 8);
      const baseMat = new THREE.MeshStandardMaterial({ color: 0x5d5852, roughness: 0.9 });
      const bodyGeo = new THREE.CylinderGeometry(8.5, 10.5, 22, 8);
      const bodyMat = new THREE.MeshStandardMaterial({ color: 0x8b6e4e, roughness: 0.8 });
      const roofGeo = new THREE.ConeGeometry(11, 11, 8);
      const roofMat = new THREE.MeshStandardMaterial({ color: roofColor, roughness: 0.45, metalness: 0.35 });
      const base = new THREE.Mesh(baseGeo, baseMat);
      base.position.y = 4;
      const body = new THREE.Mesh(bodyGeo, bodyMat);
      body.position.y = 18;
      const roof = new THREE.Mesh(roofGeo, roofMat);
      roof.position.y = 33;
      root.add(base, body, roof);

      const labelText = `${guildTag ? `[${guildTag}] ` : ""}${towerType.toUpperCase()} TOWER`;
      const labelTexture = createLabelTexture(labelText, "npc", maxHp > 0 ? hp / maxHp : 1);
      const labelMaterial = new THREE.SpriteMaterial({ map: labelTexture, depthTest: false });
      const label = new THREE.Sprite(labelMaterial);
      applyLabelScale(label, labelTexture, 24);
      label.position.set(0, 48, 0);
      label.renderOrder = 11;
      root.add(label);

      scene.add(root);
      return {
        root,
        label,
        labelTexture,
        labelMaterial,
        towerMaterials: [baseMat, bodyMat, roofMat],
        towerGeometries: [baseGeo, bodyGeo, roofGeo],
        lastHp: Math.round(hp),
        lastMaxHp: Math.round(maxHp),
        towerType,
      };
    }

    function createMineView(x: number, z: number): MineView {
      const root = new THREE.Group();
      root.position.set(x, 0, z);
      const bodyGeo = new THREE.DodecahedronGeometry(6.5, 0);
      const bodyMat = new THREE.MeshStandardMaterial({
        color: 0x2c3036,
        roughness: 0.45,
        metalness: 0.75,
        emissive: 0x451b06,
        emissiveIntensity: 0.4,
      });
      const body = new THREE.Mesh(bodyGeo, bodyMat);
      body.position.y = 3.2;
      const ringGeo = new THREE.RingGeometry(14, 17, 24);
      ringGeo.rotateX(-Math.PI / 2);
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xffa62b,
        transparent: true,
        opacity: 0.65,
        side: THREE.DoubleSide,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.y = 0.45;
      root.add(body, ring);
      scene.add(root);
      return { root, ring, materials: [bodyMat, ringMat], geometries: [bodyGeo, ringGeo] };
    }

    function createNpcView(
      name: string,
      assetId: ModelAssetId,
      tier: number,
      aggressive: boolean,
      x: number,
      z: number,
      hp: number,
      maxHp: number,
    ): NpcView {
      const root = new THREE.Group();
      root.position.set(x, 0, z);

      const shadow = new THREE.Mesh(shadowGeo, shadowMat);
      shadow.position.set(11, 0.22, -13);
      const baseShadowScale = tier >= 3 ? 1.42 : tier >= 2 ? 1.12 : 0.94;
      shadow.scale.setScalar(baseShadowScale);
      root.add(shadow);

      const hostileRing = new THREE.Mesh(
        aggroRingGeo,
        aggressive ? aggroRingMat : passiveNpcRingMat,
      );
      if (tier >= 3) hostileRing.scale.set(1.55, 1.55, 1);
      hostileRing.position.y = 0.4;
      root.add(hostileRing);

      const hull = createBlockoutHull("npc");
      const fallbackRigs = extractRigNodes(hull);
      root.add(hull);

      const displayName = name;
      const labelTexture = createLabelTexture(
        displayName,
        tier >= 3 ? "boss" : aggressive ? "npc_aggro" : "npc",
        maxHp > 0 ? hp / maxHp : 1,
      );
      const labelMaterial = new THREE.SpriteMaterial({ map: labelTexture, depthTest: false });
      const label = new THREE.Sprite(labelMaterial);
      applyLabelScale(label, labelTexture, tier >= 3 ? 34 : 26);
      label.position.set(0, 6, tier >= 3 ? 38 : 30);
      label.renderOrder = 10;
      root.add(label);

      scene.add(root);

      const view: NpcView = {
        root,
        hull,
        shadow,
        baseShadowScale,
        foreRigNodes: fallbackRigs.foreRigNodes,
        mainRigNodes: fallbackRigs.mainRigNodes,
        damageStage: "normal",
        hostileRing,
        label,
        labelTexture,
        labelMaterial,
        modelMaterials: [],
        usingGlb: false,
        assetId,
        tier,
        name: displayName,
        phase: entityCounter++ * 1.3,
        yaw: Math.PI / 2,
        wakeTimer: 0,
        fireTimer: 0,
        lastHp: Math.round(hp),
        lastMaxHp: Math.round(maxHp),
        spawnAge: 0,
      };
      const cached = registry.getCached(assetId);
      if (cached) attachNpcModel(view, cached);
      else applyHullDamageVisuals(view, getHullDamageStage(hp, maxHp));
      return view;
    }

    function createMonsterView(
      name: string,
      assetId: ModelAssetId,
      x: number,
      z: number,
      hp: number,
      maxHp: number,
    ): MonsterView {
      const root = new THREE.Group();
      root.position.set(x, 0, z);

      const baseRippleScale =
        assetId === "monster_leviathan" ? 1.48 : assetId === "monster_octopod" ? 1.24 : 0.96;
      const shadow = new THREE.Mesh(shadowGeo, shadowMat);
      shadow.position.set(6, 0.2, -6);
      shadow.scale.setScalar(baseRippleScale * 0.72);
      root.add(shadow);

      const rippleA = new THREE.Mesh(rippleGeo, rippleMat);
      rippleA.position.y = 0.34;
      rippleA.scale.setScalar(baseRippleScale);
      const rippleB = new THREE.Mesh(rippleGeo, rippleMat);
      rippleB.position.y = 0.36;
      rippleB.scale.setScalar(baseRippleScale * 0.75);
      root.add(rippleA, rippleB);

      const body = new THREE.Group();
      body.add(new THREE.Mesh(serpentFallbackGeo, serpentFallbackMat));
      root.add(body);

      const labelTexture = createLabelTexture(name, "monster", maxHp > 0 ? hp / maxHp : 1);
      const labelMaterial = new THREE.SpriteMaterial({ map: labelTexture, depthTest: false });
      const label = new THREE.Sprite(labelMaterial);
      applyLabelScale(label, labelTexture, 26);
      label.position.set(0, 6, 26);
      label.renderOrder = 10;
      root.add(label);

      scene.add(root);

      const view: MonsterView = {
        root,
        body,
        rippleA,
        rippleB,
        baseRippleScale,
        wakeTimer: 0,
        label,
        labelTexture,
        labelMaterial,
        modelMaterials: [],
        usingGlb: false,
        assetId,
        name,
        phase: entityCounter++ * 2.1,
        yaw: 0,
        lastHp: Math.round(hp),
        lastMaxHp: Math.round(maxHp),
        spawnAge: 0,
      };
      const cached = registry.getCached(assetId);
      if (cached) attachMonsterModel(view, cached);
      return view;
    }

    function disposeView<
      T extends {
        root: THREE.Group;
        modelMaterials: THREE.Material[];
        labelTexture: THREE.CanvasTexture;
        labelMaterial: THREE.SpriteMaterial;
      },
    >(view: T) {
      scene.remove(view.root);
      for (const mat of view.modelMaterials) mat.dispose();
      view.labelTexture.dispose();
      view.labelMaterial.dispose();
    }

    // Load Blender-authored .glb models asynchronously (3 Safe Ports + 5 Wild Island variants)
    for (const townAsset of [
      "town_haven",
      "town_lantern",
      "town_frosthelm",
      "island_cay",
      "island_crag",
      "island_cove",
      "island_cliff",
      "island_twinpeak",
    ] as const) {
      void registry.load(townAsset).then(proto => {
        if (!active || !proto) return;
        for (const entry of islandGroups.values()) {
          if (entry.loaded || entry.assetId !== townAsset) continue;
          entry.root.remove(entry.fallback);
          const clone = proto.clone(true);
          clone.scale.setScalar(entry.scale);
          clone.rotation.y = entry.rotation;
          mapMaterials.push(...enhanceModelForGpu(clone, true));
          entry.root.add(clone);
          entry.loaded = true;
        }
      });
    }
    for (const shipAsset of [
      "ship_cutter",
      "ship_corvette",
      "ship_frigate",
      "ship_dreadnought",
    ] as const) {
      void registry.load(shipAsset).then(proto => {
        if (!active || !proto) return;
        for (const view of shipViews.values()) {
          if (view.assetId === shipAsset && !view.usingGlb) {
            attachShipModel(view, proto, shipAsset);
          }
        }
        for (const view of npcViews.values()) {
          if (view.assetId === shipAsset && !view.usingGlb) {
            attachNpcModel(view, proto);
          }
        }
      });
    }
    for (const npcAsset of ["npc_raider", "boss_adelheid"] as const) {
      void registry.load(npcAsset).then(proto => {
        if (!active || !proto) return;
        for (const view of npcViews.values()) {
          if (view.assetId === npcAsset && !view.usingGlb) attachNpcModel(view, proto);
        }
      });
    }
    for (const monsterAsset of [
      "monster_serpent",
      "monster_octopod",
      "monster_leviathan",
    ] as const) {
      void registry.load(monsterAsset).then(proto => {
        if (!active || !proto) return;
        for (const view of monsterViews.values()) {
          if (view.assetId === monsterAsset && !view.usingGlb) attachMonsterModel(view, proto);
        }
      });
    }

    const sinTheta = camHeight / Math.hypot(camHeight, camOffsetZ);
    function layout() {
      const width = Math.max(1, target!.clientWidth);
      const height = Math.max(1, target!.clientHeight);
      const aspect = width / height;
      // Frame a crisp tactical window (~10 coordinate cells wide at 1.0x) — never the whole 78x78 sea
      const maxHalfW = SEA.width / 2;
      const maxHalfH = (SEA.height * sinTheta) / 2;
      const viewHalfH = Math.min(maxHalfH, Math.min(440, maxHalfW / aspect));
      baseHalfH = viewHalfH;
      baseHalfW = Math.min(maxHalfW, baseHalfH * aspect);
      baseHalfH = baseHalfW / aspect;

      camera.left = -baseHalfW;
      camera.right = baseHalfW;
      camera.top = baseHalfH;
      camera.bottom = -baseHalfH;

      const coverZoomX = baseHalfW / (SEA.width / 2);
      const coverZoomZ = (baseHalfH / sinTheta) / (SEA.height / 2);
      const minEffectiveZoom = Math.max(
        MIN_ZOOM,
        Math.ceil(Math.max(coverZoomX, coverZoomZ) * 1000) / 1000,
      );
      minZoomRef.current = minEffectiveZoom;
      if (targetZoomRef.current < minEffectiveZoom) {
        targetZoomRef.current = minEffectiveZoom;
        setZoomLabel(`${minEffectiveZoom.toFixed(1)}×`);
      }
      if (camera.zoom < minEffectiveZoom) camera.zoom = minEffectiveZoom;

      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
    }

    const observer = new ResizeObserver(layout);
    observer.observe(target);
    layout();
    camera.zoom = Math.max(minZoomRef.current, clampedInitialZoom);
    camera.updateProjectionMatrix();

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const seaPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const hitPoint = new THREE.Vector3();

    function handlePointerDown(event: PointerEvent) {
      if (event.button !== 0) return;
      chartRef.current?.focus();
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      if (!raycaster.ray.intersectPlane(seaPlane, hitPoint)) return;

      const gx = hitPoint.x;
      const gz = hitPoint.z;
      const gameRoom = room.current;
      const state = gameRoom?.state;

      if (gameRoom && state) {
        // 1. Pick nearest targetable entity within 38 units
        let bestId: string | null = null;
        let bestDist = 38;

        for (const [id, npc] of state.npcs) {
          const d = Math.hypot(npc.x - gx, npc.y - gz);
          if (d < bestDist) {
            bestDist = d;
            bestId = formatTargetId("npc", id);
          }
        }
        for (const [id, monster] of state.monsters) {
          const d = Math.hypot(monster.x - gx, monster.y - gz);
          if (d < bestDist) {
            bestDist = d;
            bestId = formatTargetId("monster", id);
          }
        }
        for (const [id, tower] of state.towers ?? []) {
          const d = Math.hypot(tower.x - gx, tower.y - gz);
          if (d < bestDist) {
            bestDist = d;
            bestId = formatTargetId("tower", id);
          }
        }
        for (const [id, ship] of state.ships) {
          if (id === gameRoom.sessionId) continue;
          const d = Math.hypot(ship.x - gx, ship.y - gz);
          if (d < bestDist) {
            bestDist = d;
            bestId = formatTargetId("ship", id);
          }
        }
        if (bestId) {
          onSelectTarget(bestId);
          return;
        }

        // 2. Sail directly into clicked Sea-Gate Portal
        const activeMap = isValidMapId(state.mapId) ? MAPS[state.mapId] : MAPS["1-1"];
        for (const portal of activeMap.portals) {
          if (Math.hypot(portal.x - gx, portal.y - gz) <= portal.radius + 14) {
            const parsed = destination({ x: Math.round(portal.x), y: Math.round(portal.y) });
            if (parsed) onMove(parsed);
            return;
          }
        }

        // 3. Sail directly to clicked Drift Glitter
        for (const glitter of state.glitters.values()) {
          if (Math.hypot(glitter.x - gx, glitter.y - gz) <= 30) {
            const parsed = destination({ x: Math.round(glitter.x), y: Math.round(glitter.y) });
            if (parsed) onMove(parsed);
            return;
          }
        }
      }

      // 3. Fall back to open-water click-to-sail
      const parsed = destination({ x: Math.round(gx), y: Math.round(gz) });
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
    let lastRulerKey = "";
    let lastCoordBadge = "";

    renderer.setAnimationLoop(now => {
      const delta = Math.min(Math.max((now - lastTime) / 1000, 0), 0.1);
      lastTime = now;
      elapsed += delta;

      colorMap.offset.x = (colorMap.offset.x + delta * 0.014) % 1;
      colorMap.offset.y = (colorMap.offset.y + delta * 0.008) % 1;
      normalMap.offset.x = (normalMap.offset.x - delta * 0.012) % 1;
      normalMap.offset.y = (normalMap.offset.y + delta * 0.011) % 1;

      // Drain queued combat events into VFX
      const queued = combatEvents.current;
      if (queued.length > 0) {
        while (queued.length > 0) {
          const ev = queued.shift()!;
          if (ev.type === "shot") {
            spawnProjectile(ev.weapon, ev.fromX, ev.fromY, ev.toX, ev.toY, ev.ammoType);
            spawnSplash(ev.toX, ev.toY, "hit");
            if (ev.weapon === "cannon") {
              spawnSmoke(ev.toX, 16, ev.toY, 0xffffff, 0.75, 2.2, 0.45, 18);
            }
            if (ev.weapon === "harpoon") seaAudio.playHarpoon();
            else seaAudio.playCannon();
            if (ev.healed && ev.healed > 0) {
              spawnPopup(ev.toX, ev.toY, `+${ev.healed} HP`, "#56eb84", 66);
            } else {
              const vpNote = ev.vpDamage && ev.vpDamage > 0 ? ` (${ev.vpDamage} VP)` : "";
              const critNote = ev.crit ? " CRIT!" : "";
              spawnPopup(
                ev.toX,
                ev.toY,
                `-${ev.damage + (ev.vpDamage ?? 0)}${vpNote}${critNote}${ev.sunk ? "!" : ""}`,
                ev.crit ? "#ffe156" : ev.weapon === "harpoon" ? "#60f7be" : "#ff3528",
              );
            }
          } else if (ev.type === "action") {
            if (ev.itemId === "dragonfire_rocket" && ev.targetX !== undefined && ev.targetY !== undefined) {
              spawnProjectile("cannon", ev.x, ev.y, ev.targetX, ev.targetY, "incendiary_shot");
              spawnSplash(ev.targetX, ev.targetY, "hit");
              spawnFire(ev.targetX, 12, ev.targetY, 0xff5c1a, 1.45);
              spawnPopup(ev.targetX, ev.targetY, `Rocket! -${ev.value ?? 65}`, "#ff9438", 78);
            } else if (ev.itemId === "contact_mine_blast") {
              spawnSplash(ev.x, ev.y, "hit");
              spawnFire(ev.x, 10, ev.y, 0xffa62b, 1.55);
              spawnPopup(ev.x, ev.y, `Mine! -${ev.value ?? 75}`, "#ffbe3b", 76);
            } else if (ev.itemId === "emergency_patch") {
              spawnPopup(ev.x, ev.y, `Patch +${ev.value ?? 0} HP`, "#56eb84", 64);
            } else {
              spawnPopup(ev.x, ev.y, ev.itemId.replace("_", " ").toUpperCase(), "#ffe37a", 62);
            }
          } else if (ev.type === "board") {
            spawnSplash(ev.toX, ev.toY, "loot");
            seaAudio.playBoard();
            spawnPopup(
              ev.toX,
              ev.toY,
              `Boarded! -${ev.damage}`,
              "#ffd94e",
              78,
            );
          } else if (ev.type === "burn") {
            spawnSplash(ev.x, ev.y, "hit");
            spawnFire(ev.x + (Math.random() - 0.5) * 14, 10, ev.y + (Math.random() - 0.5) * 14, 0xff6a1a, 1.3);
            spawnFire(ev.x + (Math.random() - 0.5) * 10, 12, ev.y + (Math.random() - 0.5) * 10, 0xffc63b, 0.95);
            spawnPopup(ev.x, ev.y, `-${ev.damage} Burn${ev.sunk ? "!" : ""}`, "#ff8424", 72);
          } else if (ev.type === "loot") {
            spawnSplash(ev.x, ev.y, "loot");
            seaAudio.playLoot();
            const dbSuffix = ev.doubloons && ev.doubloons > 0 ? ` · +${ev.doubloons} Db` : "";
            const msg =
              ev.kind === "lockbox"
                ? `Lockbox! +${ev.gold}g${dbSuffix} · +5 AP`
                : ev.xp > 0
                  ? `+${ev.gold}g${dbSuffix} · +${ev.xp} XP`
                  : `+${ev.gold}g${dbSuffix}`;
            spawnPopup(ev.x, ev.y, msg, ev.kind === "lockbox" ? "#d99bff" : "#ffd94e", 56);
          } else if (ev.type === "repair") {
            seaAudio.playRepair();
            spawnPopup(ev.x, ev.y, `+${ev.healed} HP`, "#7ce087", 54);
          } else if (ev.type === "respawn") {
            spawnSplash(ev.x, ev.y, "hit");
            spawnPopup(ev.x, ev.y, "Respawned", "#f7de9e", 64);
          }
        }
      }

      const gameRoom = room.current;
      const state = gameRoom?.state;
      const activeMapId: MapId = state && isValidMapId(state.mapId) ? state.mapId : "1-1";
      if (currentMapId !== activeMapId) {
        buildMapScenery(activeMapId);
      }
      const portalPulse = 1 + Math.sin(elapsed * 3.5) * 0.08;
      for (const ring of portalRings) ring.scale.set(portalPulse, 1, portalPulse);
      const surfPulse = 1 + Math.sin(elapsed * 2.1) * 0.035;
      for (const ring of surfRings) ring.scale.set(surfPulse, 1, surfPulse);

      const mapTerritory = MAPS[activeMapId].territory;
      if (mapTerritory && state && territoryLabelSprite && territoryLabelMat && territoryRingMat && territoryLanternMat) {
        const ownerText = state.territoryOwnerTag
          ? `[${state.territoryOwnerTag}] ${state.territoryOwnerName}`
          : "Unclaimed";
        const pct = Math.round((state.territoryProgress ?? 0) * 100);
        const capText =
          pct > 0 && state.territoryContenderTag
            ? ` · [${state.territoryContenderTag}] ${pct}%`
            : "";
        const nextText = `${mapTerritory.name} · ${ownerText}${capText}`;
        if (nextText !== lastTerritoryLabelText) {
          lastTerritoryLabelText = nextText;
          if (territoryLabelTex) territoryLabelTex.dispose();
          territoryLabelTex = createLabelTexture(nextText, "harbor");
          territoryLabelMat.map = territoryLabelTex;
          territoryLabelMat.needsUpdate = true;
          applyLabelScale(territoryLabelSprite, territoryLabelTex, 26);
        }
        const ringColor = pct > 0 ? 0xff9b4a : state.territoryOwnerTag ? 0x6fd47b : 0xf1d082;
        territoryRingMat.color.setHex(ringColor);
        territoryLanternMat.emissive.setHex(ringColor);
      }

      const ships = state?.ships;
      const npcs = state?.npcs;
      const monsters = state?.monsters;
      const glitters = state?.glitters;
      const towers = state?.towers;
      const mines = state?.mines;

      // Remove departed entities
      for (const [id, view] of shipViews) {
        if (!ships?.has(id)) {
          disposeView(view);
          shipViews.delete(id);
        }
      }
      for (const [id, view] of npcViews) {
        if (!npcs?.has(id)) {
          disposeView(view);
          npcViews.delete(id);
        }
      }
      for (const [id, view] of monsterViews) {
        if (!monsters?.has(id)) {
          disposeView(view);
          monsterViews.delete(id);
        }
      }
      for (const [id, view] of towerViews) {
        if (!towers?.has(id)) {
          scene.remove(view.root);
          view.labelTexture.dispose();
          view.labelMaterial.dispose();
          for (const mat of view.towerMaterials) mat.dispose();
          for (const geo of view.towerGeometries) geo.dispose();
          towerViews.delete(id);
        }
      }
      for (const [id, view] of mineViews) {
        if (!mines?.has(id)) {
          scene.remove(view.root);
          for (const mat of view.materials) mat.dispose();
          for (const geo of view.geometries) geo.dispose();
          mineViews.delete(id);
        }
      }

      if (towers) {
        for (const [id, tower] of towers) {
          let view = towerViews.get(id);
          if (!view) {
            view = createTowerView(
              tower.towerType,
              tower.guildTag,
              tower.x,
              tower.y,
              tower.hp,
              tower.maxHp,
            );
            towerViews.set(id, view);
          } else if (
            Math.round(tower.hp) !== view.lastHp ||
            Math.round(tower.maxHp) !== view.lastMaxHp
          ) {
            view.lastHp = Math.round(tower.hp);
            view.lastMaxHp = Math.round(tower.maxHp);
            view.labelTexture.dispose();
            const labelText = `${tower.guildTag ? `[${tower.guildTag}] ` : ""}${tower.towerType.toUpperCase()} TOWER`;
            view.labelTexture = createLabelTexture(
              labelText,
              "npc",
              tower.maxHp > 0 ? tower.hp / tower.maxHp : 1,
            );
            view.labelMaterial.map = view.labelTexture;
            view.labelMaterial.needsUpdate = true;
            applyLabelScale(view.label, view.labelTexture, 24);
          }
        }
      }

      if (mines) {
        for (const [id, mine] of mines) {
          let view = mineViews.get(id);
          if (!view) {
            view = createMineView(mine.x, mine.y);
            mineViews.set(id, view);
          }
          const pulse = 0.9 + Math.sin(elapsed * 5 + mine.x) * 0.14;
          view.ring.scale.set(pulse, 1, pulse);
        }
      }

      let ownShipVisible = false;
      let ownX = 840;
      let ownZ = 1380;
      let ownVision = 520;
      let hasOwn = false;
      let ownTargetId = "";
      const blend = Math.min(1, delta / 0.07);
      const localOwnShip = gameRoom ? ships?.get(gameRoom.sessionId) : undefined;
      if (localOwnShip) {
        ownX = localOwnShip.x;
        ownZ = localOwnShip.y;
        ownVision = Math.max(260, localOwnShip.visionRange || 520);
      }

      const applyEntityFade = (
        labelMat: THREE.SpriteMaterial,
        mats: THREE.Material[],
        ex: number,
        ez: number,
        spawnAge: number,
        isOwn: boolean,
      ) => {
        if (isOwn) {
          labelMat.opacity = 1;
          return;
        }
        const tSpawn = Math.min(1, spawnAge / 0.35);
        const dist = Math.hypot(ex - ownX, ez - ownZ);
        const edgeFade = dist <= ownVision - 65 ? 1 : Math.max(0.15, (ownVision + 25 - dist) / 90);
        const alpha = Math.max(0.05, Math.min(1, tSpawn * edgeFade));
        labelMat.opacity = alpha;
        for (const m of mats) {
          if (m instanceof THREE.MeshStandardMaterial) {
            if (alpha < 0.98) {
              m.transparent = true;
              m.opacity = alpha;
            } else if (m.transparent) {
              m.opacity = 1;
              m.transparent = false;
            }
          }
        }
      };

      // Update player ships
      if (ships && gameRoom) {
        for (const [id, ship] of ships) {
          const own = id === gameRoom.sessionId;
          const desiredAsset = toShipAssetId(ship.shipAssetId);
          let view = shipViews.get(id);
          if (!view) {
            view = createShipView(
              ship.name,
              ship.guildTag ?? "",
              own,
              ship.x,
              ship.y,
              ship.hp,
              ship.maxHp,
              ship.vp ?? 0,
              ship.maxVp ?? 0,
              desiredAsset,
            );
            shipViews.set(id, view);
          } else if (view.assetId !== desiredAsset || !view.usingGlb) {
            view.assetId = desiredAsset;
            const proto = registry.getCached(desiredAsset);
            if (proto) attachShipModel(view, proto, desiredAsset);
          }

          const currentTag = ship.guildTag ?? "";
          if (
            Math.round(ship.hp) !== view.lastHp ||
            Math.round(ship.maxHp) !== view.lastMaxHp ||
            Math.round(ship.vp ?? 0) !== view.lastVp ||
            Math.round(ship.maxVp ?? 0) !== view.lastMaxVp ||
            currentTag !== view.guildTag
          ) {
            view.lastHp = Math.round(ship.hp);
            view.lastMaxHp = Math.round(ship.maxHp);
            view.lastVp = Math.round(ship.vp ?? 0);
            view.lastMaxVp = Math.round(ship.maxVp ?? 0);
            view.guildTag = currentTag;
            view.labelTexture.dispose();
            view.labelTexture = createLabelTexture(
              formatShipLabel(view.name, view.guildTag, own),
              own ? "own" : "other",
              ship.maxHp > 0 ? ship.hp / ship.maxHp : 1,
              (ship.maxVp ?? 0) > 0 ? (ship.vp ?? 0) / ship.maxVp : undefined,
            );
            view.labelMaterial.map = view.labelTexture;
            view.labelMaterial.needsUpdate = true;
            applyLabelScale(view.label, view.labelTexture, 28);
          }

          const shipStage = getHullDamageStage(ship.hp, ship.maxHp);
          applyHullDamageVisuals(view, shipStage);

          if (ship.hp > 0 && shipStage !== "normal") {
            view.fireTimer += delta;
            const interval = shipStage === "demasted" ? 0.08 : 0.16;
            if (view.fireTimer >= interval) {
              view.fireTimer = 0;
              const jx = (Math.random() - 0.5) * 16;
              const jz = (Math.random() - 0.5) * 16;
              const flameScale = shipStage === "demasted" ? 1.35 : 0.9;
              spawnFire(
                view.root.position.x + jx,
                10,
                view.root.position.z + jz,
                Math.random() < 0.45 ? 0xffc63b : 0xff6a1a,
                flameScale + Math.random() * 0.4,
              );
              if (shipStage === "demasted" || Math.random() < 0.55) {
                spawnSmoke(view.root.position.x + jx, 18, view.root.position.z + jz, 0x3b3633, 0.55, 1.75, 0.92, 22);
              }
            }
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

          const shipList = shipStage === "demasted" ? 0.12 : shipStage === "damaged" ? 0.05 : 0;
          view.hull.rotation.y = view.yaw;
          view.hull.position.y = Math.sin(elapsed * 2.2 + view.phase) * 0.65;
          view.hull.rotation.z = Math.sin(elapsed * 1.8 + view.phase) * 0.04 + shipList;
          view.spawnAge += delta;
          applyEntityFade(
            view.labelMaterial,
            view.modelMaterials,
            view.root.position.x,
            view.root.position.z,
            view.spawnAge,
            own,
          );

          if (own) {
            hasOwn = true;
            ownX = view.root.position.x;
            ownZ = view.root.position.z;
            ownTargetId = ship.targetId;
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

      // Update NPC ships
      if (npcs) {
        for (const [id, npc] of npcs) {
          let view = npcViews.get(id);
          if (!view) {
            view = createNpcView(
              npc.name,
              toNpcAssetId(npc.assetId),
              npc.tier,
              npc.aggressive,
              npc.x,
              npc.y,
              npc.hp,
              npc.maxHp,
            );
            npcViews.set(id, view);
          }

          if (Math.round(npc.hp) !== view.lastHp || Math.round(npc.maxHp) !== view.lastMaxHp) {
            view.lastHp = Math.round(npc.hp);
            view.lastMaxHp = Math.round(npc.maxHp);
            view.labelTexture.dispose();
            view.labelTexture = createLabelTexture(
              view.name,
              npc.tier >= 3 ? "boss" : npc.aggressive ? "npc_aggro" : "npc",
              npc.maxHp > 0 ? npc.hp / npc.maxHp : 1,
            );
            view.labelMaterial.map = view.labelTexture;
            view.labelMaterial.needsUpdate = true;
            applyLabelScale(view.label, view.labelTexture, npc.tier >= 3 ? 34 : 26);
          }

          const npcStage = getHullDamageStage(npc.hp, npc.maxHp);
          applyHullDamageVisuals(view, npcStage);

          if (npc.hp > 0 && npcStage !== "normal") {
            view.fireTimer += delta;
            const interval = npcStage === "demasted" ? 0.09 : 0.16;
            if (view.fireTimer >= interval) {
              view.fireTimer = 0;
              const jx = (Math.random() - 0.5) * 16;
              const jz = (Math.random() - 0.5) * 16;
              const flameScale = npcStage === "demasted" ? 1.35 : 0.85;
              spawnFire(
                view.root.position.x + jx,
                10,
                view.root.position.z + jz,
                Math.random() < 0.4 ? 0xffc63b : 0xff6a1a,
                flameScale + Math.random() * 0.45,
              );
              if (npcStage === "demasted" || Math.random() < 0.55) {
                spawnSmoke(view.root.position.x + jx, 18, view.root.position.z + jz, 0x3b3633, 0.55, 1.75, 0.92, 22);
              }
            }
          }

          const moveDx = npc.destinationX - view.root.position.x;
          const moveDz = npc.destinationY - view.root.position.z;
          const dist = Math.hypot(moveDx, moveDz);
          view.root.position.x += (npc.x - view.root.position.x) * blend;
          view.root.position.z += (npc.y - view.root.position.z) * blend;

          if (dist > 2) {
            const targetYaw = Math.atan2(moveDx, moveDz);
            view.yaw += shortestAngleDiff(view.yaw, targetYaw) * Math.min(1, delta * 6);
            view.wakeTimer += delta;
            if (view.wakeTimer >= 0.19) {
              view.wakeTimer = 0;
              spawnWake(
                view.root.position.x - Math.sin(view.yaw) * 18,
                view.root.position.z - Math.cos(view.yaw) * 18,
              );
            }
          }
          const npcList = npcStage === "demasted" ? 0.12 : npcStage === "damaged" ? 0.05 : 0;
          view.hull.rotation.y = view.yaw;
          view.hull.position.y = Math.sin(elapsed * 2.0 + view.phase) * 0.65;
          view.hull.rotation.z = Math.sin(elapsed * 1.6 + view.phase) * 0.045 + npcList;
          view.spawnAge += delta;
          applyEntityFade(
            view.labelMaterial,
            view.modelMaterials,
            view.root.position.x,
            view.root.position.z,
            view.spawnAge,
            false,
          );
        }
      }

      // Update Sea Monsters
      if (monsters) {
        for (const [id, monster] of monsters) {
          let view = monsterViews.get(id);
          if (!view) {
            view = createMonsterView(
              monster.name,
              toMonsterAssetId(monster.assetId),
              monster.x,
              monster.y,
              monster.hp,
              monster.maxHp,
            );
            monsterViews.set(id, view);
          }

          if (
            Math.round(monster.hp) !== view.lastHp ||
            Math.round(monster.maxHp) !== view.lastMaxHp
          ) {
            view.lastHp = Math.round(monster.hp);
            view.lastMaxHp = Math.round(monster.maxHp);
            view.labelTexture.dispose();
            view.labelTexture = createLabelTexture(
              monster.name,
              "monster",
              monster.maxHp > 0 ? monster.hp / monster.maxHp : 1,
            );
            view.labelMaterial.map = view.labelTexture;
            view.labelMaterial.needsUpdate = true;
            applyLabelScale(view.label, view.labelTexture, 28);
          }

          const moveDx = monster.destinationX - view.root.position.x;
          const moveDz = monster.destinationY - view.root.position.z;
          const dist = Math.hypot(moveDx, moveDz);
          view.root.position.x += (monster.x - view.root.position.x) * blend;
          view.root.position.z += (monster.y - view.root.position.z) * blend;

          if (dist > 2) {
            const targetYaw = Math.atan2(moveDx, moveDz);
            view.yaw += shortestAngleDiff(view.yaw, targetYaw) * Math.min(1, delta * 5);
            view.wakeTimer += delta;
            if (view.wakeTimer >= 0.24) {
              view.wakeTimer = 0;
              spawnWake(
                view.root.position.x - Math.sin(view.yaw) * 14,
                view.root.position.z - Math.cos(view.yaw) * 14,
              );
            }
          }
          view.body.rotation.y = view.yaw + Math.sin(elapsed * 2.4 + view.phase) * 0.1;
          const mScale =
            view.assetId === "monster_serpent" && monster.maxHp >= 170 ? 1.25 : 1.0;
          view.body.scale.setScalar(mScale);
          view.body.position.y = Math.sin(elapsed * 2.8 + view.phase) * 1.15 - 1.8;
          view.body.rotation.x = Math.sin(elapsed * 2.2 + view.phase) * 0.06;

          const ripA = 0.85 + ((elapsed * 0.55 + view.phase) % 1) * 0.45;
          const ripB = 0.85 + ((elapsed * 0.55 + view.phase + 0.5) % 1) * 0.45;
          view.rippleA.scale.setScalar(view.baseRippleScale * ripA);
          view.rippleB.scale.setScalar(view.baseRippleScale * ripB);
          view.spawnAge += delta;
          applyEntityFade(
            view.labelMaterial,
            view.modelMaterials,
            view.root.position.x,
            view.root.position.z,
            view.spawnAge,
            false,
          );
        }
      }

      // Target lock reticle & weapon range ring
      let lockPos: Point | null = null;
      let lockKind: "ship" | "npc" | "monster" | "tower" | null = null;
      if (hasOwn && ownTargetId) {
        const parsed = parseTargetId(ownTargetId);
        if (parsed) {
          lockKind = parsed.kind;
          if (parsed.kind === "npc") {
            const v = npcViews.get(parsed.entityId);
            if (v) lockPos = { x: v.root.position.x, y: v.root.position.z };
          } else if (parsed.kind === "monster") {
            const v = monsterViews.get(parsed.entityId);
            if (v) lockPos = { x: v.root.position.x, y: v.root.position.z };
          } else if (parsed.kind === "tower") {
            const v = towerViews.get(parsed.entityId);
            if (v) lockPos = { x: v.root.position.x, y: v.root.position.z };
          } else {
            const v = shipViews.get(parsed.entityId);
            if (v) lockPos = { x: v.root.position.x, y: v.root.position.z };
          }
        }
      }
      if (lockPos && lockKind) {
        const pulse = 1 + Math.sin(elapsed * 5.5) * 0.08;
        targetLockRing.visible = true;
        targetLockRing.position.set(lockPos.x, 0.58, lockPos.y);
        targetLockRing.scale.set(pulse, 1, pulse);
        targetLockRing.rotation.y = elapsed * 0.55;
        targetLockMat.color.setHex(lockKind === "monster" ? 0x6ff7c5 : 0xffe347);

        const r = lockKind === "monster" ? COMBAT.harpoonRange : COMBAT.cannonRange;
        rangeRing.visible = true;
        rangeRing.position.set(ownX, 0.36, ownZ);
        rangeRing.scale.set(r, 1, r);
        rangeRingMat.color.setHex(lockKind === "monster" ? 0x48c48c : 0xd8b46f);
      } else {
        targetLockRing.visible = false;
        rangeRing.visible = false;
      }

      // Update grounded floating timber salvage chests & Sunken Lockboxes
      let gIdx = 0;
      let lbIdx = 0;
      if (glitters) {
        for (const glitter of glitters.values()) {
          if (glitter.kind === "lockbox") {
            if (lbIdx >= GLITTER_POOL_SIZE) continue;
            const bob = 4.2 + Math.sin(elapsed * 2.2 + lbIdx) * 1.1;
            tempPos.set(glitter.x, bob, glitter.y);
            tempEuler.set(
              Math.sin(elapsed * 1.5 + lbIdx) * 0.12,
              lbIdx * 0.8 + Math.sin(elapsed * 0.45 + lbIdx) * 0.25,
              Math.cos(elapsed * 1.3 + lbIdx) * 0.1,
            );
            tempQuat.setFromEuler(tempEuler);
            tempScale.set(1, 1, 1);
            tempMatrix.compose(tempPos, tempQuat, tempScale);
            lockboxMesh.setMatrixAt(lbIdx, tempMatrix);

            const hpulse = 1.05 + Math.sin(elapsed * 3.0 + lbIdx) * 0.2;
            tempPos.set(glitter.x, 0.36, glitter.y);
            tempQuat.identity();
            tempScale.set(hpulse, 1, hpulse);
            tempMatrix.compose(tempPos, tempQuat, tempScale);
            lockboxHaloMesh.setMatrixAt(lbIdx, tempMatrix);
            lbIdx++;
            continue;
          }
          if (gIdx >= GLITTER_POOL_SIZE) continue;
          const bob = 3.2 + Math.sin(elapsed * 2.6 + gIdx) * 0.9;
          const s = glitter.kind === "wreck" ? 1.25 : 0.95;
          tempPos.set(glitter.x, bob, glitter.y);
          tempEuler.set(
            Math.sin(elapsed * 1.8 + gIdx) * 0.1,
            gIdx * 1.1 + Math.sin(elapsed * 0.5 + gIdx) * 0.2,
            Math.cos(elapsed * 1.5 + gIdx) * 0.08,
          );
          tempQuat.setFromEuler(tempEuler);
          tempScale.set(s, s, s);
          tempMatrix.compose(tempPos, tempQuat, tempScale);
          glitterMesh.setMatrixAt(gIdx, tempMatrix);

          const gpulse = (glitter.kind === "wreck" ? 1.22 : 0.92) + Math.sin(elapsed * 3.4 + gIdx) * 0.18;
          tempPos.set(glitter.x, 0.36, glitter.y);
          tempQuat.identity();
          tempScale.set(gpulse, 1, gpulse);
          tempMatrix.compose(tempPos, tempQuat, tempScale);
          glitterHaloMesh.setMatrixAt(gIdx, tempMatrix);
          gIdx++;
        }
      }
      for (let i = gIdx; i < GLITTER_POOL_SIZE; i++) {
        glitterMesh.setMatrixAt(i, hiddenMatrix);
        glitterHaloMesh.setMatrixAt(i, hiddenMatrix);
      }
      for (let i = lbIdx; i < GLITTER_POOL_SIZE; i++) {
        lockboxMesh.setMatrixAt(i, hiddenMatrix);
        lockboxHaloMesh.setMatrixAt(i, hiddenMatrix);
      }
      glitterMesh.instanceMatrix.needsUpdate = true;
      glitterHaloMesh.instanceMatrix.needsUpdate = true;
      lockboxMesh.instanceMatrix.needsUpdate = true;
      lockboxHaloMesh.instanceMatrix.needsUpdate = true;

      // Update projectiles
      let projDirty = false;
      for (let i = 0; i < PROJ_POOL_SIZE; i++) {
        const p = projPool[i];
        if (!p.active) continue;
        p.age += delta;
        projDirty = true;
        if (p.age >= p.duration) {
          p.active = false;
          cannonballMesh.setMatrixAt(i, hiddenMatrix);
          harpoonMesh.setMatrixAt(i, hiddenMatrix);
          continue;
        }
        const t = p.age / p.duration;
        const x = p.fromX + (p.toX - p.fromX) * t;
        const z = p.fromZ + (p.toZ - p.fromZ) * t;
        const arc = p.kind === "cannon" ? Math.sin(t * Math.PI) * 52 : Math.sin(t * Math.PI) * 14;
        const y = 12 + arc;
        if (p.kind === "cannon") {
          p.smokeAccum += delta;
          if (p.smokeAccum >= 0.045) {
            p.smokeAccum = 0;
            spawnSmoke(x, y, z, 0xeaf0f4, 0.45, 1.55, 0.72, 12);
          }
        }
        const yaw = Math.atan2(p.toX - p.fromX, p.toZ - p.fromZ);
        tempPos.set(x, y, z);
        tempEuler.set(0, yaw, 0);
        tempQuat.setFromEuler(tempEuler);
        tempScale.set(1, 1, 1);
        tempMatrix.compose(tempPos, tempQuat, tempScale);
        if (p.kind === "cannon") {
          cannonballMesh.setMatrixAt(i, tempMatrix);
          harpoonMesh.setMatrixAt(i, hiddenMatrix);
        } else {
          harpoonMesh.setMatrixAt(i, tempMatrix);
          cannonballMesh.setMatrixAt(i, hiddenMatrix);
        }
      }
      if (projDirty) {
        cannonballMesh.instanceMatrix.needsUpdate = true;
        harpoonMesh.instanceMatrix.needsUpdate = true;
      }

      // Update smoke & muzzle flash puffs
      let smokeDirty = false;
      let smokeColorDirty = false;
      tempQuat.identity();
      for (let i = 0; i < SMOKE_POOL_SIZE; i++) {
        const s = smokePool[i];
        if (!s.active) continue;
        s.age += delta;
        smokeDirty = true;
        if (s.age >= s.duration) {
          s.active = false;
          smokeMesh.setMatrixAt(i, hiddenMatrix);
          continue;
        }
        const t = s.age / s.duration;
        const sc = (s.startScale + (s.endScale - s.startScale) * t) * Math.max(0.05, 1 - t * 0.65);
        tempPos.set(s.x, s.y + s.vy * s.age, s.z);
        tempScale.setScalar(sc);
        tempMatrix.compose(tempPos, tempQuat, tempScale);
        smokeMesh.setMatrixAt(i, tempMatrix);
        tempColor.setHex(s.colorHex);
        smokeMesh.setColorAt(i, tempColor);
        smokeColorDirty = true;
      }
      if (smokeDirty) smokeMesh.instanceMatrix.needsUpdate = true;
      if (smokeColorDirty && smokeMesh.instanceColor) smokeMesh.instanceColor.needsUpdate = true;

      // Update hull fires
      let fireDirty = false;
      let fireColorDirty = false;
      for (let i = 0; i < FIRE_POOL_SIZE; i++) {
        const f = firePool[i];
        if (!f.active) continue;
        f.age += delta;
        fireDirty = true;
        if (f.age >= f.duration) {
          f.active = false;
          fireMesh.setMatrixAt(i, hiddenMatrix);
          continue;
        }
        const t = f.age / f.duration;
        const sc = f.startScale * (1 - t * 0.72);
        tempPos.set(f.x, f.y + f.vy * f.age, f.z);
        tempScale.set(sc, sc * 1.25, sc);
        tempMatrix.compose(tempPos, tempQuat, tempScale);
        fireMesh.setMatrixAt(i, tempMatrix);
        tempColor.setHex(f.colorHex);
        fireMesh.setColorAt(i, tempColor);
        fireColorDirty = true;
      }
      if (fireDirty) fireMesh.instanceMatrix.needsUpdate = true;
      if (fireColorDirty && fireMesh.instanceColor) fireMesh.instanceColor.needsUpdate = true;

      // Update splash bursts
      let splashDirty = false;
      for (let i = 0; i < SPLASH_POOL_SIZE; i++) {
        const s = splashPool[i];
        if (!s.active) continue;
        s.age += delta;
        splashDirty = true;
        if (s.age >= s.duration) {
          s.active = false;
          splashMesh.setMatrixAt(i, hiddenMatrix);
          continue;
        }
        const t = s.age / s.duration;
        const scale = 0.6 + t * 2.8;
        tempPos.set(s.x, 0.62, s.z);
        tempQuat.identity();
        tempScale.set(scale, 1, scale);
        tempMatrix.compose(tempPos, tempQuat, tempScale);
        splashMesh.setMatrixAt(i, tempMatrix);
      }
      if (splashDirty) splashMesh.instanceMatrix.needsUpdate = true;

      // Update floating popups
      for (let i = popups.length - 1; i >= 0; i--) {
        const pop = popups[i];
        pop.age += delta;
        if (pop.age >= pop.duration) {
          scene.remove(pop.sprite);
          pop.texture.dispose();
          pop.material.dispose();
          popups.splice(i, 1);
          continue;
        }
        const t = pop.age / pop.duration;
        pop.sprite.position.y = pop.startY + t * 34;
        pop.material.opacity = Math.max(0, 1 - t * t);
      }

      // Update wake trail
      let wakesDirty = false;
      tempQuat.identity();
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
      const targetZoom = Math.max(minZoomRef.current, targetZoomRef.current);
      const zoomBlend = Math.min(1, delta * 9);
      let projectionChanged = false;
      if (Math.abs(camera.zoom - targetZoom) > 0.002) {
        camera.zoom += (targetZoom - camera.zoom) * zoomBlend;
        if (Math.abs(camera.zoom - targetZoom) <= 0.002) camera.zoom = targetZoom;
        projectionChanged = true;
      }

      const stageW = Math.max(1, target.clientWidth);
      const stageH = Math.max(1, target.clientHeight);
      const visibleHalfW = baseHalfW / camera.zoom;
      const visibleHalfZ = baseHalfH / camera.zoom / sinTheta;
      const innerRatioX = Math.max(0.2, (stageW - PAN_BAR_PX * 2) / stageW);
      const innerRatioZ = Math.max(0.2, (stageH - PAN_BAR_PX * 2) / stageH);
      const innerHalfW = visibleHalfW * innerRatioX;
      const innerHalfZ = visibleHalfZ * innerRatioZ;
      const maxOffsetX = Math.max(0, SEA.width / 2 - innerHalfW);
      const maxOffsetZ = Math.max(0, SEA.height / 2 - innerHalfZ);
      const minFocusX = centerX - maxOffsetX;
      const maxFocusX = centerX + maxOffsetX;
      const minFocusZ = centerZ - maxOffsetZ;
      const maxFocusZ = centerZ + maxOffsetZ;

      const freeCam = freeCameraRef.current;
      const panDir = panDirRef.current;
      let desiredX = centerX;
      let desiredZ = centerZ;
      if (freeCam.active) {
        if (panDir.x !== 0 || panDir.z !== 0) {
          freeCam.x += panDir.x * 740 * delta;
          freeCam.z += panDir.z * 740 * delta;
        }
        freeCam.x = Math.max(minFocusX, Math.min(maxFocusX, freeCam.x));
        freeCam.z = Math.max(minFocusZ, Math.min(maxFocusZ, freeCam.z));
        desiredX = freeCam.x;
        desiredZ = freeCam.z;
      } else if (hasOwn) {
        desiredX = Math.max(minFocusX, Math.min(maxFocusX, ownX));
        desiredZ = Math.max(minFocusZ, Math.min(maxFocusZ, ownZ));
        freeCam.x = desiredX;
        freeCam.z = desiredZ;
      } else {
        desiredX = Math.max(minFocusX, Math.min(maxFocusX, 1150));
        desiredZ = Math.max(minFocusZ, Math.min(maxFocusZ, 1150));
        freeCam.x = desiredX;
        freeCam.z = desiredZ;
      }

      const camBlend = Math.min(1, delta * (freeCam.active ? 10 : 6));
      focusX += (desiredX - focusX) * camBlend;
      focusZ += (desiredZ - focusZ) * camBlend;
      focusX = Math.max(minFocusX, Math.min(maxFocusX, focusX));
      focusZ = Math.max(minFocusZ, Math.min(maxFocusZ, focusZ));
      camera.position.set(focusX, camHeight, focusZ + camOffsetZ);
      camera.lookAt(focusX, 0, focusZ);
      if (projectionChanged) camera.updateProjectionMatrix();

      // Track dynamic shadow frustum + GPU Fog-of-War uniforms
      sunLight.position.set(focusX + 540, 1180, focusZ + 440);
      sunLight.target.position.set(focusX, 0, focusZ);
      sunLight.target.updateMatrixWorld();
      fowUniforms.uVisionPos.value.lerp(
        tempPos.set(hasOwn ? ownX : 1150, 0, hasOwn ? ownZ : 1150),
        Math.min(1, delta * 10),
      );
      fowUniforms.uVisionRadius.value += (ownVision - fowUniforms.uVisionRadius.value) * Math.min(1, delta * 8);

      // Update live camera-viewport rectangle inside the Minimap (zero React re-renders)
      const visW = innerHalfW * 2;
      const visH = innerHalfZ * 2;
      const minVisX = focusX - innerHalfW;
      const maxVisX = focusX + innerHalfW;
      const minVisZ = focusZ - innerHalfZ;
      const maxVisZ = focusZ + innerHalfZ;

      const rectEl = viewportRefHolder.current?.current;
      if (rectEl) {
        const clampedW = Math.min(SEA.width, visW);
        const clampedH = Math.min(SEA.height, visH);
        const vx = Math.max(0, Math.min(SEA.width - clampedW, focusX - clampedW / 2));
        const vz = Math.max(0, Math.min(SEA.height - clampedH, focusZ - clampedH / 2));
        rectEl.setAttribute("x", vx.toFixed(1));
        rectEl.setAttribute("y", vz.toFixed(1));
        rectEl.setAttribute("width", clampedW.toFixed(1));
        rectEl.setAttribute("height", clampedH.toFixed(1));
      }

      // Update live 2D-canvas Top & Left coordinate border rulers (zero React re-renders)
      const ownCol = hasOwn
        ? Math.max(0, Math.min(Math.floor(SEA.width / RULER_CELL_SIZE) - 1, Math.floor(ownX / RULER_CELL_SIZE)))
        : -1;
      const ownRow = hasOwn
        ? Math.max(0, Math.min(Math.floor(SEA.height / RULER_CELL_SIZE) - 1, Math.floor(ownZ / RULER_CELL_SIZE)))
        : -1;
      const topCanvas = topRulerRef.current;
      const leftCanvas = leftRulerRef.current;
      const topW = topCanvas?.clientWidth ?? 0;
      const topH = topCanvas?.clientHeight ?? 0;
      const leftW = leftCanvas?.clientWidth ?? 0;
      const leftH = leftCanvas?.clientHeight ?? 0;
      const rulerKey = `${Math.round(minVisX * 2)}:${Math.round(maxVisX * 2)}:${Math.round(minVisZ * 2)}:${Math.round(maxVisZ * 2)}:${ownCol}:${ownRow}:${topW}:${leftH}`;
      if (rulerKey !== lastRulerKey && topCanvas && leftCanvas && topW > 0 && leftH > 0) {
        lastRulerKey = rulerKey;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);

        if (topCanvas.width !== Math.round(topW * dpr) || topCanvas.height !== Math.round(topH * dpr)) {
          topCanvas.width = Math.round(topW * dpr);
          topCanvas.height = Math.round(topH * dpr);
        }
        const rulerMinX = minVisX;
        const rulerMaxX = maxVisX;
        const rulerSpanX = Math.max(1, visW);
        const rulerMinZ = minVisZ;
        const rulerMaxZ = maxVisZ;
        const rulerSpanZ = Math.max(1, visH);

        const tctx = topCanvas.getContext("2d");
        if (tctx) {
          tctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          tctx.clearRect(0, 0, topW, topH);
          const firstCol = Math.max(0, Math.floor(rulerMinX / RULER_CELL_SIZE));
          const lastCol = Math.min(
            Math.floor(SEA.width / RULER_CELL_SIZE) - 1,
            Math.ceil(rulerMaxX / RULER_CELL_SIZE),
          );
          const pxPerCol = (RULER_CELL_SIZE / rulerSpanX) * topW;
          const step = pxPerCol < 28 ? 2 : 1;
          tctx.font = "700 11px 'Public Sans', system-ui, sans-serif";
          tctx.textAlign = "center";
          tctx.textBaseline = "middle";
          for (let c = firstCol; c <= lastCol; c++) {
            const x0 = ((c * RULER_CELL_SIZE - rulerMinX) / rulerSpanX) * topW;
            const x1 = (((c + 1) * RULER_CELL_SIZE - rulerMinX) / rulerSpanX) * topW;
            if (c === ownCol) {
              tctx.fillStyle = "rgba(216, 180, 111, 0.30)";
              tctx.fillRect(x0, 0, x1 - x0, topH);
            }
            tctx.strokeStyle = "rgba(155, 200, 235, 0.28)";
            tctx.lineWidth = 1;
            tctx.beginPath();
            tctx.moveTo(Math.round(x0) + 0.5, 0);
            tctx.lineTo(Math.round(x0) + 0.5, topH);
            tctx.stroke();
            if (c % step === 0 || c === ownCol) {
              tctx.fillStyle = c === ownCol ? "#ffe599" : "#e6f2ff";
              tctx.fillText(formatColLabel(c), (x0 + x1) / 2, topH / 2 + 0.5);
            }
          }
        }

        if (leftCanvas.width !== Math.round(leftW * dpr) || leftCanvas.height !== Math.round(leftH * dpr)) {
          leftCanvas.width = Math.round(leftW * dpr);
          leftCanvas.height = Math.round(leftH * dpr);
        }
        const lctx = leftCanvas.getContext("2d");
        if (lctx) {
          lctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          lctx.clearRect(0, 0, leftW, leftH);
          const firstRow = Math.max(0, Math.floor(rulerMinZ / RULER_CELL_SIZE));
          const lastRow = Math.min(
            Math.floor(SEA.height / RULER_CELL_SIZE) - 1,
            Math.ceil(rulerMaxZ / RULER_CELL_SIZE),
          );
          const pxPerRow = (RULER_CELL_SIZE / rulerSpanZ) * leftH;
          const step = pxPerRow < 22 ? 2 : 1;
          lctx.font = "700 10px 'Public Sans', system-ui, sans-serif";
          lctx.textAlign = "center";
          lctx.textBaseline = "middle";
          for (let r = firstRow; r <= lastRow; r++) {
            const y0 = ((r * RULER_CELL_SIZE - rulerMinZ) / rulerSpanZ) * leftH;
            const y1 = (((r + 1) * RULER_CELL_SIZE - rulerMinZ) / rulerSpanZ) * leftH;
            if (r === ownRow) {
              lctx.fillStyle = "rgba(216, 180, 111, 0.30)";
              lctx.fillRect(0, y0, leftW, y1 - y0);
            }
            lctx.strokeStyle = "rgba(155, 200, 235, 0.28)";
            lctx.lineWidth = 1;
            lctx.beginPath();
            lctx.moveTo(0, Math.round(y0) + 0.5);
            lctx.lineTo(leftW, Math.round(y0) + 0.5);
            lctx.stroke();
            if (r % step === 0 || r === ownRow) {
              lctx.fillStyle = r === ownRow ? "#ffe599" : "#e6f2ff";
              lctx.fillText(formatRowLabel(r), leftW / 2, (y0 + y1) / 2 + 0.5);
            }
          }
        }
      }

      // Update live top-bar sector + coordinate badge (zero React re-renders)
      const badgeEl = coordBadgeRefHolder.current?.current;
      if (badgeEl) {
        const nextBadge = hasOwn
          ? `${MAPS[activeMapId].code} · ${formatColLabel(ownCol)}${formatRowLabel(ownRow)}`
          : `${MAPS[activeMapId].code} · --`;
        if (nextBadge !== lastCoordBadge) {
          lastCoordBadge = nextBadge;
          badgeEl.textContent = nextBadge;
        }
      }

      renderer.render(scene, camera);
    });

    setReady(true);

    return () => {
      active = false;
      renderer.setAnimationLoop(null);
      observer.disconnect();
      renderer.domElement.removeEventListener("pointerdown", handlePointerDown);
      renderer.domElement.removeEventListener("wheel", handleWheel);
      for (const view of shipViews.values()) disposeView(view);
      shipViews.clear();
      for (const view of npcViews.values()) disposeView(view);
      npcViews.clear();
      for (const view of monsterViews.values()) disposeView(view);
      monsterViews.clear();
      for (const view of towerViews.values()) {
        scene.remove(view.root);
        view.labelTexture.dispose();
        view.labelMaterial.dispose();
        for (const mat of view.towerMaterials) mat.dispose();
        for (const geo of view.towerGeometries) geo.dispose();
      }
      towerViews.clear();
      for (const view of mineViews.values()) {
        scene.remove(view.root);
        for (const mat of view.materials) mat.dispose();
        for (const geo of view.geometries) geo.dispose();
      }
      mineViews.clear();
      for (const pop of popups) {
        scene.remove(pop.sprite);
        pop.texture.dispose();
        pop.material.dispose();
      }
      popups.length = 0;
      clearMapScenery();
      registry.dispose();
      for (const geo of sharedGeometries) geo.dispose();
      for (const mat of sharedMaterials) mat.dispose();
      for (const tex of sharedTextures) tex.dispose();
      envRT.dispose();
      scene.environment = null;
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [room, combatEvents, onMove, onSelectTarget]);

  return (
    <div
      id="ocean-chart"
      ref={chartRef}
      tabIndex={0}
      role="application"
      aria-label="Sea chart. Click water to sail or enemies to lock. Arrow keys steer. 1–7 switch ammo, F fires cannons, H launches harpoons, B boards, R repairs hull, Escape clears target."
      aria-describedby="chart-help"
      onKeyDown={event => {
        const gameRoom = room.current;
        const ship = gameRoom?.state?.ships?.get(gameRoom.sessionId);
        if (!ship) return;

        const keyNum = Number(event.key);
        if (
          event.key.length === 1 &&
          Number.isInteger(keyNum) &&
          keyNum >= 1 &&
          keyNum <= HOTKEY_AMMO.length
        ) {
          event.preventDefault();
          onSelectAmmo?.(HOTKEY_AMMO[keyNum - 1]);
          return;
        }

        if (event.key === "f" || event.key === "F") {
          event.preventDefault();
          onSetCombatMode(ship.combatMode === "cannon" ? "none" : "cannon");
          return;
        }
        if (event.key === "h" || event.key === "H") {
          event.preventDefault();
          onSetCombatMode(ship.combatMode === "harpoon" ? "none" : "harpoon");
          return;
        }
        if (event.key === "r" || event.key === "R") {
          event.preventDefault();
          onToggleRepair();
          return;
        }
        if (event.key === "b" || event.key === "B") {
          event.preventDefault();
          onBoardTarget();
          return;
        }
        if (event.key === " ") {
          event.preventDefault();
          recenterCamera();
          return;
        }
        if (event.key === "Escape") {
          event.preventDefault();
          onSelectTarget(null);
          return;
        }

        if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) {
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
      <div className="sea-stage-viewport">
        <div className="ocean-canvas-stage" ref={host} />
        <button
          type="button"
          className="chart-pan-edge chart-ruler-top"
          title="Pan north (click or hold)"
          aria-label="Pan north"
          onPointerDown={event => {
            event.stopPropagation();
            startPan(0, -1);
          }}
          onPointerUp={stopPan}
          onPointerLeave={stopPan}
          onPointerCancel={stopPan}
        >
          <canvas ref={topRulerRef} className="ruler-canvas" />
        </button>
        <button
          type="button"
          className="chart-pan-edge chart-ruler-left"
          title="Pan west (click or hold)"
          aria-label="Pan west"
          onPointerDown={event => {
            event.stopPropagation();
            startPan(-1, 0);
          }}
          onPointerUp={stopPan}
          onPointerLeave={stopPan}
          onPointerCancel={stopPan}
        >
          <canvas ref={leftRulerRef} className="ruler-canvas" />
        </button>
        <button
          type="button"
          className="chart-pan-edge chart-pan-edge--east"
          title="Pan east (click or hold)"
          aria-label="Pan east"
          onPointerDown={event => {
            event.stopPropagation();
            startPan(1, 0);
          }}
          onPointerUp={stopPan}
          onPointerLeave={stopPan}
          onPointerCancel={stopPan}
        >
          <span className="chart-pan-glyph" aria-hidden="true">›</span>
        </button>
        <button
          type="button"
          className="chart-pan-edge chart-pan-edge--south"
          title="Pan south (click or hold)"
          aria-label="Pan south"
          onPointerDown={event => {
            event.stopPropagation();
            startPan(0, 1);
          }}
          onPointerUp={stopPan}
          onPointerLeave={stopPan}
          onPointerCancel={stopPan}
        >
          <span className="chart-pan-glyph" aria-hidden="true">⌄</span>
        </button>
        <button
          type="button"
          className="chart-pan-corner chart-pan-corner--nw"
          title="Pan northwest (click or hold)"
          aria-label="Pan northwest"
          onPointerDown={event => {
            event.stopPropagation();
            startPan(-1, -1);
          }}
          onPointerUp={stopPan}
          onPointerLeave={stopPan}
          onPointerCancel={stopPan}
        >
          ↖
        </button>
        <button
          type="button"
          className="chart-pan-corner chart-pan-corner--ne"
          title="Pan northeast (click or hold)"
          aria-label="Pan northeast"
          onPointerDown={event => {
            event.stopPropagation();
            startPan(1, -1);
          }}
          onPointerUp={stopPan}
          onPointerLeave={stopPan}
          onPointerCancel={stopPan}
        >
          ↗
        </button>
        <button
          type="button"
          className="chart-pan-corner chart-pan-corner--sw"
          title="Pan southwest (click or hold)"
          aria-label="Pan southwest"
          onPointerDown={event => {
            event.stopPropagation();
            startPan(-1, 1);
          }}
          onPointerUp={stopPan}
          onPointerLeave={stopPan}
          onPointerCancel={stopPan}
        >
          ↙
        </button>
        <button
          type="button"
          className="chart-pan-corner chart-pan-corner--se"
          title="Pan southeast (click or hold)"
          aria-label="Pan southeast"
          onPointerDown={event => {
            event.stopPropagation();
            startPan(1, 1);
          }}
          onPointerUp={stopPan}
          onPointerLeave={stopPan}
          onPointerCancel={stopPan}
        >
          ↘
        </button>
        {!minimalFrame && leftDrawerOverlay && (
          <div
            className="chart-left-drawer-slot"
            onPointerDown={event => event.stopPropagation()}
            onClick={event => event.stopPropagation()}
          >
            {leftDrawerOverlay}
          </div>
        )}
        {!minimalFrame && lockedTarget && (
          <div className="chart-target-plaque" aria-hidden="true">
            <div className="chart-target-plaque-row">
              <strong>{lockedTarget.name}</strong>
              <span className="chart-target-plaque-hp">
                {Math.round(lockedTarget.hp)} / {Math.round(lockedTarget.maxHp)}
              </span>
            </div>
            <div className="hp-track">
              <div
                className={`hp-fill ${lockedTarget.kind === "monster" ? "hp-monster" : "hp-enemy"}`}
                style={{
                  width: `${Math.max(0, Math.min(100, (lockedTarget.hp / Math.max(1, lockedTarget.maxHp)) * 100))}%`,
                }}
              />
            </div>
          </div>
        )}
        {!minimalFrame && (
          <div
            className="chart-top-right-dock"
            onPointerDown={event => event.stopPropagation()}
            onClick={event => event.stopPropagation()}
          >
            {topRightOverlay}
            <div className="zoom-controls" role="group" aria-label="Camera zoom controls">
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
              <button type="button" aria-label="Zoom to ship view" onClick={() => setZoom(2.0)}>
                Ship
              </button>
              <button type="button" aria-label="Reset zoom to fit map" onClick={() => setZoom(MIN_ZOOM)}>
                Fit
              </button>
            </div>
          </div>
        )}
        {!minimalFrame && bottomCenterOverlay && (
          <div
            className="chart-bottom-center-dock"
            onPointerDown={event => event.stopPropagation()}
            onClick={event => event.stopPropagation()}
          >
            {bottomCenterOverlay}
          </div>
        )}
        {!minimalFrame && bottomRightOverlay && (
          <div
            className="chart-bottom-right-dock"
            onPointerDown={event => event.stopPropagation()}
            onClick={event => event.stopPropagation()}
          >
            {bottomRightOverlay}
          </div>
        )}
      </div>
      <p id="chart-help" className={minimalFrame ? "sr-only" : "chart-help"}>
        {failed
          ? "Sea chart unavailable. You can still sail using the coordinate controls."
          : ready
            ? "Click enemies to lock (1–7: Ammo · F: Cannons · H: Harpoons · B: Board · R: Repair). Cross cyan Sea Gates to reach new sectors."
            : "Preparing the sea chart…"}
      </p>
    </div>
  );
}
