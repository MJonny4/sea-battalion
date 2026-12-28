import { Suspense, lazy, useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Client, type Room } from "@colyseus/sdk";
import {
  MAPS,
  captainName,
  isValidMapId,
  rankTitle,
  roomNameForMap,
  type CaptainProfile,
  type CombatEvent,
  type CombatMode,
  type CommandError,
  type MapId,
  type Point,
  type PortalTransferEvent,
  type SeaState,
} from "@seebataillon/shared";
import { seaAudio } from "./audio";
import { SeaChart } from "./SeaChart";
import { postTabSync, subscribeTabSync } from "./tabSync";

const HarborPortal = lazy(() =>
  import("./HarborPortal").then(m => ({ default: m.HarborPortal })),
);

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
  salvageKeys: number;
  repairing: boolean;
}

function isSeaRoute(): boolean {
  if (typeof window === "undefined") return false;
  return window.location.pathname === "/play" || window.location.pathname === "/play/";
}

export function App() {
  const isSeaTab = isSeaRoute();
  const room = useRef<GameRoom | null>(null);
  const combatEvents = useRef<CombatEvent[]>([]);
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
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [captains, setCaptains] = useState<Captain[]>([]);
  const [muted, setMuted] = useState(() => seaAudio.isMuted());
  const connected = phase === "connected";
  const own = captains.find(captain => captain.id === room.current?.sessionId);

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
              salvageKeys: ship.salvageKeys ?? 0,
              repairing: ship.repairing,
            })),
          );
          setPhase("connected");
        };
        const disconnected = (code?: number) => {
          if (room.current !== active) return;
          room.current = null;
          combatEvents.current = [];
          setCaptains([]);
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

  const toggleRepair = useCallback(() => {
    const active = room.current;
    if (!active) return;
    const ship = active.state?.ships?.get(active.sessionId);
    if (!ship) return;
    active.send("setRepair", { active: !ship.repairing });
    setError("");
  }, []);

  function handleToggleAudio() {
    setMuted(seaAudio.toggleMute());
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

  // ---- TAB 2: FULL-SCREEN ORNATE SEA CHART (/play — Border + Coordinates + Full Map Only) ----
  return (
    <div className="sea-fullscreen-shell sea-ornate-frame">
      <div className="sea-frame-plaque" aria-label="Sea Chart">
        <span className="sea-frame-plaque-wing" aria-hidden="true" />
        <h1 id="sea-heading" className="sea-frame-title">
          Sea Chart
        </h1>
        <span className="sea-frame-plaque-wing" aria-hidden="true" />
      </div>

      <div className="sea-frame-bezel">
        <span className="frame-corner frame-corner--tl" aria-hidden="true" />
        <span className="frame-corner frame-corner--tr" aria-hidden="true" />
        <span className="frame-corner frame-corner--bl" aria-hidden="true" />
        <span className="frame-corner frame-corner--br" aria-hidden="true" />

        <main className="sea-frame-inner">
          <SeaChart
            minimalFrame
            initialZoom={1.15}
            room={room}
            combatEvents={combatEvents}
            coordBadgeRef={coordBadgeRef}
            onMove={move}
            onSelectTarget={selectTarget}
            onSetCombatMode={setCombatMode}
            onBoardTarget={boardTarget}
            onToggleRepair={toggleRepair}
          />
        </main>
      </div>

      {/* Minimal launch overlay shown ONLY when not connected */}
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
                <button type="button" className="btn-secondary" onClick={openPortalTab}>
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
    </div>
  );
}
