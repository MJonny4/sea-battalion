import { Suspense, lazy, useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Client, type Room } from "@colyseus/sdk";
import {
  ACTION_ITEM_CATALOG,
  ACTION_ITEM_IDS,
  AMMO_CATALOG,
  COMBAT,
  MAPS,
  SEA,
  captainName,
  formatTargetId,
  getHullDamageStage,
  isPointInSafeHarbor,
  isValidMapId,
  parseTargetId,
  rankTitle,
  roomNameForMap,
  safeHarborAt,
  type ActionItemId,
  type AmmoTypeId,
  type CaptainProfile,
  type ChatChannel,
  type ChatMessage,
  type CombatEvent,
  type CombatMode,
  type CommandError,
  type MapId,
  type Point,
  type PortalTransferEvent,
  type SeaState,
  type SectorAnnouncement,
} from "@seebataillon/shared";
import { seaAudio } from "./audio";
import { ACTION_ITEM_ICONS, AMMO_ICONS } from "./harborAssets";
import { Minimap, type MinimapContact } from "./Minimap";
import { SeaChart } from "./SeaChart";

const HarborPortal = lazy(() =>
  import("./HarborPortal").then(m => ({ default: m.HarborPortal })),
);

function renderQuickbarIcon(id: string) {
  switch (id) {
    case "round_shot":
      return (
        <svg className="qb-icon" viewBox="0 0 20 20" aria-hidden="true">
          <circle cx="10" cy="10" r="6" fill="#c9d0d6" stroke="#1b1b1d" strokeWidth="1.5" />
          <circle cx="8" cy="8" r="1.6" fill="#ffffff" />
        </svg>
      );
    case "chain_shot":
      return (
        <svg className="qb-icon" viewBox="0 0 20 20" aria-hidden="true">
          <line x1="6" y1="10" x2="14" y2="10" stroke="#e4eef2" strokeWidth="2" strokeDasharray="2 1" />
          <circle cx="5.5" cy="10" r="3.4" fill="#9fb6c4" stroke="#13222b" strokeWidth="1.3" />
          <circle cx="14.5" cy="10" r="3.4" fill="#9fb6c4" stroke="#13222b" strokeWidth="1.3" />
        </svg>
      );
    case "grapeshot":
      return (
        <svg className="qb-icon" viewBox="0 0 20 20" aria-hidden="true">
          <circle cx="7" cy="12" r="3" fill="#ff9e68" stroke="#2c170f" strokeWidth="1.2" />
          <circle cx="13" cy="12" r="3" fill="#ff9e68" stroke="#2c170f" strokeWidth="1.2" />
          <circle cx="10" cy="7" r="3" fill="#ffc48c" stroke="#2c170f" strokeWidth="1.2" />
        </svg>
      );
    case "incendiary_shot":
      return (
        <svg className="qb-icon" viewBox="0 0 20 20" aria-hidden="true">
          <path d="M10 2 C13 6 16 8 15 13 A5 5 0 1 1 5 13 C4 9 7 7 10 2 Z" fill="#ff6a1a" stroke="#301205" strokeWidth="1.2" />
          <circle cx="10" cy="12.5" r="2.7" fill="#ffe16a" />
        </svg>
      );
    case "ap_shot":
      return (
        <svg className="qb-icon" viewBox="0 0 20 20" aria-hidden="true">
          <polygon points="10,2 16,10 10,18 4,10" fill="#46d8ff" stroke="#0d2633" strokeWidth="1.3" />
          <circle cx="10" cy="10" r="2.2" fill="#e6fbff" />
        </svg>
      );
    case "bronze_harpoon":
    case "barbed_harpoon":
      return (
        <svg className="qb-icon" viewBox="0 0 20 20" aria-hidden="true">
          <line x1="4" y1="16" x2="15" y2="5" stroke={id === "barbed_harpoon" ? "#6ff7c5" : "#d8a85f"} strokeWidth="2.2" />
          <polygon points="17,3 11,4.5 15.5,9" fill={id === "barbed_harpoon" ? "#6ff7c5" : "#f0ca7d"} />
        </svg>
      );
    case "repair":
      return (
        <svg className="qb-icon" viewBox="0 0 20 20" aria-hidden="true">
          <path d="M8 3h4v5h5v4h-5v5H8v-5H3V8h5z" fill="#e34d3e" stroke="#2c0c09" strokeWidth="1.2" />
        </svg>
      );
    case "cannon":
      return (
        <svg className="qb-icon" viewBox="0 0 20 20" aria-hidden="true">
          <path d="M3 12 L15 8 L16 11 L4 15 Z" fill="#d8b46f" stroke="#26190d" strokeWidth="1.2" />
          <circle cx="8" cy="14" r="2.5" fill="#6b4d2e" stroke="#1e140c" strokeWidth="1" />
        </svg>
      );
    default:
      return (
        <svg className="qb-icon" viewBox="0 0 20 20" aria-hidden="true">
          <path d="M4 15 L15 4 M11 4 L15 4 L15 8" fill="none" stroke="#f4d898" strokeWidth="2" />
          <circle cx="6" cy="14" r="2" fill="#f4d898" />
        </svg>
      );
  }
}

const SHORT_AMMO_LABELS: Record<AmmoTypeId, string> = {
  round_shot: "Round",
  chain_shot: "Chain",
  grapeshot: "Grape",
  incendiary_shot: "Fire",
  ap_shot: "AP",
  hollow_shot: "Hollow",
  frostflame_shot: "Frost",
  shrapnel_shot: "Shrap",
  wardbreaker_shot: "Ward",
  repair_shot: "Heal",
  copper_harpoon: "Copper",
  lead_harpoon: "Lead",
  bronze_harpoon: "Bronze",
  barbed_harpoon: "Barbed",
  iron_harpoon: "Iron",
  steel_harpoon: "Steel",
};

const EXTRA_QUICKBAR_AMMO: readonly AmmoTypeId[] = [
  "hollow_shot",
  "frostflame_shot",
  "shrapnel_shot",
  "wardbreaker_shot",
  "repair_shot",
  "lead_harpoon",
  "iron_harpoon",
  "steel_harpoon",
];

export type GameRoom = Room<unknown, SeaState>;

