# Seebataillon — World & Bestiary Catalogue

**Updated:** 27 December 2026. This catalogue maps classic 2006–2012 naval-MMO archetypes to original **Seebataillon** identities in English, harmonized with `docs/specifications/world-and-lore.md`, `game-design.md`, and `world-and-combat.md`. All player-facing names, factions, creatures, shops, and asset IDs are 100% original.

---

## 1. Sea Sectors & Regions

The full world spans five named regions across a connected sector grid (`1/1` → `3/1` starter progression ladder, expanding toward the full 6×6 sector chart in Milestone 4).

| Sector | Name | Region | PvP Tier | Free Port | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`1/1`** | **Haven Reach** | Gold Coast | Safe harbor + Coastal PvE | **Port Alder** `(320, 280)` | Starter sea chart (`1600 × 1000`); safe-harbor ring `260` units around Port Alder. |
| **`1/2`** | **Driftwood Shoals** | Storm Reef | Coastal PvE | — | Shipwrecks, beginner raiders, harpoon hunting grounds. |
| **`2/1`** | **Marrow Sound** | Fog Coast | Open Sea (opt-in battle flag) | — | Fog banks, League convoys, fast smugglers. |
| **`2/2`** | **Ironwake Channel** | Ice Fjords | Contested Waters (full PvP) | — | Admiralty patrol squadrons, Renegade Commodore admiral spawns. |
| **`3/1`** | **The Cauldron** | Deep Sea | Open / Contested Boss Waters | — | Ghost Fleet encounters & deep-sea fauna bosses. |

**Free Ports across the 5 Regions:** Port Alder (Gold Coast), Northgate Quay (Fog Coast), Frosthelm Anchorage (Ice Fjords), Lantern Cay (Storm Reef), and The Cauldron (central contested zone, no port).

---

## 2. Harbor Districts & Shops (Inside Port Alder & Free Ports)

| District / Shop | Purpose | Target Milestone |
| :--- | :--- | :--- |
| **Drydock & Shipyard** | Buy hulls, switch active vessels, perform hull refits and repairs. | M3 |
| **Foundry Quarter** | Forge, buy, fit, and remove ship cannons. | M3 |
| **Powder Magazine** | Stock cannonball ammunition and hunting harpoons. | M3 |
| **The Salt & Anchor Tavern** | Hire and assign crew specialists and boarding marines. | M4 |
| **Harbor Master's Office** | Accept bounty contracts, Pirate/Officer Rank Trials, and sector dispatches. | M3 |
| **Salvage Exchange** | Trade recovered wreck cargo, rare figureheads, and equipment plating. | M4 |

---

## 3. Player Ship Classes (5 Tiers)

| Tier | Name | Asset ID | Role | Rank Unlock |
| :--- | :--- | :--- | :--- | :--- |
| 1 | **Alder Cutter** | `ship_cutter` | Fast, light starter sloop/cutter | 1 — Recruit |
| 2 | **Corsair Corvette** | `ship_corvette` | Balanced early-mid raider | 3 — Mate |
| 3 | **Ironclad Frigate** | `ship_frigate` | Main mid-game warship | 4 — Ensign |
| 4 | **Bastion Man-o-War** | `ship_manowar` | Heavy broadside & cargo hull | 6 — Captain |
| 5 | **Sovereign Dreadnought** | `ship_dreadnought` | Endgame battalion flagship | 8 — Admiral |

*(Shipyard hulls swap visually on the 3D sea table through the asset registry ID.)*

---

## 4. NPC Enemy Ships (Hunted with Cannons)

