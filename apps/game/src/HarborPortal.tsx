import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  ACHIEVEMENT_CATALOG,
  AMMO_CATALOG,
  CANNON_CATALOG,
  CREW_CATALOG,
  EQUIPMENT_CATALOG,
  GUILD_DOCTRINE_TIERS,
  MAPS,
  MARINE_BUNDLE,
  QUEST_CATALOG,
  SALVAGE_KEY,
  SHIP_HULLS,
  SOCIAL,
  computeShipStats,
  evaluateAchievements,
  isQuestComplete,
  rankTitle,
  type AuctionLotView,
  type CannonId,
  type CaptainProfile,
  type CrewSpecialistId,
  type EquipmentId,
  type GuildInfo,
  type GuildListItem,
  type LeaderboardSnapshot,
  type LimitedAmmoId,
  type LogbookEntry,
  type PrivateMessage,
  type QuestId,
  type ShipHullId,
  type TerritoryInfo,
} from "@seebataillon/shared";

type HarborTab =
  | "overview"
  | "shipyard"
  | "foundry"
  | "tavern"
  | "exchange"
  | "quests"
  | "guild"
  | "logbook"
  | "messages"
  | "leaderboard"
  | "achievements"
  | "auction";

async function apiGet<T>(path: string, token: string | null): Promise<T> {
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(path, { headers });
  const data = (await response.json().catch(() => ({}))) as { error?: string } & T;
  if (!response.ok) {
    throw new Error(data.error ?? "Harbor request failed.");
  }
  return data;
}