interface Captain extends Point {
  id: string;
  name: string;
  guildTag: string;
  shipAssetId: string;
  destinationX: number;
  destinationY: number;
  hp: number;
  maxHp: number;
  vp: number;
  maxVp: number;
  gold: number;
  doubloons: number;
  xp: number;
  rank: number;
  kills: number;
  marines: number;
  targetId: string;
  combatMode: string;
  ammoType: string;
  harpoonType: string;
  chainShotCount: number;
  grapeshotCount: number;
  incendiaryShotCount: number;
  apShotCount: number;
  hollowShotCount: number;
  frostflameShotCount: number;
  shrapnelShotCount: number;
  wardbreakerShotCount: number;
  repairShotCount: number;
  leadHarpoonCount: number;
  barbedHarpoonCount: number;
  ironHarpoonCount: number;
  steelHarpoonCount: number;
  gunpowderCount: number;
  armorPlatesCount: number;
  swiftwindCount: number;
  patchCount: number;
  rocketCount: number;
  mineCount: number;
  activeBuffs: string;
  salvageKeys: number;
  repairing: boolean;
}

interface TowerSummary extends Point {
  id: string;
  towerType: string;
  guildTag: string;
  hp: number;
  maxHp: number;
}

interface NpcSummary extends Point {
  id: string;
  name: string;
  tier: number;
  hp: number;
  maxHp: number;
  aggressive: boolean;
}

interface MonsterSummary extends Point {
  id: string;
  name: string;
  hp: number;
  maxHp: number;
}

interface GlitterSummary extends Point {
  id: string;
  kind: string;
  gold: number;
}

