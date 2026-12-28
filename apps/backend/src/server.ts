import { Server } from "@colyseus/core";
import { WebSocketTransport } from "@colyseus/ws-transport";
import express from "express";
import { fileURLToPath } from "node:url";
import { GameStore } from "./db.ts";
import { createHarborRouter, type HarborRouterOptions } from "./harborRoutes.ts";
import { LiveAccountBridge } from "./liveSync.ts";
import { SeaRoom } from "./SeaRoom.ts";

export interface GameServerOptions {
  dbPath?: string;
  rateLimit?: HarborRouterOptions["rateLimit"];
  eventBossDelayMs?: number;
  auctionRoundMs?: number;
  admiralKillsRequired?: number;
}

export function createGameServer(options: GameServerOptions = {}) {
  const store = new GameStore(options.dbPath, { auctionRoundMs: options.auctionRoundMs });
  const liveBridge = new LiveAccountBridge();
  const clientDistDir = fileURLToPath(new URL("../../game/dist/", import.meta.url));
  const clientIndexHtml = fileURLToPath(new URL("../../game/dist/index.html", import.meta.url));

  const server = new Server({
    transport: new WebSocketTransport({ maxPayload: 1024 }),
    greet: false,
    gracefullyShutdown: false,
    express: app => {
      app.disable("x-powered-by");
      app.use((_request, response, next) => {
        response.set({
          "X-Content-Type-Options": "nosniff",
          "X-Frame-Options": "DENY",
          "Referrer-Policy": "same-origin",
          "Content-Security-Policy":
            "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; worker-src 'self' blob:; connect-src 'self' blob:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'",
        });
        next();
      });
      app.get("/healthz", (_request, response) =>
        response.set("Cache-Control", "no-store").json({ status: "ok" }),
      );
      app.use("/api", createHarborRouter(store, { rateLimit: options.rateLimit, liveBridge }));
      app.use(express.static(clientDistDir));
      app.get("/play", (_request, response) => response.sendFile(clientIndexHtml));
    },
  });

  server.define("sea", SeaRoom, {
    store,
    liveBridge,
    mapId: "1-1",
    admiralKillsRequired: options.admiralKillsRequired,
  });
  server.define("sea_1-2", SeaRoom, {
    store,
    liveBridge,
    mapId: "1-2",
    admiralKillsRequired: options.admiralKillsRequired,
  });
  server.define("sea_2-1", SeaRoom, {
    store,
    liveBridge,
    mapId: "2-1",
    eventBossDelayMs: options.eventBossDelayMs,
    admiralKillsRequired: options.admiralKillsRequired,
  });
  server.define("sea_2-2", SeaRoom, {
    store,
    liveBridge,
    mapId: "2-2",
    admiralKillsRequired: options.admiralKillsRequired,
  });
  server.define("sea_3-1", SeaRoom, {
    store,
    liveBridge,
    mapId: "3-1",
    eventBossDelayMs: options.eventBossDelayMs,
    admiralKillsRequired: options.admiralKillsRequired,
  });

  const originalShutdown = server.gracefullyShutdown.bind(server);
  server.gracefullyShutdown = async (errOrExit?: boolean, err?: Error) => {
    try {
      return await originalShutdown(errOrExit, err);
    } finally {
      store.close();
    }
  };

  return server;
}
