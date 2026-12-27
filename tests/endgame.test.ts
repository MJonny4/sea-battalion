import assert from "node:assert/strict";
import { test } from "node:test";
import { Client } from "@colyseus/sdk";
import {
  MAPS,
  SALVAGE_KEY,
  evaluateAchievements,
  type SeaState,
  type SectorAnnouncement,
} from "@seebataillon/shared";
import { GameStore } from "../apps/backend/src/db.ts";
import { createGameServer } from "../apps/backend/src/server.ts";

function wait(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

test("evaluateAchievements tracks progression, unlock and claimed states", () => {
  const initial = evaluateAchievements({
    kills: 0,
    visitedMaps: ["1-1"],
    guildId: null,
    lockboxesOpened: 0,
    bossesSunk: 0,
    rank: 1,
    claimedAchievements: [],
  });
  assert.equal(initial.find(a => a.id === "first_blood")!.unlocked, false);
  assert.equal(initial.find(a => a.id === "cartographer")!.progress, 1);

  const progressed = evaluateAchievements({
    kills: 5,
    visitedMaps: ["1-1", "1-2", "3-1"],
    guildId: "g1",
    lockboxesOpened: 1,
    bossesSunk: 1,
    rank: 3,
    claimedAchievements: ["first_blood"],
  });
  assert.equal(progressed.find(a => a.id === "first_blood")!.claimed, true);
  assert.equal(progressed.find(a => a.id === "sea_hunter")!.unlocked, true);
  assert.equal(progressed.find(a => a.id === "cartographer")!.unlocked, true);
  assert.equal(progressed.find(a => a.id === "deep_voyager")!.unlocked, true);
  assert.equal(progressed.find(a => a.id === "battalion_founder")!.unlocked, true);
  assert.equal(progressed.find(a => a.id === "treasure_hunter")!.unlocked, true);
  assert.equal(progressed.find(a => a.id === "boss_slayer")!.unlocked, true);
  assert.equal(progressed.find(a => a.id === "veteran_officer")!.unlocked, true);
});

test("GameStore handles Salvage Keys, AP Shot, and Commendation claims", () => {
  const store = new GameStore(":memory:");
  try {
    const { profile } = store.registerAccount("comm_m6", "secret123", "Comm Ada");
    assert.equal(profile.salvageKeys, 0);

    // Locked achievement cannot be claimed
    assert.throws(() => store.claimAchievement(profile.accountId, "battalion_founder"), /not been unlocked/i);

    // Found Battalion -> unlock Banner Raised -> claim +75g, +40 XP
    store.createGuild(profile.accountId, { name: "Deep Watch", tag: "DEEP" });
    const afterClaim = store.claimAchievement(profile.accountId, "battalion_founder");
    assert.equal(afterClaim.gold, 50 - 25 + 75);
    assert.equal(afterClaim.xp, 40);
    assert.ok(afterClaim.claimedAchievements.includes("battalion_founder"));

    // Duplicate claim rejected
    assert.throws(
      () => store.claimAchievement(profile.accountId, "battalion_founder"),
      /already been claimed/i,
    );

    // Buy Salvage Key (60g)
    const afterKey = store.buySalvageKey(profile.accountId);
    assert.equal(afterKey.salvageKeys, 1);
    assert.equal(afterKey.gold, 100 - SALVAGE_KEY.price);

    // Give enough gold and buy AP Shot (45g)
    store.saveVoyageProgress(profile.accountId, {
      gold: 100,
      xp: 40,
      rank: 1,
      kills: 0,
      currentMapId: "2-2",
      ammo: { chain_shot: 0, incendiary_shot: 0, ap_shot: 0, barbed_harpoon: 0 },
      activeQuest: null,
    });
    const afterAp = store.buyAmmo(profile.accountId, "ap_shot");
    assert.equal(afterAp.ammo.ap_shot, 20);
    assert.equal(afterAp.gold, 55);
    assert.ok(afterAp.visitedMaps.includes("2-2"));

    const logs = store.getLogbook(profile.accountId);
    assert.ok(logs.some(l => l.summary.includes("Banner Raised")));
    assert.ok(logs.some(l => l.summary.includes("Salvage Key")));
  } finally {
    store.close();
  }
});

test("Sectors 2/2 and 3/1 spawn endgame threats, Adelheid boss, and unlockable lockboxes", async () => {
  const port = 2598;
  const server = createGameServer({ dbPath: ":memory:", eventBossDelayMs: 200 });
  await server.listen(port, "127.0.0.1");
  try {
    const base = `http://127.0.0.1:${port}`;
    const reg = await fetch(`${base}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: "cauldron_m6",
        password: "password123",
        captainName: "Cauldron Eve",
      }),
    });
    const { token, profile } = (await reg.json()) as { token: string; profile: { accountId: string } };
    // Fund & claim battalion achievement to buy a Salvage Key via API
    await fetch(`${base}/api/harbor/guilds/create`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ name: "Cauldron Guard", tag: "CLDN" }),
    });
    await fetch(`${base}/api/harbor/achievements/claim`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ achievementId: "battalion_founder" }),
    });
    const keyRes = await fetch(`${base}/api/harbor/exchange/buy-key`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    });
    assert.equal(keyRes.status, 200);
    assert.ok(profile.accountId);

    const client = new Client(base);
    // Verify Sector 2/2 Ironwake Channel
    const room22 = await client.joinOrCreate<SeaState>("sea_2-2", { token });
    room22.onMessage("combatEvent", () => {});
    room22.onMessage("sectorAnnouncement", () => {});
    await wait(200);
    assert.equal(room22.state.mapId, "2-2");
    assert.ok(room22.state.npcs.has("npc_escort_1"));
    assert.ok(room22.state.monsters.has("monster_octopod_1"));
    assert.ok([...room22.state.glitters.values()].some(g => g.kind === "lockbox"));
    await room22.leave();

    // Verify Sector 3/1 The Cauldron (zero islands, Adelheid boss, lockbox unlock with Salvage Key)
    const room31 = await client.joinOrCreate<SeaState>("sea_3-1", { token });
    const alerts: SectorAnnouncement[] = [];
    room31.onMessage("combatEvent", () => {});
    room31.onMessage("sectorAnnouncement", (a: SectorAnnouncement) => alerts.push(a));
    await wait(350);
    assert.equal(room31.state.mapId, "3-1");
    assert.equal(MAPS["3-1"].islands.length, 0);
    assert.ok(room31.state.npcs.has("npc_event_commodore"));
    assert.equal(
      room31.state.npcs.get("npc_event_commodore")?.name,
      "Ashen Flagship Adelheid",
    );
    assert.ok(alerts.some(a => a.kind === "event" && a.message.includes("Adelheid")));

    // Sail directly to The Cauldron's western lockbox (860, 500) and unlock it
    const box = [...room31.state.glitters.values()].find(g => g.kind === "lockbox" && g.x < 1000);
    assert.ok(box, "Expected a lockbox in The Cauldron");
    room31.send("moveTo", { x: box.x, y: box.y });

    let unlocked = false;
    for (let i = 0; i < 40; i++) {
      await wait(250);
      const ship = room31.state.ships.get(room31.sessionId);
      if (ship && ship.apShotCount >= 5) {
        unlocked = true;
        assert.equal(ship.salvageKeys, 0);
        break;
      }
    }
    assert.equal(unlocked, true, "Expected lockbox to unlock with Salvage Key and award AP Shot");
    await room31.leave();

    // Verify visitedMaps includes 2-2 & 3-1 and treasure_hunter is now unlocked
    const profRes = await fetch(`${base}/api/harbor/profile`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const profData = (await profRes.json()) as {
      profile: { visitedMaps: string[]; lockboxesOpened: number };
    };
    assert.ok(profData.profile.visitedMaps.includes("2-2"));
    assert.ok(profData.profile.visitedMaps.includes("3-1"));
    assert.equal(profData.profile.lockboxesOpened, 1);
  } finally {
    await server.gracefullyShutdown(false);
  }
});
