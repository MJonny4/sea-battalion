import { Server } from "@colyseus/core";
import { WebSocketTransport } from "@colyseus/ws-transport";
import express from "express";
import { fileURLToPath } from "node:url";
import { GameStore } from "./db.ts";
import { createHarborRouter } from "./harborRoutes.ts";
import { SeaRoom } from "./SeaRoom.ts";

export interface GameServerOptions {
  dbPath?: string;
}

export function createGameServer(options: GameServerOptions = {}) {
  const store = new GameStore(options.dbPath);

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
            "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; worker-src 'self' blob:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'",
        });
        next();
      });
      app.get("/healthz", (_request, response) =>
        response.set("Cache-Control", "no-store").json({ status: "ok" }),
      );
      app.use("/api", createHarborRouter(store));
      app.use(express.static(fileURLToPath(new URL("../../game/dist/", import.meta.url))));
    },
  });

  server.define("sea", SeaRoom, { store, mapId: "1-1" });
  server.define("sea_1-2", SeaRoom, { store, mapId: "1-2" });
  server.define("sea_2-1", SeaRoom, { store, mapId: "2-1" });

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
