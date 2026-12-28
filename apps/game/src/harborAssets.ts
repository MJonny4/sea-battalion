import type {
  ActionItemId,
  AmmoTypeId,
  BoardingGearId,
  CannonId,
  EquipmentSlot,
  ShipHullId,
} from "@seebataillon/shared";

export type HarborCategoryId = "port" | "ship" | "arsenal" | "market" | "fleet";

export type HarborTab =
  | "overview"
  | "quests"
  | "achievements"
  | "logbook"
  | "hulls"
  | "castles"
  | "gems"
  | "specialists"
  | "marines"
  | "boarding_gear"
  | "cannons"
  | "ammo"
  | "harpoons"
  | "action_items"
  | "sails"
  | "plating"
  | "figureheads"
  | "salvage_keys"
  | "auction"
  | "guild"
  | "messages"
  | "leaderboard";

export interface HarborNavCategory {
  id: HarborCategoryId;
  label: string;
  items: readonly HarborTab[];
}

export const HARBOR_NAV_CATEGORIES: readonly HarborNavCategory[] = [
  {
    id: "port",
    label: "Port",
    items: ["overview", "quests", "achievements", "logbook"],
  },
  {
    id: "ship",
    label: "Ship",
    items: ["hulls", "castles", "gems", "specialists", "marines", "boarding_gear"],
  },
  {
    id: "arsenal",
    label: "Arsenal",
    items: ["cannons", "ammo", "harpoons", "action_items"],
  },
  {
    id: "market",
    label: "Market",
    items: ["sails", "plating", "figureheads", "salvage_keys", "auction"],
  },
  {
    id: "fleet",
    label: "Fleet",
    items: ["guild", "messages", "leaderboard"],
  },
];

export const SHIP_PREVIEW_ICONS: Record<ShipHullId, string> = {
  ship_cutter: "/icons/ship-cutter.jpg",
  ship_corvette: "/icons/ship-corvette.jpg",
  ship_frigate: "/icons/ship-frigate.jpg",
  ship_manowar: "/icons/ship-manowar.jpg",
  ship_dreadnought: "/icons/ship-dreadnought.jpg",
};

export const CANNON_ICONS: Record<CannonId, string> = {
  iron_six_pounder: "/icons/cannon-iron.jpg",
  brass_twelve_pounder: "/icons/cannon-brass.jpg",
  admiralty_eighteen_pounder: "/icons/cannon-admiralty.jpg",
  rapid_culverin: "/icons/cannon-brass.jpg",
  siege_mortar: "/icons/cannon-specialty.jpg",
  treasury_cannon: "/icons/cannon-admiralty.jpg",
  repair_cannon: "/icons/ammo-repair.jpg",
};

export const AMMO_ICONS: Record<AmmoTypeId, string> = {
  round_shot: "/icons/ammo-round.jpg",
  chain_shot: "/icons/ammo-chain.jpg",
  grapeshot: "/icons/ammo-grape.jpg",
  incendiary_shot: "/icons/ammo-incendiary.jpg",
  ap_shot: "/icons/ammo-ap.jpg",
  hollow_shot: "/icons/ammo-hollow.jpg",
  frostflame_shot: "/icons/ammo-frostflame.jpg",
  shrapnel_shot: "/icons/ammo-shrapnel.jpg",
  wardbreaker_shot: "/icons/ammo-wardbreaker.jpg",
  repair_shot: "/icons/ammo-repair.jpg",
  copper_harpoon: "/icons/harpoon-bronze.jpg",
  lead_harpoon: "/icons/harpoon-bronze.jpg",
  bronze_harpoon: "/icons/harpoon-bronze.jpg",
  barbed_harpoon: "/icons/harpoon-barbed.jpg",
  iron_harpoon: "/icons/harpoon-barbed.jpg",
  steel_harpoon: "/icons/harpoon-barbed.jpg",
};

export const ACTION_ITEM_ICONS: Record<ActionItemId, string> = {
  black_gunpowder: "/icons/item-gunpowder.jpg",
  armor_plates: "/icons/item-armor.jpg",
  swiftwind: "/icons/item-swiftwind.jpg",
  emergency_patch: "/icons/item-patch.jpg",
  dragonfire_rocket: "/icons/item-rocket.jpg",
  contact_mine: "/icons/item-mine.jpg",
};

export const BOARDING_GEAR_ICONS: Record<BoardingGearId, string> = {
  boarding_axes: "/icons/gear-boarding.jpg",
  boarding_chainmail: "/icons/gear-boarding.jpg",
  boarding_flintlocks: "/icons/gear-boarding.jpg",
};

