import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  MAP_1_1,
  SEA,
  captainName,
  destination,
  resolveIslandCollision,
  safeHarborAt,
  stepMovement,
} from "@seebataillon/shared";

describe("movement intent", () => {
  it("accepts finite destinations inside the ship-sized boundary", () => {
    assert.deepEqual(destination({ x: SEA.radius, y: SEA.height - SEA.radius }), {
      x: SEA.radius,
      y: SEA.height - SEA.radius,
    });
  });

  for (const input of [
    null,
    [],
    "move",
    { x: 1 },
    { x: "50", y: 50 },
    { x: NaN, y: 50 },
    { x: Infinity, y: 50 },
    { x: -1, y: 50 },
    { x: 50, y: SEA.height },
    { x: 50, y: 50, id: "another-player" },
  ]) {
    it(`rejects malformed, outside or forged input: ${JSON.stringify(input)}`, () => {
      assert.equal(destination(input), null);
    });
  }
});

it("moves diagonally at the same bounded speed and stops at its destination", () => {
  const ship = { x: 100, y: 100, destinationX: 400, destinationY: 500 };
  stepMovement(ship, 1000);
  assert.ok(
    Math.abs(Math.hypot(ship.x - 100, ship.y - 100) - (SEA.speed * SEA.maximumStepMs) / 1000) <
      0.001,
  );
  for (let i = 0; i < 100; i++) stepMovement(ship, SEA.maximumStepMs);
  assert.equal(ship.x, 400);
  assert.equal(ship.y, 500);
  stepMovement(ship, SEA.tickMs);
  assert.equal(ship.x, 400);
  assert.equal(ship.y, 500);
});

it("does not move backwards for a negative elapsed interval", () => {
  const ship = { x: 100, y: 100, destinationX: 200, destinationY: 100 };
  stepMovement(ship, -100);
  assert.equal(ship.x, 100);
});

it("validates and trims guest names without accepting control characters or HTML", () => {
  assert.equal(captainName("  Ada Lovelace  "), "Ada Lovelace");
  assert.equal(captainName("Álvaro"), "Álvaro");
  for (const name of [null, {}, "A", "a".repeat(21), "<img>", "Ada\nBo"]) {
    assert.equal(captainName(name), null);
  }
});

describe("Map 1/1 island collision and safe harbor", () => {
  const port = MAP_1_1.islands[0];

  it("pushes points outside Port Alder's solid shore radius", () => {
    const resolved = resolveIslandCollision({ x: port.x, y: port.y }, SEA.radius, MAP_1_1.islands);
    assert.ok(Math.hypot(resolved.x - port.x, resolved.y - port.y) >= port.collisionRadius + SEA.radius - 0.001);
  });

  it("stops a ship cleanly at the shoreline when targeting inside Port Alder", () => {
    const ship = { x: 200, y: 500, destinationX: port.x, destinationY: port.y };
    for (let i = 0; i < 60; i++) stepMovement(ship, SEA.maximumStepMs, MAP_1_1.islands);
    const dist = Math.hypot(ship.x - port.x, ship.y - port.y);
    assert.ok(dist >= port.collisionRadius + SEA.radius - 0.01);
    assert.equal(ship.destinationX, ship.x);
    assert.equal(ship.destinationY, ship.y);
  });

  it("identifies whether coordinates fall inside Port Alder's safe harbor ring", () => {
    assert.equal(safeHarborAt({ x: 200, y: 500 })?.id, "port_alder");
    assert.equal(safeHarborAt({ x: 1200, y: 700 }), null);
  });
});
