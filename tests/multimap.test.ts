import { after, afterEach, before, it } from "node:test";
import assert from "node:assert/strict";
import { Client, type Room } from "@colyseus/sdk";
import {
  MAPS,
  formatTargetId,
  roomNameForMap,
  type PortalTransferEvent,
  type SeaState,
} from "@seebataillon/shared";
import { createGameServer } from "../apps/backend/src/server.ts";

const server = createGameServer({ dbPath: ":memory:" });
let endpoint: string;
const rooms: Room<unknown, SeaState>[] = [];

async function until(condition: () => boolean, timeoutMs = 8000) {
  const deadline = Date.now() + timeoutMs;
  while (!condition()) {
    if (Date.now() > deadline) throw new Error("Shared state did not settle.");
    await new Promise(resolve => setTimeout(resolve, 25));
  }
}

async function joinMap(
  mapId: "1-1" | "1-2" | "2-1",
  options: Record<string, unknown>,
) {
  const room = await new Client(endpoint).joinOrCreate<SeaState>(roomNameForMap(mapId), options);
  rooms.push(room);
  room.onMessage("commandError", () => {});
  room.onMessage("combatEvent", () => {});
  room.onMessage("portalTransfer", () => {});
  await until(() => Boolean(room.state?.ships?.has(room.sessionId)));
  return room;
}

async function apiPost<T>(path: string, body: Record<string, unknown>, token?: string): Promise<T> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${endpoint}${path}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
  assert.ok(res.ok, `Expected 2xx for ${path}, got ${res.status}`);
  return (await res.json()) as T;
}

before(async () => {
  await server.listen(0, "127.0.0.1");
  const address = server.transport.server!.address();
  assert.ok(address && typeof address !== "string");
  endpoint = `http://127.0.0.1:${address.port}`;
});

afterEach(async () => {
  await Promise.all(rooms.splice(0).map(r => r.leave().catch(() => {})));
});

after(async () => {
  await server.gracefullyShutdown(false);
});

it("transfers captains across 1/1 -> 1/2 -> 2/1 via authoritative sea gates", { timeout: 20_000 }, async () => {
  const room1 = await joinMap("1-1", { name: "Voyager" });
  assert.equal(room1.state.mapId, "1-1");
  assert.equal(room1.state.pvpMode, "none");

  const eastPortal = MAPS["1-1"].portals[0];
  const transferPromise = new Promise<PortalTransferEvent>(resolve =>
    room1.onMessage("portalTransfer", resolve),
  );
  room1.send("moveTo", { x: eastPortal.x, y: eastPortal.y });
  const transfer1 = await transferPromise;
  assert.equal(transfer1.targetMapId, "1-2");
  assert.equal(transfer1.fromMapId, "1-1");
  await room1.leave();
  rooms.splice(rooms.indexOf(room1), 1);

  const room2 = await joinMap("1-2", { name: "Voyager", fromMapId: "1-1" });
  assert.equal(room2.state.mapId, "1-2");
  assert.equal(room2.state.pvpMode, "none");
  const arrived2 = room2.state.ships.get(room2.sessionId)!;
  assert.equal(Math.round(arrived2.x), eastPortal.arrivalX);
  assert.equal(Math.round(arrived2.y), eastPortal.arrivalY);
  assert.ok(room2.state.npcs.has("npc_brig_1"));

  const southPortal = MAPS["1-2"].portals.find(p => p.targetMapId === "2-1")!;
  const transfer2Promise = new Promise<PortalTransferEvent>(resolve =>
    room2.onMessage("portalTransfer", resolve),
  );
  room2.send("moveTo", { x: southPortal.x, y: southPortal.y });
  const transfer2 = await transfer2Promise;
  assert.equal(transfer2.targetMapId, "2-1");
  await room2.leave();
  rooms.splice(rooms.indexOf(room2), 1);

  const room3 = await joinMap("2-1", { name: "Voyager", fromMapId: "1-2" });
  assert.equal(room3.state.mapId, "2-1");
  assert.equal(room3.state.pvpMode, "full");
  const arrived3 = room3.state.ships.get(room3.sessionId)!;
  assert.equal(Math.round(arrived3.x), southPortal.arrivalX);
  assert.equal(Math.round(arrived3.y), southPortal.arrivalY);
  assert.ok(room3.state.npcs.has("npc_patrol_1"));
});