export const CASTLE_ICON = "/icons/castle-deck.jpg";
export const GEM_ICON = "/icons/gem-cluster.jpg";
export const TOWER_ICON = "/icons/tower-fortress.jpg";

export const EQUIPMENT_SLOT_ICONS: Record<EquipmentSlot, string> = {
  sails: "/icons/gear-sails.jpg",
  plating: "/icons/gear-plating.jpg",
  figurehead: "/icons/gear-figurehead.jpg",
};

export const CREW_ICONS = {
  marines: "/icons/crew-marines.jpg",
  specialist: "/icons/crew-specialist.jpg",
} as const;

export const KEY_ICON = "/icons/gear-key.jpg";
export const QUEST_SEAL_ICON = "/icons/crew-specialist.jpg";

export function auctionLotIcon(specId: string): string {
  const lower = specId.toLowerCase();
  if (lower.includes("ap")) return AMMO_ICONS.ap_shot;
  if (lower.includes("incendiary") || lower.includes("fire")) return AMMO_ICONS.incendiary_shot;
  if (lower.includes("grape")) return AMMO_ICONS.grapeshot;
  if (lower.includes("chain")) return AMMO_ICONS.chain_shot;
  if (lower.includes("harpoon")) return AMMO_ICONS.barbed_harpoon;
  if (lower.includes("admiralty") || lower.includes("eighteen")) {
    return CANNON_ICONS.admiralty_eighteen_pounder;
  }
  if (lower.includes("brass") || lower.includes("twelve")) {
    return CANNON_ICONS.brass_twelve_pounder;
  }
  if (lower.includes("cannon")) return CANNON_ICONS.iron_six_pounder;
  if (lower.includes("sail") || lower.includes("linen") || lower.includes("silk")) {
    return EQUIPMENT_SLOT_ICONS.sails;
  }
  if (lower.includes("plating") || lower.includes("bulkhead") || lower.includes("copper")) {
    return EQUIPMENT_SLOT_ICONS.plating;
  }
  if (lower.includes("phoenix") || lower.includes("kraken") || lower.includes("albatross")) {
    return EQUIPMENT_SLOT_ICONS.figurehead;
  }
  if (lower.includes("key")) return KEY_ICON;
  return "/harbor/set-sail.jpg";
}

export interface DistrictMeta {
  category: HarborCategoryId;
  ribbon: string;
  navLabel: string;
  image: string;
  alt: string;
  caption: string;
  tipTitle: string;
  tipBody: string;
  wide?: boolean;
}

