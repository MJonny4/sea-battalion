import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { test } from "node:test";
import { Client } from "@colyseus/sdk";
import type { CaptainProfile, SeaState } from "@seebataillon/shared";
import { createGameServer } from "../apps/backend/src/server.ts";

function wait(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

test("LiveAccountBridge syncs Harbor purchases (money, marines, ammo) into live SeaRoom and replaces duplicate sessions", async () => {
  const dir = mkdtempSync(join(tmpdir(), "sb-livesync-"));
  const dbPath = join(dir, "live.sqlite");
  const server = createGameServer({ dbPath });
  const port = 2691;
  await server.listen(port, "127.0.0.1");
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: "sync_cap",
        password: "password123",
        captainName: "SyncCap",
      }),
    });
    assert.equal(regRes.status, 201);
    const { token, profile: initial } = (await regRes.json()) as {
      token: string;
      profile: CaptainProfile;
    };
    assert.equal(initial.gold, 50);

    const client = new Client(baseUrl);
    const room1 = await client.joinOrCreate<SeaState>("sea", { token });
    await wait(200);
    const ship1 = room1.state.ships.get(room1.sessionId);
    assert.ok(ship1);
    assert.equal(ship1.gold, 50);
    assert.equal(ship1.marines, 0);
    assert.equal(ship1.chainShotCount, 0);

    // Buy 5 Boarding Marines (35g) in Harbor while sailing
    const marinesRes = await fetch(`${baseUrl}/api/harbor/tavern/hire-marines`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: "{}",
    });
    assert.equal(marinesRes.status, 200);

    // Buy Chain Shot (15g) in Harbor while sailing
    const ammoRes = await fetch(`${baseUrl}/api/harbor/magazine/buy-ammo`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ ammoType: "chain_shot" }),
    });
    assert.equal(ammoRes.status, 200);

    // Wait briefly for Colyseus 100ms state patch to arrive
    await wait(250);
    const updatedShip = room1.state.ships.get(room1.sessionId);
    assert.ok(updatedShip);
    assert.equal(updatedShip.gold, 0);
    assert.equal(updatedShip.marines, 5);
    assert.equal(updatedShip.chainShotCount, 25);

    // Opening a second Sea session with the same account replaces the first cleanly
    let room1Closed = false;
    room1.onLeave(() => {
      room1Closed = true;
    });
    const room2 = await client.joinOrCreate<SeaState>("sea", { token });
    await wait(250);
    assert.equal(room1Closed, true);
    assert.equal(room2.state.ships.size, 1);
    const ship2 = room2.state.ships.get(room2.sessionId);
    assert.ok(ship2);
    assert.equal(ship2.gold, 0);
    assert.equal(ship2.marines, 5);
    assert.equal(ship2.chainShotCount, 25);

    await room2.leave();
  } finally {
    await server.gracefullyShutdown(false);
    rmSync(dir, { recursive: true, force: true });
  }
});
