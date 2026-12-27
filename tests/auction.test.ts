import assert from "node:assert/strict";
import { existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import {
  AUCTION,
  MAPS,
  MONSTER_ARCHETYPES,
  NPC_ARCHETYPES,
  SHIP_HULLS,
  validateAuctionBid,
} from "@seebataillon/shared";
import { GameStore } from "../apps/backend/src/db.ts";

test("validateAuctionBid accepts valid whole-Gold bids and rejects malformed input", () => {
  assert.deepEqual(validateAuctionBid({ lotId: "abc-123", amount: 180 }), {
    lotId: "abc-123",
    amount: 180,
  });
  assert.equal(validateAuctionBid({ lotId: "ab", amount: 180 }), null);
  assert.equal(validateAuctionBid({ lotId: "abc-123", amount: 10.5 }), null);
  assert.equal(validateAuctionBid({ lotId: "abc-123", amount: 0 }), null);
  assert.equal(validateAuctionBid({ lotId: "abc-123", amount: AUCTION.maxBid + 1 }), null);
  assert.equal(validateAuctionBid({ lotId: "abc-123", amount: 180, extra: true }), null);
});

test("GameStore Auction House handles escrow refunds on outbid and awards winner on settlement", () => {
  const store = new GameStore(":memory:", { auctionRoundMs: 10_000 });
  try {
    const a = store.registerAccount("bid_a", "secret123", "Bidder A");
    const b = store.registerAccount("bid_b", "secret123", "Bidder B");

    store.saveVoyageProgress(a.profile.accountId, {
      gold: 400,
      xp: 0,
      rank: 1,
      kills: 0,
      currentMapId: "1-1",
      ammo: {},
      activeQuest: null,
    });
    store.saveVoyageProgress(b.profile.accountId, {
      gold: 400,
      xp: 0,
      rank: 1,
      kills: 0,
      currentMapId: "1-1",
      ammo: {},
      activeQuest: null,
    });

    const t0 = 1_700_000_000_000;
    const lots = store.listAuctionLots(a.profile.accountId, t0);
    assert.equal(lots.length, 4);
    const apLot = lots.find(l => l.specId === "lot_ap_crate")!;
    assert.ok(apLot);

    // Reject bid below starting price
    assert.throws(
      () => store.placeAuctionBid(a.profile.accountId, { lotId: apLot.id, amount: 50 }, t0 + 100),
      /Bid at least/i,
    );

    // Captain A bids 70g
    const bidA = store.placeAuctionBid(
      a.profile.accountId,
      { lotId: apLot.id, amount: 70 },
      t0 + 200,
    );
    assert.equal(bidA.profile.gold, 330);

    // Reject self-outbid
    assert.throws(
      () => store.placeAuctionBid(a.profile.accountId, { lotId: apLot.id, amount: 90 }, t0 + 300),
      /already hold/i,
    );

    // Captain B outbids at 80g -> Captain A receives 70g escrow refund
    const bidB = store.placeAuctionBid(
      b.profile.accountId,
      { lotId: apLot.id, amount: 80 },
      t0 + 400,
    );
    assert.equal(bidB.profile.gold, 320);
    assert.equal(store.getProfile(a.profile.accountId)!.gold, 400);
    assert.ok(
      store.getLogbook(a.profile.accountId).some(e => e.summary.includes("Outbid") && e.summary.includes("70g")),
    );

    // Advance past endsAt -> settlement awards B 40 AP Shot and replenishes fresh lot
    const afterSettle = store.listAuctionLots(b.profile.accountId, t0 + 11_000);
    assert.equal(afterSettle.length, 4);
    const freshAp = afterSettle.find(l => l.specId === "lot_ap_crate")!;
    assert.notEqual(freshAp.id, apLot.id);
    assert.equal(freshAp.currentBid, 0);
    assert.equal(store.getProfile(b.profile.accountId)!.ammo.ap_shot, 40);
    assert.ok(
      store.getLogbook(b.profile.accountId).some(e => e.summary.includes("Won Harbor Auction")),
    );
  } finally {
    store.close();
  }
});

test("all 5 new Milestone 7.3 Blender .glb models exist and match shared asset IDs", () => {
  assert.equal(SHIP_HULLS.ship_dreadnought.assetId, "ship_dreadnought");
  assert.equal(NPC_ARCHETYPES.ashen_adelheid.assetId, "boss_adelheid");
  assert.equal(MONSTER_ARCHETYPES.abyssal_octopod.assetId, "monster_octopod");
  assert.equal(MONSTER_ARCHETYPES.frostback_leviathan.assetId, "monster_leviathan");
  assert.equal(MAPS["2-2"].islands[0].assetId, "town_frosthelm");

  const modelsDir = join(process.cwd(), "apps/game/public/models");
  for (const id of [
    "ship_dreadnought",
    "boss_adelheid",
    "monster_octopod",
    "monster_leviathan",
    "town_frosthelm",
  ]) {
    const filePath = join(modelsDir, `${id}.glb`);
    assert.ok(existsSync(filePath), `Missing exported model ${filePath}`);
    const bytes = statSync(filePath).size;
    assert.ok(bytes > 10_000 && bytes < 300_000, `Unexpected size ${bytes} for ${id}.glb`);
  }
});
