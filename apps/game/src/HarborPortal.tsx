import { useState, type FormEvent } from "react";
import {
  AMMO_CATALOG,
  CANNON_CATALOG,
  QUEST_CATALOG,
  SHIP_HULLS,
  computeShipStats,
  isQuestComplete,
  rankTitle,
  type CannonId,
  type CaptainProfile,
  type LimitedAmmoId,
  type QuestId,
  type ShipHullId,
} from "@seebataillon/shared";

type HarborTab = "overview" | "shipyard" | "foundry" | "quests";

async function apiPost<T>(
  path: string,
  body: Record<string, unknown>,
  token: string | null,
): Promise<T> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(path, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
  const data = (await response.json().catch(() => ({}))) as { error?: string } & T;
  if (!response.ok) {
    throw new Error(data.error ?? "Harbor request failed.");
  }
  return data;
}

export function HarborPortal({
  profile,
  token,
  busy,
  onAuth,
  onProfileChange,
  onLogout,
  onSetSail,
}: {
  profile: CaptainProfile | null;
  token: string | null;
  busy: boolean;
  onAuth: (nextToken: string, nextProfile: CaptainProfile) => void;
  onProfileChange: (nextProfile: CaptainProfile) => void;
  onLogout: () => Promise<void>;
  onSetSail: () => void;
}) {
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [tab, setTab] = useState<HarborTab>("overview");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [captainInput, setCaptainInput] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [working, setWorking] = useState(false);

  async function submitAuth(event: FormEvent) {
    event.preventDefault();
    setError("");
    setNotice("");
    setWorking(true);
    try {
      const path = authMode === "register" ? "/api/auth/register" : "/api/auth/login";
      const payload =
        authMode === "register"
          ? { username, password, captainName: captainInput }
          : { username, password };
      const data = await apiPost<{ token: string; profile: CaptainProfile }>(path, payload, null);
      setPassword("");
      onAuth(data.token, data.profile);
      setNotice(
        authMode === "register"
          ? `Commission signed for ${data.profile.captainName}.`
          : `Welcome back to Port Alder, ${data.profile.captainName}.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign in.");
    } finally {
      setWorking(false);
    }
  }

  async function runAction(path: string, body: Record<string, unknown>, successMsg: string) {
    setError("");
    setNotice("");
    setWorking(true);
    try {
      const data = await apiPost<{ profile: CaptainProfile }>(path, body, token);
      onProfileChange(data.profile);
      setNotice(successMsg);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Harbor action failed.");
    } finally {
      setWorking(false);
    }
  }

  if (!profile) {
    return (
      <section className="harbor-panel harbor-auth" aria-labelledby="harbor-auth-heading">
        <div className="harbor-hero">
          <h2 id="harbor-auth-heading">Port Alder Harbor Portal</h2>
          <p>
            Create a Captain commission to save your Gold, XP, Rank, upgraded ships, cannons,
            special ammunition, and active contracts between voyages.
          </p>
        </div>

        <div className="harbor-tabs" role="tablist" aria-label="Harbor access">
          <button
            type="button"
            role="tab"
            aria-selected={authMode === "login"}
            className={authMode === "login" ? "tab-active" : undefined}
            onClick={() => {
              setAuthMode("login");
              setError("");
            }}
          >
            Sign In
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={authMode === "register"}
            className={authMode === "register" ? "tab-active" : undefined}
            onClick={() => {
              setAuthMode("register");
              setError("");
            }}
          >
            Create Captain
          </button>
        </div>

        <form className="harbor-form" onSubmit={submitAuth}>
          <label htmlFor="harbor-username">
            Username
            <input
              id="harbor-username"
              value={username}
              onChange={e => setUsername(e.target.value)}
              minLength={3}
              maxLength={20}
              autoComplete="username"
              placeholder="e.g. captain_ada"
              required
            />
          </label>
          {authMode === "register" && (
            <label htmlFor="harbor-captain">
              Captain name
              <input
                id="harbor-captain"
                value={captainInput}
                onChange={e => setCaptainInput(e.target.value)}
                minLength={2}
                maxLength={20}
                autoComplete="nickname"
                placeholder="e.g. Ada"
                required
              />
            </label>
          )}
          <label htmlFor="harbor-password">
            Password
            <input
              id="harbor-password"
              type="password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              minLength={6}
              maxLength={72}
              autoComplete={authMode === "register" ? "new-password" : "current-password"}
              placeholder="At least 6 characters"
              required
            />
          </label>
          <button type="submit" disabled={working}>
            {working
              ? "Please wait…"
              : authMode === "register"
                ? "Sign commission"
                : "Enter Harbor"}
          </button>
        </form>

        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </section>
    );
  }

  const stats = computeShipStats(profile);
  const activeHull = SHIP_HULLS[profile.activeShipId];
  const totalCannons =
    (profile.cannons.iron_six_pounder ?? 0) + (profile.cannons.brass_twelve_pounder ?? 0);

  return (
    <section className="harbor-panel" aria-labelledby="harbor-heading">
      <div className="harbor-header">
        <div>
          <h2 id="harbor-heading">Port Alder · {profile.captainName}</h2>
          <p id="harbor-summary">
            Rank {profile.rank} ({rankTitle(profile.rank)}) · {profile.gold}g · {profile.xp} XP ·{" "}
            {activeHull.name}
          </p>
        </div>
        <div className="harbor-header-actions">
          <button type="button" onClick={onSetSail} disabled={busy || working}>
            Set sail
          </button>
          <button type="button" className="btn-secondary" onClick={() => void onLogout()}>
            Sign out
          </button>
        </div>
      </div>

      <div className="harbor-tabs" role="tablist" aria-label="Harbor districts">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "overview"}
          className={tab === "overview" ? "tab-active" : undefined}
          onClick={() => setTab("overview")}
        >
          Overview
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "shipyard"}
          className={tab === "shipyard" ? "tab-active" : undefined}
          onClick={() => setTab("shipyard")}
        >
          Drydock &amp; Shipyard
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "foundry"}
          className={tab === "foundry" ? "tab-active" : undefined}
          onClick={() => setTab("foundry")}
        >
          Foundry &amp; Magazine
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "quests"}
          className={tab === "quests" ? "tab-active" : undefined}
          onClick={() => setTab("quests")}
        >
          Harbor Master
        </button>
      </div>

      {notice && (
        <p className="harbor-notice" role="status">
          {notice}
        </p>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      {tab === "overview" && (
        <div className="harbor-grid">
          <article className="harbor-card">
            <h3>Active Vessel — {activeHull.name}</h3>
            <dl>
              <div>
                <dt>Hull integrity</dt>
                <dd>{stats.maxHp} HP</dd>
              </div>
              <div>
                <dt>Top speed</dt>
                <dd>{stats.speed} u/s</dd>
              </div>
              <div>
                <dt>Broadside damage</dt>
                <dd>{stats.cannonDamage} dmg</dd>
              </div>
              <div>
                <dt>Cannon slots</dt>
                <dd>
                  {totalCannons} / {stats.cannonSlots} fitted
                </dd>
              </div>
            </dl>
          </article>
          <article className="harbor-card">
            <h3>Service Record</h3>
            <dl>
              <div>
                <dt>Rank</dt>
                <dd>
                  {profile.rank} — {rankTitle(profile.rank)}
                </dd>
              </div>
              <div>
                <dt>Treasury</dt>
                <dd id="harbor-gold">{profile.gold}g</dd>
              </div>
              <div>
                <dt>Experience</dt>
                <dd>{profile.xp} XP</dd>
              </div>
              <div>
                <dt>Victories</dt>
                <dd>{profile.kills}</dd>
              </div>
            </dl>
          </article>
          <article className="harbor-card">
            <h3>Special Ordnance</h3>
            <dl>
              <div>
                <dt>Chain Shot</dt>
                <dd>{profile.ammo.chain_shot}</dd>
              </div>
              <div>
                <dt>Incendiary Shot</dt>
                <dd>{profile.ammo.incendiary_shot}</dd>
              </div>
              <div>
                <dt>Barbed Harpoons</dt>
                <dd>{profile.ammo.barbed_harpoon}</dd>
              </div>
            </dl>
          </article>
        </div>
      )}

      {tab === "shipyard" && (
        <div className="harbor-grid">
          {(Object.keys(SHIP_HULLS) as ShipHullId[]).map(id => {
            const spec = SHIP_HULLS[id];
            const owned = profile.ownedShips.includes(id);
            const active = profile.activeShipId === id;
            const locked = !owned && profile.rank < spec.minRank;
            const cantAfford = !owned && profile.gold < spec.price;
            return (
              <article key={id} className="harbor-card" data-ship-id={id}>
                <h3>{spec.name}</h3>
                <p>{spec.description}</p>
                <dl>
                  <div>
                    <dt>Hull HP</dt>
                    <dd>{spec.maxHp}</dd>
                  </div>
                  <div>
                    <dt>Speed</dt>
                    <dd>{spec.speed} u/s</dd>
                  </div>
                  <div>
                    <dt>Cannon slots</dt>
                    <dd>{spec.cannonSlots}</dd>
                  </div>
                  <div>
                    <dt>Requirement</dt>
                    <dd>Rank {spec.minRank}</dd>
                  </div>
                </dl>
                {active ? (
                  <button type="button" disabled>
                    Active Hull
                  </button>
                ) : owned ? (
                  <button
                    type="button"
                    disabled={working}
                    onClick={() =>
                      void runAction(
                        "/api/harbor/shipyard/equip",
                        { shipId: id },
                        `${spec.name} rigged for sea.`,
                      )
                    }
                  >
                    Equip {spec.name}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={working || locked || cantAfford}
                    onClick={() =>
                      void runAction(
                        "/api/harbor/shipyard/buy",
                        { shipId: id },
                        `Purchased and rigged the ${spec.name}.`,
                      )
                    }
                  >
                    {locked
                      ? `Requires Rank ${spec.minRank}`
                      : `Buy ${spec.name} (${spec.price}g)`}
                  </button>
                )}
              </article>
            );
          })}
        </div>
      )}

      {tab === "foundry" && (
        <div className="harbor-grid">
          {(Object.keys(CANNON_CATALOG) as CannonId[]).map(id => {
            const spec = CANNON_CATALOG[id];
            const ownedCount = profile.cannons[id] ?? 0;
            const slotsFull = totalCannons >= stats.cannonSlots;
            const cantAfford = profile.gold < spec.price;
            return (
              <article key={id} className="harbor-card">
                <h3>{spec.name}</h3>
                <p>{spec.description}</p>
                <dl>
                  <div>
                    <dt>Damage / gun</dt>
                    <dd>+{spec.damagePerCannon}</dd>
                  </div>
                  <div>
                    <dt>Owned</dt>
                    <dd>{ownedCount}</dd>
                  </div>
                  <div>
                    <dt>Slots used</dt>
                    <dd>
                      {totalCannons} / {stats.cannonSlots}
                    </dd>
                  </div>
                </dl>
                <button
                  type="button"
                  disabled={working || slotsFull || cantAfford}
                  onClick={() =>
                    void runAction(
                      "/api/harbor/foundry/buy-cannon",
                      { cannonId: id },
                      `Mounted a ${spec.name}.`,
                    )
                  }
                >
                  {slotsFull ? "All slots full" : `Buy Cannon (${spec.price}g)`}
                </button>
              </article>
            );
          })}

          {(["chain_shot", "incendiary_shot", "barbed_harpoon"] as LimitedAmmoId[]).map(id => {
            const spec = AMMO_CATALOG[id];
            const count = profile.ammo[id] ?? 0;
            const cantAfford = profile.gold < spec.price;
            return (
              <article key={id} className="harbor-card">
                <h3>{spec.name}</h3>
                <p>{spec.description}</p>
                <dl>
                  <div>
                    <dt>Damage</dt>
                    <dd>{Math.round(spec.damageMultiplier * 100)}%</dd>
                  </div>
                  <div>
                    <dt>In stock</dt>
                    <dd>{count}</dd>
                  </div>
                  <div>
                    <dt>Crate size</dt>
                    <dd>{spec.bundleSize}</dd>
                  </div>
                </dl>
                <button
                  type="button"
                  disabled={working || cantAfford}
                  onClick={() =>
                    void runAction(
                      "/api/harbor/magazine/buy-ammo",
                      { ammoType: id },
                      `Loaded ${spec.bundleSize} ${spec.name}.`,
                    )
                  }
                >
                  Buy {spec.name} ({spec.price}g)
                </button>
              </article>
            );
          })}
        </div>
      )}

      {tab === "quests" && (
        <div className="harbor-grid">
          {(Object.keys(QUEST_CATALOG) as QuestId[]).map(id => {
            const spec = QUEST_CATALOG[id];
            const isCompleted = profile.completedQuests.includes(id);
            const isActive = profile.activeQuest?.questId === id;
            const activeProg = isActive ? profile.activeQuest : null;
            const readyToClaim = activeProg ? isQuestComplete(activeProg) : false;
            return (
              <article key={id} className="harbor-card" data-quest-id={id}>
                <h3>{spec.name}</h3>
                <p>{spec.description}</p>
                <dl>
                  <div>
                    <dt>Reward</dt>
                    <dd>
                      {spec.rewardGold}g · {spec.rewardXp} XP
                      {spec.promoteToRank ? ` · Rank ${spec.promoteToRank}` : ""}
                    </dd>
                  </div>
                  {activeProg && (
                    <div>
                      <dt>Progress</dt>
                      <dd>
                        {spec.require.npcKills > 0
                          ? `Ships ${activeProg.npcKills}/${spec.require.npcKills} `
                          : ""}
                        {spec.require.monsterKills > 0
                          ? `Monsters ${activeProg.monsterKills}/${spec.require.monsterKills} `
                          : ""}
                        {spec.require.glitters > 0
                          ? `Glitters ${activeProg.glitters}/${spec.require.glitters}`
                          : ""}
                      </dd>
                    </div>
                  )}
                </dl>
                {isCompleted ? (
                  <button type="button" disabled>
                    Completed
                  </button>
                ) : isActive ? (
                  <button
                    type="button"
                    disabled={working || !readyToClaim}
                    onClick={() =>
                      void runAction(
                        "/api/harbor/quests/claim",
                        {},
                        `Claimed reward for ${spec.name}!`,
                      )
                    }
                  >
                    {readyToClaim ? `Claim ${spec.name}` : "In Progress"}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={working || profile.activeQuest !== null}
                    onClick={() =>
                      void runAction(
                        "/api/harbor/quests/accept",
                        { questId: id },
                        `Accepted ${spec.name}.`,
                      )
                    }
                  >
                    Accept {spec.name}
                  </button>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
