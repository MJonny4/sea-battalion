import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  ACHIEVEMENT_CATALOG,
  ACTION_ITEM_CATALOG,
  ACTION_ITEM_IDS,
  AMMO_CATALOG,
  BOARDING_GEAR_CATALOG,
  BOARDING_GEAR_IDS,
  CANNON_CATALOG,
  CANNON_IDS,
  CASTLE_CATALOG,
  CASTLE_SECTIONS,
  CREW_CATALOG,
  EQUIPMENT_CATALOG,
  GEM_CATALOG,
  GEM_SLOTS,
  GUILD_DOCTRINE_TIERS,
  ISLAND_TOWER_SLOTS,
  ISLAND_TOWER_TYPES,
  MAPS,
  MARINE_BUNDLE,
  QUEST_CATALOG,
  SALVAGE_KEY,
  SHIP_HULLS,
  SOCIAL,
  castleUpgradeCost,
  computeShipStats,
  evaluateAchievements,
  isQuestComplete,
  rankTitle,
  type AchievementId,
  type ActionItemId,
  type AuctionLotView,
  type BoardingGearId,
  type CannonId,
  type CaptainProfile,
  type CastleModuleId,
  type CastleSectionId,
  type CrewSpecialistId,
  type EquipmentId,
  type GemId,
  type GemSlotId,
  type GuildInfo,
  type GuildListItem,
  type IslandTowerType,
  type LeaderboardSnapshot,
  type LimitedAmmoId,
  type LogbookEntry,
  type PrivateMessage,
  type QuestId,
  type ShipHullId,
  type TerritoryInfo,
} from "@seebataillon/shared";
import {
  ACTION_ITEM_ICONS,
  AMMO_ICONS,
  BOARDING_GEAR_ICONS,
  CANNON_ICONS,
  CASTLE_ICON,
  CREW_ICONS,
  DISTRICT_META,
  EQUIPMENT_SLOT_ICONS,
  GEM_ICON,
  KEY_ICON,
  QUEST_SEAL_ICON,
  SHIP_PREVIEW_ICONS,
  TOWER_ICON,
  auctionLotIcon,
  type HarborTab,
} from "./harborAssets";

type ShipyardView = "hulls" | "castles" | "gems";
type FoundryFilter = "all" | "cannons" | "ammo" | "harpoons" | "actions";
type ExchangeFilter = "all" | "sails" | "plating" | "figurehead" | "keys";
type FoundryKey = CannonId | LimitedAmmoId | ActionItemId;
type TavernKey = "marines" | CrewSpecialistId | BoardingGearId;
type ExchangeKey = "salvage_key" | EquipmentId;

const LIMITED_AMMO_ORDER: readonly LimitedAmmoId[] = [
  "chain_shot",
  "grapeshot",
  "incendiary_shot",
  "ap_shot",
  "hollow_shot",
  "frostflame_shot",
  "shrapnel_shot",
  "wardbreaker_shot",
  "repair_shot",
  "lead_harpoon",
  "barbed_harpoon",
  "iron_harpoon",
  "steel_harpoon",
];

const CASTLE_SECTION_ORDER: readonly CastleSectionId[] = [
  "forecastle",
  "topcastle",
  "aftcastle",
  "wardhouse",
];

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