export const DISTRICT_META: Record<HarborTab, DistrictMeta> = {
  overview: {
    category: "port",
    ribbon: "Home Port",
    navLabel: "Overview",
    image: "/harbor/harbor.jpg",
    alt: "Port Alder anchorage at sunrise with a moored timber vessel.",
    caption: "Port Alder · Haven Reach Anchorage",
    tipTitle: "Port Alder",
    tipBody:
      "Inspect your active warship, treasury, and crew readiness here before launching. Click Set Sail at any time to return to your last sea sector.",
  },
  quests: {
    category: "port",
    ribbon: "Quests",
    navLabel: "Quests",
    image: "/harbor/district-quests.jpg",
    alt: "Carved walnut desk with wax-sealed commission scrolls and brass dividers.",
    caption: "Commission Desk · Rank Trials",
    tipTitle: "Harbor Master Quests",
    tipBody:
      "Hold one active commission at a time. Rank trials advance your naval commission and unlock heavier hulls in Ship → Hulls.",
  },
  achievements: {
    category: "port",
    ribbon: "Medals",
    navLabel: "Commendations",
    image: "/harbor/district-exchange.jpg",
    alt: "Gilded maritime crests and salvage relics.",
    caption: "Honors & Ribbons · Service Awards",
    tipTitle: "Commendations",
    tipBody:
      "Claim earned commendations here for Gold, XP, and rare Doubloons—ideal for founding your Battalion or acquiring Admiralty ordnance.",
  },
  logbook: {
    category: "port",
    ribbon: "Logbook",
    navLabel: "Logbook",
    image: "/harbor/district-quests.jpg",
    alt: "Captain's ledger resting beside brass dividers and inkwell.",
    caption: "Ship's Ledger · Voyage Chronicle",
    tipTitle: "Logbook",
    tipBody:
      "Every battle victory, boarding salvage, Harbor purchase, auction settlement, and territory capture is inked into your permanent ledger.",
    wide: true,
  },
  hulls: {
    category: "ship",
    ribbon: "Hulls",
    navLabel: "Hulls",
    image: "/harbor/district-shipyard.jpg",
    alt: "Wooden coastal drydock with a sailing ship hull under construction.",
    caption: "Hull Framing · Slipway & Rigging",
    tipTitle: "Ship Hulls",
    tipBody:
      "Higher-tier hulls multiply hull integrity and cannon slots. Complete Port → Quests rank trials to unlock larger warships up to the Sovereign Dreadnought.",
  },
  castles: {
    category: "ship",
    ribbon: "Castles",
    navLabel: "Castles",
    image: "/harbor/district-shipyard.jpg",
    alt: "Timber ship decks reinforced with carved castleworks.",
    caption: "Deck Superstructure · Four Castles",
    tipTitle: "Ship Castles",
    tipBody:
      "Upgrade Forecastle, Topcastle, Aftcastle, and Wardhouse modules individually. One unique module can be active per castle section.",
  },
  gems: {
    category: "ship",
    ribbon: "Ship Gems",
    navLabel: "Ship Gems",
    image: "/harbor/district-exchange.jpg",
    alt: "Faceted gemstones laid on dark timber beside brass calipers.",
    caption: "Lapidary Bench · 5-Slot Gems",
    tipTitle: "Ship Gems",
    tipBody:
      "Slot up to five gems (2 Offense, 2 Defense, 1 Special). Each equipped gem must boost a distinct stat type.",
  },
  specialists: {
    category: "ship",
    ribbon: "Specialists",
    navLabel: "Specialists",
    image: "/harbor/district-tavern.jpg",
    alt: "Lantern-lit harbor tavern with oak beams, rum casks, and sea charts.",
    caption: "Salt & Anchor · Officer Roster",
    tipTitle: "Crew Specialists",
    tipBody:
      "Hire up to four permanent officers—Cannoneer, Navigator, Quartermaster, and Surgeon—for lasting reload, speed, Gold, and repair bonuses.",
  },
  marines: {
    category: "ship",
    ribbon: "Marines",
    navLabel: "Boarding Marines",
    image: "/harbor/district-tavern.jpg",
    alt: "Lantern-lit harbor tavern where boarding companies muster.",
    caption: "Boarding Company · Muster Roll",
    tipTitle: "Boarding Marines",
    tipBody:
      "Boarding Marines let you grapple weakened ships at 50% HP (or 65% HP after Grapeshot) within 95 units for heavy damage and salvage Gold.",
  },
  boarding_gear: {
    category: "ship",
    ribbon: "Boarding Gear",
    navLabel: "Boarding Gear",
    image: "/harbor/district-tavern.jpg",
    alt: "Boarding axes, chainmail, and flintlocks racked beside oak casks.",
    caption: "Company Armory · Close Combat",
    tipTitle: "Boarding Gear",
    tipBody:
      "Equip Boarding Axes, Chainmail, and Flintlocks to raise every marine's permanent attack and defense rating during grappling actions.",
  },
  cannons: {
    category: "arsenal",
    ribbon: "Cannons",
    navLabel: "Cannons",
    image: "/harbor/cannon.jpg",
    alt: "Deck cannon mounted on an oak carriage beside coiled rope and shot.",
    caption: "Ordnance Foundry · Broadside Guns",
    tipTitle: "Deck Cannons",
    tipBody:
      "Buying a stronger cannon on a full hull automatically upgrades your weakest gun slot. Specialty guns tune reload speed, prize yields, or allied repairs.",
  },
  ammo: {
    category: "arsenal",
    ribbon: "Ammunition",
    navLabel: "Ammunition",
    image: "/harbor/cannon.jpg",
    alt: "Powder magazine shelves stacked with specialty cannon shot.",
    caption: "Powder Magazine · Cannon Shot",
    tipTitle: "Cannon Ammunition",
    tipBody:
      "Switch shot types from the Sea Chart quickbar. Pair Incendiary burn ticks with Armor-Piercing, Ward-Breaker, or Repair Shot.",
  },
  harpoons: {
    category: "arsenal",
    ribbon: "Harpoons",
    navLabel: "Harpoons",
    image: "/harbor/cannon.jpg",
    alt: "Swivel-mounted harpoon launchers stocked for deep-sea hunts.",
    caption: "Whaler's Rack · Harpoon Bolts",
    tipTitle: "Harpoons",
    tipBody:
      "Harpoons are required against sea monsters. Copper bolts are unlimited starters; stock Lead, Bronze Barbed, Iron, or Steel bolts for bigger hunts.",
  },
  action_items: {
    category: "arsenal",
    ribbon: "Action Items",
    navLabel: "Action Items",
    image: "/harbor/cannon.jpg",
    alt: "Tactical powder horns, rockets, and sea mines prepared for launch.",
    caption: "Tactical Locker · Active Consumables",
    tipTitle: "Action Items",
    tipBody:
      "Cooldown-gated combat consumables trigger from the Sea Chart Tactical Action Bar: powder boosts, armor plates, rockets, patches, and mines.",
  },
  sails: {
    category: "market",
    ribbon: "Sails",
    navLabel: "Sails",
    image: "/harbor/district-exchange.jpg",
    alt: "Merchant sail loft stocked with canvas and storm-silk rigging.",
    caption: "Sailmaker's Stall · Rigging",
    tipTitle: "Sails",
    tipBody:
      "Upgraded sails increase base vessel speed and percentage speed multipliers across every sea sector.",
  },
  plating: {
    category: "market",
    ribbon: "Hull Plating",
    navLabel: "Hull Plating",
    image: "/harbor/district-exchange.jpg",
    alt: "Copper sheathing and iron bulkhead plates stacked at the quay.",
    caption: "Shipwright's Stall · Armor Plates",
    tipTitle: "Hull Plating",
    tipBody:
      "Copper sheathing and iron bulkheads bolt directly onto your active hull to increase maximum HP in prolonged battles.",
  },
  figureheads: {
    category: "market",
    ribbon: "Figureheads",
    navLabel: "Figureheads",
    image: "/harbor/district-exchange.jpg",
    alt: "Carved gilded prow ornaments displayed at the harbor market.",
    caption: "Carver's Bench · Prow Ornaments",
    tipTitle: "Figureheads",
    tipBody:
      "Carved figureheads crown your bow with bonus cannon damage and XP multipliers—including the rare Gilded Phoenix for Doubloons.",
  },
  salvage_keys: {
    category: "market",
    ribbon: "Salvage Keys",
    navLabel: "Salvage Keys",
    image: "/harbor/district-exchange.jpg",
    alt: "Heavy brass keys arranged for deep-sea salvage locks.",
    caption: "Locksmith's Tray · Chest Keys",
    tipTitle: "Salvage Keys",
    tipBody:
      "Carry Salvage Keys into Sectors 2/2 and 3/1 to unlock Sunken Lockboxes for rich Gold, Doubloons, XP, and Armor-Piercing Shot.",
  },
  auction: {
    category: "market",
    ribbon: "Auction",
    navLabel: "Auction House",
    image: "/harbor/district-exchange.jpg",
    alt: "Merchant auction quay stacked with crates and naval fittings.",
    caption: "Prize Court · Live Gold Bidding",
    tipTitle: "Auction House",
    tipBody:
      "Bid Gold on rotating naval lots every 15 minutes. If another captain outbids you, your escrowed Gold is refunded automatically.",
  },
  guild: {
    category: "fleet",
    ribbon: "Battalion",
    navLabel: "Battalion",
    image: "/harbor/harbor.jpg",
    alt: "Port Alder anchorage with friendly vessels gathered at pier.",
    caption: "Fleet Banners · Territory Control",
    tipTitle: "Battalion",
    tipBody:
      "Found or join a Battalion to share a tag, donate to the shared treasury, unlock Fleet Doctrine tiers, and build island defense towers.",
    wide: true,
  },
  messages: {
    category: "fleet",
    ribbon: "Cabin",
    navLabel: "Harbor Mail",
    image: "/harbor/district-tavern.jpg",
    alt: "Warm lantern-lit cabin table ready for correspondence.",
    caption: "Dispatch Office · Private Mail",
    tipTitle: "Harbor Mail",
    tipBody:
      "Send private dispatches to any captain by username or captain name to coordinate Battalion convoys, boss hunts, or Sector 2/1 patrols.",
    wide: true,
  },
  leaderboard: {
    category: "fleet",
    ribbon: "Rankings",
    navLabel: "Leaderboard",
    image: "/harbor/district-shipyard.jpg",
    alt: "Busy harbor slipway celebrating renowned vessels.",
    caption: "Admiralty Rolls · Top Fleets",
    tipTitle: "Leaderboard",
    tipBody:
      "Admiralty standings rank captains by kills, XP, and Gold, alongside Battalions competing for total victories and territory beacons.",
    wide: true,
  },
};
