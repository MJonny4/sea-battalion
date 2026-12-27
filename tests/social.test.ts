import assert from "node:assert/strict";
import { test } from "node:test";
import { Client } from "@colyseus/sdk";
import {
  MAPS,
  SOCIAL,
  validateChatMessage,
  validateGuildCreate,
  validatePrivateMessage,
  type ChatMessage,
  type SeaState,
  type SectorAnnouncement,
} from "@seebataillon/shared";
import { GameStore } from "../apps/backend/src/db.ts";
import { createGameServer } from "../apps/backend/src/server.ts";

function wait(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

test("social validators accept clean input and reject malformed payloads", () => {
  assert.deepEqual(validateChatMessage({ channel: "sector", text: "  Ahoy\u0007 mate! " }), {
    channel: "sector",
    text: "Ahoy mate!",
  });
  assert.equal(validateChatMessage({ channel: "whisper", text: "hi" }), null);
  assert.equal(validateChatMessage({ channel: "global", text: "   " }), null);
  assert.equal(validateChatMessage({ channel: "global", text: "a".repeat(201) }), null);
  assert.equal(validateChatMessage({ channel: "sector", text: "hi", extra: true }), null);

  assert.deepEqual(
    validateGuildCreate({ name: "Iron Tide", tag: "iron", motto: "Hold the shoals." }),
    { name: "Iron Tide", tag: "IRON", motto: "Hold the shoals." },
  );
  assert.equal(validateGuildCreate({ name: "X", tag: "IR" }), null);
  assert.equal(validateGuildCreate({ name: "Iron Tide", tag: "TOOLONG" }), null);
  assert.equal(validateGuildCreate({ name: "Iron Tide", tag: "IR", bad: 1 }), null);

  assert.deepEqual(
    validatePrivateMessage({ recipient: "mate_1", subject: "Orders", body: "Sail east\nfast." }),
    { recipient: "mate_1", subject: "Orders", body: "Sail east\nfast." },
  );
  assert.equal(validatePrivateMessage({ recipient: "m", subject: "Hi", body: "Ok" }), null);
  assert.equal(
    validatePrivateMessage({ recipient: "mate_1", subject: "s".repeat(61), body: "Ok" }),
    null,
  );
});

test("GameStore handles battalions, harbor mail, logbook, global chat and leaderboards", () => {
  const store = new GameStore(":memory:");
  try {
    const a = store.registerAccount("admiral_a", "secret123", "Admiral A");
    const b = store.registerAccount("captain_b", "secret123", "Captain B");

    // Battalion create -> duplicate reject -> join -> leave (leader transfer) -> disband
    const created = store.createGuild(a.profile.accountId, {
      name: "Iron Tide",
      tag: "IRON",
      motto: "Hold the line.",
    });
    assert.equal(created.profile.gold, 50 - SOCIAL.guildFoundCost);
    assert.equal(created.profile.guildTag, "IRON");
    assert.equal(created.guild.memberCount, 1);

    assert.throws(
      () => store.createGuild(b.profile.accountId, { name: "iron tide", tag: "IR2" }),
      /already taken/i,
    );

    const joined = store.joinGuild(b.profile.accountId, created.guild.id);
    assert.equal(joined.guild.memberCount, 2);

    const afterALeaves = store.leaveGuild(a.profile.accountId);
    assert.equal(afterALeaves.guildId, null);
    const updatedGuild = store.getGuildById(created.guild.id)!;
    assert.equal(updatedGuild.leaderAccountId, b.profile.accountId);
    assert.equal(updatedGuild.memberCount, 1);

    store.leaveGuild(b.profile.accountId);
    assert.equal(store.getGuildById(created.guild.id), null);

    // Harbor Mail send, unread count, mark read
    const sent = store.sendPrivateMessage(a.profile.accountId, {
      recipient: "captain_b",
      subject: "Rendezvous",
      body: "Meet at Port Alder.",
    });
    assert.equal(store.getProfile(b.profile.accountId)!.unreadMessages, 1);
    const marked = store.markMessageRead(b.profile.accountId, sent.id);
    assert.ok(marked.readAt !== null);
    assert.equal(store.getProfile(b.profile.accountId)!.unreadMessages, 0);
    assert.equal(store.getMessages(a.profile.accountId).outbox.length, 1);

    // Logbook recorded guild lifecycle entries
    const logsA = store.getLogbook(a.profile.accountId);
    assert.ok(logsA.some(entry => entry.category === "guild" && entry.summary.includes("Founded")));
    assert.ok(logsA.some(entry => entry.category === "guild" && entry.summary.includes("Left")));

    // Global chat & leaderboard
    store.postGlobalChat("Admiral A", "", "1/1", "Clear skies today.");
    assert.equal(store.getGlobalChat().length, 1);
    const board = store.getLeaderboard();
    assert.equal(board.captains.length, 2);
    assert.equal(board.territories.length, 2);
  } finally {
    store.close();
  }
});

test("HTTP auth rate limiter returns 429 RATE_LIMITED once exceeded", async () => {
  const port = 2595;
  const server = createGameServer({
    dbPath: ":memory:",
    rateLimit: { windowMs: 10_000, authMax: 2, writeMax: 5 },
  });
  await server.listen(port, "127.0.0.1");
  try {
    const url = `http://127.0.0.1:${port}/api/auth/login`;
    const r1 = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "nobody", password: "wrongpassword" }),
    });
    const r2 = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "nobody", password: "wrongpassword" }),
    });
    const r3 = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "nobody", password: "wrongpassword" }),
    });
    assert.equal(r1.status, 401);
    assert.equal(r2.status, 401);
    assert.equal(r3.status, 429);
    const body = (await r3.json()) as { code: string };
    assert.equal(body.code, "RATE_LIMITED");
  } finally {
    await server.gracefullyShutdown(false);
  }
});

