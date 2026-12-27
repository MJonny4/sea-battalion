import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Client, type Room } from "@colyseus/sdk";
import {
  AMMO_CATALOG,
  COMBAT,
  MAP_1_1,
  SEA,
  captainName,
  formatTargetId,
  isPointInSafeHarbor,
  parseTargetId,
  rankTitle,
  safeHarborAt,
  type AmmoTypeId,
  type CaptainProfile,
  type CombatEvent,
  type CombatMode,
  type CommandError,
  type Point,
  type SeaState,
} from "@seebataillon/shared";
import { HarborPortal } from "./HarborPortal";
import { Minimap, type MinimapContact } from "./Minimap";
import { SeaChart } from "./SeaChart";

export type GameRoom = Room<unknown, SeaState>;

interface Captain extends Point {
  id: string;
  name: string;
  shipAssetId: string;
  destinationX: number;
  destinationY: number;
  hp: number;
  maxHp: number;
  gold: number;
  xp: number;
  rank: number;
  kills: number;
  targetId: string;
  combatMode: string;
  ammoType: string;
  harpoonType: string;
  chainShotCount: number;
  incendiaryShotCount: number;
  barbedHarpoonCount: number;
  repairing: boolean;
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
  const generation = useRef(0);
  const lastMove = useRef(0);
  const [view, setView] = useState<"sea" | "harbor">("sea");
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [profile, setProfile] = useState<CaptainProfile | null>(null);
  const [phase, setPhase] = useState<"idle" | "joining" | "connected" | "leaving">("idle");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [captains, setCaptains] = useState<Captain[]>([]);
  const [npcs, setNpcs] = useState<NpcSummary[]>([]);
  const [monsters, setMonsters] = useState<MonsterSummary[]>([]);
  const [glitters, setGlitters] = useState<GlitterSummary[]>([]);
  const connected = phase === "connected";
  const own = captains.find(captain => captain.id === room.current?.sessionId);
  const safeHarbor = own ? safeHarborAt(own, MAP_1_1.islands) : null;

  // Check for existing Harbor session cookie on mount
  const refreshProfile = useCallback(async (tokenOverride?: string | null) => {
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
  }, [authToken]);

