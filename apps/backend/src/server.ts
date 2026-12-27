import { Server } from "@colyseus/core";
import { WebSocketTransport } from "@colyseus/ws-transport";
import express from "express";
import { fileURLToPath } from "node:url";
import { SeaRoom } from "./SeaRoom.ts";

export function createGameServer() {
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
      app.use(express.static(fileURLToPath(new URL("../../game/dist/", import.meta.url))));
    },
  });
  server.define("sea", SeaRoom);
  return server;
}
