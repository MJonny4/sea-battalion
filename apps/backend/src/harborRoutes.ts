import express, { type Request, type Response } from "express";
import { validateChatMessage } from "@seebataillon/shared";
import { GameStore, StoreError } from "./db.ts";
import type { LiveAccountBridge } from "./liveSync.ts";
import { createRateLimiter } from "./rateLimit.ts";

export interface HarborRouterOptions {
  liveBridge?: LiveAccountBridge;
  rateLimit?: {
    windowMs?: number;
    authMax?: number;
    writeMax?: number;
  };
}

const COOKIE_NAME = "sb_session";
const COOKIE_MAX_AGE = 30 * 24 * 60 * 60;

function readSessionToken(request: Request): string | null {
  const auth = request.headers.authorization;
  if (typeof auth === "string" && auth.startsWith("Bearer ")) {
    const token = auth.slice(7).trim();
    if (token) return token;
  }
  const cookieHeader = request.headers.cookie;
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === COOKIE_NAME) {
      const value = rest.join("=").trim();
      return value ? decodeURIComponent(value) : null;
    }
  }
  return null;
}

function setSessionCookie(response: Response, token: string) {
  response.setHeader(
    "Set-Cookie",
    `${COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${COOKIE_MAX_AGE}`,
  );
}

function clearSessionCookie(response: Response) {
  response.setHeader(
    "Set-Cookie",
    `${COOKIE_NAME}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`,
  );
}

function handleError(response: Response, error: unknown) {
  if (error instanceof StoreError) {
    response.status(error.status).json({ code: error.code, error: error.message });
    return;
  }
  response.status(500).json({ code: "INTERNAL_ERROR", error: "Unexpected harbor error." });
}

