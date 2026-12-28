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
import { postTabSync, subscribeTabSync } from "./tabSync";

const HarborPortal = lazy(() =>
  import("./HarborPortal").then(m => ({ default: m.HarborPortal })),
);

function renderQuickbarIcon(id: string) {
  switch (id) {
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
    case "barbed_harpoon":
      return (
        <svg className="qb-icon" viewBox="0 0 20 20" aria-hidden="true">
          <line x1="4" y1="16" x2="15" y2="5" stroke="#6ff7c5" strokeWidth="2.2" />
          <polygon points="17,3 11,4.5 15.5,9" fill="#6ff7c5" />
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

function isSeaRoute(): boolean {
  if (typeof window === "undefined") return false;
  return window.location.pathname === "/play" || window.location.pathname === "/play/";
}

export function App() {
  const isSeaTab = isSeaRoute();
  const room = useRef<GameRoom | null>(null);
  const combatEvents = useRef<CombatEvent[]>([]);
  const minimapViewportRef = useRef<SVGRectElement | null>(null);
  const coordBadgeRef = useRef<HTMLSpanElement | null>(null);
  const generation = useRef(0);
  const lastMove = useRef(0);
  const lastAuthOptions = useRef<{ name?: string; token?: string }>({});
  const autoLaunchPendingRef = useRef(
    isSeaTab && typeof window !== "undefined" && new URLSearchParams(window.location.search).get("launch") === "1",
  );
  const lastProgressKeyRef = useRef("");
  const profileRefreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [activeMapId, setActiveMapId] = useState<MapId>("1-1");
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [profile, setProfile] = useState<CaptainProfile | null>(null);
  const [phase, setPhase] = useState<"idle" | "joining" | "connected" | "leaving">("idle");
  const [drawerOpen, setDrawerOpen] = useState(false);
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
        const disconnected = (code?: number) => {
          if (room.current !== active) return;
          room.current = null;
          combatEvents.current = [];
          setCaptains([]);
          setNpcs([]);
          setMonsters([]);
          setGlitters([]);
          setTowers([]);
          setPhase("idle");
          setError(
            code === 4001
              ? "Your voyage moved to another sea window. Set sail to resume here."
              : "Connection lost. Your guest voyage ended. Set sail to start again.",
          );
          void active.leave().catch(() => {});
        };
        active.onStateChange(update);
        active.onDrop(code => disconnected(code));
        active.onLeave(code => disconnected(code));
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

  // Give each tab a deterministic window name and initialize session
  useEffect(() => {
    window.name = isSeaTab ? "seebataillon_sea" : "seebataillon_portal";
    document.title = isSeaTab ? "Seebataillon — Sea Chart" : "Seebataillon — Harbor Portal";

    void refreshProfile(null).then(async loaded => {
      if (isSeaTab && autoLaunchPendingRef.current) {
        autoLaunchPendingRef.current = false;
        window.history.replaceState(null, "", "/play");
        if (loaded) {
          const freshRes = await fetch("/api/harbor/profile").catch(() => null);
          const freshJson = freshRes?.ok
            ? ((await freshRes.json().catch(() => null)) as {
                token?: string;
                profile?: CaptainProfile;
              } | null)
            : null;
          if (freshJson?.token && freshJson.profile) {
            void launchSea({ token: freshJson.token }, freshJson.profile.currentMapId ?? "1-1");
          }
        }
      }
    });

    return () => {
      generation.current++;
      if (announcementTimer.current) clearTimeout(announcementTimer.current);
      if (profileRefreshTimerRef.current) clearTimeout(profileRefreshTimerRef.current);
      const active = room.current;
      room.current = null;
      void active?.leave().catch(() => {});
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Cross-tab BroadcastChannel sync
  useEffect(() => {
    return subscribeTabSync(msg => {
      if (msg.type === "auth-logout") {
        const active = room.current;
        room.current = null;
        if (active) void active.leave().catch(() => {});
        setCaptains([]);
        setNpcs([]);
        setMonsters([]);
        setGlitters([]);
        setTowers([]);
        setPhase("idle");
        setAuthToken(null);
        setProfile(null);
        return;
      }
      if (!isSeaTab) {
        if (msg.type === "sea-progress") {
          setProfile(prev => {
            if (!prev || prev.accountId !== msg.accountId) return prev;
            return {
              ...prev,
              gold: msg.gold,
              doubloons: msg.doubloons,
              xp: msg.xp,
              rank: msg.rank,
              kills: msg.kills,
              marines: msg.marines,
              salvageKeys: msg.salvageKeys,
            };
          });
          if (profileRefreshTimerRef.current) clearTimeout(profileRefreshTimerRef.current);
          profileRefreshTimerRef.current = setTimeout(() => {
            void refreshProfile();
          }, 500);
        }
      } else {
        if (msg.type === "harbor-updated") {
          if (!room.current) void refreshProfile();
        } else if (msg.type === "focus-sea") {
          try {
            window.focus();
          } catch {
            // ignore
          }
          if (!room.current && authToken && profile) {
            void launchSea({ token: authToken }, msg.mapId ?? profile.currentMapId ?? "1-1");
          }
        }
      }
    });
  }, [isSeaTab, authToken, profile, refreshProfile, launchSea]);

  // Broadcast live sea earnings/stock changes back to the Harbor Portal tab
  useEffect(() => {
    if (!isSeaTab || !connected || !own || !profile) return;
    const key = `${own.gold}:${own.doubloons}:${own.xp}:${own.rank}:${own.kills}:${own.marines}:${own.salvageKeys}`;
    if (key === lastProgressKeyRef.current) return;
    lastProgressKeyRef.current = key;
    postTabSync({
      type: "sea-progress",
      accountId: profile.accountId,
      gold: own.gold,
      doubloons: own.doubloons,
      xp: own.xp,
      rank: own.rank,
      kills: own.kills,
      marines: own.marines,
      salvageKeys: own.salvageKeys,
    });
  }, [isSeaTab, connected, own, profile]);

  useEffect(() => {
    if (isSeaTab && connected) document.getElementById("ocean-chart")?.focus();
  }, [isSeaTab, connected, activeMapId]);

  const openSeaTab = useCallback(
    (autoLaunch: boolean) => {
      const targetUrl = autoLaunch ? "/play?launch=1" : "/play";
      postTabSync({ type: "focus-sea", mapId: profile?.currentMapId });
      const win = window.open(targetUrl, "seebataillon_sea");
      if (!win) {
        window.location.assign(targetUrl);
      } else {
        win.focus();
      }
    },
    [profile?.currentMapId],
  );

  const openPortalTab = useCallback(() => {
    const win = window.open("/", "seebataillon_portal");
    if (!win) {
      window.location.assign("/");
    } else {
      win.focus();
    }
  }, []);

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

  async function leave(focusPortal = false) {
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
    setTowers([]);
    setError("");
    await active.leave().catch(() => {});
    if (generation.current !== version) return;
    setPhase("idle");
    if (authToken) {
      await refreshProfile(authToken);
    }
    if (focusPortal) {
      openPortalTab();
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
    postTabSync({ type: "auth-logout" });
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

  // ---- TAB 1: HARBOR PORTAL (/) ----
  if (!isSeaTab) {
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
            <button type="button" className="nav-active">
              {profile
                ? `Harbor Portal (${profile.captainName}${profile.unreadMessages > 0 ? ` · ${profile.unreadMessages} Mail` : ""})`
                : "Harbor Portal"}
            </button>
            <button type="button" onClick={() => openSeaTab(Boolean(profile))}>
              {profile ? "Open Sea Chart" : "Guest Quick Sail"}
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
            {profile ? `${profile.gold}g · ${profile.doubloons} Db` : "Port Alder"}
          </p>
        </header>
        <main id="main">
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
              busy={false}
              onAuth={(tok, prof) => {
                setAuthToken(tok);
                setProfile(prof);
                postTabSync({ type: "harbor-updated", accountId: prof.accountId, ts: Date.now() });
              }}
              onProfileChange={nextProf => {
                setProfile(nextProf);
                postTabSync({
                  type: "harbor-updated",
                  accountId: nextProf.accountId,
                  ts: Date.now(),
                });
              }}
              onLogout={logout}
              onSetSail={() => openSeaTab(true)}
            />
          </Suspense>
        </main>
        <footer>Seebataillon · Private sea trial</footer>
      </>
    );
  }

  // ---- TAB 2: FULL-SCREEN SEA CHART (/play) ----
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
    <div className="sea-fullscreen-shell">
      {/* Slim 34px Top HUD Strip (Live Money + Coordinate Pill + Quick Gameplay Controls) */}
      <header className="sea-topbar" aria-label="Sea Chart status bar">
        <div className="sea-topbar-money">
          <span id="own-loot" className="topbar-chip topbar-money">
            {own ? (
              <>
                <strong id="own-gold-top">{own.gold}g</strong>
                <span aria-hidden="true"> · </span>
                <strong id="own-doubloons-top" className="money-db">
                  {own.doubloons} Db
                </strong>
                <span className="topbar-xp"> · {own.xp} XP</span>
              </>
            ) : profile ? (
              <>
                <strong id="own-gold-top">{profile.gold}g</strong>
                <span aria-hidden="true"> · </span>
                <strong id="own-doubloons-top" className="money-db">
                  {profile.doubloons} Db
                </strong>
              </>
            ) : (
              "Guest Voyage"
            )}
          </span>
          {own && (
            <>
              <span className="topbar-chip" title="Boarding Marines">
                Marines <strong id="own-marines">{own.marines}</strong>
              </span>
              <span className="topbar-chip" title="Salvage Keys">
                Keys <strong id="own-keys">{own.salvageKeys}</strong>
              </span>
              <span className="topbar-chip" title="Victories">
                Kills <strong id="own-kills">{own.kills}</strong>
              </span>
            </>
          )}
          <span id="zone-status" className="topbar-chip topbar-zone">
            {!own
              ? "—"
              : safeHarbor
                ? `Safe Harbor · ${safeHarbor.name}`
                : `Open Sea · ${activeMap.name}`}
          </span>
        </div>

        <div className="sea-topbar-center chart-heading">
          <span id="sea-coord-badge" ref={coordBadgeRef} className="coord-pill">
            {activeMap.code} · --
          </span>
          <span id="sector-code" className="topbar-sector">
            Sector {activeMap.code}
          </span>
          <h1 id="sea-heading" className="topbar-map-name">
            {activeMap.name}
          </h1>
          <span className="sr-only">
            {activeMap.islands[0]
              ? `${activeMap.islands[0].name} safe harbor · ${activeMap.region}`
              : `No Safe Harbor · ${activeMap.region}`}
          </span>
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
        </div>

        <div className="sea-topbar-actions">
          <button
            type="button"
            id="drawer-toggle"
            className={drawerOpen ? "topbar-btn topbar-btn--active" : "topbar-btn"}
            aria-expanded={drawerOpen}
            aria-controls="tactical-drawer"
            onClick={() => setDrawerOpen(prev => !prev)}
          >
            Chart Tools
          </button>
          <button
            type="button"
            id="audio-toggle"
            className="topbar-btn"
            aria-pressed={muted}
            onClick={handleToggleAudio}
          >
            {muted ? "Sound: Muted" : "Sound: On"}
          </button>
          <span className="topbar-status" role="status">
            {phase === "idle"
              ? "Not connected"
              : phase === "joining"
                ? "Joining the sea…"
                : phase === "leaving"
                  ? "Leaving the sea…"
                  : `Connected · ${captains.length} / ${SEA.maxPlayers} captains`}
          </span>
          {connected && profile ? (
            <>
              <button type="button" className="topbar-btn" onClick={openPortalTab}>
                Harbor Tab
              </button>
              <button type="button" className="topbar-btn" onClick={() => void leave(true)}>
                Return to Harbor
              </button>
            </>
          ) : connected ? (
            <button type="button" className="topbar-btn" onClick={() => void leave(false)}>
              Leave sea
            </button>
          ) : null}
        </div>
      </header>

      <main className="sea-fullscreen-main">
        {announcement && (
          <div
            id="sector-announcement"
            className={`sector-announcement sector-${announcement.kind} sea-floating-announcement`}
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

        {error && connected && (
          <p className="sea-floating-error" role="alert">
            {error}
          </p>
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
          coordBadgeRef={coordBadgeRef}
          onSelectAmmo={setAmmo}
          leftDrawerOverlay={
            drawerOpen ? (
              <aside id="tactical-drawer" className="tactical-drawer" aria-label="Chart tools">
                <div className="drawer-header">
                  <strong>Chart Tools</strong>
                  <button type="button" onClick={() => setDrawerOpen(false)}>
                    Close
                  </button>
                </div>
                <section aria-labelledby="course-heading">
                  <h2 id="course-heading">Your course</h2>
                  <dl>
                    <div>
                      <dt>Captain</dt>
                      <dd>{own?.name ?? "Awaiting command"}</dd>
                    </div>
                    <div>
                      <dt>Rank</dt>
                      <dd id="own-rank">{own ? `${own.rank} (${rankTitle(own.rank)})` : "—"}</dd>
                    </div>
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
                    <p>No voyage in progress.</p>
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
            ) : undefined
          }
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
                            {Math.round(lockedTarget.hp)} / {Math.round(lockedTarget.maxHp)} HP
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
                      className={own.combatMode === "harpoon" ? "btn-active-harpoon" : undefined}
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
                  {(["copper_harpoon", "barbed_harpoon"] as AmmoTypeId[]).map((ammoId, idx) => {
                    const spec = AMMO_CATALOG[ammoId];
                    const stock = ammoId === "barbed_harpoon" ? own.barbedHarpoonCount : null;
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
                  })}
                </div>
                <div
                  className="tactical-action-bar"
                  aria-label="Tactical action items and reserve ammo"
                >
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

        {/* Launch overlay shown centered over the full-screen ocean ONLY when not connected */}
        {!connected && (
          <div className="sea-launch-overlay" role="dialog" aria-label="Launch voyage">
            <div className="sea-launch-card">
              <div className="sea-launch-head">
                <img src="/flag.svg" width="28" height="28" alt="" />
                <h2>Seebataillon Sea Chart</h2>
              </div>
              <form onSubmit={join} className="sea-launch-form">
                {profile ? (
                  <div className="signed-banner">
                    <strong>{profile.captainName}</strong>
                    <span>
                      Rank {profile.rank} ({rankTitle(profile.rank)}) · {profile.gold}g ·{" "}
                      {profile.doubloons} Db
                    </span>
                  </div>
                ) : (
                  <label htmlFor="captain-name">
                    Captain name
                    <input
                      id="captain-name"
                      value={name}
                      onChange={event => setName(event.target.value)}
                      minLength={2}
                      maxLength={20}
                      required
                      autoComplete="nickname"
                      placeholder="e.g. Ada"
                      disabled={phase !== "idle"}
                    />
                  </label>
                )}
                <div className="sea-launch-actions">
                  <button type="submit" disabled={phase !== "idle"}>
                    {phase === "joining"
                      ? "Joining…"
                      : phase === "leaving"
                        ? "Leaving…"
                        : "Set sail"}
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={openPortalTab}
                  >
                    Harbor Portal
                  </button>
                </div>
              </form>
              {error && (
                <p className="error" role="alert">
                  {error}
                </p>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
