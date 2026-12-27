# Seebataillon — World & Lore

*Part of the Seebataillon doc set → see also `game-design.md`, `progression-and-contracts.md`, `world-and-combat.md`, `economy.md`, `technical-architecture.md`*

## 1. Locked Decisions

| Area | Decision |
|---|---|
| Tone | Grounded privateer/military world, with a touch of supernatural (Ghost Fleet, sea monsters) |
| NPC factions | Light: factions are enemy types and loot tables, with no reputation system |

Reputation could be added later without reworking anything here, since factions would just gain a standing value.

## 2. Backstory

- The **Kaiserliche Admiralität** (Imperial Admiralty) ruled the seas for generations.
- **Der Zerfall** ("the Fracture"): the fleet mutinied and the Admiralty's treasure fleet vanished.
- Its marine regiments went independent and became the first **Bataillone**, which is where the game's name comes from.
- Players are captains who either swear to a battalion or sail free.

**World name candidates (undecided):** *Die Zerbrochene Küste* (The Shattered Coast), *Das Splittermeer* (The Splinter Sea), *Die Scherbensee* (The Shard Sea).

## 3. Tone Guide

The world is mundane: ships, cannons, rank, logistics, debts. The supernatural is a rare, deliberate exception.

- **Only the Geisterflotte (Ghost Fleet) is truly supernatural.** It lives in the Tiefsee and surfaces in fog.
- **Sea monsters are huge animals, not magic:** giant squid, great whales, and similar. They are dangerous fauna, not curses.
- **No magic classes, spells, or supernatural stat sources** outside Tiefsee content. Player power stays rooted in ships, crew, and gear.
- Writing voice: terse, weathered, militaristic. Letters and logbooks sound like tired professionals, not storybook pirates.

## 4. NPC Factions

Each faction is a fixed enemy type with a behaviour pattern and a loot profile. There is no standing to track.

| Faction | Zone | Behaviour | Loot profile |
|---|---|---|---|
| **Piratenclans (Freibeuter)** | Coastal waters | Aggressive, attack on sight, low-tier skiffs | Gold, basic cannons, low-tier sails, repair kits |
| **Admiralitätsreste** (Admiralty Remnants) | Open sea, elite squadrons in contested waters | Hostile patrols that pursue within an aggro radius | Mid-tier cannons and sails, marine supplies, armour-piercing ammo |
| **Handelsliga convoys** | Open sea trade routes | Passive until attacked, then escorts retaliate | High cargo value, Gold, trade goods |
| **Schmuggler** (Smugglers) | Open sea, strongest in the Nebelküste | Fast and evasive, flee at about 50% HP | Chain shot, rare consumables, Invisible Book fragments |
| **Geisterflotte** (Ghost Fleet) and sea monsters | Tiefsee | Scripted boss encounters on timers or world events | Unique figureheads, elite cannons, Dublonen, lore logbooks |

Free ports belong to the Liga and are never hostile. Convoys are the only Liga ships you can attack, and only outside port sectors.

### 4.1 Ghost Fleet encounters

- **Kaiserin Adelheid:** the Admiralty's vanished flagship, a ghost dreadnought. The Ghost Fleet's final boss.
- **Der Leviathan:** a monstrous deep-sea beast boss (an animal, not a spirit).
- Ghost ships appear in fog and are only detectable at short range, or at extended range with a Lookout. This reuses the existing detection mechanic.
- Boss spawns are shared across the whole sector, so battalions can race or cooperate. Winning them is a natural source of **Dublonen** (see `economy.md`).
- The full boss ladder for every zone tier is in `progression-and-contracts.md`.

## 5. Regions

The 36 sectors group into five named regions. Assignments are approximate, and the Kessel takes the contested and deep-sea sectors in the middle.

| Region | Location | Free port | Flavour |
|---|---|---|---|
| **Nebelküste** (Fog Coast) | Northwest | A2 | Fog banks, smugglers |
| **Eisfjorde** (Ice Fjords) | Northeast | F1 | Cold and sparse, Admiralty patrols |
| **Goldküste** (Gold Coast) | Southwest | A6 | Liga trade routes, merchant convoys |
| **Sturmriff** (Storm Reef) | Southeast | F5 | Shipwrecks, pirate clans |
| **Der Kessel** (The Cauldron) | Centre | none | Contested waters around the Tiefsee, where battalion wars converge |

## 6. Lore Delivery

No cutscenes needed. Cheap, data-driven options:

- **Wreck logbook pages:** collectible fragments found in salvageable wrecks, grouped into collections that double as achievements.
- **In-game mail:** NPC letters sent through the existing `InGameMail` system.
- **Contract text:** short flavour on Admiralty and Liga jobs.
- **Seasonal world events:** for example, the Admiralty's lost payroll surfaces and every battalion races for it.

All lore text lives in static data files (`src/data/`), not in code.

## 7. Cold-Start: Founding Battalions *(proposed)*

A new server has no player battalions yet. Seeding a few NPC **Gründungsbataillone** gives new players a home from day one. They join one by default and can leave to found or join a player battalion later.

| Battalion | Identity |
|---|---|
| **Das Erste Seebataillon** | Admiralty lineage, disciplined, armour and defence |
| **Die Schwarze Kompanie** | Mercenary, loot and boarding |
| **Die Nebelwache** | Scouts, detection and stealth |

Recommendation: cosmetic only (pennants and titles) with no stat perks, so balance stays untouched.

## 8. Open Questions

- Which world name?
- Founding battalions: cosmetic only, or small thematic perks?
- Sea-monster and boss spawn rules: fixed timers, world events, or both?
- UI language: German terms with English glosses (as in these docs), or fully localized?
- Reputation: confirm it is out of scope for launch, or revisit after live data?