test("SeaRoom broadcasts chat with cooldown and captures 2/1 Sovereign Shoal Beacon", async () => {
  const port = 2596;
  const server = createGameServer({ dbPath: ":memory:", eventBossDelayMs: 60_000 });
  await server.listen(port, "127.0.0.1");
  try {
    const base = `http://127.0.0.1:${port}`;
    const regA = await fetch(`${base}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: "beacon_adm",
        password: "password123",
        captainName: "Beacon Ada",
      }),
    });
    const { token: tokenA } = (await regA.json()) as { token: string };

    const gRes = await fetch(`${base}/api/harbor/guilds/create`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ name: "North Star", tag: "STAR", motto: "Always north." }),
    });
    assert.equal(gRes.status, 201);

    const clientA = new Client(base);
    const clientB = new Client(base);
    const roomA = await clientA.joinOrCreate<SeaState>("sea_2-1", { token: tokenA });
    const roomB = await clientB.joinOrCreate<SeaState>("sea_2-1", { name: "Scout Ben" });

    const chatB: ChatMessage[] = [];
    const errorsA: Array<{ code: string }> = [];
    const announcements: SectorAnnouncement[] = [];
    roomA.onMessage("chatMessage", () => {});
    roomB.onMessage("chatMessage", (msg: ChatMessage) => chatB.push(msg));
    roomA.onMessage("commandError", (err: { code: string }) => errorsA.push(err));
    roomA.onMessage("sectorAnnouncement", (a: SectorAnnouncement) => announcements.push(a));
    roomB.onMessage("sectorAnnouncement", () => {});
    roomA.onMessage("combatEvent", () => {});
    roomB.onMessage("combatEvent", () => {});

    await wait(200);
    // Test chat broadcast & cooldown
    roomA.send("sendChat", { channel: "sector", text: "Beacon push!" });
    roomA.send("sendChat", { channel: "sector", text: "Too fast spam!" });
    await wait(250);
    assert.equal(chatB.length, 1);
    assert.equal(chatB[0].guildTag, "STAR");
    assert.equal(chatB[0].text, "Beacon push!");
    assert.ok(errorsA.some(e => e.code === "CHAT_COOLDOWN"));

    // Sail into Sovereign Shoal Beacon (800, 500) and capture it for [STAR]
    const beacon = MAPS["2-1"].territory!;
    roomA.send("moveTo", { x: beacon.x, y: beacon.y });

    let captured = false;
    for (let i = 0; i < 45; i++) {
      await wait(250);
      if (roomA.state.territoryOwnerTag === "STAR") {
        captured = true;
        break;
      }
    }
    assert.equal(
      captured,
      true,
      `Expected [STAR] to capture Sovereign Shoal Beacon (owner=${roomA.state.territoryOwnerTag}, progress=${roomA.state.territoryProgress})`,
    );
    assert.ok(
      announcements.some(a => a.kind === "territory" && a.message.includes("[STAR]")),
    );

    await roomA.leave();
    await roomB.leave();

    // Verify territory persisted in leaderboard & logbook
    const boardRes = await fetch(`${base}/api/harbor/leaderboard`);
    const board = (await boardRes.json()) as {
      territories: Array<{ id: string; ownerGuildTag: string | null }>;
    };
    const marrow = board.territories.find(t => t.id === "marrow_beacon");
    assert.equal(marrow?.ownerGuildTag, "STAR");

    const logRes = await fetch(`${base}/api/harbor/logbook`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    const { entries } = (await logRes.json()) as {
      entries: Array<{ category: string; summary: string }>;
    };
    assert.ok(entries.some(e => e.category === "territory" && e.summary.includes("STAR")));
  } finally {
    await server.gracefullyShutdown(false);
  }
});

test("SeaRoom spawns Renegade Commodore Event Boss and broadcasts alert", async () => {
  const port = 2597;
  const server = createGameServer({ dbPath: ":memory:", eventBossDelayMs: 250 });
  await server.listen(port, "127.0.0.1");
  try {
    const client = new Client(`http://127.0.0.1:${port}`);
    const room = await client.joinOrCreate<SeaState>("sea_2-1", { name: "Lookout Eva" });
    const announcements: SectorAnnouncement[] = [];
    room.onMessage("sectorAnnouncement", (a: SectorAnnouncement) => announcements.push(a));
    room.onMessage("combatEvent", () => {});

    let spawned = false;
    for (let i = 0; i < 15; i++) {
      await wait(150);
      if (room.state.npcs.has("npc_event_commodore")) {
        spawned = true;
        break;
      }
    }
    assert.equal(spawned, true, "Expected Renegade Commodore event boss to spawn");
    assert.ok(
      announcements.some(a => a.kind === "event" && a.message.includes("Renegade Commodore")),
    );
    await room.leave();
  } finally {
    await server.gracefullyShutdown(false);
  }
});
