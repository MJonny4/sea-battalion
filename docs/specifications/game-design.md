# Seebataillon — Game Design Document

*Part of the Seebataillon doc set → see also `progression-and-contracts.md`, `world-and-lore.md`, `world-and-combat.md`, `economy.md`, `technical-architecture.md`*

## 1. Elevator Pitch

Seebataillon is a browser-based naval combat and economy game in the spirit of Seafight — but where Seafight's fantasy is "become a legendary pirate," Seebataillon's fantasy is **"build a battalion, hold a coastline."** Players fit out a ship, sail contested waters, and either strike out solo or rise through the ranks of a player-run naval battalion vying for control of the map.

## 2. Setting & Tone

- **Era:** A fictional, alternate age-of-sail — cannon and canvas, no gunpowder-era tech creep. Grounded enough to feel real, loose enough that you're not constrained by actual naval history.
- **World state:** After the collapse of a central admiralty, the coastline has fractured into free ports and rival battalions. There's no empire to serve — every battalion carves out its own territory.
- **Tone:** Less swashbuckling whimsy, more gritty privateer/militia. Ships are workhorses, battles have consequences (cargo loss, repair costs), and rank actually means something.
- **Supernatural:** a touch only. The Ghost Fleet and deep-sea monsters live in the Tiefsee, and everywhere else the world is mundane. Backstory, factions, and regions are in `world-and-lore.md`.

## 3. Core Gameplay Loop

**Session loop:** Sail out → engage NPCs or players → loot/deal damage → return to port → repair, resupply, upgrade → sail out again.

**Long-term loop:** Earn rank & reputation → unlock better ship tiers and crew slots → join or lead a battalion → contest territory → repeat at higher stakes.

## 4. Player Rank Ladder

Rank is earned through **rank XP** (ranks 1–4) plus **lifetime Ehre** (ranks 5–8). Full thresholds are in `progression-and-contracts.md`. Rank gates ship tiers, zone access, battalion leadership, and cosmetics.

| Rank | Title | Unlocks |
|---|---|---|
| 1 | Rekrut (Recruit) | Cutter, free ports and coastal waters |
| 2 | Matrose (Sailor) | 2nd cannon slot |
| 3 | Maat (Mate) | Corvette, crew slot #2, Offene See |
| 4 | Fähnrich (Ensign) | Frigate, Umkämpfte Gewässer |
| 5 | Leutnant (Lieutenant) | Battalion officer roles |
| 6 | Kapitän (Captain) | Man-o-War, Tiefsee |
| 7 | Kommodore (Commodore) | Found a battalion |
| 8 | Admiral | Dreadnought, battalion-wide buffs |

(German-flavored to match "Seebataillon" — easy to swap for English if you'd rather keep it accessible to a broader audience.)

## 5. Ship Classes & Progression Tiers

| Tier | Class | Role |
|---|---|---|
| 1 | Cutter | Starter ship, fast but fragile |
| 2 | Corvette | Balanced early-mid game |
| 3 | Frigate | Main PVP workhorse |
| 4 | Man-o-War | Heavy, slow, high cargo/HP |
| 5 | Dreadnought | Endgame, battalion-flagship tier |

Each tier increases available slots for cannons, sails, and crew per your original schema. Tiers unlock by rank alone, plus a Gold cost to buy the ship (see `progression-and-contracts.md`).

## 6. Crew / Booster System

Carried over and expanded from your original spec:

- **Captain** — global passive buff (e.g. +gold payout)
- **Cannoneer** — reduces cannon reload time
- **Navigator** — boosts sail (velas) efficiency
- **Quartermaster** *(new)* — increases loot drop rate / cargo capacity
- **Surgeon** *(new)* — passive HP regen or faster in-port repair
- **Lookout** *(new)* — extends detection range, counters stealth items like the Invisible Book
- **Marines** *(new)* — boarding strength; gives the Seebataillon name real meaning in combat (see `world-and-combat.md`)

## 7. Battalions (Guild System)

- A **Battalion** is your guild. New players default to an NPC founding battalion, can join a player battalion at any time, hold officer roles from Leutnant, and found their own at Kommodore.
- Battalions can contest and hold **zones** on the map — persistent territory rather than purely arena-style PVP.
- Diplomacy layer: battalions can form alliances or declare rivalries, affecting zone access and shared buffs.
- Leaderboards: individual Ehre, richest captains, top battalions by territory held.

## 8. What Makes This Not Just a Seafight Reskin

A few directions to actually differentiate — pick and choose:

- **Persistent territory control** — battalions hold zones that generate passive income, instead of PVP being purely arena-based.
- **Weather/tide system** — affects speed and visibility, adds tactical variety beyond raw stats. *(Post-launch polish; not part of the core click-to-sail loop.)*
- **Player-driven economy** — NPC trade routes and battalion activity shift live market prices instead of a static shop.
- **Rotating Admiralty Contracts** — seasonal PVE bounty content to keep solo/PVE players engaged between PVP pushes.

## 9. Open Questions

- Art style: painterly 2D, pixel art, or clean vector/flat style?
- Monetization: premium currency (Dublonen) purchasable, or earn-only at launch?
- Target session length — short arcade sessions (5–10 min), or longer sailing/exploration sessions?
- Platform priority: desktop-first (like Seafight) or mobile-responsive from day one?
