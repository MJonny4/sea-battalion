import { after, afterEach, before, it } from "node:test";
import assert from "node:assert/strict";
import { Client, type Room } from "@colyseus/sdk";
import { MAP_1_1, SEA, type SeaState } from "@seebataillon/shared";
import { createGameServer } from "../apps/backend/src/server.ts";

const server = createGameServer();
let endpoint: string;
const rooms: Room<unknown, SeaState>[] = [];

async function until(condition: () => boolean) {
  const deadline = Date.now() + 4000;
  while (!condition()) {
    if (Date.now() > deadline) throw new Error("Shared state did not settle.");
    await new Promise(resolve => setTimeout(resolve, 20));
  }
}

async function join(name: unknown, options: Record<string, unknown> = {}) {
  const room = await new Client(endpoint).joinOrCreate<SeaState>("sea", { name, ...options });
  rooms.push(room);
  room.onMessage("commandError", () => {});
  await until(() => Boolean(room.state?.ships?.has(room.sessionId)));
  return room;
}

before(async () => {
  await server.listen(0, "127.0.0.1");
  const address = server.transport.server!.address();
  assert.ok(address && typeof address !== "string");
  endpoint = `http://127.0.0.1:${address.port}`;
});

afterEach(async () => {
  await Promise.all(rooms.splice(0).map(room => room.leave()));
});

after(async () => {
  await server.gracefullyShutdown(false);
});

it("synchronizes two guests, validates movement intent, and removes departed ships", async () => {
  const first = await join("Ada", { x: 999999, speed: 999999 });
  const second = await join("Bo");
  assert.equal(first.roomId, second.roomId);
  await until(() => first.state.ships.size === 2 && second.state.ships.size === 2);

  const own = first.state.ships.get(first.sessionId)!;
  assert.ok(own.x < SEA.width);
  const start = { x: own.x, y: own.y };
  const other = second.state.ships.get(second.sessionId)!;
  const otherStart = { x: other.x, y: other.y };
  const target = { x: start.x + 60, y: start.y + 30 };

  first.send("moveTo", target);
  await until(() => Math.abs(second.state.ships.get(first.sessionId)!.x - target.x) < 0.01);
  assert.equal(other.x, otherStart.x);
  assert.equal(other.y, otherStart.y);

  const refused = new Promise(resolve => first.onMessage("commandError", resolve));
  first.send("moveTo", { x: 500, y: 500, id: second.sessionId });
  assert.deepEqual(await refused, {
    code: "INVALID_DESTINATION",
    message: "Choose a destination inside the sea chart.",
  });
  assert.equal(other.destinationX, otherStart.x);

  await first.leave();
  rooms.splice(rooms.indexOf(first), 1);
  await until(() => !second.state.ships.has(first.sessionId));

  const resumed = await join("Ada");
  assert.notEqual(resumed.sessionId, first.sessionId);
  await until(() => second.state.ships.has(resumed.sessionId));
});

it("rejects invalid names before a ship joins", async () => {
  for (const name of [null, {}, "A", "<script>", "A".repeat(21)]) {
    await assert.rejects(new Client(endpoint).joinOrCreate("sea", { name }), /captain name/);
  }
});

it("limits each sea room to eight guests", async () => {
  const first = await join("Captain 0");
  for (let i = 1; i < SEA.maxPlayers; i++) await join(`Captain ${i}`);
  await until(() => first.state.ships.size === SEA.maxPlayers);
  await assert.rejects(
    new Client(endpoint).joinById(first.roomId, { name: "Extra captain" }),
    /full|locked/i,
  );
  assert.equal(first.state.ships.size, SEA.maxPlayers);
});

it("disconnects a client that floods movement messages", { timeout: 5000 }, async () => {
  const room = await join("Flood test");
  const left = new Promise<number>(resolve => room.onLeave(resolve));
  for (let i = 0; i < 40; i++) room.send("moveTo", { x: 400, y: 500 });
  await left;
  rooms.splice(rooms.indexOf(room), 1);
});

it("stops a ship at Port Alder's shoreline instead of sailing through the island", async () => {
  const port = MAP_1_1.islands[0];
  const room = await join("Shoreline test");
  room.send("moveTo", { x: port.x, y: port.y });
  await until(() => {
    const ship = room.state.ships.get(room.sessionId)!;
    return ship.y < 430 && ship.destinationX === ship.x && ship.destinationY === ship.y;
  });
  const ship = room.state.ships.get(room.sessionId)!;
  const dist = Math.hypot(ship.x - port.x, ship.y - port.y);
  assert.ok(dist >= port.collisionRadius + SEA.radius - 0.1, `Expected distance >= ${port.collisionRadius + SEA.radius}, got ${dist}`);
});
