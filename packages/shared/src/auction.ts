export const AUCTION = {
  roundDurationMs: 60 * 60 * 1000,
  minBidIncrement: 10,
  maxBid: 500_000,
} as const;

export type AuctionRewardKind = "cannon" | "equipment" | "ammo" | "key";

export interface AuctionLotSpec {
  specId: string;
  title: string;
  description: string;
  rewardKind: AuctionRewardKind;
  itemId: string;
  quantity: number;
  startingBid: number;
}

export const AUCTION_LOT_SPECS: readonly AuctionLotSpec[] = [
  {
    specId: "lot_admiralty_cannon",
    title: "18-Pounder Admiralty Demi-Cannon",
    description: "Heavy rare Admiralty ordnance (+10 damage/gun) auctioned for Gold.",
    rewardKind: "cannon",
    itemId: "admiralty_eighteen_pounder",
    quantity: 1,
    startingBid: 180,
  },
  {
    specId: "lot_gilded_phoenix",
    title: "Sovereign Gilded Phoenix",
    description: "Prestige prow figurehead (+50 HP, +10 cannon dmg, +5% speed, +15% XP).",
    rewardKind: "equipment",
    itemId: "gilded_phoenix",
    quantity: 1,
    startingBid: 220,
  },
  {
    specId: "lot_ap_crate",
    title: "Armor-Piercing Shot Crate (×40)",
    description: "Double crate of hardened steel AP cannonballs (155% hull damage).",
    rewardKind: "ammo",
    itemId: "ap_shot",
    quantity: 40,
    startingBid: 70,
  },
  {
    specId: "lot_salvage_keys",
    title: "Salvage Key Ring (×3)",
    description: "Ring of three brass keys for unlocking Sunken Lockboxes in 2/2 and 3/1.",
    rewardKind: "key",
    itemId: "salvage_key",
    quantity: 3,
    startingBid: 110,
  },
] as const;

export interface AuctionLotView {
  id: string;
  specId: string;
  title: string;
  description: string;
  startingBid: number;
  currentBid: number;
  minNextBid: number;
  highestBidderName: string | null;
  isOwnBid: boolean;
  endsAt: number;
  status: "open" | "settled";
}

export function validateAuctionBid(
  value: unknown,
): { lotId: string; amount: number } | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  const keys = Object.keys(input);
  if (keys.length !== 2 || !("lotId" in input) || !("amount" in input)) return null;
  if (typeof input.lotId !== "string" || input.lotId.length < 4 || input.lotId.length > 64) {
    return null;
  }
  if (
    typeof input.amount !== "number" ||
    !Number.isInteger(input.amount) ||
    input.amount < 1 ||
    input.amount > AUCTION.maxBid
  ) {
    return null;
  }
  return { lotId: input.lotId, amount: input.amount };
}