export function createHarborRouter(store: GameStore, options: HarborRouterOptions = {}) {
  const router = express.Router();
  const windowMs = options.rateLimit?.windowMs ?? 60_000;
  const authLimiter = createRateLimiter({
    windowMs,
    max: options.rateLimit?.authMax ?? 40,
    keyPrefix: "auth",
  });
  const writeLimiter = createRateLimiter({
    windowMs,
    max: options.rateLimit?.writeMax ?? 120,
    keyPrefix: "write",
  });
  router.use(express.json({ limit: "8kb" }));
  router.use((_request, response, next) => {
    response.set("Cache-Control", "no-store");
    next();
  });

  function requireAuth(request: Request, response: Response) {
    const token = readSessionToken(request);
    const profile = store.getAccountByToken(token);
    if (!profile) {
      response.status(401).json({ code: "UNAUTHORIZED", error: "Please sign in to enter Harbor." });
      return null;
    }
    if (options.liveBridge?.flushAccount(profile.accountId)) {
      const fresh = store.getProfile(profile.accountId);
      return { token: token!, profile: fresh ?? profile };
    }
    return { token: token!, profile };
  }

  function syncLive<T extends { accountId: string }>(profile: T): T {
    options.liveBridge?.applyProfile(profile as never);
    return profile;
  }

  router.post("/auth/register", authLimiter, (request, response) => {
    try {
      const body = (request.body ?? {}) as Record<string, unknown>;
      const { token, profile } = store.registerAccount(
        body.username,
        body.password,
        body.captainName,
      );
      setSessionCookie(response, token);
      response.status(201).json({ token, profile });
    } catch (error) {
      handleError(response, error);
    }
  });

  router.post("/auth/login", authLimiter, (request, response) => {
    try {
      const body = (request.body ?? {}) as Record<string, unknown>;
      const { token, profile } = store.loginAccount(body.username, body.password);
      setSessionCookie(response, token);
      response.json({ token, profile });
    } catch (error) {
      handleError(response, error);
    }
  });

  router.post("/auth/logout", (request, response) => {
    try {
      const token = readSessionToken(request);
      store.logoutToken(token);
      clearSessionCookie(response);
      response.json({ ok: true });
    } catch (error) {
      handleError(response, error);
    }
  });

  router.get("/harbor/profile", (request, response) => {
    const auth = requireAuth(request, response);
    if (!auth) return;
    response.json({ token: auth.token, profile: auth.profile });
  });

  router.post("/harbor/shipyard/buy", writeLimiter, (request, response) => {
    const auth = requireAuth(request, response);
    if (!auth) return;
    try {
      const body = (request.body ?? {}) as Record<string, unknown>;
      const profile = syncLive(store.buyShip(auth.profile.accountId, body.shipId));
      response.json({ profile });
    } catch (error) {
      handleError(response, error);
    }
  });

  router.post("/harbor/shipyard/equip", writeLimiter, (request, response) => {
    const auth = requireAuth(request, response);
    if (!auth) return;
    try {
      const body = (request.body ?? {}) as Record<string, unknown>;
      const profile = syncLive(store.equipShip(auth.profile.accountId, body.shipId));
      response.json({ profile });
    } catch (error) {
      handleError(response, error);
    }
  });

  router.post("/harbor/foundry/buy-cannon", writeLimiter, (request, response) => {
    const auth = requireAuth(request, response);
    if (!auth) return;
    try {
      const body = (request.body ?? {}) as Record<string, unknown>;
      const profile = syncLive(store.buyCannon(auth.profile.accountId, body.cannonId));
      response.json({ profile });
    } catch (error) {
      handleError(response, error);
    }
  });

  router.post("/harbor/magazine/buy-ammo", writeLimiter, (request, response) => {
    const auth = requireAuth(request, response);
    if (!auth) return;
    try {
      const body = (request.body ?? {}) as Record<string, unknown>;
      const profile = syncLive(store.buyAmmo(auth.profile.accountId, body.ammoType));
      response.json({ profile });
    } catch (error) {
      handleError(response, error);
    }
  });

  router.post("/harbor/foundry/buy-action-item", writeLimiter, (request, response) => {
    const auth = requireAuth(request, response);
    if (!auth) return;
    try {
      const body = (request.body ?? {}) as Record<string, unknown>;
      const profile = syncLive(store.buyActionItem(auth.profile.accountId, body.itemId));
      response.json({ profile });
    } catch (error) {
      handleError(response, error);
    }
  });

  router.post("/harbor/tavern/buy-boarding-gear", writeLimiter, (request, response) => {
    const auth = requireAuth(request, response);
    if (!auth) return;
    try {
      const body = (request.body ?? {}) as Record<string, unknown>;
      const profile = syncLive(store.buyBoardingGear(auth.profile.accountId, body.gearId));
      response.json({ profile });
    } catch (error) {
      handleError(response, error);
    }
  });

  router.post("/harbor/shipyard/upgrade-castle", writeLimiter, (request, response) => {
    const auth = requireAuth(request, response);
    if (!auth) return;
    try {
      const body = (request.body ?? {}) as Record<string, unknown>;
      const profile = syncLive(
        store.upgradeCastle(auth.profile.accountId, body.section, body.moduleId),
      );
      response.json({ profile });
    } catch (error) {
      handleError(response, error);
    }
  });

  router.post("/harbor/shipyard/buy-gem", writeLimiter, (request, response) => {
    const auth = requireAuth(request, response);
    if (!auth) return;
    try {
      const body = (request.body ?? {}) as Record<string, unknown>;
      const profile = syncLive(store.buyGem(auth.profile.accountId, body.gemId));
      response.json({ profile });
    } catch (error) {
      handleError(response, error);
    }
  });

  router.post("/harbor/shipyard/equip-gem", writeLimiter, (request, response) => {
    const auth = requireAuth(request, response);
    if (!auth) return;
    try {
      const body = (request.body ?? {}) as Record<string, unknown>;
      const profile = syncLive(store.equipGem(auth.profile.accountId, body.slot, body.gemId));
      response.json({ profile });
    } catch (error) {
      handleError(response, error);
    }
  });

  router.post("/harbor/tavern/hire-specialist", writeLimiter, (request, response) => {
    const auth = requireAuth(request, response);
    if (!auth) return;
    try {
      const body = (request.body ?? {}) as Record<string, unknown>;
      const profile = syncLive(store.hireSpecialist(auth.profile.accountId, body.specialistId));
      response.json({ profile });
    } catch (error) {
      handleError(response, error);
    }
  });

  router.post("/harbor/tavern/hire-marines", writeLimiter, (request, response) => {
    const auth = requireAuth(request, response);
    if (!auth) return;
    try {
      const profile = syncLive(store.hireMarines(auth.profile.accountId));
      response.json({ profile });
    } catch (error) {
      handleError(response, error);
    }
  });

  router.post("/harbor/exchange/buy", writeLimiter, (request, response) => {
    const auth = requireAuth(request, response);
    if (!auth) return;
    try {
      const body = (request.body ?? {}) as Record<string, unknown>;
      const profile = syncLive(store.buyEquipment(auth.profile.accountId, body.itemId));
      response.json({ profile });
    } catch (error) {
      handleError(response, error);
    }
  });

  router.post("/harbor/exchange/equip", writeLimiter, (request, response) => {
    const auth = requireAuth(request, response);
    if (!auth) return;
    try {
      const body = (request.body ?? {}) as Record<string, unknown>;
      const profile = syncLive(store.equipEquipment(auth.profile.accountId, body.itemId));
      response.json({ profile });
    } catch (error) {
      handleError(response, error);
    }
  });

  router.post("/harbor/exchange/buy-key", writeLimiter, (request, response) => {
    const auth = requireAuth(request, response);
    if (!auth) return;
    try {
      const profile = syncLive(store.buySalvageKey(auth.profile.accountId));
      response.json({ profile });
    } catch (error) {
      handleError(response, error);
    }
  });

  router.post("/harbor/achievements/claim", writeLimiter, (request, response) => {
    const auth = requireAuth(request, response);
    if (!auth) return;
    try {
      const body = (request.body ?? {}) as Record<string, unknown>;
      const profile = syncLive(store.claimAchievement(auth.profile.accountId, body.achievementId));
      response.json({ profile });
    } catch (error) {
      handleError(response, error);
    }
  });

  router.get("/harbor/auction", (request, response) => {
    const auth = requireAuth(request, response);
    if (!auth) return;
    const lots = store.listAuctionLots(auth.profile.accountId);
    const profile = store.getProfile(auth.profile.accountId);
    if (profile) syncLive(profile);
    response.json({ lots, profile });
  });

  router.post("/harbor/auction/bid", writeLimiter, (request, response) => {
    const auth = requireAuth(request, response);
    if (!auth) return;
    try {
      const result = store.placeAuctionBid(auth.profile.accountId, request.body);
      syncLive(result.profile);
      response.json(result);
    } catch (error) {
      handleError(response, error);
    }
  });

  router.post("/harbor/quests/accept", writeLimiter, (request, response) => {
    const auth = requireAuth(request, response);
    if (!auth) return;
    try {
      const body = (request.body ?? {}) as Record<string, unknown>;
      const profile = syncLive(store.acceptQuest(auth.profile.accountId, body.questId));
      response.json({ profile });
    } catch (error) {
      handleError(response, error);
    }
  });

  router.post("/harbor/quests/claim", writeLimiter, (request, response) => {
    const auth = requireAuth(request, response);
    if (!auth) return;
    try {
      const profile = syncLive(store.claimQuest(auth.profile.accountId));
      response.json({ profile });
    } catch (error) {
      handleError(response, error);
    }
  });

  router.get("/harbor/logbook", (request, response) => {
    const auth = requireAuth(request, response);
    if (!auth) return;
    response.json({ entries: store.getLogbook(auth.profile.accountId) });
  });

  router.get("/harbor/messages", (request, response) => {
    const auth = requireAuth(request, response);
    if (!auth) return;
    response.json(store.getMessages(auth.profile.accountId));
  });

  router.post("/harbor/messages/send", writeLimiter, (request, response) => {
    const auth = requireAuth(request, response);
    if (!auth) return;
    try {
      const message = store.sendPrivateMessage(auth.profile.accountId, request.body);
      const profile = store.getProfile(auth.profile.accountId);
      response.status(201).json({ message, profile });
    } catch (error) {
      handleError(response, error);
    }
  });

  router.post("/harbor/messages/:id/read", writeLimiter, (request, response) => {
    const auth = requireAuth(request, response);
    if (!auth) return;
    try {
      const message = store.markMessageRead(auth.profile.accountId, request.params.id);
      const profile = store.getProfile(auth.profile.accountId);
      response.json({ message, profile });
    } catch (error) {
      handleError(response, error);
    }
  });

  router.get("/harbor/guilds", (request, response) => {
    const auth = requireAuth(request, response);
    if (!auth) return;
    const guilds = store.listGuilds();
    const myGuild = auth.profile.guildId ? store.getGuildById(auth.profile.guildId) : null;
    const territories = store.getTerritories();
    response.json({ guilds, myGuild, territories });
  });

  router.post("/harbor/guilds/create", writeLimiter, (request, response) => {
    const auth = requireAuth(request, response);
    if (!auth) return;
    try {
      const result = store.createGuild(auth.profile.accountId, request.body);
      syncLive(result.profile);
      response.status(201).json(result);
    } catch (error) {
      handleError(response, error);
    }
  });

  router.post("/harbor/guilds/join", writeLimiter, (request, response) => {
    const auth = requireAuth(request, response);
    if (!auth) return;
    try {
      const body = (request.body ?? {}) as Record<string, unknown>;
      const result = store.joinGuild(auth.profile.accountId, body.guildId);
      syncLive(result.profile);
      response.json(result);
    } catch (error) {
      handleError(response, error);
    }
  });

  router.post("/harbor/guilds/leave", writeLimiter, (request, response) => {
    const auth = requireAuth(request, response);
    if (!auth) return;
    try {
      const profile = syncLive(store.leaveGuild(auth.profile.accountId));
      response.json({ profile });
    } catch (error) {
      handleError(response, error);
    }
  });

  router.post("/harbor/guilds/donate", writeLimiter, (request, response) => {
    const auth = requireAuth(request, response);
    if (!auth) return;
    try {
      const result = store.donateToGuild(auth.profile.accountId, request.body);
      syncLive(result.profile);
      response.json(result);
    } catch (error) {
      handleError(response, error);
    }
  });

  router.post("/harbor/guilds/upgrade", writeLimiter, (request, response) => {
    const auth = requireAuth(request, response);
    if (!auth) return;
    try {
      const result = store.upgradeGuildDoctrine(auth.profile.accountId);
      syncLive(result.profile);
      options.liveBridge?.refreshGuildMembers(result.guild.id, id => store.getProfile(id));
      response.json(result);
    } catch (error) {
      handleError(response, error);
    }
  });

  router.post("/harbor/guilds/build-tower", writeLimiter, (request, response) => {
    const auth = requireAuth(request, response);
    if (!auth) return;
    try {
      const result = store.buildTerritoryTower(auth.profile.accountId, request.body);
      syncLive(result.profile);
      response.json(result);
    } catch (error) {
      handleError(response, error);
    }
  });

  router.get("/harbor/leaderboard", (_request, response) => {
    response.json(store.getLeaderboard());
  });

  router.get("/harbor/chat", (_request, response) => {
    response.json({ messages: store.getGlobalChat() });
  });

  router.post("/harbor/chat", writeLimiter, (request, response) => {
    const auth = requireAuth(request, response);
    if (!auth) return;
    const body = (request.body ?? {}) as Record<string, unknown>;
    const parsed = validateChatMessage({ channel: "global", text: body.text });
    if (!parsed) {
      response.status(400).json({
        code: "INVALID_CHAT",
        error: "Enter a message between 1 and 200 characters.",
      });
      return;
    }
    const message = store.postGlobalChat(
      auth.profile.captainName,
      auth.profile.guildTag ?? "",
      "Harbor",
      parsed.text,
    );
    response.status(201).json({ message });
  });

  return router;
}