  useEffect(() => {
    void refreshProfile(null);
    return () => {
      generation.current++;
      const active = room.current;
      room.current = null;
      void active?.leave().catch(() => {});
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (connected && view === "sea") document.getElementById("ocean-chart")?.focus();
  }, [connected, view]);

  async function launchSea(options: { name?: string; token?: string }) {
    if (phase !== "idle") return;
    const version = ++generation.current;
    setPhase("joining");
    setView("sea");
    setError("");
    combatEvents.current = [];
    try {
      const client = new Client(`${location.origin}${import.meta.env.DEV ? "/game" : ""}`);
      const active = await client.joinOrCreate<SeaState>("sea", options);
      if (generation.current !== version) {
        await active.leave();
        return;
      }
      active.reconnection.enabled = false;
      room.current = active;
      const update = () => {
        if (room.current !== active || !active.state?.ships?.has(active.sessionId)) return;
        setCaptains(
          [...active.state.ships].map(([id, ship]) => ({
            id,
            name: ship.name,
            shipAssetId: ship.shipAssetId,
            x: ship.x,
            y: ship.y,
            destinationX: ship.destinationX,
            destinationY: ship.destinationY,
            hp: ship.hp,
            maxHp: ship.maxHp,
            gold: ship.gold,
            xp: ship.xp,
            rank: ship.rank,
            kills: ship.kills,
            targetId: ship.targetId,
            combatMode: ship.combatMode,
            ammoType: ship.ammoType,
            harpoonType: ship.harpoonType,
            chainShotCount: ship.chainShotCount,
            incendiaryShotCount: ship.incendiaryShotCount,
            barbedHarpoonCount: ship.barbedHarpoonCount,
            repairing: ship.repairing,
          })),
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
      update();
    } catch {
      if (generation.current === version) {
        setPhase("idle");
        setError(
          "Could not launch. Check that the local game server is running, then try Set sail again.",
        );
      }
    }
  }

  async function join(event: FormEvent) {
    event.preventDefault();
    if (phase !== "idle") return;
    if (authToken && profile) {
      await launchSea({ token: authToken });
      return;
    }
    const cleaned = captainName(name);
    if (!cleaned) {
      setError(
        "Use a captain name of 2–20 letters, numbers, spaces, periods, apostrophes or hyphens.",
      );
      return;
    }
    await launchSea({ name: cleaned });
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

  const setAmmo = useCallback((ammoType: AmmoTypeId) => {
    if (!room.current) return;
    room.current.send("setAmmo", { ammoType });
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

  function sailCoordinates(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    move({ x: Number(values.get("x")), y: Number(values.get("y")) });
  }

  const lockedParsed = own?.targetId ? parseTargetId(own.targetId) : null;
  let lockedTarget: {
    id: string;
    name: string;
    kind: "ship" | "npc" | "monster";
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
          inSafeHarbor: isPointInSafeHarbor(npc, MAP_1_1.islands),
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
          inSafeHarbor: isPointInSafeHarbor(m, MAP_1_1.islands),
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
          inSafeHarbor: isPointInSafeHarbor(s, MAP_1_1.islands),
        };
      }
    }
  }

  const maxWeaponRange = lockedTarget?.kind === "monster" ? COMBAT.harpoonRange : COMBAT.cannonRange;
  const targetStatus = !lockedTarget
    ? ""
    : safeHarbor || lockedTarget.inSafeHarbor
      ? "Weapons locked in Safe Harbor"
      : lockedTarget.distance <= maxWeaponRange
        ? `In range (${lockedTarget.distance} / ${maxWeaponRange})`
        : `Out of range (${lockedTarget.distance} / ${maxWeaponRange})`;

  const minimapContacts: MinimapContact[] = [
    ...glitters.map(g => ({ id: g.id, x: g.x, y: g.y, kind: "glitter" as const })),
    ...npcs.map(n => ({
      id: n.id,
      x: n.x,
      y: n.y,
      kind: "npc" as const,
      aggressive: n.aggressive,
    })),
    ...monsters.map(m => ({ id: m.id, x: m.x, y: m.y, kind: "monster" as const })),
  ];

  const nearbyContacts = [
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
            {profile ? `Harbor Portal (${profile.captainName})` : "Harbor Portal"}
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
              if (authToken) void launchSea({ token: authToken });
            }}
          />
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
                  ? "Authenticated voyage · Gold, XP, ammo, and contract progress save automatically."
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
                    <h2 id="sea-heading">{MAP_1_1.name}</h2>
                    <p>Port Alder safe harbor · Open-sea combat &amp; hunting</p>
                  </div>
                  <span>Sector {MAP_1_1.code}</span>
                </div>
                <SeaChart
                  room={room}
                  combatEvents={combatEvents}
                  onMove={move}
                  onSelectTarget={selectTarget}
                  onSetCombatMode={setCombatMode}
                  onToggleRepair={toggleRepair}
                />
                <div className="chart-caption">
                  <p>
                    Click water to sail, enemies to lock. Keys: Arrows steer · F Cannons · H
                    Harpoons · R Repair.
                  </p>
                  <span>1600 × 1000 sea units</span>
                </div>

                {connected && (
                  <div className="combat-bar" aria-label="Target and weapon controls">
                    <div className="target-summary">
                      {lockedTarget ? (
                        <>
                          <div className="target-line">
                            <strong id="locked-target-name">{lockedTarget.name}</strong>
                            <span className="target-meta" id="locked-target-hp">
                              {Math.round(lockedTarget.hp)} / {Math.round(lockedTarget.maxHp)} HP
                            </span>
                          </div>
                          <div className="hp-track" aria-hidden="true">
                            <div
                              className={`hp-fill ${lockedTarget.kind === "monster" ? "hp-monster" : "hp-enemy"}`}
                              style={{
                                width: `${Math.max(0, Math.min(100, (lockedTarget.hp / Math.max(1, lockedTarget.maxHp)) * 100))}%`,
                              }}
                            />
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
                        className={own?.combatMode === "cannon" ? "btn-active" : undefined}
                        disabled={!lockedTarget || lockedTarget.kind === "monster"}
                        onClick={() =>
                          setCombatMode(own?.combatMode === "cannon" ? "none" : "cannon")
                        }
                      >
                        {own?.combatMode === "cannon" ? "Stop Cannons" : "Fire Cannons"}
                      </button>
                      <button
                        type="button"
                        className={own?.combatMode === "harpoon" ? "btn-active-harpoon" : undefined}
                        disabled={!lockedTarget || lockedTarget.kind !== "monster"}
                        onClick={() =>
                          setCombatMode(own?.combatMode === "harpoon" ? "none" : "harpoon")
                        }
                      >
                        {own?.combatMode === "harpoon" ? "Stop Harpoons" : "Launch Harpoons"}
                      </button>
                      <button
                        type="button"
                        id="repair-btn"
                        className={own?.repairing ? "btn-active-repair" : undefined}
                        onClick={toggleRepair}
                      >
                        {own?.repairing ? "Repairing…" : "Repair Hull"}
                      </button>
                      {lockedTarget && (
                        <button type="button" onClick={() => selectTarget(null)}>
                          Clear Target
                        </button>
                      )}
                    </div>
                    {own && (
                      <div className="ammo-switcher" aria-label="Ammunition selection">
                        <span className="ammo-label">Ammo:</span>
                        {(["round_shot", "chain_shot", "incendiary_shot"] as AmmoTypeId[]).map(
                          ammoId => {
                            const spec = AMMO_CATALOG[ammoId];
                            const stock =
                              ammoId === "chain_shot"
                                ? own.chainShotCount
                                : ammoId === "incendiary_shot"
                                  ? own.incendiaryShotCount
                                  : null;
                            const active = own.ammoType === ammoId;
                            return (
                              <button
                                key={ammoId}
                                type="button"
                                className={active ? "ammo-btn ammo-active" : "ammo-btn"}
                                disabled={stock !== null && stock <= 0}
                                onClick={() => setAmmo(ammoId)}
                              >
                                {spec.name}
                                {stock !== null ? ` (${stock})` : ""}
                              </button>
                            );
                          },
                        )}
                        {(["bronze_harpoon", "barbed_harpoon"] as AmmoTypeId[]).map(ammoId => {
                          const spec = AMMO_CATALOG[ammoId];
                          const stock = ammoId === "barbed_harpoon" ? own.barbedHarpoonCount : null;
                          const active = own.harpoonType === ammoId;
                          return (
                            <button
                              key={ammoId}
                              type="button"
                              className={active ? "ammo-btn ammo-active-harpoon" : "ammo-btn"}
                              disabled={stock !== null && stock <= 0}
                              onClick={() => setAmmo(ammoId)}
                            >
                              {spec.name}
                              {stock !== null ? ` (${stock})` : ""}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </section>
              <aside aria-label="Voyage information">
                <section aria-labelledby="course-heading">
                  <h2 id="course-heading">Your course</h2>
                  {own && (
                    <div className="own-hp-wrap">
                      <div className="target-line">
                        <span>Hull integrity</span>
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
                  )}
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
                            : `Open Sea · ${MAP_1_1.name}`}
                      </dd>
                    </div>
                    <div>
                      <dt>Rank</dt>
                      <dd id="own-rank">{own ? `${own.rank} (${rankTitle(own.rank)})` : "—"}</dd>
                    </div>
                    <div>
                      <dt>Gold · XP</dt>
                      <dd id="own-loot">{own ? `${own.gold}g · ${own.xp} XP` : "—"}</dd>
                    </div>
                    <div>
                      <dt>Kills</dt>
                      <dd id="own-kills">{own ? String(own.kills) : "—"}</dd>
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
                <section aria-labelledby="minimap-heading">
                  <h2 id="minimap-heading">Minimap</h2>
                  <Minimap
                    captains={captains}
                    contacts={minimapContacts}
                    ownId={own?.id}
                    disabled={!connected}
                    onMove={move}
                  />
                </section>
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