it("blocks PvP on coastal sector 1/1 and allows open-sea PvP on sector 2/1", { timeout: 15_000 }, async () => {
  // Coastal sector 1/1 rejects PvP in open water
  const a1 = await joinMap("1-1", { name: "Alpha" });
  const b1 = await joinMap("1-1", { name: "Beta" });
  a1.send("moveTo", { x: 700, y: 500 });
  b1.send("moveTo", { x: 760, y: 500 });
  await until(
    () =>
      a1.state.ships.get(a1.sessionId)!.x > 650 &&
      b1.state.ships.get(b1.sessionId)!.x > 650,
    8000,
  );
  a1.send("selectTarget", { targetId: formatTargetId("ship", b1.sessionId) });
  await until(() => a1.state.ships.get(a1.sessionId)!.targetId === formatTargetId("ship", b1.sessionId));
  const errPromise = new Promise<{ code: string }>(resolve => a1.onMessage("commandError", resolve));
  a1.send("setCombatMode", { mode: "cannon" });
  assert.equal((await errPromise).code, "PVP_PROTECTED");

  // Contested sector 2/1 allows open-sea PvP
  const a2 = await joinMap("2-1", { name: "Alpha", fromMapId: "1-2" });
  const b2 = await joinMap("2-1", { name: "Beta", fromMapId: "1-2" });
  await until(() => a2.state.ships.size === 2);
  a2.send("selectTarget", { targetId: formatTargetId("ship", b2.sessionId) });
  await until(() => a2.state.ships.get(a2.sessionId)!.targetId === formatTargetId("ship", b2.sessionId));
  const initialHp = b2.state.ships.get(b2.sessionId)!.hp;
  a2.send("setCombatMode", { mode: "cannon" });
  await until(() => b2.state.ships.get(b2.sessionId)!.hp < initialHp, 5000);
});

it("hires boarding marines in Tavern and boards a weakened Reef Skiff for bonus Gold", { timeout: 20_000 }, async () => {
  const reg = await apiPost<{ token: string; profile: { accountId: string; marines: number; gold: number } }>(
    "/api/auth/register",
    { username: "boarder_ada", password: "password123", captainName: "Boarder Ada" },
  );
  assert.equal(reg.profile.marines, 0);

  const hired = await apiPost<{ profile: { marines: number; gold: number } }>(
    "/api/harbor/tavern/hire-marines",
    {},
    reg.token,
  );
  assert.equal(hired.profile.marines, 5);
  assert.equal(hired.profile.gold, 15);

  const room = await joinMap("1-1", { token: reg.token });
  await until(() => room.state.npcs.has("npc_skiff_1"));
  assert.equal(room.state.ships.get(room.sessionId)!.marines, 5);

  const skiff = room.state.npcs.get("npc_skiff_1")!;
  room.send("moveTo", { x: skiff.x - 40, y: skiff.y + 40 });
  room.send("selectTarget", { targetId: "npc:npc_skiff_1" });
  await until(() => Math.hypot(room.state.ships.get(room.sessionId)!.x - skiff.x, room.state.ships.get(room.sessionId)!.y - skiff.y) <= 120, 8000);

  room.send("setCombatMode", { mode: "cannon" });
  await until(() => {
    const npc = room.state.npcs.get("npc_skiff_1");
    return Boolean(npc && npc.hp <= npc.maxHp * 0.5 && npc.hp > 0);
  }, 8000);

  // Move right alongside the weakened skiff & board it
  const liveSkiff = room.state.npcs.get("npc_skiff_1")!;
  room.send("setCombatMode", { mode: "none" });
  room.send("moveTo", { x: liveSkiff.x, y: liveSkiff.y });
  await until(() => {
    const s = room.state.ships.get(room.sessionId)!;
    const n = room.state.npcs.get("npc_skiff_1");
    return Boolean(n && Math.hypot(s.x - n.x, s.y - n.y) <= 90);
  }, 6000);

  const boardEvent = new Promise<{ type: string; bonusGold: number }>(resolve => {
    room.onMessage("combatEvent", ev => {
      if (ev.type === "board") resolve(ev);
    });
  });
  room.send("boardTarget", {});
  const ev = await boardEvent;
  assert.equal(ev.type, "board");
  assert.ok(ev.bonusGold >= 20);
});