export function App() {
  const room = useRef<GameRoom | null>(null);
  const combatEvents = useRef<CombatEvent[]>([]);
  const minimapViewportRef = useRef<SVGRectElement | null>(null);
  const generation = useRef(0);
  const lastMove = useRef(0);
  const lastAuthOptions = useRef<{ name?: string; token?: string }>({});
  const [view, setView] = useState<"sea" | "harbor">("sea");
  const [activeMapId, setActiveMapId] = useState<MapId>("1-1");
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [profile, setProfile] = useState<CaptainProfile | null>(null);
  const [phase, setPhase] = useState<"idle" | "joining" | "connected" | "leaving">("idle");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [captains, setCaptains] = useState<Captain[]>([]);
  const [npcs, setNpcs] = useState<NpcSummary[]>([]);
  const [monsters, setMonsters] = useState<MonsterSummary[]>([]);
  const [glitters, setGlitters] = useState<GlitterSummary[]>([]);
  const [towers, setTowers] = useState<TowerSummary[]>([]);
  const [muted, setMuted] = useState(() => seaAudio.isMuted());
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatChannel, setChatChannel] = useState<ChatChannel>("sector");
  const [chatInput, setChatInput] = useState("");
  const [announcement, setAnnouncement] = useState<SectorAnnouncement | null>(null);
  const [territoryStatus, setTerritoryStatus] = useState<{
    ownerTag: string;
    ownerName: string;
    progress: number;
    contenderTag: string;
  }>({ ownerTag: "", ownerName: "", progress: 0, contenderTag: "" });
  const announcementTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const connected = phase === "connected";
  const activeMap = MAPS[activeMapId] ?? MAPS["1-1"];
  const own = captains.find(captain => captain.id === room.current?.sessionId);
  const ownDamageStage = own ? getHullDamageStage(own.hp, own.maxHp) : "normal";
  const safeHarbor = own ? safeHarborAt(own, activeMap.islands) : null;

  const refreshProfile = useCallback(
    async (tokenOverride?: string | null) => {
      try {
        const headers: Record<string, string> = {};
        const tok = tokenOverride ?? authToken;
        if (tok) headers.Authorization = `Bearer ${tok}`;
        const response = await fetch("/api/harbor/profile", { headers });
        if (!response.ok) return null;
        const data = (await response.json()) as { token: string; profile: CaptainProfile };
        setAuthToken(data.token);
        setProfile(data.profile);
        return data.profile;
      } catch {
        return null;
      }
    },
    [authToken],
  );

  useEffect(() => {
    void refreshProfile(null);
    return () => {
      generation.current++;
      if (announcementTimer.current) clearTimeout(announcementTimer.current);
      const active = room.current;
      room.current = null;
      void active?.leave().catch(() => {});
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (connected && view === "sea") document.getElementById("ocean-chart")?.focus();
  }, [connected, view, activeMapId]);

  const launchSea = useCallback(
    async (
      options: { name?: string; token?: string; fromMapId?: MapId },
      targetMapId: MapId = "1-1",
    ) => {
      const version = ++generation.current;
      const previous = room.current;
      room.current = null;
      if (previous) {
        await previous.leave().catch(() => {});
      }
      if (generation.current !== version) return;

      lastAuthOptions.current = options.token ? { token: options.token } : { name: options.name };
      setPhase("joining");
      setView("sea");
      setActiveMapId(targetMapId);
      setError("");
      combatEvents.current = [];

      try {
        const client = new Client(`${location.origin}${import.meta.env.DEV ? "/game" : ""}`);
        const roomName = roomNameForMap(targetMapId);
        const active = await client.joinOrCreate<SeaState>(roomName, options);
        if (generation.current !== version) {
          await active.leave();
          return;
        }
        active.reconnection.enabled = false;
        room.current = active;
        const update = () => {
          if (room.current !== active || !active.state?.ships?.has(active.sessionId)) return;
          if (isValidMapId(active.state.mapId)) {
            setActiveMapId(active.state.mapId);
          }
          setTerritoryStatus({
            ownerTag: active.state.territoryOwnerTag ?? "",
            ownerName: active.state.territoryOwnerName ?? "",
            progress: active.state.territoryProgress ?? 0,
            contenderTag: active.state.territoryContenderTag ?? "",
          });
          setCaptains(
            [...active.state.ships].map(([id, ship]) => ({
              id,
              name: ship.name,
              guildTag: ship.guildTag ?? "",
              shipAssetId: ship.shipAssetId,
              x: ship.x,
              y: ship.y,
              destinationX: ship.destinationX,
              destinationY: ship.destinationY,
              hp: ship.hp,
              maxHp: ship.maxHp,
              vp: ship.vp ?? 0,
              maxVp: ship.maxVp ?? 0,
              gold: ship.gold,
              doubloons: ship.doubloons ?? 0,
              xp: ship.xp,
              rank: ship.rank,
              kills: ship.kills,
              marines: ship.marines,
              targetId: ship.targetId,
              combatMode: ship.combatMode,
              ammoType: ship.ammoType,
              harpoonType: ship.harpoonType,
              chainShotCount: ship.chainShotCount,
              grapeshotCount: ship.grapeshotCount ?? 0,
              incendiaryShotCount: ship.incendiaryShotCount,
              apShotCount: ship.apShotCount ?? 0,
              hollowShotCount: ship.hollowShotCount ?? 0,
              frostflameShotCount: ship.frostflameShotCount ?? 0,
              shrapnelShotCount: ship.shrapnelShotCount ?? 0,
              wardbreakerShotCount: ship.wardbreakerShotCount ?? 0,
              repairShotCount: ship.repairShotCount ?? 0,
              leadHarpoonCount: ship.leadHarpoonCount ?? 0,
              barbedHarpoonCount: ship.barbedHarpoonCount,
              ironHarpoonCount: ship.ironHarpoonCount ?? 0,
              steelHarpoonCount: ship.steelHarpoonCount ?? 0,
              gunpowderCount: ship.gunpowderCount ?? 0,
              armorPlatesCount: ship.armorPlatesCount ?? 0,
              swiftwindCount: ship.swiftwindCount ?? 0,
              patchCount: ship.patchCount ?? 0,
              rocketCount: ship.rocketCount ?? 0,
              mineCount: ship.mineCount ?? 0,
              activeBuffs: ship.activeBuffs ?? "",
              salvageKeys: ship.salvageKeys ?? 0,
              repairing: ship.repairing,
            })),
          );
          setTowers(
            active.state.towers
              ? [...active.state.towers].map(([id, t]) => ({
                  id,
                  towerType: t.towerType,
                  guildTag: t.guildTag ?? "",
                  x: t.x,
                  y: t.y,
                  hp: t.hp,
                  maxHp: t.maxHp,
                }))
              : [],
          );
          setNpcs(
            active.state.npcs
              ? [...active.state.npcs].map(([id, npc]) => ({
                  id,
                  name: npc.name,
                  tier: npc.tier,
                  x: npc.x,
                  y: npc.y,
                  hp: npc.hp,
                  maxHp: npc.maxHp,
                  aggressive: npc.aggressive,
                }))
              : [],
          );
          setMonsters(
            active.state.monsters
              ? [...active.state.monsters].map(([id, m]) => ({
                  id,
                  name: m.name,
                  x: m.x,
                  y: m.y,
                  hp: m.hp,
                  maxHp: m.maxHp,
                }))
              : [],
          );
          setGlitters(
            active.state.glitters
              ? [...active.state.glitters].map(([id, g]) => ({
                  id,
                  kind: g.kind,
                  x: g.x,
                  y: g.y,
                  gold: g.gold,
                }))
              : [],
          );
          setPhase("connected");
        };
        const disconnected = () => {
          if (room.current !== active) return;
          room.current = null;
          combatEvents.current = [];
          setCaptains([]);
          setNpcs([]);
          setMonsters([]);
          setGlitters([]);
          setPhase("idle");
          setError("Connection lost. Your guest voyage ended. Set sail to start again.");
          void active.leave().catch(() => {});
        };
        active.onStateChange(update);
        active.onDrop(disconnected);
        active.onLeave(disconnected);
        active.onError(() => {
          if (room.current === active) {
            setError("The server reported a connection error. Leave the sea and try again.");
          }
        });
        active.onMessage("commandError", (result: CommandError) => {
          if (room.current === active) setError(result.message);
        });
        active.onMessage("combatEvent", (ev: CombatEvent) => {
          if (room.current === active) combatEvents.current.push(ev);
        });
        active.onMessage("portalTransfer", (ev: PortalTransferEvent) => {
          if (room.current !== active) return;
          const opts = { ...lastAuthOptions.current, fromMapId: ev.fromMapId };
          void launchSea(opts, ev.targetMapId);
        });
        active.onMessage("chatMessage", (msg: ChatMessage) => {
          if (room.current !== active) return;
          setChatMessages(prev => [...prev.slice(-59), msg]);
        });
        active.onMessage("sectorAnnouncement", (notice: SectorAnnouncement) => {
          if (room.current !== active) return;
          setAnnouncement(notice);
          seaAudio.playAnnouncement();
          if (announcementTimer.current) clearTimeout(announcementTimer.current);
          announcementTimer.current = setTimeout(() => setAnnouncement(null), 12_000);
        });
        void fetch("/api/harbor/chat")
          .then(res => (res.ok ? res.json() : null))
          .then((data: { messages?: ChatMessage[] } | null) => {
            if (room.current === active && Array.isArray(data?.messages)) {
              setChatMessages(prev => {
                const seen = new Set(prev.map(m => m.id));
                const merged = [...data.messages!.filter(m => !seen.has(m.id)), ...prev];
                return merged.slice(-60);
              });
            }
          })
          .catch(() => {});
        update();
      } catch {
        if (generation.current === version) {
          setPhase("idle");
          setError(
            "Could not launch. Check that the local game server is running, then try Set sail again.",
          );
        }
      }
    },
    [],
  );

  async function join(event: FormEvent) {
    event.preventDefault();
    if (phase !== "idle") return;
    if (authToken && profile) {
      await launchSea({ token: authToken }, profile.currentMapId ?? "1-1");
      return;
    }
    const cleaned = captainName(name);
    if (!cleaned) {
      setError(
        "Use a captain name of 2–20 letters, numbers, spaces, periods, apostrophes or hyphens.",
      );
      return;
    }
    await launchSea({ name: cleaned }, "1-1");
  }

  async function leave(openHarbor = false) {
    const active = room.current;
    if (!active || phase !== "connected") return;
    const version = ++generation.current;
    room.current = null;
    combatEvents.current = [];
    setPhase("leaving");
    setCaptains([]);
    setNpcs([]);
    setMonsters([]);
    setGlitters([]);
    setError("");
    await active.leave().catch(() => {});
    if (generation.current !== version) return;
    setPhase("idle");
    if (authToken) {
      await refreshProfile(authToken);
    }
    if (openHarbor) {
      setView("harbor");
    } else {
      requestAnimationFrame(() => document.getElementById("captain-name")?.focus());
    }
  }

  async function logout() {
    if (room.current) await leave(false);
    try {
      await fetch("/api/auth/logout", {
        method: "POST",
        headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
      });
    } catch {
      // ignore network failure during sign out
    }
    setAuthToken(null);
    setProfile(null);
    setActiveMapId("1-1");
    setError("");
  }

  const move = useCallback((point: Point) => {
    if (!room.current || performance.now() - lastMove.current < 100) return;
    lastMove.current = performance.now();
    room.current.send("moveTo", point);
    setError("");
  }, []);

  const selectTarget = useCallback((targetId: string | null) => {
    if (!room.current) return;
    room.current.send("selectTarget", { targetId });
    setError("");
  }, []);

  const setCombatMode = useCallback((mode: CombatMode) => {
    if (!room.current) return;
    room.current.send("setCombatMode", { mode });
    setError("");
  }, []);

  const boardTarget = useCallback(() => {
    if (!room.current) return;
    room.current.send("boardTarget", {});
    setError("");
  }, []);

  const usePortal = useCallback((portalId: string) => {
    if (!room.current) return;
    room.current.send("usePortal", { portalId });
    setError("");
  }, []);

  const setAmmo = useCallback((ammoType: AmmoTypeId) => {
    if (!room.current) return;
    room.current.send("setAmmo", { ammoType });
    setError("");
  }, []);

  const useActionItem = useCallback((itemId: ActionItemId) => {
    if (!room.current) return;
    room.current.send("useActionItem", { itemId });
    setError("");
  }, []);

  const toggleRepair = useCallback(() => {
    const active = room.current;
    if (!active) return;
    const ship = active.state?.ships?.get(active.sessionId);
    if (!ship) return;
    active.send("setRepair", { active: !ship.repairing });
    setError("");
  }, []);

  function submitChat(event: FormEvent) {
    event.preventDefault();
    const active = room.current;
    const text = chatInput.trim();
    if (!active || !text) return;
    active.send("sendChat", { channel: chatChannel, text });
    setChatInput("");
    setError("");
  }

  function handleToggleAudio() {
    setMuted(seaAudio.toggleMute());
  }

  function sailCoordinates(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    move({ x: Number(values.get("x")), y: Number(values.get("y")) });
  }

  const lockedParsed = own?.targetId ? parseTargetId(own.targetId) : null;
  let lockedTarget: {
    id: string;
    name: string;
    kind: "ship" | "npc" | "monster" | "tower";
    hp: number;
    maxHp: number;
    distance: number;
    inSafeHarbor: boolean;
  } | null = null;
  if (own && lockedParsed) {
    if (lockedParsed.kind === "npc") {
      const npc = npcs.find(n => n.id === lockedParsed.entityId);
      if (npc) {
        lockedTarget = {
          id: own.targetId,
          name: npc.name,
          kind: "npc",
          hp: npc.hp,
          maxHp: npc.maxHp,
          distance: Math.round(Math.hypot(npc.x - own.x, npc.y - own.y)),
          inSafeHarbor: isPointInSafeHarbor(npc, activeMap.islands),
        };
      }
    } else if (lockedParsed.kind === "monster") {
      const m = monsters.find(x => x.id === lockedParsed.entityId);
      if (m) {
        lockedTarget = {
          id: own.targetId,
          name: m.name,
          kind: "monster",
          hp: m.hp,
          maxHp: m.maxHp,
          distance: Math.round(Math.hypot(m.x - own.x, m.y - own.y)),
          inSafeHarbor: isPointInSafeHarbor(m, activeMap.islands),
        };
      }
    } else if (lockedParsed.kind === "tower") {
      const tw = towers.find(x => x.id === lockedParsed.entityId);
      if (tw) {
        lockedTarget = {
          id: own.targetId,
          name: `${tw.guildTag ? `[${tw.guildTag}] ` : ""}${tw.towerType} Tower`,
          kind: "tower",
          hp: tw.hp,
          maxHp: tw.maxHp,
          distance: Math.round(Math.hypot(tw.x - own.x, tw.y - own.y)),
          inSafeHarbor: isPointInSafeHarbor(tw, activeMap.islands),
        };
      }
    } else if (lockedParsed.kind === "ship") {
      const s = captains.find(c => c.id === lockedParsed.entityId);
      if (s) {
        lockedTarget = {
          id: own.targetId,
          name: s.name,
          kind: "ship",
          hp: s.hp,
          maxHp: s.maxHp,
          distance: Math.round(Math.hypot(s.x - own.x, s.y - own.y)),
          inSafeHarbor: isPointInSafeHarbor(s, activeMap.islands),
        };
      }
    }
  }

  const maxWeaponRange = lockedTarget?.kind === "monster" ? COMBAT.harpoonRange : COMBAT.cannonRange;
  const targetStatus = !lockedTarget
    ? ""
    : safeHarbor || lockedTarget.inSafeHarbor
      ? "Weapons locked in Safe Harbor"
      : lockedTarget.kind === "ship" && activeMap.pvpMode !== "full"
        ? "PvP protected in coastal sector"
        : lockedTarget.distance <= maxWeaponRange
          ? `In range (${lockedTarget.distance} / ${maxWeaponRange})`
          : `Out of range (${lockedTarget.distance} / ${maxWeaponRange})`;

  const canBoardNow = Boolean(
    own &&
      lockedTarget &&
      lockedTarget.kind !== "monster" &&
      lockedTarget.kind !== "tower" &&
      !safeHarbor &&
      !lockedTarget.inSafeHarbor &&
      (lockedTarget.kind !== "ship" || activeMap.pvpMode === "full") &&
      own.marines >= COMBAT.boardingMinMarines &&
      lockedTarget.hp <= lockedTarget.maxHp * COMBAT.boardingMaxTargetHpRatio &&
      lockedTarget.distance <= COMBAT.boardingRange,
  );

  const minimapContacts: MinimapContact[] = [
    ...glitters.map(g => ({
      id: g.id,
      x: g.x,
      y: g.y,
      kind: (g.kind === "lockbox" ? "lockbox" : "glitter") as MinimapContact["kind"],
    })),
    ...npcs.map(n => ({
      id: n.id,
      x: n.x,
      y: n.y,
      kind: "npc" as const,
      aggressive: n.aggressive,
    })),
    ...monsters.map(m => ({ id: m.id, x: m.x, y: m.y, kind: "monster" as const })),
    ...towers.map(t => ({ id: t.id, x: t.x, y: t.y, kind: "tower" as const })),
  ];

  const nearbyContacts = [
    ...towers.map(t => ({
      targetId: formatTargetId("tower", t.id),
      name: `${t.guildTag ? `[${t.guildTag}] ` : ""}${t.towerType} Tower`,
      kind: "tower" as const,
      tag: "Tower",
      x: t.x,
      y: t.y,
      hp: t.hp,
      maxHp: t.maxHp,
      dist: own ? Math.round(Math.hypot(t.x - own.x, t.y - own.y)) : 0,
    })),
    ...npcs.map(n => ({
      targetId: formatTargetId("npc", n.id),
      name: n.name,
      kind: "npc" as const,
      tag: n.aggressive ? "Raider" : "Skiff",
      x: n.x,
      y: n.y,
      hp: n.hp,
      maxHp: n.maxHp,
      dist: own ? Math.round(Math.hypot(n.x - own.x, n.y - own.y)) : 0,
    })),
    ...monsters.map(m => ({
      targetId: formatTargetId("monster", m.id),
      name: m.name,
      kind: "monster" as const,
      tag: "Monster",
      x: m.x,
      y: m.y,
      hp: m.hp,
      maxHp: m.maxHp,
      dist: own ? Math.round(Math.hypot(m.x - own.x, m.y - own.y)) : 0,
    })),
  ].sort((a, b) => a.dist - b.dist);

  return (
    <>
      <a className="skip-link" href="#main">
        Skip to main content
      </a>
      <header className="masthead">
        <div className="identity">
          <img src="/flag.svg" width="32" height="32" alt="" />
          <h1>Seebataillon</h1>
        </div>
        <nav className="top-nav" aria-label="Primary views">
          <button
            type="button"
            className={view === "sea" ? "nav-active" : undefined}
            onClick={() => setView("sea")}
          >
            Sea Chart
          </button>
          <button
            type="button"
            className={view === "harbor" ? "nav-active" : undefined}
            onClick={() => {
              if (authToken) void refreshProfile(authToken);
              setView("harbor");
            }}
          >
            {profile
              ? `Harbor Portal (${profile.captainName}${profile.unreadMessages > 0 ? ` · ${profile.unreadMessages} Mail` : ""})`
              : "Harbor Portal"}
          </button>
          <button
            type="button"
            id="audio-toggle"
            aria-pressed={muted}
            onClick={handleToggleAudio}
          >
            {muted ? "Sound: Muted" : "Sound: On"}
          </button>
        </nav>
        <p className="connection" role="status">
          {phase === "idle"
            ? "Not connected"
            : phase === "joining"
              ? "Joining the sea…"
              : phase === "leaving"
                ? "Leaving the sea…"
                : `Connected · ${captains.length} / ${SEA.maxPlayers} captains`}
        </p>
      </header>
      <main id="main">
        {view === "harbor" ? (
          <Suspense
            fallback={
              <section className="harbor-panel">
                <p>Loading Harbor…</p>
              </section>
            }
          >
            <HarborPortal
              profile={profile}
              token={authToken}
              busy={phase !== "idle"}
              onAuth={(tok, prof) => {
                setAuthToken(tok);
                setProfile(prof);
              }}
              onProfileChange={setProfile}
              onLogout={logout}
              onSetSail={() => {
                if (authToken && profile) {
                  void launchSea({ token: authToken }, profile.currentMapId ?? "1-1");
                }
              }}
            />
          </Suspense>
        ) : (
          <>
            <section className="session-bar" aria-label="Captain session">
              <form onSubmit={join} className="flex flex-wrap items-end gap-3">
                {profile && !connected ? (
                  <div className="signed-banner">
                    <strong>{profile.captainName}</strong>
                    <span>
                      Rank {profile.rank} ({rankTitle(profile.rank)}) · {profile.gold}g · Saved
                      Harbor account
                    </span>
                  </div>
                ) : (
                  <label htmlFor="captain-name">
                    Captain name
                    <input
                      id="captain-name"
                      value={profile ? profile.captainName : name}
                      onChange={event => setName(event.target.value)}
                      minLength={2}
                      maxLength={20}
                      required
                      autoComplete="nickname"
                      placeholder="e.g. Ada"
                      disabled={phase !== "idle" || Boolean(profile)}
                    />
                  </label>
                )}
                {!connected ? (
                  <button type="submit" disabled={phase !== "idle"}>
                    {phase === "joining"
                      ? "Joining…"
                      : phase === "leaving"
                        ? "Leaving…"
                        : "Set sail"}
                  </button>
                ) : profile ? (
                  <>
                    <button type="button" onClick={() => void leave(true)}>
                      Return to Harbor
                    </button>
                    <button type="button" className="btn-secondary" onClick={() => void leave(false)}>
                      Leave sea
                    </button>
                  </>
                ) : (
                  <button type="button" onClick={() => void leave(false)}>
                    Leave sea
                  </button>
                )}
              </form>
              <p>
                {profile
                  ? "Authenticated voyage · Gold, XP, ammo, sector, and contract progress save automatically."
                  : "Guest voyage · Your ship leaves with you. Sign in via Harbor Portal to save progress."}
              </p>
              <p className="error" role="alert">
                {error}
              </p>
            </section>
            <div className="sea-layout">
              <section className="chart-frame" aria-labelledby="sea-heading">
                <div className="chart-heading">
                  <div>
                    <h2 id="sea-heading">{activeMap.name}</h2>
                    <p>
                      {activeMap.islands[0]
                        ? `${activeMap.islands[0].name} safe harbor · ${activeMap.region}`
                        : `No Safe Harbor · ${activeMap.region}`}
                    </p>
                  </div>
                  <div className="chart-badges">
                    <span
                      id="pvp-badge"
                      className={activeMap.pvpMode === "full" ? "pvp-badge pvp-full" : "pvp-badge"}
                    >
                      {activeMap.pvpMode === "full" ? "Contested · Full PvP" : "Coastal PvE"}
                    </span>
                    {activeMap.territory && (
                      <span id="territory-status" className="territory-badge">
                        {territoryStatus.progress > 0 && territoryStatus.contenderTag
                          ? `Capturing [${territoryStatus.contenderTag}] ${Math.round(territoryStatus.progress * 100)}%`
                          : territoryStatus.ownerTag
                            ? `Beacon: [${territoryStatus.ownerTag}]`
                            : "Beacon: Unclaimed"}
                      </span>
                    )}
                    <span id="sector-code">Sector {activeMap.code}</span>
                  </div>
                </div>
                {announcement && (
                  <div
                    id="sector-announcement"
                    className={`sector-announcement sector-${announcement.kind}`}
                    role="status"
                  >
                    <span>{announcement.message}</span>
                    <button
                      type="button"
                      className="announce-dismiss"
                      onClick={() => setAnnouncement(null)}
                    >
                      Dismiss
                    </button>
                  </div>
                )}
                <SeaChart
                  room={room}
                  combatEvents={combatEvents}
                  lockedTarget={
                    lockedTarget
                      ? {
                          name: lockedTarget.name,
                          hp: lockedTarget.hp,
                          maxHp: lockedTarget.maxHp,
                          kind: lockedTarget.kind,
                        }
                      : null
                  }
                  viewportRectRef={minimapViewportRef}
                  onSelectAmmo={setAmmo}
                  topRightOverlay={
                    <Minimap
                      mapDef={activeMap}
                      captains={captains}
                      contacts={minimapContacts}
                      ownId={own?.id}
                      disabled={!connected}
                      onMove={move}
                      viewportRectRef={minimapViewportRef}
                      compact
                    />
                  }
                  bottomCenterOverlay={
                    connected && own ? (
                      <div className="command-dock" aria-label="Target and weapon controls">
                        <div className="dock-top-row">
                          <div className="dock-own-status">
                            {own.maxVp > 0 && (
                              <div className="dock-vp-wrap">
                                <div className="dock-hp-line">
                                  <span className="dock-hp-label">VP</span>
                                  <strong id="own-vp">
                                    {Math.round(own.vp)} / {Math.round(own.maxVp)} VP
                                  </strong>
                                </div>
                                <div className="hp-track vp-track" aria-hidden="true">
                                  <div
                                    className="hp-fill hp-vp"
                                    style={{
                                      width: `${Math.max(0, Math.min(100, (own.vp / Math.max(1, own.maxVp)) * 100))}%`,
                                    }}
                                  />
                                </div>
                              </div>
                            )}
                            <div className="dock-hp-line">
                              <span className="dock-hp-label">
                                HP
                                {ownDamageStage !== "normal" && (
                                  <span
                                    id="hull-stage-badge"
                                    className={`hull-stage-badge hull-${ownDamageStage}`}
                                  >
                                    {ownDamageStage === "demasted" ? "Demasted" : "Damaged"}
                                  </span>
                                )}
                              </span>
                              <strong id="own-hp">
                                {Math.round(own.hp)} / {Math.round(own.maxHp)} HP
                              </strong>
                            </div>
                            <div className="hp-track" aria-hidden="true">
                              <div
                                className="hp-fill hp-own"
                                style={{
                                  width: `${Math.max(0, Math.min(100, (own.hp / Math.max(1, own.maxHp)) * 100))}%`,
                                }}
                              />
                            </div>
                          </div>
                          <div className="dock-target-summary">
                            {lockedTarget ? (
                              <>
                                <div className="target-line">
                                  <strong id="locked-target-name">{lockedTarget.name}</strong>
                                  <span className="target-meta" id="locked-target-hp">
                                    {Math.round(lockedTarget.hp)} / {Math.round(lockedTarget.maxHp)}{" "}
                                    HP
                                  </span>
                                </div>
                                <span className="target-status" id="target-status">
                                  {targetStatus}
                                </span>
                              </>
                            ) : (
                              <span className="target-status" id="target-status">
                                No target locked. Select a ship or sea monster to engage.
                              </span>
                            )}
                          </div>
                          <div className="combat-actions">
                            <button
                              type="button"
                              className={own.combatMode === "cannon" ? "btn-active" : undefined}
                              disabled={!lockedTarget || lockedTarget.kind === "monster"}
                              onClick={() =>
                                setCombatMode(own.combatMode === "cannon" ? "none" : "cannon")
                              }
                            >
                              {renderQuickbarIcon("cannon")}
                              <span>
                                {own.combatMode === "cannon" ? "Stop Cannons" : "Fire Cannons"}
                              </span>
                            </button>
                            <button
                              type="button"
                              className={
                                own.combatMode === "harpoon" ? "btn-active-harpoon" : undefined
                              }
                              disabled={!lockedTarget || lockedTarget.kind !== "monster"}
                              onClick={() =>
                                setCombatMode(own.combatMode === "harpoon" ? "none" : "harpoon")
                              }
                            >
                              {renderQuickbarIcon("barbed_harpoon")}
                              <span>
                                {own.combatMode === "harpoon" ? "Stop Harpoons" : "Launch Harpoons"}
                              </span>
                            </button>
                            <button
                              type="button"
                              id="board-btn"
                              disabled={!canBoardNow}
                              onClick={boardTarget}
                            >
                              {renderQuickbarIcon("board")}
                              <span>Board Ship</span>
                            </button>
                            <button
                              type="button"
                              id="repair-btn"
                              className={own.repairing ? "btn-active-repair" : undefined}
                              onClick={toggleRepair}
                            >
                              {renderQuickbarIcon("repair")}
                              <span>{own.repairing ? "Repairing…" : "Repair Hull"}</span>
                            </button>
                            {lockedTarget && (
                              <button type="button" onClick={() => selectTarget(null)}>
                                Clear Target
                              </button>
                            )}
                          </div>
                        </div>
                        <div className="ammo-quickbar" aria-label="Ammunition selection">
                          {(
                            [
                              "round_shot",
                              "chain_shot",
                              "grapeshot",
                              "incendiary_shot",
                              "ap_shot",
                            ] as AmmoTypeId[]
                          ).map((ammoId, idx) => {
                            const spec = AMMO_CATALOG[ammoId];
                            const stock =
                              ammoId === "chain_shot"
                                ? own.chainShotCount
                                : ammoId === "grapeshot"
                                  ? own.grapeshotCount
                                  : ammoId === "incendiary_shot"
                                    ? own.incendiaryShotCount
                                    : ammoId === "ap_shot"
                                      ? own.apShotCount
                                      : null;
                            const active = own.ammoType === ammoId;
                            const ariaLabel = `${spec.name}${stock !== null ? ` (${stock})` : ""}`;
                            return (
                              <button
                                key={ammoId}
                                type="button"
                                aria-label={ariaLabel}
                                title={ariaLabel}
                                className={active ? "qb-slot qb-active" : "qb-slot"}
                                disabled={stock !== null && stock <= 0}
                                onClick={() => setAmmo(ammoId)}
                              >
                                <span className="slot-key" aria-hidden="true">
                                  {idx + 1}
                                </span>
                                <img
                                  className="qb-art-icon"
                                  src={AMMO_ICONS[ammoId]}
                                  alt=""
                                  width={22}
                                  height={22}
                                />
                                <span className="qb-label">{SHORT_AMMO_LABELS[ammoId]}</span>
                                {stock !== null && <span className="qb-count">{stock}</span>}
                              </button>
                            );
                          })}
                          {(["copper_harpoon", "barbed_harpoon"] as AmmoTypeId[]).map(
                            (ammoId, idx) => {
                              const spec = AMMO_CATALOG[ammoId];
                              const stock =
                                ammoId === "barbed_harpoon" ? own.barbedHarpoonCount : null;
                              const active = own.harpoonType === ammoId;
                              const ariaLabel = `${spec.name}${stock !== null ? ` (${stock})` : ""}`;
                              return (
                                <button
                                  key={ammoId}
                                  type="button"
                                  aria-label={ariaLabel}
                                  title={ariaLabel}
                                  className={active ? "qb-slot qb-active-harpoon" : "qb-slot"}
                                  disabled={stock !== null && stock <= 0}
                                  onClick={() => setAmmo(ammoId)}
                                >
                                  <span className="slot-key" aria-hidden="true">
                                    {idx + 6}
                                  </span>
                                  <img
                                    className="qb-art-icon"
                                    src={AMMO_ICONS[ammoId]}
                                    alt=""
                                    width={22}
                                    height={22}
                                  />
                                  <span className="qb-label">{SHORT_AMMO_LABELS[ammoId]}</span>
                                  {stock !== null && <span className="qb-count">{stock}</span>}
                                </button>
                              );
                            },
                          )}
                        </div>
                        <div className="tactical-action-bar" aria-label="Tactical action items and reserve ammo">
                          {ACTION_ITEM_IDS.map(itemId => {
                            const spec = ACTION_ITEM_CATALOG[itemId];
                            const stock =
                              itemId === "black_gunpowder"
                                ? own.gunpowderCount
                                : itemId === "armor_plates"
                                  ? own.armorPlatesCount
                                  : itemId === "swiftwind"
                                    ? own.swiftwindCount
                                    : itemId === "emergency_patch"
                                      ? own.patchCount
                                      : itemId === "dragonfire_rocket"
                                        ? own.rocketCount
                                        : own.mineCount;
                            const buffKey =
                              itemId === "black_gunpowder"
                                ? "powder"
                                : itemId === "armor_plates"
                                  ? "plates"
                                  : itemId === "swiftwind"
                                    ? "swift"
                                    : "";
                            const isBuffActive =
                              Boolean(buffKey) && own.activeBuffs.split(",").includes(buffKey);
                            return (
                              <button
                                key={itemId}
                                type="button"
                                className={
                                  isBuffActive ? "action-slot action-slot--active" : "action-slot"
                                }
                                title={spec.description}
                                aria-label={`${spec.name} (${stock})`}
                                disabled={stock <= 0}
                                onClick={() => useActionItem(itemId)}
                              >
                                <img
                                  className="qb-art-icon"
                                  src={ACTION_ITEM_ICONS[itemId]}
                                  alt=""
                                  width={18}
                                  height={18}
                                />
                                <span className="qb-label">{spec.shortLabel}</span>
                                <span className="qb-count">{stock}</span>
                              </button>
                            );
                          })}
                          {EXTRA_QUICKBAR_AMMO.map(ammoId => {
                            const stock =
                              ammoId === "hollow_shot"
                                ? own.hollowShotCount
                                : ammoId === "frostflame_shot"
                                  ? own.frostflameShotCount
                                  : ammoId === "shrapnel_shot"
                                    ? own.shrapnelShotCount
                                    : ammoId === "wardbreaker_shot"
                                      ? own.wardbreakerShotCount
                                      : ammoId === "repair_shot"
                                        ? own.repairShotCount
                                        : ammoId === "lead_harpoon"
                                          ? own.leadHarpoonCount
                                          : ammoId === "iron_harpoon"
                                            ? own.ironHarpoonCount
                                            : own.steelHarpoonCount;
                            if (stock <= 0) return null;
                            const spec = AMMO_CATALOG[ammoId];
                            const active =
                              spec.kind === "harpoon"
                                ? own.harpoonType === ammoId
                                : own.ammoType === ammoId;
                            return (
                              <button
                                key={ammoId}
                                type="button"
                                aria-label={`${spec.name} (${stock})`}
                                title={spec.name}
                                className={active ? "action-slot action-slot--active" : "action-slot"}
                                onClick={() => setAmmo(ammoId)}
                              >
                                <img
                                  className="qb-art-icon"
                                  src={AMMO_ICONS[ammoId]}
                                  alt=""
                                  width={18}
                                  height={18}
                                />
                                <span className="qb-label">{SHORT_AMMO_LABELS[ammoId]}</span>
                                <span className="qb-count">{stock}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ) : undefined
                  }
                  bottomRightOverlay={
                    connected ? (
                      <section id="chat-panel" className="chat-overlay" aria-labelledby="chat-heading">
                        <h2 id="chat-heading" className="chat-overlay-title">
                          Sea Radio
                        </h2>
                        <ul id="chat-messages" className="chat-messages" aria-live="polite">
                          {chatMessages.length === 0 ? (
                            <li className="chat-empty">Channel quiet. Hail nearby captains.</li>
                          ) : (
                            chatMessages.map(msg => (
                              <li key={msg.id} className="chat-line">
                                <span className={`chat-ch chat-${msg.channel}`}>
                                  {msg.channel === "global" ? "Global" : msg.mapCode}
                                </span>{" "}
                                <strong>
                                  {msg.guildTag ? `[${msg.guildTag}] ` : ""}
                                  {msg.senderName}:
                                </strong>{" "}
                                <span>{msg.text}</span>
                              </li>
                            ))
                          )}
                        </ul>
                        <form className="chat-form" onSubmit={submitChat}>
                          <select
                            id="chat-channel"
                            aria-label="Chat channel"
                            value={chatChannel}
                            onChange={e => setChatChannel(e.target.value as ChatChannel)}
                          >
                            <option value="sector">Sector</option>
                            <option value="global">Global</option>
                          </select>
                          <input
                            id="chat-input"
                            type="text"
                            value={chatInput}
                            onChange={e => setChatInput(e.target.value)}
                            maxLength={200}
                            placeholder="Transmit signal…"
                            aria-label="Chat message"
                          />
                          <button id="chat-send" type="submit">
                            Send
                          </button>
                        </form>
                      </section>
                    ) : undefined
                  }
                  onMove={move}
                  onSelectTarget={selectTarget}
                  onSetCombatMode={setCombatMode}
                  onBoardTarget={boardTarget}
                  onToggleRepair={toggleRepair}
                />
                <div className="chart-caption">
                  <p>
                    Click water to sail, enemies to lock. Keys: Arrows steer · 1–7 Ammo · F Cannons
                    · H Harpoons · B Board · R Repair.
                  </p>
                  <span>1600 × 1000 sea units</span>
                </div>
              </section>
              <aside className="chart-table-deck" aria-label="Voyage information">
                <section aria-labelledby="course-heading">
                  <h2 id="course-heading">Your course</h2>
                  <dl>
                    <div>
                      <dt>Captain</dt>
                      <dd>{own?.name ?? "Awaiting your command"}</dd>
                    </div>
                    <div>
                      <dt>Zone</dt>
                      <dd id="zone-status">
                        {!own
                          ? "—"
                          : safeHarbor
                            ? `Safe Harbor · ${safeHarbor.name}`
                            : `Open Sea · ${activeMap.name}`}
                      </dd>
                    </div>
                    <div>
                      <dt>Rank</dt>
                      <dd id="own-rank">{own ? `${own.rank} (${rankTitle(own.rank)})` : "—"}</dd>
                    </div>
                    <div>
                      <dt>Treasury · XP</dt>
                      <dd id="own-loot">
                        {own ? `${own.gold}g · ${own.doubloons} Db · ${own.xp} XP` : "—"}
                      </dd>
                    </div>
                    <div>
                      <dt>Kills</dt>
                      <dd id="own-kills">{own ? String(own.kills) : "—"}</dd>
                    </div>
                    {own && (
                      <div>
                        <dt>Boarding Marines</dt>
                        <dd id="own-marines">{own.marines}</dd>
                      </div>
                    )}
                    {own && (
                      <div>
                        <dt>Salvage Keys</dt>
                        <dd id="own-keys">{own.salvageKeys}</dd>
                      </div>
                    )}
                    <div>
                      <dt>Position</dt>
                      <dd>{own ? `${Math.round(own.x)}, ${Math.round(own.y)}` : "—"}</dd>
                    </div>
                    <div>
                      <dt>Destination</dt>
                      <dd id="destination">
                        {own
                          ? `${Math.round(own.destinationX)}, ${Math.round(own.destinationY)}`
                          : "—"}
                      </dd>
                    </div>
                  </dl>
                  <form className="coordinate-form" onSubmit={sailCoordinates}>
                    <label htmlFor="course-x">
                      Destination X
                      <input
                        id="course-x"
                        type="number"
                        name="x"
                        defaultValue="400"
                        min={SEA.radius}
                        max={SEA.width - SEA.radius}
                        step="1"
                        required
                        disabled={!connected}
                      />
                    </label>
                    <label htmlFor="course-y">
                      Destination Y
                      <input
                        id="course-y"
                        type="number"
                        name="y"
                        defaultValue="500"
                        min={SEA.radius}
                        max={SEA.height - SEA.radius}
                        step="1"
                        required
                        disabled={!connected}
                      />
                    </label>
                    <button type="submit" disabled={!connected}>
                      Sail to coordinates
                    </button>
                  </form>
                </section>
                {connected && (
                  <section aria-labelledby="portals-heading">
                    <h2 id="portals-heading">Sea gates</h2>
                    <ul id="portals-list" className="portals-list">
                      {activeMap.portals.map(portal => {
                        const dist = own
                          ? Math.round(Math.hypot(own.x - portal.x, own.y - portal.y))
                          : 9999;
                        const readyToCross = dist <= portal.radius + 45;
                        return (
                          <li key={portal.id} data-portal-id={portal.id}>
                            <div className="contact-info">
                              <strong>{portal.label}</strong>
                              <span>
                                ({portal.x}, {portal.y}) · {dist}u away
                              </span>
                            </div>
                            <button
                              type="button"
                              className="contact-lock-btn"
                              onClick={() =>
                                readyToCross
                                  ? usePortal(portal.id)
                                  : move({ x: portal.x, y: portal.y })
                              }
                            >
                              {readyToCross ? "Cross Gate" : "Sail to Gate"}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                )}
                {connected && (
                  <section aria-labelledby="contacts-heading">
                    <h2 id="contacts-heading">Nearby contacts</h2>
                    <ul id="contacts-list" className="contacts-list">
                      {nearbyContacts.map(contact => (
                        <li
                          key={contact.targetId}
                          data-target-id={contact.targetId}
                          data-hp={Math.round(contact.hp)}
                        >
                          <div className="contact-info">
                            <strong>{contact.name}</strong>
                            <span>
                              {contact.tag} · {Math.round(contact.hp)}/{Math.round(contact.maxHp)}{" "}
                              HP · {contact.dist}u
                            </span>
                          </div>
                          <button
                            type="button"
                            className="contact-lock-btn"
                            aria-label={`Lock ${contact.name}`}
                            onClick={() => selectTarget(contact.targetId)}
                          >
                            {own?.targetId === contact.targetId ? "Locked" : "Lock"}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
                <section aria-labelledby="fleet-heading">
                  <h2 id="fleet-heading">Captains at sea</h2>
                  {captains.length === 0 ? (
                    <p>No voyage in progress. Name your captain and set sail.</p>
                  ) : (
                    <ul id="fleet">
                      {captains.map(captain => (
                        <li
                          key={captain.id}
                          data-name={captain.name}
                          data-x={Math.round(captain.x)}
                          data-y={Math.round(captain.y)}
                        >
                          <strong>
                            {captain.guildTag ? `[${captain.guildTag}] ` : ""}
                            {captain.name}
                            {captain.id === own?.id ? " (you)" : ""}
                          </strong>
                          <span>
                            {Math.round(captain.x)}, {Math.round(captain.y)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </aside>
            </div>
          </>
        )}
      </main>
      <footer>Seebataillon · Private sea trial</footer>
    </>
  );
}