| Sector | Name | Faction | Asset ID | Behavior | Typical Rewards |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `1/1` | **League Sloop** | Trade League | `npc_sloop` | Passive trader; drops salvage | Gold, basic cargo |
| `1/1` | **Reef Skiff** | Freebooters | `npc_skiff` | Light starter patrol | Gold, XP, Round Shot |
| `1/1`–`1/2` | **Salt-Tooth Raider** | Freebooters | `npc_raider` | Aggressive within aggro ring | Gold, XP, Chain Shot |
| `1/2` | **Red-Pennant Brig** | Freebooters | `npc_brig` | Medium coastal pirate | Gold, XP, cannon parts |
| `1/2` | **Blackwake Schooner** | Freebooters | `npc_schooner` | Fast flanker | Gold, XP, sail cloth |
| `1/2` | **Rogue Ensign** | Freebooters | `npc_ensign` | Starter mini-boss | Gold, XP, rare chest key |
| `2/1` | **Admiralty Patrol Frigate** | Admiralty Remnants | `npc_patrol` | Disciplined hunter | Gold, XP, Armor-Piercing Shot |
| `2/1` | **Fog-Bank Smuggler** | Smugglers | `npc_smuggler` | Evades/flees at ~50% HP | Gold, rare consumables |
| `2/2` | **Ironclad Escort** | Admiralty Remnants | `npc_escort` | Heavy broadside defender | Gold, XP, mid-tier gear |
| `2/2` | **Renegade Commodore** | Admiralty Remnants | `npc_commodore` | Sector Admiral boss | High Gold, XP, Doubloons |
| `3/1` | **Ashen Flagship "Adelheid"** | Ghost Fleet | `boss_adelheid` | Fog-bound dreadnought boss | Unique figureheads, Doubloons, lore |

---

## 5. Sea Monsters (Hunted with Harpoons)

Grounded giant marine fauna — hunted exclusively with **Harpoons** rather than cannonballs.

| Sector | Name | Archetype | Asset ID | Behavior |
| :--- | :--- | :--- | :--- | :--- |
| `1/1` | **Pale Bull Whale** | Giant albino whale | `monster_whale` | Roams open water; high HP, steady Gold payout |
| `1/1`–`1/2` | **Reef Snapper** | Armored sea turtle-drake | `monster_snapper` | Slow coastal grazer; reliable starter hunt |
| `1/1`–`1/2` | **Kelp Stalker** | Deep-green sea serpent | `monster_serpent` | Coiling ambush predator |
| `1/2` | **Tideback Maw** | Giant coastal shark | `monster_maw` | Aggressive territorial swimmer |
| `2/1`–`2/2` | **Abyssal Octopod** | Giant deep squid | `monster_octopod` | Heavy harpoon target; drops rare salvage |
| `3/1` | **Frostback Leviathan** | Monstrous deep-sea whale | `monster_leviathan` | Shared sector boss; drops Doubloons & trophies |

---

## 6. Ocean Pickups

- **Drift Glitters:** Sparkling floating salvage markers sailed over to collect Gold, small ammunition bundles, or voyage supplies.
- **Sunken Lockboxes:** Floating reinforced chests requiring Salvage Keys for upgraded ammunition, repair kits, or rare fittings.

---

## 7. Armaments, Crew & Equipment

### Cannon Ammunition
- **Round Shot** — Reliable standard hull damage.
- **Chain Shot** — Reduced hull damage; shreds enemy sails and speed.
- **Grapeshot** — Reduced hull damage; weakens enemy marines before boarding.
- **Incendiary Shot** — Ignite damage over time; effective vs slow heavy hulls.
- **Armor-Piercing Shot** — Partially bypasses ship shields.

### Hunting Harpoons (vs Sea Monsters)
- **Bronze Harpoons** — Starter monster-hunting bolts.
- **Iron Harpoons** — Standard mid-tier bolts.
- **Barbed Harpoons** — Heavy high-damage bolts for deep-sea bosses.

### Crew Specialists & Marines
- **Cannoneer** — Reduces broadside reload time.
- **Navigator** — Increases sail speed efficiency.
- **Quartermaster** — Boosts salvage yield and cargo capacity.
- **Surgeon** — Accelerates moored/out-of-combat repairs.
- **Lookout** — Extends detection range in fog banks.
- **Boarding Marines** — Powers close-range boarding capture attempts.

### Ship Equipment Slots
- **Sails** (speed & sail condition) · **Hull Plating** (max HP / shield) · **Figureheads** (prestige & modest utility bonuses).
