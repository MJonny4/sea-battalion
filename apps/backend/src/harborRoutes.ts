import express, { type Request, type Response } from "express";
import { GameStore, StoreError } from "./db.ts";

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

export function createHarborRouter(store: GameStore) {
  const router = express.Router();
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
    return { token: token!, profile };
  }

  router.post("/auth/register", (request, response) => {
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

  router.post("/auth/login", (request, response) => {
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

  router.post("/harbor/shipyard/buy", (request, response) => {
    const auth = requireAuth(request, response);
    if (!auth) return;
    try {
      const body = (request.body ?? {}) as Record<string, unknown>;
      const profile = store.buyShip(auth.profile.accountId, body.shipId);
      response.json({ profile });
    } catch (error) {
      handleError(response, error);
    }
  });

  router.post("/harbor/shipyard/equip", (request, response) => {
    const auth = requireAuth(request, response);
    if (!auth) return;
    try {
      const body = (request.body ?? {}) as Record<string, unknown>;
      const profile = store.equipShip(auth.profile.accountId, body.shipId);
      response.json({ profile });
    } catch (error) {
      handleError(response, error);
    }
  });

  router.post("/harbor/foundry/buy-cannon", (request, response) => {
    const auth = requireAuth(request, response);
    if (!auth) return;
    try {
      const body = (request.body ?? {}) as Record<string, unknown>;
      const profile = store.buyCannon(auth.profile.accountId, body.cannonId);
      response.json({ profile });
    } catch (error) {
      handleError(response, error);
    }
  });

  router.post("/harbor/magazine/buy-ammo", (request, response) => {
    const auth = requireAuth(request, response);
    if (!auth) return;
    try {
      const body = (request.body ?? {}) as Record<string, unknown>;
      const profile = store.buyAmmo(auth.profile.accountId, body.ammoType);
      response.json({ profile });
    } catch (error) {
      handleError(response, error);
    }
  });

  router.post("/harbor/tavern/hire-specialist", (request, response) => {
    const auth = requireAuth(request, response);
    if (!auth) return;
    try {
      const body = (request.body ?? {}) as Record<string, unknown>;
      const profile = store.hireSpecialist(auth.profile.accountId, body.specialistId);
      response.json({ profile });
    } catch (error) {
      handleError(response, error);
    }
  });

  router.post("/harbor/tavern/hire-marines", (request, response) => {
    const auth = requireAuth(request, response);
    if (!auth) return;
    try {
      const profile = store.hireMarines(auth.profile.accountId);
      response.json({ profile });
    } catch (error) {
      handleError(response, error);
    }
  });

  router.post("/harbor/exchange/buy", (request, response) => {
    const auth = requireAuth(request, response);
    if (!auth) return;
    try {
      const body = (request.body ?? {}) as Record<string, unknown>;
      const profile = store.buyEquipment(auth.profile.accountId, body.itemId);
      response.json({ profile });
    } catch (error) {
      handleError(response, error);
    }
  });

  router.post("/harbor/exchange/equip", (request, response) => {
    const auth = requireAuth(request, response);
    if (!auth) return;
    try {
      const body = (request.body ?? {}) as Record<string, unknown>;
      const profile = store.equipEquipment(auth.profile.accountId, body.itemId);
      response.json({ profile });
    } catch (error) {
      handleError(response, error);
    }
  });

  router.post("/harbor/quests/accept", (request, response) => {
    const auth = requireAuth(request, response);
    if (!auth) return;
    try {
      const body = (request.body ?? {}) as Record<string, unknown>;
      const profile = store.acceptQuest(auth.profile.accountId, body.questId);
      response.json({ profile });
    } catch (error) {
      handleError(response, error);
    }
  });

  router.post("/harbor/quests/claim", (request, response) => {
    const auth = requireAuth(request, response);
    if (!auth) return;
    try {
      const profile = store.claimQuest(auth.profile.accountId);
      response.json({ profile });
    } catch (error) {
      handleError(response, error);
    }
  });

  return router;
}