function formatTime(ms: number): string {
  try {
    return new Date(ms).toLocaleString([], {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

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

  // M5 Social tab state
  const [guilds, setGuilds] = useState<GuildListItem[]>([]);
  const [myGuild, setMyGuild] = useState<GuildInfo | null>(null);
  const [territories, setTerritories] = useState<TerritoryInfo[]>([]);
  const [guildName, setGuildName] = useState("");
  const [guildTag, setGuildTag] = useState("");
  const [guildMotto, setGuildMotto] = useState("");
  const [donateAmount, setDonateAmount] = useState("50");
  const [logbook, setLogbook] = useState<LogbookEntry[]>([]);
  const [inbox, setInbox] = useState<PrivateMessage[]>([]);
  const [outbox, setOutbox] = useState<PrivateMessage[]>([]);
  const [mailTo, setMailTo] = useState("");
  const [mailSubject, setMailSubject] = useState("");
  const [mailBody, setMailBody] = useState("");
  const [leaderboard, setLeaderboard] = useState<LeaderboardSnapshot | null>(null);
  const [auctionLots, setAuctionLots] = useState<AuctionLotView[]>([]);
  const [bidDrafts, setBidDrafts] = useState<Record<string, string>>({});

  const loadGuilds = useCallback(async () => {
    if (!token) return;
    try {
      const data = await apiGet<{
        guilds: GuildListItem[];
        myGuild: GuildInfo | null;
        territories: TerritoryInfo[];
      }>("/api/harbor/guilds", token);
      setGuilds(data.guilds);
      setMyGuild(data.myGuild);
      setTerritories(data.territories);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load battalions.");
    }
  }, [token]);

  const loadLogbook = useCallback(async () => {
    if (!token) return;
    try {
      const data = await apiGet<{ entries: LogbookEntry[] }>("/api/harbor/logbook", token);
      setLogbook(data.entries);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load logbook.");
    }
  }, [token]);

  const loadMessages = useCallback(async () => {
    if (!token) return;
    try {
      const data = await apiGet<{
        inbox: PrivateMessage[];
        outbox: PrivateMessage[];
        unreadCount: number;
      }>("/api/harbor/messages", token);
      setInbox(data.inbox);
      setOutbox(data.outbox);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load Harbor Mail.");
    }
  }, [token]);

  const loadLeaderboard = useCallback(async () => {
    try {
      const data = await apiGet<LeaderboardSnapshot>("/api/harbor/leaderboard", token);
      setLeaderboard(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load leaderboard.");
    }
  }, [token]);

  const loadAuction = useCallback(async () => {
    if (!token) return;
    try {
      const data = await apiGet<{ lots: AuctionLotView[]; profile: CaptainProfile }>(
        "/api/harbor/auction",
        token,
      );
      setAuctionLots(data.lots);
      setBidDrafts(prev => {
        const next = { ...prev };
        for (const lot of data.lots) {
          if (!next[lot.id] || Number(next[lot.id]) < lot.minNextBid) {
            next[lot.id] = String(lot.minNextBid);
          }
        }
        return next;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load Auction House.");
    }
  }, [token]);

  useEffect(() => {
    if (!profile) return;
    if (tab === "guild") void loadGuilds();
    else if (tab === "logbook") void loadLogbook();
    else if (tab === "messages") void loadMessages();
    else if (tab === "leaderboard") void loadLeaderboard();
    else if (tab === "auction") void loadAuction();
  }, [tab, profile, loadGuilds, loadLogbook, loadMessages, loadLeaderboard, loadAuction]);

  async function submitBid(lot: AuctionLotView) {
    setError("");
    setNotice("");
    setWorking(true);
    try {
      const amount = Math.round(Number(bidDrafts[lot.id] ?? lot.minNextBid));
      const data = await apiPost<{ lots: AuctionLotView[]; profile: CaptainProfile }>(
        "/api/harbor/auction/bid",
        { lotId: lot.id, amount },
        token,
      );
      onProfileChange(data.profile);
      setAuctionLots(data.lots);
      setNotice(`Bid ${amount}g placed on ${lot.title}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not place bid.");
    } finally {
      setWorking(false);
    }
  }

  async function submitCreateGuild(event: FormEvent) {
    event.preventDefault();
    setError("");
    setNotice("");
    setWorking(true);
    try {
      const data = await apiPost<{ profile: CaptainProfile; guild: GuildInfo }>(
        "/api/harbor/guilds/create",
        { name: guildName, tag: guildTag, motto: guildMotto },
        token,
      );
      onProfileChange(data.profile);
      setMyGuild(data.guild);
      setGuildName("");
      setGuildTag("");
      setGuildMotto("");
      setNotice(`Founded Battalion [${data.guild.tag}] ${data.guild.name}.`);
      await loadGuilds();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not found Battalion.");
    } finally {
      setWorking(false);
    }
  }

  async function submitJoinGuild(guildId: string) {
    setError("");
    setNotice("");
    setWorking(true);
    try {
      const data = await apiPost<{ profile: CaptainProfile; guild: GuildInfo }>(
        "/api/harbor/guilds/join",
        { guildId },
        token,
      );
      onProfileChange(data.profile);
      setMyGuild(data.guild);
      setNotice(`Joined Battalion [${data.guild.tag}] ${data.guild.name}.`);
      await loadGuilds();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not join Battalion.");
    } finally {
      setWorking(false);
    }
  }

  async function submitLeaveGuild() {
    setError("");
    setNotice("");
    setWorking(true);
    try {
      const data = await apiPost<{ profile: CaptainProfile }>("/api/harbor/guilds/leave", {}, token);
      onProfileChange(data.profile);
      setMyGuild(null);
      setNotice("You left your Battalion.");
      await loadGuilds();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not leave Battalion.");
    } finally {
      setWorking(false);
    }
  }

  async function submitDonateGuild(event: FormEvent) {
    event.preventDefault();
    setError("");
    setNotice("");
    setWorking(true);
    try {
      const amount = Math.round(Number(donateAmount));
      const data = await apiPost<{ profile: CaptainProfile; guild: GuildInfo }>(
        "/api/harbor/guilds/donate",
        { amount },
        token,
      );
      onProfileChange(data.profile);
      setMyGuild(data.guild);
      setNotice(`Donated ${amount}g to Battalion [${data.guild.tag}] treasury.`);
      await loadGuilds();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not donate to treasury.");
    } finally {
      setWorking(false);
    }
  }

  async function submitUpgradeDoctrine() {
    setError("");
    setNotice("");
    setWorking(true);
    try {
      const data = await apiPost<{ profile: CaptainProfile; guild: GuildInfo }>(
        "/api/harbor/guilds/upgrade",
        {},
        token,
      );
      onProfileChange(data.profile);
      setMyGuild(data.guild);
      setNotice(`Upgraded [${data.guild.tag}] to Fleet Doctrine Tier ${data.guild.perkLevel}.`);
      await loadGuilds();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not upgrade Fleet Doctrine.");
    } finally {
      setWorking(false);
    }
  }

  async function submitSendMessage(event: FormEvent) {
    event.preventDefault();
    setError("");
    setNotice("");
    setWorking(true);
    try {
      const data = await apiPost<{ message: PrivateMessage; profile: CaptainProfile }>(
        "/api/harbor/messages/send",
        { recipient: mailTo, subject: mailSubject, body: mailBody },
        token,
      );
      if (data.profile) onProfileChange(data.profile);
      setMailTo("");
      setMailSubject("");
      setMailBody("");
      setNotice(`Dispatched Harbor Mail to ${data.message.recipientName}.`);
      await loadMessages();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send message.");
    } finally {
      setWorking(false);
    }
  }

  async function markRead(messageId: string) {
    setError("");
    setWorking(true);
    try {
      const data = await apiPost<{ message: PrivateMessage; profile: CaptainProfile }>(
        `/api/harbor/messages/${encodeURIComponent(messageId)}/read`,
        {},
        token,
      );
      if (data.profile) onProfileChange(data.profile);
      await loadMessages();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update message.");
    } finally {
      setWorking(false);
    }
  }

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
            crew specialists, equipment, special ammunition, and active contracts between voyages.
          </p>
        </div>
        <figure className="harbor-banner">
          <img
            src="/harbor/harbor.jpg"
            alt="Port Alder anchorage at sunrise with a timber cutter moored along the quay."
          />
          <figcaption>Port Alder · Haven Reach Anchorage</figcaption>
        </figure>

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
  const currentMap = MAPS[profile.currentMapId] ?? MAPS["1-1"];
  const totalCannons =
    (profile.cannons.iron_six_pounder ?? 0) +
    (profile.cannons.brass_twelve_pounder ?? 0) +
    (profile.cannons.admiralty_eighteen_pounder ?? 0);

  return (
    <section className="harbor-panel" aria-labelledby="harbor-heading">
      <div className="harbor-header">
        <div>
          <h2 id="harbor-heading">Port Alder · {profile.captainName}</h2>
          <p id="harbor-summary">
            Rank {profile.rank} ({rankTitle(profile.rank)}) · {profile.gold}g ·{" "}
            <span id="harbor-doubloons">{profile.doubloons} Db</span> · {profile.xp} XP ·{" "}
            {activeHull.name} · Sector {currentMap.code}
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
          aria-selected={tab === "tavern"}
          className={tab === "tavern" ? "tab-active" : undefined}
          onClick={() => setTab("tavern")}
        >
          Salt &amp; Anchor Tavern
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "exchange"}
          className={tab === "exchange" ? "tab-active" : undefined}
          onClick={() => setTab("exchange")}
        >
          Salvage Exchange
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
        <button
          type="button"
          role="tab"
          aria-selected={tab === "guild"}
          className={tab === "guild" ? "tab-active" : undefined}
          onClick={() => setTab("guild")}
        >
          {profile.guildTag ? `Battalion [${profile.guildTag}]` : "Battalion"}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "logbook"}
          className={tab === "logbook" ? "tab-active" : undefined}
          onClick={() => setTab("logbook")}
        >
          Logbook
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "messages"}
          className={tab === "messages" ? "tab-active" : undefined}
          onClick={() => setTab("messages")}
        >
          {profile.unreadMessages > 0 ? `Harbor Mail (${profile.unreadMessages})` : "Harbor Mail"}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "leaderboard"}
          className={tab === "leaderboard" ? "tab-active" : undefined}
          onClick={() => setTab("leaderboard")}
        >
          Leaderboard
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "achievements"}
          className={tab === "achievements" ? "tab-active" : undefined}
          onClick={() => setTab("achievements")}
        >
          {(() => {
            const ready = evaluateAchievements(profile).filter(a => a.unlocked && !a.claimed).length;
            return ready > 0 ? `Commendations (${ready})` : "Commendations";
          })()}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "auction"}
          className={tab === "auction" ? "tab-active" : undefined}
          onClick={() => setTab("auction")}
        >
          Auction House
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
        <div className="harbor-overview">
          <figure className="harbor-banner">
            <img
              src="/harbor/harbor.jpg"
              alt="Port Alder anchorage at sunrise with a timber cutter moored along the quay."
            />
            <figcaption>Port Alder · Haven Reach Anchorage</figcaption>
          </figure>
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
                <dt>Broadside · Harpoon</dt>
                <dd>
                  {stats.cannonDamage} · {stats.harpoonDamage} dmg
                </dd>
              </div>
              <div>
                <dt>Reload · Repair</dt>
                <dd>
                  {(stats.cannonReloadMs / 1000).toFixed(2)}s · {stats.repairPerSecond} HP/s
                </dd>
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
            <h3>Service Record &amp; Sector</h3>
            <dl>
              <div>
                <dt>Rank</dt>
                <dd>
                  {profile.rank} — {rankTitle(profile.rank)}
                </dd>
              </div>
              <div>
                <dt>Last sector</dt>
                <dd>
                  {currentMap.code} · {currentMap.name}
                </dd>
              </div>
              <div>
                <dt>Treasury</dt>
                <dd id="harbor-gold">
                  {profile.gold}g · {profile.doubloons} Db
                </dd>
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
            <h3>Crew &amp; Boarding Marines</h3>
            <dl>
              <div>
                <dt>Boarding marines</dt>
                <dd>
                  {profile.marines} / {MARINE_BUNDLE.maxMarines}
                </dd>
              </div>
              <div>
                <dt>Specialists aboard</dt>
                <dd>{profile.crew.length} / 4</dd>
              </div>
              <div>
                <dt>Gold · XP bonuses</dt>
                <dd>
                  {Math.round(stats.goldMultiplier * 100)}% · {Math.round(stats.xpMultiplier * 100)}%
                </dd>
              </div>
              <div>
                <dt>Chain · Incendiary · Barbed</dt>
                <dd>
                  {profile.ammo.chain_shot} · {profile.ammo.incendiary_shot} ·{" "}
                  {profile.ammo.barbed_harpoon}
                </dd>
              </div>
            </dl>
          </article>
          </div>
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
                    {locked ? `Requires Rank ${spec.minRank}` : `Buy ${spec.name} (${spec.price}g)`}
                  </button>
                )}
              </article>
            );
          })}
        </div>
      )}

      {tab === "foundry" && (
        <div className="harbor-foundry">
          <figure className="foundry-banner">
            <img
              src="/harbor/cannon.jpg"
              alt="Cast-iron deck cannon mounted on an oak carriage beside coiled rope and round shot."
            />
            <figcaption>Port Alder Foundry &amp; Powder Magazine</figcaption>
          </figure>
          <div className="harbor-grid">
          {(Object.keys(CANNON_CATALOG) as CannonId[]).map(id => {
            const spec = CANNON_CATALOG[id];
            const ownedCount = profile.cannons[id] ?? 0;
            const slotsFull = totalCannons >= stats.cannonSlots;
            const hasWeakerCannon = (Object.keys(CANNON_CATALOG) as CannonId[]).some(
              otherId =>
                CANNON_CATALOG[otherId].damagePerCannon < spec.damagePerCannon &&
                (profile.cannons[otherId] ?? 0) > 0,
            );
            const canUpgradeSlot = slotsFull && hasWeakerCannon;
            const blockedBySlots = slotsFull && !canUpgradeSlot;
            const usesDb = Boolean(spec.doubloonPrice && spec.doubloonPrice > 0);
            const cantAfford = usesDb
              ? profile.doubloons < (spec.doubloonPrice ?? 0)
              : profile.gold < spec.price;
            const priceText = usesDb ? `${spec.doubloonPrice} Db` : `${spec.price}g`;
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
                  disabled={working || blockedBySlots || cantAfford}
                  onClick={() =>
                    void runAction(
                      "/api/harbor/foundry/buy-cannon",
                      { cannonId: id },
                      canUpgradeSlot
                        ? `Upgraded a weaker gun slot to ${spec.name}.`
                        : `Mounted a ${spec.name}.`,
                    )
                  }
                >
                  {blockedBySlots
                    ? "All slots full"
                    : canUpgradeSlot
                      ? `Upgrade Slot (${priceText})`
                      : `Buy Cannon (${priceText})`}
                </button>
              </article>
            );
          })}

          {(
            [
              "chain_shot",
              "grapeshot",
              "incendiary_shot",
              "ap_shot",
              "barbed_harpoon",
            ] as LimitedAmmoId[]
          ).map(id => {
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
        </div>
      )}

      {tab === "tavern" && (
        <div className="harbor-grid">
          <article className="harbor-card" data-tavern-item="marines">
            <h3>Boarding Marines Squad</h3>
            <p>
              Close-range fighters able to grapple and board weakened enemy ships (50% HP or lower,
              within 95 units) for heavy damage and bonus salvage Gold.
            </p>
            <dl>
              <div>
                <dt>Aboard</dt>
                <dd id="harbor-marines">
                  {profile.marines} / {MARINE_BUNDLE.maxMarines}
                </dd>
              </div>
              <div>
                <dt>Squad size</dt>
                <dd>+{MARINE_BUNDLE.squadSize} marines</dd>
              </div>
            </dl>
            <button
              type="button"
              disabled={
                working ||
                profile.marines >= MARINE_BUNDLE.maxMarines ||
                profile.gold < MARINE_BUNDLE.price
              }
              onClick={() =>
                void runAction(
                  "/api/harbor/tavern/hire-marines",
                  {},
                  `Hired ${MARINE_BUNDLE.squadSize} Boarding Marines.`,
                )
              }
            >
              {profile.marines >= MARINE_BUNDLE.maxMarines
                ? "Company Full"
                : `Hire ${MARINE_BUNDLE.squadSize} Marines (${MARINE_BUNDLE.price}g)`}
            </button>
          </article>

          {(Object.keys(CREW_CATALOG) as CrewSpecialistId[]).map(id => {
            const spec = CREW_CATALOG[id];
            const hired = profile.crew.includes(id);
            const cantAfford = !hired && profile.gold < spec.price;
            return (
              <article key={id} className="harbor-card" data-specialist-id={id}>
                <h3>{spec.name}</h3>
                <p>{spec.description}</p>
                <dl>
                  <div>
                    <dt>Bonus</dt>
                    <dd>{spec.bonusText}</dd>
                  </div>
                </dl>
                {hired ? (
                  <button type="button" disabled>
                    Aboard Ship
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={working || cantAfford}
                    onClick={() =>
                      void runAction(
                        "/api/harbor/tavern/hire-specialist",
                        { specialistId: id },
                        `${spec.name} joined your crew.`,
                      )
                    }
                  >
                    Hire {spec.name} ({spec.price}g)
                  </button>
                )}
              </article>
            );
          })}
        </div>
      )}

      {tab === "exchange" && (
        <div className="harbor-grid">
          <article className="harbor-card" data-item-id="salvage_key">
            <h3>Salvage Key</h3>
            <p>
              Unlocks Sunken Lockboxes in Sectors 2/2 and 3/1 for rich Gold, XP, and 5 Armor-Piercing
              Shot.
            </p>
            <dl>
              <div>
                <dt>Carried</dt>
                <dd id="harbor-keys">
                  {profile.salvageKeys} / {SALVAGE_KEY.maxKeys}
                </dd>
              </div>
              <div>
                <dt>Price</dt>
                <dd>{SALVAGE_KEY.price}g</dd>
              </div>
            </dl>
            <button
              type="button"
              disabled={
                working ||
                profile.salvageKeys >= SALVAGE_KEY.maxKeys ||
                profile.gold < SALVAGE_KEY.price
              }
              onClick={() =>
                void runAction(
                  "/api/harbor/exchange/buy-key",
                  {},
                  "Acquired a Salvage Key.",
                )
              }
            >
              Buy Salvage Key ({SALVAGE_KEY.price}g)
            </button>
          </article>
          {(Object.keys(EQUIPMENT_CATALOG) as EquipmentId[]).map(id => {
            const spec = EQUIPMENT_CATALOG[id];
            const owned = profile.ownedEquipment.includes(id);
            const equipped = profile.equipment[spec.slot] === id;
            const usesDb = Boolean(spec.doubloonPrice && spec.doubloonPrice > 0);
            const cantAfford =
              !owned &&
              (usesDb ? profile.doubloons < (spec.doubloonPrice ?? 0) : profile.gold < spec.price);
            const priceLabel = usesDb ? `${spec.doubloonPrice} Db` : `${spec.price}g`;
            const slotLabel =
              spec.slot === "sails"
                ? "Sails"
                : spec.slot === "plating"
                  ? "Hull Plating"
                  : "Figurehead";
            return (
              <article key={id} className="harbor-card" data-equipment-id={id}>
                <h3>{spec.name}</h3>
                <p>{spec.description}</p>
                <dl>
                  <div>
                    <dt>Slot</dt>
                    <dd>{slotLabel}</dd>
                  </div>
                  {spec.bonusHp > 0 && (
                    <div>
                      <dt>Hull HP</dt>
                      <dd>+{spec.bonusHp}</dd>
                    </div>
                  )}
                  {spec.bonusSpeed > 0 && (
                    <div>
                      <dt>Speed</dt>
                      <dd>+{spec.bonusSpeed} u/s</dd>
                    </div>
                  )}
                  {spec.speedMultiplier > 1 && (
                    <div>
                      <dt>Speed bonus</dt>
                      <dd>+{Math.round((spec.speedMultiplier - 1) * 100)}%</dd>
                    </div>
                  )}
                  {spec.bonusCannonDamage > 0 && (
                    <div>
                      <dt>Cannon dmg</dt>
                      <dd>+{spec.bonusCannonDamage}</dd>
                    </div>
                  )}
                  {spec.xpMultiplier > 1 && (
                    <div>
                      <dt>XP bonus</dt>
                      <dd>+{Math.round((spec.xpMultiplier - 1) * 100)}%</dd>
                    </div>
                  )}
                </dl>
                {equipped ? (
                  <button type="button" disabled>
                    Equipped
                  </button>
                ) : owned ? (
                  <button
                    type="button"
                    disabled={working}
                    onClick={() =>
                      void runAction(
                        "/api/harbor/exchange/equip",
                        { itemId: id },
                        `Equipped ${spec.name}.`,
                      )
                    }
                  >
                    Equip {spec.name}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={working || cantAfford}
                    onClick={() =>
                      void runAction(
                        "/api/harbor/exchange/buy",
                        { itemId: id },
                        `Purchased and equipped ${spec.name}.`,
                      )
                    }
                  >
                    Buy {spec.name} ({priceLabel})
                  </button>
                )}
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

      {tab === "guild" && (
        <div className="harbor-grid">
          {myGuild ? (
            <article className="harbor-card" id="my-battalion-card">
              <h3>
                [{myGuild.tag}] {myGuild.name}
              </h3>
              <p>{myGuild.motto || "No battalion motto posted."}</p>
              <dl>
                <div>
                  <dt>Members</dt>
                  <dd>
                    {myGuild.memberCount} / {SOCIAL.guildMaxMembers}
                  </dd>
                </div>
                <div>
                  <dt>Territories held</dt>
                  <dd>{myGuild.territoriesHeld}</dd>
                </div>
                <div>
                  <dt>Battalion treasury</dt>
                  <dd id="guild-treasury">{myGuild.treasuryGold}g</dd>
                </div>
                <div>
                  <dt>Fleet Doctrine</dt>
                  <dd id="guild-doctrine">
                    Tier {myGuild.perkLevel} / 3
                    {myGuild.perkLevel > 0
                      ? ` (+${myGuild.perkLevel * 5}% speed & repair)`
                      : ""}
                  </dd>
                </div>
              </dl>
              <form className="harbor-form" onSubmit={submitDonateGuild}>
                <label htmlFor="guild-donate-amount">
                  Donate Gold (25–1000g)
                  <input
                    id="guild-donate-amount"
                    type="number"
                    min={25}
                    max={1000}
                    step={5}
                    value={donateAmount}
                    onChange={e => setDonateAmount(e.target.value)}
                    required
                  />
                </label>
                <button
                  type="submit"
                  disabled={working || profile.gold < 25}
                >
                  Donate Gold
                </button>
              </form>
              {myGuild.leaderAccountId === profile.accountId && (() => {
                const nextTier = GUILD_DOCTRINE_TIERS.find(t => t.level === myGuild.perkLevel + 1);
                return (
                  <button
                    type="button"
                    id="upgrade-doctrine-btn"
                    disabled={working || !nextTier || myGuild.treasuryGold < nextTier.cost}
                    onClick={() => void submitUpgradeDoctrine()}
                  >
                    {nextTier
                      ? `Upgrade Doctrine (${nextTier.cost}g)`
                      : "Fleet Doctrine Maxed"}
                  </button>
                );
              })()}
              <div className="table-scroll">
                <table className="harbor-table">
                  <thead>
                    <tr>
                      <th>Captain</th>
                      <th>Role</th>
                      <th>Rank</th>
                      <th>Kills</th>
                      <th>XP</th>
                    </tr>
                  </thead>
                  <tbody>
                    {myGuild.members.map(m => (
                      <tr key={m.accountId}>
                        <td>{m.captainName}</td>
                        <td>{m.role === "leader" ? "Commander" : "Captain"}</td>
                        <td>{m.rank}</td>
                        <td>{m.kills}</td>
                        <td>{m.xp}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <button
                type="button"
                className="btn-secondary"
                disabled={working}
                onClick={() => void submitLeaveGuild()}
              >
                Leave Battalion
              </button>
            </article>
          ) : (
            <article className="harbor-card">
              <h3>Found a Battalion ({SOCIAL.guildFoundCost}g)</h3>
              <p>
                Rally captains under a shared banner to capture the Sovereign Shoal Beacon in
                Sector 2/1 (+15% Gold &amp; XP bonus).
              </p>
              <form className="harbor-form" onSubmit={submitCreateGuild}>
                <label htmlFor="guild-name">
                  Battalion name
                  <input
                    id="guild-name"
                    value={guildName}
                    onChange={e => setGuildName(e.target.value)}
                    minLength={3}
                    maxLength={24}
                    placeholder="e.g. Iron Tide"
                    required
                  />
                </label>
                <label htmlFor="guild-tag">
                  Tag (2–4 chars)
                  <input
                    id="guild-tag"
                    value={guildTag}
                    onChange={e => setGuildTag(e.target.value.toUpperCase())}
                    minLength={2}
                    maxLength={4}
                    placeholder="IRON"
                    required
                  />
                </label>
                <label htmlFor="guild-motto">
                  Motto (optional)
                  <input
                    id="guild-motto"
                    value={guildMotto}
                    onChange={e => setGuildMotto(e.target.value)}
                    maxLength={100}
                    placeholder="Hold the shoals."
                  />
                </label>
                <button
                  type="submit"
                  disabled={working || profile.gold < SOCIAL.guildFoundCost}
                >
                  Found Battalion ({SOCIAL.guildFoundCost}g)
                </button>
              </form>
            </article>
          )}

          <article className="harbor-card">
            <h3>Territory Control</h3>
            <ul className="social-list">
              {territories.length === 0 ? (
                <li>No contested beacons registered.</li>
              ) : (
                territories.map(t => (
                  <li key={t.id}>
                    <strong>{t.name}</strong>
                    <span>
                      Sector {MAPS[t.mapId]?.code ?? t.mapId} ·{" "}
                      {t.ownerGuildTag
                        ? `Held by [${t.ownerGuildTag}] ${t.ownerGuildName}`
                        : "Unclaimed"}
                    </span>
                  </li>
                ))
              )}
            </ul>
            <h3>Active Battalions</h3>
            {guilds.length === 0 ? (
              <p>No battalions founded yet.</p>
            ) : (
              <ul className="social-list">
                {guilds.map(g => (
                  <li key={g.id} className="social-list-row">
                    <div>
                      <strong>
                        [{g.tag}] {g.name}
                      </strong>
                      <span>
                        {g.memberCount} captains · {g.territoriesHeld} territories
                      </span>
                    </div>
                    {!myGuild && (
                      <button
                        type="button"
                        disabled={working || g.memberCount >= SOCIAL.guildMaxMembers}
                        onClick={() => void submitJoinGuild(g.id)}
                      >
                        Join
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <button
              type="button"
              className="btn-secondary"
              disabled={working}
              onClick={() => void loadGuilds()}
            >
              Refresh Battalions
            </button>
          </article>
        </div>
      )}

      {tab === "logbook" && (
        <article className="harbor-card" id="logbook-panel">
          <div className="panel-head-row">
            <h3>Captain&apos;s Logbook</h3>
            <button
              type="button"
              className="btn-secondary"
              disabled={working}
              onClick={() => void loadLogbook()}
            >
              Refresh Log
            </button>
          </div>
          {logbook.length === 0 ? (
            <p>No entries recorded yet. Sail out, trade in Harbor, or complete contracts.</p>
          ) : (
            <ul className="social-list" id="logbook-list">
              {logbook.map(entry => (
                <li key={entry.id}>
                  <div className="log-row-head">
                    <span className={`log-badge log-${entry.category}`}>{entry.category}</span>
                    <span className="log-time">{formatTime(entry.createdAt)}</span>
                  </div>
                  <p>{entry.summary}</p>
                </li>
              ))}
            </ul>
          )}
        </article>
      )}

      {tab === "messages" && (
        <div className="harbor-grid">
          <article className="harbor-card">
            <h3>Send Harbor Mail</h3>
            <form className="harbor-form" onSubmit={submitSendMessage}>
              <label htmlFor="mail-recipient">
                Recipient (username or captain name)
                <input
                  id="mail-recipient"
                  value={mailTo}
                  onChange={e => setMailTo(e.target.value)}
                  minLength={2}
                  maxLength={24}
                  placeholder="e.g. mate_m5"
                  required
                />
              </label>
              <label htmlFor="mail-subject">
                Subject
                <input
                  id="mail-subject"
                  value={mailSubject}
                  onChange={e => setMailSubject(e.target.value)}
                  minLength={1}
                  maxLength={SOCIAL.messageSubjectMax}
                  placeholder="Convoy rendezvous"
                  required
                />
              </label>
              <label htmlFor="mail-body">
                Message
                <textarea
                  id="mail-body"
                  rows={4}
                  value={mailBody}
                  onChange={e => setMailBody(e.target.value)}
                  minLength={1}
                  maxLength={SOCIAL.messageBodyMax}
                  placeholder="Meet at Lantern Cay before dusk."
                  required
                />
              </label>
              <button type="submit" disabled={working}>
                Send Mail
              </button>
            </form>
          </article>

          <article className="harbor-card">
            <div className="panel-head-row">
              <h3>Inbox ({inbox.length})</h3>
              <button
                type="button"
                className="btn-secondary"
                disabled={working}
                onClick={() => void loadMessages()}
              >
                Refresh
              </button>
            </div>
            {inbox.length === 0 ? (
              <p>Your inbox is empty.</p>
            ) : (
              <ul className="social-list" id="mail-inbox">
                {inbox.map(m => (
                  <li key={m.id}>
                    <div className="log-row-head">
                      <strong>
                        {m.readAt === null ? "Unread · " : ""}
                        {m.subject}
                      </strong>
                      <span className="log-time">{formatTime(m.createdAt)}</span>
                    </div>
                    <span className="log-time">From {m.senderName}</span>
                    <p>{m.body}</p>
                    {m.readAt === null && (
                      <button
                        type="button"
                        className="btn-secondary"
                        disabled={working}
                        onClick={() => void markRead(m.id)}
                      >
                        Mark Read
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}

            <h3>Sent ({outbox.length})</h3>
            {outbox.length === 0 ? (
              <p>No dispatches sent yet.</p>
            ) : (
              <ul className="social-list" id="mail-outbox">
                {outbox.map(m => (
                  <li key={m.id}>
                    <div className="log-row-head">
                      <strong>{m.subject}</strong>
                      <span className="log-time">To {m.recipientName}</span>
                    </div>
                    <p>{m.body}</p>
                  </li>
                ))}
              </ul>
            )}
          </article>
        </div>
      )}

      {tab === "leaderboard" && (
        <div className="harbor-grid">
          <article className="harbor-card">
            <div className="panel-head-row">
              <h3>Top Captains</h3>
              <button
                type="button"
                className="btn-secondary"
                disabled={working}
                onClick={() => void loadLeaderboard()}
              >
                Refresh
              </button>
            </div>
            <div className="table-scroll">
              <table className="harbor-table" id="leaderboard-captains">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Captain</th>
                    <th>Rank</th>
                    <th>Hull</th>
                    <th>Kills</th>
                    <th>XP</th>
                    <th>Gold</th>
                  </tr>
                </thead>
                <tbody>
                  {(leaderboard?.captains ?? []).map(c => (
                    <tr key={`${c.rankPosition}-${c.captainName}`}>
                      <td>{c.rankPosition}</td>
                      <td>
                        {c.guildTag ? `[${c.guildTag}] ` : ""}
                        {c.captainName}
                      </td>
                      <td>{c.rank}</td>
                      <td>{SHIP_HULLS[c.activeShipId]?.name ?? c.activeShipId}</td>
                      <td>{c.kills}</td>
                      <td>{c.xp}</td>
                      <td>{c.gold}g</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </article>

          <article className="harbor-card">
            <h3>Top Battalions</h3>
            {leaderboard && leaderboard.guilds.length > 0 ? (
              <div className="table-scroll">
                <table className="harbor-table" id="leaderboard-guilds">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Battalion</th>
                      <th>Members</th>
                      <th>Territories</th>
                      <th>Kills</th>
                      <th>XP</th>
                    </tr>
                  </thead>
                  <tbody>
                    {leaderboard.guilds.map(g => (
                      <tr key={`${g.rankPosition}-${g.tag}`}>
                        <td>{g.rankPosition}</td>
                        <td>
                          [{g.tag}] {g.name}
                        </td>
                        <td>{g.memberCount}</td>
                        <td>{g.territoriesHeld}</td>
                        <td>{g.totalKills}</td>
                        <td>{g.totalXp}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p>No battalions ranked yet.</p>
            )}
          </article>
        </div>
      )}
      {tab === "achievements" && (
        <div className="harbor-grid" id="commendations-grid">
          {evaluateAchievements(profile).map(status => {
            const spec = ACHIEVEMENT_CATALOG[status.id];
            const pct = Math.max(0, Math.min(100, (status.progress / Math.max(1, status.target)) * 100));
            return (
              <article
                key={status.id}
                className="harbor-card"
                data-achievement-id={status.id}
              >
                <h3>{spec.title}</h3>
                <p>{spec.description}</p>
                <div className="hp-track" aria-hidden="true">
                  <div className="hp-fill hp-own" style={{ width: `${pct}%` }} />
                </div>
                <dl>
                  <div>
                    <dt>Progress</dt>
                    <dd>
                      {status.progress} / {status.target}
                    </dd>
                  </div>
                  <div>
                    <dt>Reward</dt>
                    <dd>
                      {spec.rewardGold}g
                      {spec.rewardDoubloons ? ` · ${spec.rewardDoubloons} Db` : ""} ·{" "}
                      {spec.rewardXp} XP
                    </dd>
                  </div>
                </dl>
                {status.claimed ? (
                  <button type="button" disabled>
                    Claimed
                  </button>
                ) : status.unlocked ? (
                  <button
                    type="button"
                    disabled={working}
                    onClick={() =>
                      void runAction(
                        "/api/harbor/achievements/claim",
                        { achievementId: status.id },
                        `Claimed ${spec.title} (+${spec.rewardGold}g, +${spec.rewardXp} XP)!`,
                      )
                    }
                  >
                    Claim {spec.title}
                  </button>
                ) : (
                  <button type="button" disabled>
                    Locked
                  </button>
                )}
              </article>
            );
          })}
        </div>
      )}
      {tab === "auction" && (
        <div className="harbor-grid" id="auction-grid">
          {auctionLots.map(lot => {
            const draftVal = bidDrafts[lot.id] ?? String(lot.minNextBid);
            const minsLeft = Math.max(0, Math.ceil((lot.endsAt - Date.now()) / 60_000));
            return (
              <article key={lot.id} className="harbor-card" data-spec-id={lot.specId}>
                <h3>{lot.title}</h3>
                <p>{lot.description}</p>
                <dl>
                  <div>
                    <dt>Current bid</dt>
                    <dd>{lot.currentBid > 0 ? `${lot.currentBid}g` : `Opening ${lot.startingBid}g`}</dd>
                  </div>
                  <div>
                    <dt>Highest bidder</dt>
                    <dd>
                      {lot.highestBidderName
                        ? `${lot.highestBidderName}${lot.isOwnBid ? " (You)" : ""}`
                        : "No bids yet"}
                    </dd>
                  </div>
                  <div>
                    <dt>Time remaining</dt>
                    <dd>{minsLeft} min</dd>
                  </div>
                </dl>
                <form
                  className="harbor-form"
                  onSubmit={e => {
                    e.preventDefault();
                    void submitBid(lot);
                  }}
                >
                  <label htmlFor={`bid-${lot.id}`}>
                    Bid amount (min {lot.minNextBid}g)
                    <input
                      id={`bid-${lot.id}`}
                      type="number"
                      min={lot.minNextBid}
                      step={1}
                      value={draftVal}
                      onChange={e =>
                        setBidDrafts(prev => ({ ...prev, [lot.id]: e.target.value }))
                      }
                      disabled={working || lot.isOwnBid}
                    />
                  </label>
                  <button
                    type="submit"
                    disabled={working || lot.isOwnBid || profile.gold < lot.minNextBid}
                  >
                    {lot.isOwnBid ? "Winning Bid" : `Place Bid (${lot.minNextBid}g+)`}
                  </button>
                </form>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