function formatDelta(value: number, suffix = ""): string {
  if (value === 0) return "";
  return value > 0 ? ` (+${value}${suffix})` : ` (${value}${suffix})`;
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

interface InspectorStat {
  label: string;
  value: string;
}

interface InspectorData {
  category: string;
  name: string;
  image: string;
  alt: string;
  price?: string;
  description: string;
  stats: InspectorStat[];
  actionLabel?: string;
  actionDisabled?: boolean;
  onAction?: () => void;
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

  // District filters & Inspector selections
  const [shipyardView, setShipyardView] = useState<ShipyardView>("hulls");
  const [foundryFilter, setFoundryFilter] = useState<FoundryFilter>("all");
  const [exchangeFilter, setExchangeFilter] = useState<ExchangeFilter>("all");
  const [selectedShipId, setSelectedShipId] = useState<ShipHullId>("ship_cutter");
  const [selectedCastleModuleId, setSelectedCastleModuleId] =
    useState<CastleModuleId>("powder_hoist");
  const [selectedGemId, setSelectedGemId] = useState<GemId>("gem_ruby_1");
  const [selectedGemSlot, setSelectedGemSlot] = useState<GemSlotId>("offense_1");
  const [selectedFoundryKey, setSelectedFoundryKey] = useState<FoundryKey>("iron_six_pounder");
  const [selectedTavernKey, setSelectedTavernKey] = useState<TavernKey>("marines");
  const [selectedExchangeKey, setSelectedExchangeKey] = useState<ExchangeKey>("salvage_key");
  const [selectedQuestId, setSelectedQuestId] = useState<QuestId>("trial_mate");
  const [selectedAchievementId, setSelectedAchievementId] =
    useState<AchievementId>("battalion_founder");
  const [selectedAuctionId, setSelectedAuctionId] = useState<string>("");

  // Social tab state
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

  useEffect(() => {
    if (profile?.activeShipId) {
      setSelectedShipId(profile.activeShipId);
    }
  }, [profile?.activeShipId]);

  useEffect(() => {
    if (profile?.activeQuest?.questId) {
      setSelectedQuestId(profile.activeQuest.questId);
    }
  }, [profile?.activeQuest?.questId]);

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
      setSelectedAuctionId(prev =>
        prev && data.lots.some(l => l.id === prev) ? prev : (data.lots[0]?.id ?? ""),
      );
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

  async function submitBuildTower(
    territoryId: string,
    slot: number,
    towerType: IslandTowerType,
  ) {
    setError("");
    setNotice("");
    setWorking(true);
    try {
      const data = await apiPost<{
        profile: CaptainProfile;
        guild: GuildInfo;
        territories: TerritoryInfo[];
      }>("/api/harbor/guilds/build-tower", { territoryId, slot, towerType }, token);
      onProfileChange(data.profile);
      setMyGuild(data.guild);
      setTerritories(data.territories);
      setNotice(`Built ${ISLAND_TOWER_TYPES[towerType].name} in Slot ${slot + 1}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not construct defense tower.");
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
      <section className="harbor-shell harbor-auth-shell" aria-labelledby="harbor-auth-heading">
        <div className="harbor-auth-crest">
          <img src="/harbor/crest.jpg" alt="" />
          <div className="harbor-auth-crest-copy">
            <h2 id="harbor-auth-heading">Port Alder Harbor Portal</h2>
            <p>
              Create a Captain commission to save your Gold, Doubloons, XP, Rank, upgraded ships,
              cannons, crew specialists, equipment, and active contracts between voyages.
            </p>
          </div>
        </div>
        <figure className="harbor-banner">
          <img
            src="/harbor/harbor.jpg"
            alt="Port Alder anchorage at sunrise with a timber cutter moored along the quay."
          />
          <figcaption>Port Alder · Haven Reach Anchorage</figcaption>
        </figure>

        <div className="harbor-tabs harbor-nav-bar" role="tablist" aria-label="Harbor access">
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

        <form className="harbor-form harbor-auth-form" onSubmit={submitAuth}>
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
  const totalCannons = CANNON_IDS.reduce((sum, id) => sum + (profile.cannons[id] ?? 0), 0);
  const achievementStatuses = evaluateAchievements(profile);
  const readyAchievementsCount = achievementStatuses.filter(a => a.unlocked && !a.claimed).length;
  const meta = DISTRICT_META[tab];

  function buildInspector(): InspectorData | null {
    if (!profile) return null;
    if (tab === "overview") {
      return {
        category: "Active Warship",
        name: activeHull.name,
        image: SHIP_PREVIEW_ICONS[profile.activeShipId],
        alt: `${activeHull.name} 3D hull preview`,
        price: `Rank ${activeHull.minRank} Hull`,
        description: activeHull.description,
        stats: [
          { label: "Hull integrity", value: `${stats.maxHp} HP` },
          { label: "Top speed", value: `${stats.speed} u/s` },
          { label: "Broadside · Harpoon", value: `${stats.cannonDamage} · ${stats.harpoonDamage}` },
          { label: "Cannon slots", value: `${totalCannons} / ${stats.cannonSlots}` },
          { label: "Reload · Repair", value: `${(stats.cannonReloadMs / 1000).toFixed(2)}s · ${stats.repairPerSecond}/s` },
        ],
        actionLabel: "Open Sea Chart",
        actionDisabled: busy || working,
        onAction: onSetSail,
      };
    }

    if (tab === "shipyard") {
      if (shipyardView === "castles") {
        const mod = CASTLE_CATALOG[selectedCastleModuleId] ?? CASTLE_CATALOG.powder_hoist;
        const current = profile.castles[mod.section];
        const curLv = current && current.moduleId === mod.id ? current.level : 0;
        const nextLv = curLv + 1;
        const maxed = curLv >= mod.maxLevel;
        const rawCost = castleUpgradeCost(mod.section, Math.min(mod.maxLevel, nextLv));
        const discount = profile.guildId && territories.some(t => t.ownerGuildId === profile.guildId) ? 0.9 : 1;
        const goldCost = Math.max(1, Math.round(rawCost.gold * discount));
        const priceText = rawCost.doubloons > 0 ? `${rawCost.doubloons} Db` : `${goldCost}g`;
        const cantAfford =
          !maxed &&
          (rawCost.doubloons > 0
            ? profile.doubloons < rawCost.doubloons
            : profile.gold < goldCost);
        return {
          category: CASTLE_SECTIONS[mod.section].name,
          name: mod.name,
          image: CASTLE_ICON,
          alt: mod.name,
          price: maxed ? `Max Lv.${mod.maxLevel}` : priceText,
          description: mod.description,
          stats: [
            { label: "Effect / Level", value: mod.bonusPerLevelText },
            { label: "Current Level", value: `Lv.${curLv} / ${mod.maxLevel}` },
            {
              label: "Action",
              value: current && current.moduleId !== mod.id ? `Replaces ${CASTLE_CATALOG[current.moduleId].name}` : maxed ? "Fully upgraded" : `Upgrade to Lv.${nextLv}`,
            },
          ],
          actionLabel: maxed ? "Castle Maxed" : `Confirm: Build Lv.${nextLv} (${priceText})`,
          actionDisabled: working || maxed || cantAfford,
          onAction: () =>
            void runAction(
              "/api/harbor/shipyard/upgrade-castle",
              { section: mod.section, moduleId: mod.id },
              `${CASTLE_SECTIONS[mod.section].name} fitted with ${mod.name} Lv.${nextLv}.`,
            ),
        };
      }
      if (shipyardView === "gems") {
        const gem = GEM_CATALOG[selectedGemId] ?? GEM_CATALOG.gem_ruby_1;
        const owned = profile.ownedGems.includes(gem.id);
        const equippedEntry = (Object.entries(profile.equippedGems) as Array<[GemSlotId, GemId | undefined]>).find(
          ([, gid]) => gid === gem.id,
        );
        const priceText = gem.doubloonPrice ? `${gem.doubloonPrice} Db` : `${gem.price}g`;
        const cantAfford =
          !owned &&
          (gem.doubloonPrice ? profile.doubloons < gem.doubloonPrice : profile.gold < gem.price);
        return {
          category: `${gem.category.toUpperCase()} GEM`,
          name: gem.name,
          image: GEM_ICON,
          alt: gem.name,
          price: owned ? (equippedEntry ? "Slotted" : "Owned") : priceText,
          description: gem.description,
          stats: [
            { label: "Bonus", value: gem.bonusText },
            { label: "Stat Type", value: gem.statType.replace("_", " ") },
            { label: "Target Slot", value: selectedGemSlot.replace("_", " ") },
          ],
          actionLabel: !owned
            ? `Confirm: Cut (${priceText})`
            : equippedEntry
              ? `Confirm: Unequip`
              : `Confirm: Slot in ${selectedGemSlot.replace("_", " ")}`,
          actionDisabled: working || cantAfford,
          onAction: !owned
            ? () =>
                void runAction(
                  "/api/harbor/shipyard/buy-gem",
                  { gemId: gem.id },
                  `Cut and vaulted ${gem.name}.`,
                )
            : equippedEntry
              ? () =>
                  void runAction(
                    "/api/harbor/shipyard/equip-gem",
                    { slot: equippedEntry[0], gemId: null },
                    `Removed ${gem.name}.`,
                  )
              : () =>
                  void runAction(
                    "/api/harbor/shipyard/equip-gem",
                    { slot: selectedGemSlot, gemId: gem.id },
                    `Fitted ${gem.name} into ${selectedGemSlot.replace("_", " ")}.`,
                  ),
        };
      }
      const spec = SHIP_HULLS[selectedShipId] ?? activeHull;
      const owned = profile.ownedShips.includes(spec.id);
      const active = profile.activeShipId === spec.id;
      const locked = !owned && profile.rank < spec.minRank;
      const cantAfford = !owned && profile.gold < spec.price;
      return {
        category: "Ship Hull",
        name: spec.name,
        image: SHIP_PREVIEW_ICONS[spec.id],
        alt: `${spec.name} 3D hull preview`,
        price: owned ? (active ? "Equipped" : "Owned") : `${spec.price}g`,
        description: spec.description,
        stats: [
          {
            label: "Hull HP",
            value: `${spec.maxHp}${spec.id !== activeHull.id ? formatDelta(spec.maxHp - activeHull.maxHp) : ""}`,
          },
          {
            label: "Base Speed",
            value: `${spec.speed} u/s${spec.id !== activeHull.id ? formatDelta(spec.speed - activeHull.speed) : ""}`,
          },
          {
            label: "Cannon Slots",
            value: `${spec.cannonSlots}${spec.id !== activeHull.id ? formatDelta(spec.cannonSlots - activeHull.cannonSlots) : ""}`,
          },
          { label: "Rank Req.", value: `Rank ${spec.minRank}` },
        ],
        actionLabel: active
          ? "Active Vessel"
          : owned
            ? `Confirm: Equip ${spec.name}`
            : locked
              ? `Locked (Rank ${spec.minRank})`
              : `Confirm: Buy (${spec.price}g)`,
        actionDisabled: working || active || locked || cantAfford,
        onAction: owned
          ? () =>
              void runAction(
                "/api/harbor/shipyard/equip",
                { shipId: spec.id },
                `${spec.name} rigged for sea.`,
              )
          : () =>
              void runAction(
                "/api/harbor/shipyard/buy",
                { shipId: spec.id },
                `Purchased and rigged the ${spec.name}.`,
              ),
      };
    }

    if (tab === "foundry") {
      if (selectedFoundryKey in ACTION_ITEM_CATALOG) {
        const id = selectedFoundryKey as ActionItemId;
        const spec = ACTION_ITEM_CATALOG[id];
        const count = profile.actionItems[id] ?? 0;
        const usesDb = Boolean(spec.doubloonPrice && spec.doubloonPrice > 0);
        const priceText = usesDb ? `${spec.doubloonPrice} Db` : `${spec.price}g`;
        const cantAfford = usesDb
          ? profile.doubloons < (spec.doubloonPrice ?? 0)
          : profile.gold < Math.round(spec.price * 0.9);
        return {
          category: "Tactical Item",
          name: spec.name,
          image: ACTION_ITEM_ICONS[id],
          alt: spec.name,
          price: `${priceText} / ${spec.bundleSize}`,
          description: spec.description,
          stats: [
            { label: "Crate Size", value: `${spec.bundleSize} uses` },
            { label: "Cooldown", value: `${Math.round(spec.cooldownMs / 1000)}s` },
            { label: "In Stock", value: String(count) },
          ],
          actionLabel: `Confirm: Stock ${spec.bundleSize} (${priceText})`,
          actionDisabled: working || cantAfford,
          onAction: () =>
            void runAction(
              "/api/harbor/foundry/buy-action-item",
              { itemId: id },
              `Stocked ${spec.bundleSize}x ${spec.name}.`,
            ),
        };
      }
      if (selectedFoundryKey in CANNON_CATALOG) {
        const id = selectedFoundryKey as CannonId;
        const spec = CANNON_CATALOG[id];
        const ownedCount = profile.cannons[id] ?? 0;
        const slotsFull = totalCannons >= stats.cannonSlots;
        const hasWeaker = CANNON_IDS.some(
          otherId =>
            (CANNON_CATALOG[otherId].damagePerCannon < spec.damagePerCannon ||
              (spec.specialty && otherId === "iron_six_pounder")) &&
            (profile.cannons[otherId] ?? 0) > 0,
        );
        const canUpgrade = slotsFull && hasWeaker;
        const blocked = slotsFull && !canUpgrade;
        const usesDb = Boolean(spec.doubloonPrice && spec.doubloonPrice > 0);
        const cantAfford = usesDb
          ? profile.doubloons < (spec.doubloonPrice ?? 0)
          : profile.gold < spec.price;
        const priceText = usesDb ? `${spec.doubloonPrice} Db` : `${spec.price}g`;
        return {
          category: spec.specialty ? "Specialty Ordnance" : "Deck Ordnance",
          name: spec.name,
          image: CANNON_ICONS[id],
          alt: spec.name,
          price: priceText,
          description: spec.description,
          stats: [
            { label: "Damage / Gun", value: `+${spec.damagePerCannon}` },
            { label: "Owned", value: String(ownedCount) },
            { label: "Slots Used", value: `${totalCannons} / ${stats.cannonSlots}` },
            { label: "Action", value: canUpgrade ? "Replaces weaker gun" : "Mounts open slot" },
          ],
          actionLabel: blocked
            ? "Slots Full"
            : canUpgrade
              ? `Confirm: Upgrade (${priceText})`
              : `Confirm: Mount (${priceText})`,
          actionDisabled: working || blocked || cantAfford,
          onAction: () =>
            void runAction(
              "/api/harbor/foundry/buy-cannon",
              { cannonId: id },
              canUpgrade
                ? `Upgraded a weaker gun slot to ${spec.name}.`
                : `Mounted a ${spec.name}.`,
            ),
        };
      }
      const ammoId = selectedFoundryKey as LimitedAmmoId;
      const spec = AMMO_CATALOG[ammoId];
      const count = profile.ammo[ammoId] ?? 0;
      const usesDb = Boolean(spec.doubloonPrice && spec.doubloonPrice > 0);
      const priceText = usesDb ? `${spec.doubloonPrice} Db` : `${spec.price}g`;
      const cantAfford = usesDb
        ? profile.doubloons < (spec.doubloonPrice ?? 0)
        : profile.gold < spec.price;
      return {
        category: spec.kind === "harpoon" ? "Harpoon Bolts" : "Cannon Shot",
        name: spec.name,
        image: AMMO_ICONS[ammoId],
        alt: spec.name,
        price: `${priceText} / ${spec.bundleSize}`,
        description: spec.description,
        stats: [
          {
            label: spec.isRepairAmmo ? "Base Heal" : "Damage Mult.",
            value: spec.isRepairAmmo
              ? `+${spec.baseHeal ?? 22} HP`
              : `${Math.round(spec.damageMultiplier * 100)}%`,
          },
          { label: "Crate Size", value: `${spec.bundleSize} rounds` },
          { label: "In Stock", value: String(count) },
        ],
        actionLabel: `Confirm: Load ${spec.bundleSize} (${priceText})`,
        actionDisabled: working || cantAfford,
        onAction: () =>
          void runAction(
            "/api/harbor/magazine/buy-ammo",
            { ammoType: ammoId },
            `Loaded ${spec.bundleSize} ${spec.name}.`,
          ),
      };
    }

    if (tab === "tavern") {
      if (selectedTavernKey in BOARDING_GEAR_CATALOG) {
        const gId = selectedTavernKey as BoardingGearId;
        const spec = BOARDING_GEAR_CATALOG[gId];
        const owned = profile.boardingGear.includes(gId);
        const cantAfford = !owned && profile.gold < spec.price;
        return {
          category: "Boarding Gear",
          name: spec.name,
          image: BOARDING_GEAR_ICONS[gId],
          alt: spec.name,
          price: owned ? "Equipped" : `${spec.price}g`,
          description: spec.description,
          stats: [
            { label: "Atk / Marine", value: `+${spec.atkPerMarine}` },
            { label: "Def / Marine", value: `+${spec.defPerMarine}` },
          ],
          actionLabel: owned ? "Already Equipped" : `Confirm: Outfit (${spec.price}g)`,
          actionDisabled: working || owned || cantAfford,
          onAction: () =>
            void runAction(
              "/api/harbor/tavern/buy-boarding-gear",
              { gearId: gId },
              `Outfitted boarding company with ${spec.name}.`,
            ),
        };
      }
      if (selectedTavernKey === "marines") {
        const full = profile.marines >= MARINE_BUNDLE.maxMarines;
        const cantAfford = profile.gold < MARINE_BUNDLE.price;
        return {
          category: "Boarding Company",
          name: "Boarding Marines Squad",
          image: CREW_ICONS.marines,
          alt: "Boarding marines axes and tricorn",
          price: `${MARINE_BUNDLE.price}g / +${MARINE_BUNDLE.squadSize}`,
          description:
            "Close-range fighters able to grapple and board weakened enemy ships (50% HP or lower, or 65% HP after Grapeshot, within 95 units) for heavy damage and salvage Gold.",
          stats: [
            { label: "Aboard", value: `${profile.marines} / ${MARINE_BUNDLE.maxMarines}` },
            { label: "Squad Size", value: `+${MARINE_BUNDLE.squadSize} marines` },
          ],
          actionLabel: full
            ? "Company Full"
            : `Confirm: Muster ${MARINE_BUNDLE.squadSize} (${MARINE_BUNDLE.price}g)`,
          actionDisabled: working || full || cantAfford,
          onAction: () =>
            void runAction(
              "/api/harbor/tavern/hire-marines",
              {},
              `Hired ${MARINE_BUNDLE.squadSize} Boarding Marines.`,
            ),
        };
      }
      const spec = CREW_CATALOG[selectedTavernKey as CrewSpecialistId];
      const hired = profile.crew.includes(spec.id);
      const cantAfford = !hired && profile.gold < spec.price;
      return {
        category: "Crew Specialist",
        name: spec.name,
        image: CREW_ICONS.specialist,
        alt: spec.name,
        price: hired ? "Aboard Ship" : `${spec.price}g`,
        description: spec.description,
        stats: [
          { label: "Passive Bonus", value: spec.bonusText },
          { label: "Specialists", value: `${profile.crew.length} / 4 aboard` },
        ],
        actionLabel: hired ? "Already Aboard" : `Confirm: Hire (${spec.price}g)`,
        actionDisabled: working || hired || cantAfford,
        onAction: () =>
          void runAction(
            "/api/harbor/tavern/hire-specialist",
            { specialistId: spec.id },
            `${spec.name} joined your crew.`,
          ),
      };
    }

    if (tab === "exchange") {
      if (selectedExchangeKey === "salvage_key") {
        const full = profile.salvageKeys >= SALVAGE_KEY.maxKeys;
        const cantAfford = profile.gold < SALVAGE_KEY.price;
        return {
          category: "Salvage Tool",
          name: "Salvage Key",
          image: KEY_ICON,
          alt: "Heavy brass salvage chest key",
          price: `${SALVAGE_KEY.price}g`,
          description:
            "Unlocks Sunken Lockboxes in Sectors 2/2 and 3/1 for rich Gold, Doubloons, XP, and 5 Armor-Piercing Shot.",
          stats: [
            { label: "Carried", value: `${profile.salvageKeys} / ${SALVAGE_KEY.maxKeys}` },
            { label: "Price", value: `${SALVAGE_KEY.price}g` },
          ],
          actionLabel: full
            ? "Keyring Full"
            : `Confirm: Buy Key (${SALVAGE_KEY.price}g)`,
          actionDisabled: working || full || cantAfford,
          onAction: () =>
            void runAction("/api/harbor/exchange/buy-key", {}, "Acquired a Salvage Key."),
        };
      }
      const spec = EQUIPMENT_CATALOG[selectedExchangeKey];
      const owned = profile.ownedEquipment.includes(spec.id);
      const equipped = profile.equipment[spec.slot] === spec.id;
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
      const eqStats: InspectorStat[] = [{ label: "Slot", value: slotLabel }];
      if (spec.bonusHp > 0) eqStats.push({ label: "Hull HP", value: `+${spec.bonusHp}` });
      if (spec.bonusSpeed > 0) eqStats.push({ label: "Speed", value: `+${spec.bonusSpeed} u/s` });
      if (spec.speedMultiplier > 1) {
        eqStats.push({
          label: "Speed Bonus",
          value: `+${Math.round((spec.speedMultiplier - 1) * 100)}%`,
        });
      }
      if (spec.bonusCannonDamage > 0) {
        eqStats.push({ label: "Cannon Dmg", value: `+${spec.bonusCannonDamage}` });
      }
      if (spec.xpMultiplier > 1) {
        eqStats.push({
          label: "XP Bonus",
          value: `+${Math.round((spec.xpMultiplier - 1) * 100)}%`,
        });
      }
      return {
        category: slotLabel,
        name: spec.name,
        image: EQUIPMENT_SLOT_ICONS[spec.slot],
        alt: spec.name,
        price: owned ? (equipped ? "Equipped" : "Owned") : priceLabel,
        description: spec.description,
        stats: eqStats,
        actionLabel: equipped
          ? "Currently Fitted"
          : owned
            ? `Confirm: Equip`
            : `Confirm: Buy (${priceLabel})`,
        actionDisabled: working || equipped || cantAfford,
        onAction: owned
          ? () =>
              void runAction(
                "/api/harbor/exchange/equip",
                { itemId: spec.id },
                `Equipped ${spec.name}.`,
              )
          : () =>
              void runAction(
                "/api/harbor/exchange/buy",
                { itemId: spec.id },
                `Purchased and equipped ${spec.name}.`,
              ),
      };
    }

    if (tab === "quests") {
      const spec = QUEST_CATALOG[selectedQuestId] ?? QUEST_CATALOG.trial_mate;
      const isCompleted = profile.completedQuests.includes(spec.id);
      const isActive = profile.activeQuest?.questId === spec.id;
      const activeProg = isActive ? profile.activeQuest : null;
      const readyToClaim = activeProg ? isQuestComplete(activeProg) : false;
      const reqParts: string[] = [];
      if (spec.require.npcKills > 0) {
        reqParts.push(`${spec.require.npcKills} ${spec.require.npcKills === 1 ? "Ship" : "Ships"}`);
      }
      if (spec.require.monsterKills > 0) {
        reqParts.push(
          `${spec.require.monsterKills} ${spec.require.monsterKills === 1 ? "Monster" : "Monsters"}`,
        );
      }
      if (spec.require.glitters > 0) {
        reqParts.push(
          `${spec.require.glitters} ${spec.require.glitters === 1 ? "Glitter" : "Glitters"}`,
        );
      }
      return {
        category: spec.promoteToRank ? "Rank Trial" : "Bounty Contract",
        name: spec.name,
        image: DISTRICT_META.quests.image,
        alt: spec.name,
        price: `${spec.rewardGold}g · ${spec.rewardXp} XP`,
        description: spec.description,
        stats: [
          { label: "Objectives", value: reqParts.join(" · ") || "Complete task" },
          {
            label: "Reward",
            value: `${spec.rewardGold}g · ${spec.rewardXp} XP${spec.promoteToRank ? ` · Rank ${spec.promoteToRank}` : ""}`,
          },
          {
            label: "Status",
            value: isCompleted ? "Completed" : readyToClaim ? "Ready to claim" : isActive ? "Active" : "Available",
          },
        ],
        actionLabel: isCompleted
          ? "Contract Complete"
          : isActive
            ? readyToClaim
              ? "Confirm: Claim Reward"
              : "Active Contract"
            : "Confirm: Accept Contract",
        actionDisabled:
          working ||
          isCompleted ||
          (isActive ? !readyToClaim : profile.activeQuest !== null),
        onAction: isActive
          ? () =>
              void runAction(
                "/api/harbor/quests/claim",
                {},
                `Claimed reward for ${spec.name}!`,
              )
          : () =>
              void runAction(
                "/api/harbor/quests/accept",
                { questId: spec.id },
                `Accepted ${spec.name}.`,
              ),
      };
    }

    if (tab === "achievements") {
      const status =
        achievementStatuses.find(a => a.id === selectedAchievementId) ?? achievementStatuses[0];
      if (!status) return null;
      const spec = ACHIEVEMENT_CATALOG[status.id];
      return {
        category: "Commendation",
        name: spec.title,
        image: KEY_ICON,
        alt: spec.title,
        price: `${spec.rewardGold}g${spec.rewardDoubloons ? ` · ${spec.rewardDoubloons} Db` : ""}`,
        description: spec.description,
        stats: [
          { label: "Progress", value: `${status.progress} / ${status.target}` },
          { label: "XP Reward", value: `+${spec.rewardXp} XP` },
          {
            label: "Status",
            value: status.claimed ? "Claimed" : status.unlocked ? "Ready" : "Locked",
          },
        ],
        actionLabel: status.claimed
          ? "Already Claimed"
          : status.unlocked
            ? "Confirm: Claim Award"
            : "Locked",
        actionDisabled: working || status.claimed || !status.unlocked,
        onAction: () =>
          void runAction(
            "/api/harbor/achievements/claim",
            { achievementId: status.id },
            `Claimed ${spec.title} (+${spec.rewardGold}g, +${spec.rewardXp} XP)!`,
          ),
      };
    }

    if (tab === "auction") {
      const lot = auctionLots.find(l => l.id === selectedAuctionId) ?? auctionLots[0];
      if (!lot) return null;
      const minsLeft = Math.max(0, Math.ceil((lot.endsAt - Date.now()) / 60_000));
      return {
        category: "Auction Lot",
        name: lot.title,
        image: auctionLotIcon(lot.specId),
        alt: lot.title,
        price: lot.currentBid > 0 ? `${lot.currentBid}g` : `Open ${lot.startingBid}g`,
        description: lot.description,
        stats: [
          { label: "Min. Next Bid", value: `${lot.minNextBid}g` },
          {
            label: "Leader",
            value: lot.highestBidderName
              ? `${lot.highestBidderName}${lot.isOwnBid ? " (You)" : ""}`
              : "None yet",
          },
          { label: "Time Left", value: `${minsLeft} min` },
        ],
        actionLabel: lot.isOwnBid
          ? "Leading Bid"
          : `Confirm: Bid ${bidDrafts[lot.id] ?? lot.minNextBid}g`,
        actionDisabled: working || lot.isOwnBid || profile.gold < lot.minNextBid,
        onAction: () => void submitBid(lot),
      };
    }

    return null;
  }

  const inspector = buildInspector();
  const visibleCannons =
    foundryFilter === "all" || foundryFilter === "cannons"
      ? CANNON_IDS
      : [];
  const visibleAmmo = LIMITED_AMMO_ORDER.filter(id => {
    const kind = AMMO_CATALOG[id].kind;
    if (foundryFilter === "all") return true;
    if (foundryFilter === "ammo") return kind === "cannon";
    if (foundryFilter === "harpoons") return kind === "harpoon";
    return false;
  });
  const visibleActionItems =
    foundryFilter === "all" || foundryFilter === "actions" ? ACTION_ITEM_IDS : [];
  const showSalvageKey = exchangeFilter === "all" || exchangeFilter === "keys";
  const visibleEquipment = (Object.keys(EQUIPMENT_CATALOG) as EquipmentId[]).filter(id => {
    if (exchangeFilter === "all") return true;
    if (exchangeFilter === "keys") return false;
    return EQUIPMENT_CATALOG[id].slot === exchangeFilter;
  });

  return (
    <section className="harbor-shell" aria-labelledby="harbor-heading">
      {/* 1. Classic 3-Part Top Banner */}
      <div className="harbor-top-banner">
        <div className="harbor-crest-card">
          <img src="/harbor/crest.jpg" alt="" />
          <div className="harbor-crest-overlay">
            <h2 id="harbor-heading">Port Alder · {profile.captainName}</h2>
            <p className="harbor-crest-sub">
              Seebataillon Harbor · Rank {profile.rank} {rankTitle(profile.rank)}
            </p>
          </div>
        </div>

        <div className="harbor-launch-tile">
          <img src="/harbor/set-sail.jpg" alt="Warship slicing across sunlit waves" />
          <div className="harbor-launch-overlay">
            <span className="harbor-launch-sector">
              Sector {currentMap.code} · {currentMap.name}
            </span>
            <button
              type="button"
              className="harbor-set-sail-btn"
              onClick={onSetSail}
              disabled={busy || working}
            >
              Set sail
            </button>
          </div>
        </div>

        <aside className="harbor-tips-card" aria-label="Tips and Tricks">
          <div className="harbor-tips-header">Tips &amp; Tricks</div>
          <div className="harbor-tips-body">
            <strong>{meta.tipTitle}:</strong> {meta.tipBody}
          </div>
        </aside>
      </div>

      {/* 2. Slim Dark Captain & Resource Bar */}
      <div className="harbor-resource-bar">
        <p id="harbor-summary">
          Rank {profile.rank} ({rankTitle(profile.rank)}) · {profile.gold}g ·{" "}
          <span id="harbor-doubloons">{profile.doubloons} Db</span> · {profile.xp} XP ·{" "}
          {activeHull.name} · Sector {currentMap.code}
        </p>
        <button
          type="button"
          className="btn-timber-secondary"
          onClick={() => void onLogout()}
        >
          Sign out
        </button>
      </div>

      {/* 3. Single Horizontal Wood-Carved Nav Bar */}
      <div className="harbor-tabs harbor-nav-bar" role="tablist" aria-label="Harbor districts">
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
          {readyAchievementsCount > 0
            ? `Commendations (${readyAchievementsCount})`
            : "Commendations"}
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
        <p className="harbor-error" role="alert">
          {error}
        </p>
      )}

      {/* 4. Classic 3-Column District Workspace (or 2-Column Wide for Logs/Tables) */}
      <div className={meta.wide ? "harbor-workspace harbor-workspace--wide" : "harbor-workspace"}>
        {/* Left Rail: Rolled Gold Ribbon + Vertical District Portrait */}
        <div className="district-rail">
          <div className="gold-ribbon">{meta.ribbon}</div>
          <figure className="district-portrait">
            <img src={meta.image} alt={meta.alt} />
            <figcaption>{meta.caption}</figcaption>
          </figure>
        </div>

        {/* Middle Stage: Active District Content */}
        <div className="district-stage">
          {tab === "overview" && (
            <div className="harbor-overview">
              <figure className="harbor-banner">
                <img
                  src="/harbor/harbor.jpg"
                  alt="Port Alder anchorage at sunrise with a timber cutter moored along the quay."
                />
                <figcaption>Port Alder · Haven Reach Anchorage</figcaption>
              </figure>
              <div className="overview-grid">
                <article className="harbor-card">
                  <h3>Active Vessel — {activeHull.name}</h3>
                  <dl>
                    <div>
                      <dt>Hull integrity</dt>
                      <dd>{stats.maxHp} HP</dd>
                    </div>
                    <div>
                      <dt>Shield (VP)</dt>
                      <dd id="overview-vp">
                        {stats.maxVp > 0 ? `${stats.maxVp} VP (+${stats.vpRegenPerSecond}/s)` : "None"}
                      </dd>
                    </div>
                    <div>
                      <dt>Top speed</dt>
                      <dd>{stats.speed} u/s</dd>
                    </div>
                    <div>
                      <dt>Crit · Mitigation</dt>
                      <dd>
                        {Math.round(stats.critChancePct * 100)}% ·{" "}
                        {Math.round(stats.damageReductionPct * 100)}%
                      </dd>
                    </div>
                    <div>
                      <dt>Broadside · Harpoon</dt>
                      <dd>
                        {stats.cannonDamage} · {stats.harpoonDamage} dmg
                      </dd>
                    </div>
                    <div>
                      <dt>Boarding Atk / Def</dt>
                      <dd>
                        {stats.boardingAttack} / {stats.boardingDefense}
                      </dd>
                    </div>
                    <div>
                      <dt>Castles · Gems</dt>
                      <dd>
                        {Object.keys(profile.castles).length}/4 ·{" "}
                        {Object.keys(profile.equippedGems).length}/5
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
                        {Math.round(stats.goldMultiplier * 100)}% ·{" "}
                        {Math.round(stats.xpMultiplier * 100)}%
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
            <div className="district-column">
              <div className="category-filter-row" role="group" aria-label="Shipyard sections">
                {(
                  [
                    ["hulls", "Hulls"],
                    ["castles", "Castles"],
                    ["gems", "Ship Gems"],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={shipyardView === key}
                    className={
                      shipyardView === key ? "filter-pill filter-pill--active" : "filter-pill"
                    }
                    onClick={() => setShipyardView(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {shipyardView === "hulls" && (
                <>
                  <div className="equipment-shelf" aria-label="Owned vessels">
                    <span className="shelf-title">Owned Fleet</span>
                    <div className="shelf-row">
                      {profile.ownedShips.map(id => {
                        const ship = SHIP_HULLS[id];
                        if (!ship) return null;
                        return (
                          <button
                            key={id}
                            type="button"
                            className={
                              selectedShipId === id ? "shelf-chip shelf-chip--active" : "shelf-chip"
                            }
                            onClick={() => setSelectedShipId(id)}
                          >
                            <img src={SHIP_PREVIEW_ICONS[id]} alt="" />
                            <span className="shelf-badge">
                              {profile.activeShipId === id ? "Active" : "Berth"}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div className="catalog-grid">
                    {(Object.keys(SHIP_HULLS) as ShipHullId[]).map(id => {
                      const spec = SHIP_HULLS[id];
                      const owned = profile.ownedShips.includes(id);
                      const active = profile.activeShipId === id;
                      const locked = !owned && profile.rank < spec.minRank;
                      const cantAfford = !owned && profile.gold < spec.price;
                      const selected = selectedShipId === id;
                      return (
                        <article
                          key={id}
                          className={
                            selected ? "catalog-tile catalog-tile--selected" : "catalog-tile"
                          }
                          data-ship-id={id}
                          onClick={() => setSelectedShipId(id)}
                        >
                          <div className="catalog-thumb-wrap catalog-thumb-ship">
                            <img src={SHIP_PREVIEW_ICONS[id]} alt={`${spec.name} 3D hull`} />
                            <span className="catalog-stock-badge">
                              {active ? "Active" : owned ? "Owned" : `R${spec.minRank}`}
                            </span>
                            <span className="catalog-price-tag">
                              {owned ? "In Fleet" : `${spec.price}g`}
                            </span>
                          </div>
                          <div className="catalog-tile-body">
                            <h3>{spec.name}</h3>
                            <p className="catalog-meta">
                              {spec.maxHp} HP · {spec.speed} u/s · {spec.cannonSlots} Guns
                            </p>
                            {active ? (
                              <button type="button" disabled>
                                Active Hull
                              </button>
                            ) : owned ? (
                              <button
                                type="button"
                                disabled={working}
                                onClick={e => {
                                  e.stopPropagation();
                                  setSelectedShipId(id);
                                  void runAction(
                                    "/api/harbor/shipyard/equip",
                                    { shipId: id },
                                    `${spec.name} rigged for sea.`,
                                  );
                                }}
                              >
                                Equip {spec.name}
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={working || locked || cantAfford}
                                onClick={e => {
                                  e.stopPropagation();
                                  setSelectedShipId(id);
                                  void runAction(
                                    "/api/harbor/shipyard/buy",
                                    { shipId: id },
                                    `Purchased and rigged the ${spec.name}.`,
                                  );
                                }}
                              >
                                {locked
                                  ? `Requires Rank ${spec.minRank}`
                                  : `Buy ${spec.name} (${spec.price}g)`}
                              </button>
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </>
              )}

              {shipyardView === "castles" && (
                <div className="castle-sections" id="castles-panel">
                  {CASTLE_SECTION_ORDER.map(section => {
                    const secMeta = CASTLE_SECTIONS[section];
                    const modules = (Object.keys(CASTLE_CATALOG) as CastleModuleId[]).filter(
                      mid => CASTLE_CATALOG[mid].section === section,
                    );
                    const installed = profile.castles[section];
                    return (
                      <section key={section} className="harbor-card">
                        <h3>{secMeta.name}</h3>
                        <p className="catalog-meta">
                          {installed
                            ? `Active: ${CASTLE_CATALOG[installed.moduleId].name} Lv.${installed.level}`
                            : "No module installed"}
                        </p>
                        <div className="catalog-grid">
                          {modules.map(mid => {
                            const mod = CASTLE_CATALOG[mid];
                            const curLv =
                              installed && installed.moduleId === mid ? installed.level : 0;
                            const nextLv = curLv + 1;
                            const maxed = curLv >= mod.maxLevel;
                            const rawCost = castleUpgradeCost(
                              section,
                              Math.min(mod.maxLevel, nextLv),
                            );
                            const priceText =
                              rawCost.doubloons > 0 ? `${rawCost.doubloons} Db` : `${rawCost.gold}g`;
                            const cantAfford =
                              !maxed &&
                              (rawCost.doubloons > 0
                                ? profile.doubloons < rawCost.doubloons
                                : profile.gold < rawCost.gold);
                            return (
                              <article
                                key={mid}
                                className={
                                  selectedCastleModuleId === mid
                                    ? "catalog-tile catalog-tile--selected"
                                    : "catalog-tile"
                                }
                                data-castle-module={mid}
                                onClick={() => setSelectedCastleModuleId(mid)}
                              >
                                <div className="catalog-thumb-wrap">
                                  <img src={CASTLE_ICON} alt={mod.name} />
                                  <span className="catalog-stock-badge">
                                    Lv.{curLv}/{mod.maxLevel}
                                  </span>
                                  <span
                                    className={
                                      rawCost.doubloons > 0
                                        ? "catalog-price-tag price-db"
                                        : "catalog-price-tag"
                                    }
                                  >
                                    {maxed ? "Max" : priceText}
                                  </span>
                                </div>
                                <div className="catalog-tile-body">
                                  <h4>{mod.name}</h4>
                                  <p className="catalog-meta">{mod.bonusPerLevelText}</p>
                                  <button
                                    type="button"
                                    disabled={working || maxed || cantAfford}
                                    onClick={e => {
                                      e.stopPropagation();
                                      setSelectedCastleModuleId(mid);
                                      void runAction(
                                        "/api/harbor/shipyard/upgrade-castle",
                                        { section, moduleId: mid },
                                        `${secMeta.name}: ${mod.name} Lv.${nextLv}.`,
                                      );
                                    }}
                                  >
                                    {maxed
                                      ? "Max Level"
                                      : curLv > 0
                                        ? `Upgrade Lv.${nextLv} (${priceText})`
                                        : `Build ${mod.name} (${priceText})`}
                                  </button>
                                </div>
                              </article>
                            );
                          })}
                        </div>
                      </section>
                    );
                  })}
                </div>
              )}

              {shipyardView === "gems" && (
                <div className="district-column" id="gems-panel">
                  <div className="equipment-shelf" aria-label="Ship gem slots">
                    <span className="shelf-title">5-Slot Gems</span>
                    <div className="shelf-row">
                      {GEM_SLOTS.map(slot => {
                        const gid = profile.equippedGems[slot.id];
                        return (
                          <button
                            key={slot.id}
                            type="button"
                            className={
                              selectedGemSlot === slot.id
                                ? "shelf-chip shelf-chip--active"
                                : "shelf-chip"
                            }
                            title={`${slot.label}: ${gid ? GEM_CATALOG[gid].name : "Empty"}`}
                            onClick={() => {
                              setSelectedGemSlot(slot.id);
                              if (gid) setSelectedGemId(gid);
                            }}
                          >
                            <img src={GEM_ICON} alt="" />
                            <span className="shelf-badge">
                              {gid ? GEM_CATALOG[gid].statType.slice(0, 5) : slot.label}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div className="catalog-grid">
                    {(Object.keys(GEM_CATALOG) as GemId[]).map(gid => {
                      const gem = GEM_CATALOG[gid];
                      const owned = profile.ownedGems.includes(gid);
                      const slottedIn = (
                        Object.entries(profile.equippedGems) as Array<[GemSlotId, GemId | undefined]>
                      ).find(([, equipped]) => equipped === gid)?.[0];
                      const usesDb = Boolean(gem.doubloonPrice && gem.doubloonPrice > 0);
                      const priceText = usesDb ? `${gem.doubloonPrice} Db` : `${gem.price}g`;
                      const cantAfford =
                        !owned &&
                        (usesDb
                          ? profile.doubloons < (gem.doubloonPrice ?? 0)
                          : profile.gold < gem.price);
                      const targetSlot =
                        GEM_SLOTS.find(s => s.id === selectedGemSlot && s.category === gem.category)
                          ?.id ??
                        GEM_SLOTS.find(s => s.category === gem.category && !profile.equippedGems[s.id])
                          ?.id ??
                        GEM_SLOTS.find(s => s.category === gem.category)!.id;
                      return (
                        <article
                          key={gid}
                          className={
                            selectedGemId === gid
                              ? "catalog-tile catalog-tile--selected"
                              : "catalog-tile"
                          }
                          data-gem-id={gid}
                          onClick={() => {
                            setSelectedGemId(gid);
                            setSelectedGemSlot(targetSlot);
                          }}
                        >
                          <div className="catalog-thumb-wrap">
                            <img src={GEM_ICON} alt={gem.name} />
                            <span className="catalog-stock-badge">
                              {slottedIn ? "Fitted" : owned ? "Owned" : gem.category}
                            </span>
                            <span
                              className={usesDb ? "catalog-price-tag price-db" : "catalog-price-tag"}
                            >
                              {owned ? gem.category : priceText}
                            </span>
                          </div>
                          <div className="catalog-tile-body">
                            <h3>{gem.name}</h3>
                            <p className="catalog-meta">{gem.bonusText}</p>
                            {!owned ? (
                              <button
                                type="button"
                                disabled={working || cantAfford}
                                onClick={e => {
                                  e.stopPropagation();
                                  setSelectedGemId(gid);
                                  void runAction(
                                    "/api/harbor/shipyard/buy-gem",
                                    { gemId: gid },
                                    `Cut and vaulted ${gem.name}.`,
                                  );
                                }}
                              >
                                Buy {gem.name} ({priceText})
                              </button>
                            ) : slottedIn ? (
                              <button
                                type="button"
                                disabled={working}
                                onClick={e => {
                                  e.stopPropagation();
                                  void runAction(
                                    "/api/harbor/shipyard/equip-gem",
                                    { slot: slottedIn, gemId: null },
                                    `Removed ${gem.name}.`,
                                  );
                                }}
                              >
                                Unequip {gem.name}
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={working}
                                onClick={e => {
                                  e.stopPropagation();
                                  void runAction(
                                    "/api/harbor/shipyard/equip-gem",
                                    { slot: targetSlot, gemId: gid },
                                    `Slotted ${gem.name}.`,
                                  );
                                }}
                              >
                                Slot {gem.name}
                              </button>
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === "foundry" && (
            <div className="district-column">
              <div className="equipment-shelf" aria-label="Current armament">
                <span className="shelf-title">Current Armament</span>
                <div className="shelf-row">
                  {(Object.keys(CANNON_CATALOG) as CannonId[]).map(id => (
                    <button
                      key={id}
                      type="button"
                      className={
                        selectedFoundryKey === id ? "shelf-chip shelf-chip--active" : "shelf-chip"
                      }
                      title={CANNON_CATALOG[id].name}
                      onClick={() => setSelectedFoundryKey(id)}
                    >
                      <img src={CANNON_ICONS[id]} alt="" />
                      <span className="shelf-badge">{profile.cannons[id] ?? 0}</span>
                    </button>
                  ))}
                  {LIMITED_AMMO_ORDER.map(id => (
                    <button
                      key={id}
                      type="button"
                      className={
                        selectedFoundryKey === id ? "shelf-chip shelf-chip--active" : "shelf-chip"
                      }
                      title={AMMO_CATALOG[id].name}
                      onClick={() => setSelectedFoundryKey(id)}
                    >
                      <img src={AMMO_ICONS[id]} alt="" />
                      <span className="shelf-badge">{profile.ammo[id] ?? 0}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="category-filter-row" role="group" aria-label="Foundry categories">
                {(
                  [
                    ["all", "All Ordnance"],
                    ["cannons", "Cannons"],
                    ["ammo", "Ammunition"],
                    ["harpoons", "Harpoons"],
                    ["actions", "Action Items"],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={foundryFilter === key}
                    className={
                      foundryFilter === key ? "filter-pill filter-pill--active" : "filter-pill"
                    }
                    onClick={() => setFoundryFilter(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="catalog-grid">
                {visibleCannons.map(id => {
                  const spec = CANNON_CATALOG[id];
                  const ownedCount = profile.cannons[id] ?? 0;
                  const slotsFull = totalCannons >= stats.cannonSlots;
                  const hasWeakerCannon = CANNON_IDS.some(
                    otherId =>
                      (CANNON_CATALOG[otherId].damagePerCannon < spec.damagePerCannon ||
                        (spec.specialty && otherId === "iron_six_pounder")) &&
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
                    <article
                      key={id}
                      className={
                        selectedFoundryKey === id
                          ? "catalog-tile catalog-tile--selected"
                          : "catalog-tile"
                      }
                      onClick={() => setSelectedFoundryKey(id)}
                    >
                      <div className="catalog-thumb-wrap">
                        <img src={CANNON_ICONS[id]} alt={spec.name} />
                        <span className="catalog-stock-badge">×{ownedCount}</span>
                        <span className={usesDb ? "catalog-price-tag price-db" : "catalog-price-tag"}>
                          {priceText}
                        </span>
                      </div>
                      <div className="catalog-tile-body">
                        <h3>{spec.name}</h3>
                        <p className="catalog-meta">
                          +{spec.damagePerCannon} dmg · {totalCannons}/{stats.cannonSlots} slots
                        </p>
                        <button
                          type="button"
                          disabled={working || blockedBySlots || cantAfford}
                          onClick={e => {
                            e.stopPropagation();
                            setSelectedFoundryKey(id);
                            void runAction(
                              "/api/harbor/foundry/buy-cannon",
                              { cannonId: id },
                              canUpgradeSlot
                                ? `Upgraded a weaker gun slot to ${spec.name}.`
                                : `Mounted a ${spec.name}.`,
                            );
                          }}
                        >
                          {blockedBySlots
                            ? "All slots full"
                            : canUpgradeSlot
                              ? `Upgrade Slot (${priceText})`
                              : `Buy Cannon (${priceText})`}
                        </button>
                      </div>
                    </article>
                  );
                })}

                {visibleAmmo.map(id => {
                  const spec = AMMO_CATALOG[id];
                  const count = profile.ammo[id] ?? 0;
                  const usesDb = Boolean(spec.doubloonPrice && spec.doubloonPrice > 0);
                  const priceText = usesDb ? `${spec.doubloonPrice} Db` : `${spec.price}g`;
                  const cantAfford = usesDb
                    ? profile.doubloons < (spec.doubloonPrice ?? 0)
                    : profile.gold < spec.price;
                  return (
                    <article
                      key={id}
                      className={
                        selectedFoundryKey === id
                          ? "catalog-tile catalog-tile--selected"
                          : "catalog-tile"
                      }
                      onClick={() => setSelectedFoundryKey(id)}
                    >
                      <div className="catalog-thumb-wrap">
                        <img src={AMMO_ICONS[id]} alt={spec.name} />
                        <span className="catalog-stock-badge">{count}</span>
                        <span className={usesDb ? "catalog-price-tag price-db" : "catalog-price-tag"}>
                          {priceText} / {spec.bundleSize}
                        </span>
                      </div>
                      <div className="catalog-tile-body">
                        <h3>{spec.name}</h3>
                        <p className="catalog-meta">
                          {spec.isRepairAmmo
                            ? `+${spec.baseHeal ?? 22} heal`
                            : `${Math.round(spec.damageMultiplier * 100)}% dmg`}{" "}
                          · +{spec.bundleSize} crate
                        </p>
                        <button
                          type="button"
                          disabled={working || cantAfford}
                          onClick={e => {
                            e.stopPropagation();
                            setSelectedFoundryKey(id);
                            void runAction(
                              "/api/harbor/magazine/buy-ammo",
                              { ammoType: id },
                              `Loaded ${spec.bundleSize} ${spec.name}.`,
                            );
                          }}
                        >
                          Buy {spec.name} ({priceText})
                        </button>
                      </div>
                    </article>
                  );
                })}

                {visibleActionItems.map(id => {
                  const spec = ACTION_ITEM_CATALOG[id];
                  const count = profile.actionItems[id] ?? 0;
                  const usesDb = Boolean(spec.doubloonPrice && spec.doubloonPrice > 0);
                  const priceText = usesDb ? `${spec.doubloonPrice} Db` : `${spec.price}g`;
                  const cantAfford = usesDb
                    ? profile.doubloons < (spec.doubloonPrice ?? 0)
                    : profile.gold < Math.round(spec.price * 0.9);
                  return (
                    <article
                      key={id}
                      className={
                        selectedFoundryKey === id
                          ? "catalog-tile catalog-tile--selected"
                          : "catalog-tile"
                      }
                      data-action-item-id={id}
                      onClick={() => setSelectedFoundryKey(id)}
                    >
                      <div className="catalog-thumb-wrap">
                        <img src={ACTION_ITEM_ICONS[id]} alt={spec.name} />
                        <span className="catalog-stock-badge">{count}</span>
                        <span className={usesDb ? "catalog-price-tag price-db" : "catalog-price-tag"}>
                          {priceText} / {spec.bundleSize}
                        </span>
                      </div>
                      <div className="catalog-tile-body">
                        <h3>{spec.name}</h3>
                        <p className="catalog-meta">
                          {Math.round(spec.cooldownMs / 1000)}s cd · +{spec.bundleSize} uses
                        </p>
                        <button
                          type="button"
                          disabled={working || cantAfford}
                          onClick={e => {
                            e.stopPropagation();
                            setSelectedFoundryKey(id);
                            void runAction(
                              "/api/harbor/foundry/buy-action-item",
                              { itemId: id },
                              `Stocked ${spec.bundleSize}x ${spec.name}.`,
                            );
                          }}
                        >
                          Buy {spec.shortLabel} ({priceText})
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          )}

          {tab === "tavern" && (
            <div className="catalog-grid">
              <article
                className={
                  selectedTavernKey === "marines"
                    ? "catalog-tile catalog-tile--selected"
                    : "catalog-tile"
                }
                data-tavern-item="marines"
                onClick={() => setSelectedTavernKey("marines")}
              >
                <div className="catalog-thumb-wrap">
                  <img src={CREW_ICONS.marines} alt="Boarding Marines gear" />
                  <span className="catalog-stock-badge">
                    {profile.marines}/{MARINE_BUNDLE.maxMarines}
                  </span>
                  <span className="catalog-price-tag">{MARINE_BUNDLE.price}g</span>
                </div>
                <div className="catalog-tile-body">
                  <h3>Boarding Marines Squad</h3>
                  <dl className="compact-dl">
                    <div>
                      <dt>Aboard</dt>
                      <dd id="harbor-marines">
                        {profile.marines} / {MARINE_BUNDLE.maxMarines}
                      </dd>
                    </div>
                  </dl>
                  <button
                    type="button"
                    disabled={
                      working ||
                      profile.marines >= MARINE_BUNDLE.maxMarines ||
                      profile.gold < MARINE_BUNDLE.price
                    }
                    onClick={e => {
                      e.stopPropagation();
                      setSelectedTavernKey("marines");
                      void runAction(
                        "/api/harbor/tavern/hire-marines",
                        {},
                        `Hired ${MARINE_BUNDLE.squadSize} Boarding Marines.`,
                      );
                    }}
                  >
                    {profile.marines >= MARINE_BUNDLE.maxMarines
                      ? "Company Full"
                      : `Hire ${MARINE_BUNDLE.squadSize} Marines (${MARINE_BUNDLE.price}g)`}
                  </button>
                </div>
              </article>

              {(Object.keys(CREW_CATALOG) as CrewSpecialistId[]).map(id => {
                const spec = CREW_CATALOG[id];
                const hired = profile.crew.includes(id);
                const cantAfford = !hired && profile.gold < spec.price;
                return (
                  <article
                    key={id}
                    className={
                      selectedTavernKey === id
                        ? "catalog-tile catalog-tile--selected"
                        : "catalog-tile"
                    }
                    data-specialist-id={id}
                    onClick={() => setSelectedTavernKey(id)}
                  >
                    <div className="catalog-thumb-wrap">
                      <img src={CREW_ICONS.specialist} alt={spec.name} />
                      <span className="catalog-stock-badge">{hired ? "Aboard" : "Hire"}</span>
                      <span className="catalog-price-tag">
                        {hired ? "Hired" : `${spec.price}g`}
                      </span>
                    </div>
                    <div className="catalog-tile-body">
                      <h3>{spec.name}</h3>
                      <p className="catalog-meta">{spec.bonusText}</p>
                      {hired ? (
                        <button type="button" disabled>
                          Aboard Ship
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={working || cantAfford}
                          onClick={e => {
                            e.stopPropagation();
                            setSelectedTavernKey(id);
                            void runAction(
                              "/api/harbor/tavern/hire-specialist",
                              { specialistId: id },
                              `${spec.name} joined your crew.`,
                            );
                          }}
                        >
                          Hire {spec.name} ({spec.price}g)
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}

              {BOARDING_GEAR_IDS.map(gId => {
                const spec = BOARDING_GEAR_CATALOG[gId];
                const owned = profile.boardingGear.includes(gId);
                const cantAfford = !owned && profile.gold < spec.price;
                return (
                  <article
                    key={gId}
                    className={
                      selectedTavernKey === gId
                        ? "catalog-tile catalog-tile--selected"
                        : "catalog-tile"
                    }
                    data-boarding-gear-id={gId}
                    onClick={() => setSelectedTavernKey(gId)}
                  >
                    <div className="catalog-thumb-wrap">
                      <img src={BOARDING_GEAR_ICONS[gId]} alt={spec.name} />
                      <span className="catalog-stock-badge">{owned ? "Owned" : "Gear"}</span>
                      <span className="catalog-price-tag">
                        {owned ? "Equipped" : `${spec.price}g`}
                      </span>
                    </div>
                    <div className="catalog-tile-body">
                      <h3>{spec.name}</h3>
                      <p className="catalog-meta">
                        {spec.atkPerMarine > 0 ? `+${spec.atkPerMarine} atk/mar` : ""}
                        {spec.defPerMarine > 0 ? `+${spec.defPerMarine} def/mar` : ""}
                      </p>
                      {owned ? (
                        <button type="button" disabled>
                          Equipped
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={working || cantAfford}
                          onClick={e => {
                            e.stopPropagation();
                            setSelectedTavernKey(gId);
                            void runAction(
                              "/api/harbor/tavern/buy-boarding-gear",
                              { gearId: gId },
                              `Outfitted boarding company with ${spec.name}.`,
                            );
                          }}
                        >
                          Buy {spec.name} ({spec.price}g)
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {tab === "exchange" && (
            <div className="district-column">
              <div className="equipment-shelf" aria-label="Current equipment">
                <span className="shelf-title">Current Outfit</span>
                <div className="shelf-row">
                  <button
                    type="button"
                    className={
                      selectedExchangeKey === profile.equipment.sails
                        ? "shelf-chip shelf-chip--active"
                        : "shelf-chip"
                    }
                    title={`Sails: ${EQUIPMENT_CATALOG[profile.equipment.sails].name}`}
                    onClick={() => setSelectedExchangeKey(profile.equipment.sails)}
                  >
                    <img src={EQUIPMENT_SLOT_ICONS.sails} alt="" />
                    <span className="shelf-badge">Sails</span>
                  </button>
                  <button
                    type="button"
                    className={
                      selectedExchangeKey === profile.equipment.plating
                        ? "shelf-chip shelf-chip--active"
                        : "shelf-chip"
                    }
                    title={`Plating: ${EQUIPMENT_CATALOG[profile.equipment.plating].name}`}
                    onClick={() => setSelectedExchangeKey(profile.equipment.plating)}
                  >
                    <img src={EQUIPMENT_SLOT_ICONS.plating} alt="" />
                    <span className="shelf-badge">Hull</span>
                  </button>
                  <button
                    type="button"
                    className={
                      selectedExchangeKey === profile.equipment.figurehead
                        ? "shelf-chip shelf-chip--active"
                        : "shelf-chip"
                    }
                    title={`Figurehead: ${EQUIPMENT_CATALOG[profile.equipment.figurehead].name}`}
                    onClick={() => setSelectedExchangeKey(profile.equipment.figurehead)}
                  >
                    <img src={EQUIPMENT_SLOT_ICONS.figurehead} alt="" />
                    <span className="shelf-badge">Prow</span>
                  </button>
                  <button
                    type="button"
                    className={
                      selectedExchangeKey === "salvage_key"
                        ? "shelf-chip shelf-chip--active"
                        : "shelf-chip"
                    }
                    title="Salvage Keys"
                    onClick={() => setSelectedExchangeKey("salvage_key")}
                  >
                    <img src={KEY_ICON} alt="" />
                    <span className="shelf-badge">{profile.salvageKeys}</span>
                  </button>
                </div>
              </div>

              <div className="category-filter-row" role="group" aria-label="Merchant categories">
                {(
                  [
                    ["all", "All Goods"],
                    ["sails", "Sails"],
                    ["plating", "Hull Plating"],
                    ["figurehead", "Figureheads"],
                    ["keys", "Salvage Keys"],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={exchangeFilter === key}
                    className={
                      exchangeFilter === key ? "filter-pill filter-pill--active" : "filter-pill"
                    }
                    onClick={() => setExchangeFilter(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="catalog-grid">
                {showSalvageKey && (
                  <article
                    className={
                      selectedExchangeKey === "salvage_key"
                        ? "catalog-tile catalog-tile--selected"
                        : "catalog-tile"
                    }
                    data-item-id="salvage_key"
                    onClick={() => setSelectedExchangeKey("salvage_key")}
                  >
                    <div className="catalog-thumb-wrap">
                      <img src={KEY_ICON} alt="Salvage Key" />
                      <span className="catalog-stock-badge">{profile.salvageKeys}</span>
                      <span className="catalog-price-tag">{SALVAGE_KEY.price}g</span>
                    </div>
                    <div className="catalog-tile-body">
                      <h3>Salvage Key</h3>
                      <dl className="compact-dl">
                        <div>
                          <dt>Carried</dt>
                          <dd id="harbor-keys">
                            {profile.salvageKeys} / {SALVAGE_KEY.maxKeys}
                          </dd>
                        </div>
                      </dl>
                      <button
                        type="button"
                        disabled={
                          working ||
                          profile.salvageKeys >= SALVAGE_KEY.maxKeys ||
                          profile.gold < SALVAGE_KEY.price
                        }
                        onClick={e => {
                          e.stopPropagation();
                          setSelectedExchangeKey("salvage_key");
                          void runAction(
                            "/api/harbor/exchange/buy-key",
                            {},
                            "Acquired a Salvage Key.",
                          );
                        }}
                      >
                        Buy Salvage Key ({SALVAGE_KEY.price}g)
                      </button>
                    </div>
                  </article>
                )}

                {visibleEquipment.map(id => {
                  const spec = EQUIPMENT_CATALOG[id];
                  const owned = profile.ownedEquipment.includes(id);
                  const equipped = profile.equipment[spec.slot] === id;
                  const usesDb = Boolean(spec.doubloonPrice && spec.doubloonPrice > 0);
                  const cantAfford =
                    !owned &&
                    (usesDb
                      ? profile.doubloons < (spec.doubloonPrice ?? 0)
                      : profile.gold < spec.price);
                  const priceLabel = usesDb ? `${spec.doubloonPrice} Db` : `${spec.price}g`;
                  const slotLabel =
                    spec.slot === "sails"
                      ? "Sails"
                      : spec.slot === "plating"
                        ? "Plating"
                        : "Figurehead";
                  return (
                    <article
                      key={id}
                      className={
                        selectedExchangeKey === id
                          ? "catalog-tile catalog-tile--selected"
                          : "catalog-tile"
                      }
                      data-equipment-id={id}
                      onClick={() => setSelectedExchangeKey(id)}
                    >
                      <div className="catalog-thumb-wrap">
                        <img src={EQUIPMENT_SLOT_ICONS[spec.slot]} alt={spec.name} />
                        <span className="catalog-stock-badge">
                          {equipped ? "Fitted" : owned ? "Owned" : slotLabel}
                        </span>
                        <span className={usesDb ? "catalog-price-tag price-db" : "catalog-price-tag"}>
                          {owned ? slotLabel : priceLabel}
                        </span>
                      </div>
                      <div className="catalog-tile-body">
                        <h3>{spec.name}</h3>
                        <p className="catalog-meta">{slotLabel}</p>
                        {equipped ? (
                          <button type="button" disabled>
                            Equipped
                          </button>
                        ) : owned ? (
                          <button
                            type="button"
                            disabled={working}
                            onClick={e => {
                              e.stopPropagation();
                              setSelectedExchangeKey(id);
                              void runAction(
                                "/api/harbor/exchange/equip",
                                { itemId: id },
                                `Equipped ${spec.name}.`,
                              );
                            }}
                          >
                            Equip {spec.name}
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={working || cantAfford}
                            onClick={e => {
                              e.stopPropagation();
                              setSelectedExchangeKey(id);
                              void runAction(
                                "/api/harbor/exchange/buy",
                                { itemId: id },
                                `Purchased and equipped ${spec.name}.`,
                              );
                            }}
                          >
                            Buy {spec.name} ({priceLabel})
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          )}

          {tab === "quests" && (
            <div className="quest-ledger">
              <div className="quest-ledger-head">
                <span>Contract</span>
                <span>Type</span>
                <span>Reward</span>
                <span>Action</span>
              </div>
              {(Object.keys(QUEST_CATALOG) as QuestId[]).map(id => {
                const spec = QUEST_CATALOG[id];
                const isCompleted = profile.completedQuests.includes(id);
                const isActive = profile.activeQuest?.questId === id;
                const activeProg = isActive ? profile.activeQuest : null;
                const readyToClaim = activeProg ? isQuestComplete(activeProg) : false;
                return (
                  <article
                    key={id}
                    className={
                      selectedQuestId === id ? "quest-row quest-row--selected" : "quest-row"
                    }
                    data-quest-id={id}
                    onClick={() => setSelectedQuestId(id)}
                  >
                    <div className="quest-row-main">
                      <img src={QUEST_SEAL_ICON} alt="" />
                      <div>
                        <h3>{spec.name}</h3>
                        <p>
                          {activeProg
                            ? `${spec.require.npcKills > 0 ? `Ships ${activeProg.npcKills}/${spec.require.npcKills} ` : ""}${spec.require.monsterKills > 0 ? `Monsters ${activeProg.monsterKills}/${spec.require.monsterKills} ` : ""}${spec.require.glitters > 0 ? `Glitters ${activeProg.glitters}/${spec.require.glitters}` : ""}`
                            : spec.description}
                        </p>
                      </div>
                    </div>
                    <span className="quest-type-badge">
                      {spec.promoteToRank ? "Rank Trial" : "Bounty"}
                    </span>
                    <span className="quest-reward">
                      {spec.rewardGold}g · {spec.rewardXp} XP
                      {spec.promoteToRank ? ` · Rank ${spec.promoteToRank}` : ""}
                    </span>
                    <div className="quest-row-action">
                      {isCompleted ? (
                        <button type="button" disabled>
                          Completed
                        </button>
                      ) : isActive ? (
                        <button
                          type="button"
                          disabled={working || !readyToClaim}
                          onClick={e => {
                            e.stopPropagation();
                            setSelectedQuestId(id);
                            void runAction(
                              "/api/harbor/quests/claim",
                              {},
                              `Claimed reward for ${spec.name}!`,
                            );
                          }}
                        >
                          {readyToClaim ? `Claim ${spec.name}` : "In Progress"}
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={working || profile.activeQuest !== null}
                          onClick={e => {
                            e.stopPropagation();
                            setSelectedQuestId(id);
                            void runAction(
                              "/api/harbor/quests/accept",
                              { questId: id },
                              `Accepted ${spec.name}.`,
                            );
                          }}
                        >
                          Accept {spec.name}
                        </button>
                      )}
                    </div>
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
                    <button type="submit" disabled={working || profile.gold < 25}>
                      Donate Gold
                    </button>
                  </form>
                  {myGuild.leaderAccountId === profile.accountId && (() => {
                    const nextTier = GUILD_DOCTRINE_TIERS.find(
                      t => t.level === myGuild.perkLevel + 1,
                    );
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
                    territories.map(t => {
                      const ownsTerritory = Boolean(myGuild && t.ownerGuildId === myGuild.id);
                      const isLeader = Boolean(
                        myGuild && myGuild.leaderAccountId === profile.accountId,
                      );
                      return (
                        <li key={t.id} className="territory-item">
                          <strong>{t.name}</strong>
                          <span>
                            Sector {MAPS[t.mapId]?.code ?? t.mapId} ·{" "}
                            {t.ownerGuildTag
                              ? `Held by [${t.ownerGuildTag}] ${t.ownerGuildName}`
                              : "Unclaimed"}
                          </span>
                          {ownsTerritory && (
                            <div className="tower-slots-panel">
                              {Array.from({ length: ISLAND_TOWER_SLOTS }).map((_, slotIdx) => {
                                const built = (t.towers ?? []).find(tw => tw.slot === slotIdx);
                                return (
                                  <div key={slotIdx} className="tower-slot-row">
                                    <img src={TOWER_ICON} alt="" width={28} height={28} />
                                    <span className="tower-slot-label">
                                      Slot {slotIdx + 1}:{" "}
                                      {built
                                        ? `${ISLAND_TOWER_TYPES[built.towerType].name} (${built.hp}/${built.maxHp} HP)`
                                        : "Empty"}
                                    </span>
                                    {isLeader && (
                                      <div className="tower-build-btns">
                                        {(["defensive", "balanced", "offensive"] as IslandTowerType[]).map(
                                          tType => (
                                            <button
                                              key={tType}
                                              type="button"
                                              className="btn-tower-sm"
                                              disabled={
                                                working ||
                                                (myGuild?.treasuryGold ?? 0) <
                                                  ISLAND_TOWER_TYPES[tType].cost
                                              }
                                              onClick={() =>
                                                void submitBuildTower(t.id, slotIdx, tType)
                                              }
                                            >
                                              {tType} ({ISLAND_TOWER_TYPES[tType].cost}g)
                                            </button>
                                          ),
                                        )}
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </li>
                      );
                    })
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
            <div className="catalog-grid" id="commendations-grid">
              {achievementStatuses.map(status => {
                const spec = ACHIEVEMENT_CATALOG[status.id];
                const pct = Math.max(
                  0,
                  Math.min(100, (status.progress / Math.max(1, status.target)) * 100),
                );
                return (
                  <article
                    key={status.id}
                    className={
                      selectedAchievementId === status.id
                        ? "catalog-tile catalog-tile--selected"
                        : "catalog-tile"
                    }
                    data-achievement-id={status.id}
                    onClick={() => setSelectedAchievementId(status.id)}
                  >
                    <div className="catalog-tile-body">
                      <h3>{spec.title}</h3>
                      <p className="catalog-meta">{spec.description}</p>
                      <div className="hp-track" aria-hidden="true">
                        <div className="hp-fill hp-own" style={{ width: `${pct}%` }} />
                      </div>
                      <dl className="compact-dl">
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
                          onClick={e => {
                            e.stopPropagation();
                            setSelectedAchievementId(status.id);
                            void runAction(
                              "/api/harbor/achievements/claim",
                              { achievementId: status.id },
                              `Claimed ${spec.title} (+${spec.rewardGold}g, +${spec.rewardXp} XP)!`,
                            );
                          }}
                        >
                          Claim {spec.title}
                        </button>
                      ) : (
                        <button type="button" disabled>
                          Locked
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {tab === "auction" && (
            <div className="catalog-grid" id="auction-grid">
              {auctionLots.map(lot => {
                const draftVal = bidDrafts[lot.id] ?? String(lot.minNextBid);
                const minsLeft = Math.max(0, Math.ceil((lot.endsAt - Date.now()) / 60_000));
                return (
                  <article
                    key={lot.id}
                    className={
                      selectedAuctionId === lot.id
                        ? "catalog-tile catalog-tile--selected"
                        : "catalog-tile"
                    }
                    data-spec-id={lot.specId}
                    onClick={() => setSelectedAuctionId(lot.id)}
                  >
                    <div className="catalog-thumb-wrap">
                      <img src={auctionLotIcon(lot.specId)} alt={lot.title} />
                      <span className="catalog-stock-badge">{minsLeft}m</span>
                      <span className="catalog-price-tag">
                        {lot.currentBid > 0 ? `${lot.currentBid}g` : `${lot.startingBid}g`}
                      </span>
                    </div>
                    <div className="catalog-tile-body">
                      <h3>{lot.title}</h3>
                      <p className="catalog-meta">
                        {lot.highestBidderName
                          ? `Leader: ${lot.highestBidderName}${lot.isOwnBid ? " (You)" : ""}`
                          : "No bids yet"}
                      </p>
                      <form
                        className="harbor-form"
                        onSubmit={e => {
                          e.preventDefault();
                          void submitBid(lot);
                        }}
                      >
                        <label htmlFor={`bid-${lot.id}`}>
                          Bid (min {lot.minNextBid}g)
                          <input
                            id={`bid-${lot.id}`}
                            type="number"
                            min={lot.minNextBid}
                            step={1}
                            value={draftVal}
                            onClick={e => e.stopPropagation()}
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
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Column: Large Visual Details Inspector */}
        {inspector && (
          <aside className="details-inspector" aria-label="Selected item details">
            <div className="inspector-head">
              <h3>Details</h3>
            </div>
            <div className="inspector-stage">
              <img src={inspector.image} alt={inspector.alt} />
              {inspector.price && <span className="inspector-price-pill">{inspector.price}</span>}
            </div>
            <div className="inspector-parchment">
              <span className="inspector-category">{inspector.category}</span>
              <p className="inspector-name">{inspector.name}</p>
              <dl className="inspector-stats">
                {inspector.stats.map(row => (
                  <div key={row.label}>
                    <dt>{row.label}</dt>
                    <dd>{row.value}</dd>
                  </div>
                ))}
              </dl>
              <p className="inspector-desc">{inspector.description}</p>
              {inspector.actionLabel && inspector.onAction && (
                <button
                  type="button"
                  className="inspector-cta"
                  disabled={inspector.actionDisabled}
                  onClick={inspector.onAction}
                >
                  {inspector.actionLabel}
                </button>
              )}
            </div>
          </aside>
        )}
      </div>
    </section>
  );
}
