# Seebataillon — Progression & Contracts

*Part of the Seebataillon doc set → see also `game-design.md`, `world-and-lore.md`, `world-and-combat.md`, `economy.md`, `technical-architecture.md`*

## 1. Locked Decisions

| Area | Decision |
|---|---|
| Ship tiers | Gated by rank only, plus a Gold cost to buy the ship (no blueprints) |
| Rank source | Hybrid: rank XP for ranks 1–4, and ranks 5–8 also require lifetime Ehre |
| Marketplace | Regional trade goods plus a global gear auction house (see `economy.md`) |
| Full-PVP rank gate | Fähnrich (rank 4), moved up from Maat *(proposed, pending your confirmation)* |

All numbers below are placeholders to tune with playtest data.

## 2. Rank Ladder

| Rank | Title | Rank XP (cumulative) | Lifetime Ehre | Unlocks |
|---|---|---|---|---|
| 1 | Rekrut (Recruit) | 0 | 0 | Cutter, free ports and coastal waters |
| 2 | Matrose (Sailor) | 500 | 0 | 2nd cannon slot |
| 3 | Maat (Mate) | 2,000 | 0 | Corvette, crew slot #2, Offene See |
| 4 | Fähnrich (Ensign) | 6,000 | 0 | Frigate, Umkämpfte Gewässer |
| 5 | Leutnant (Lieutenant) | 15,000 | 500 | Battalion officer roles |
| 6 | Kapitän (Captain) | 35,000 | 2,000 | Man-o-War, Tiefsee |
| 7 | Kommodore (Commodore) | 75,000 | 5,000 | Found a battalion |
| 8 | Admiral | 150,000 | 12,000 | Dreadnought, battalion-wide buffs |

- **Lifetime Ehre** counts total Ehre ever earned, not the current balance. Spending Ehre on elite skills and titles never costs you rank progress.
- **Target pacing (to tune):** rank 3 in about 2–3 hours, rank 4 in about 10 hours, rank 6 in about 60 hours, and rank 8 in months for an active player.
- Ranks 1–4 need no PVP at all, so PVE players are never blocked at the start. Ranks 5–8 give PVP and battalion warfare a real role at the top.

## 3. Where XP and Ehre Come From

| Source | Grants | Notes |
|---|---|---|
| NPC kills | XP | Scales with NPC tier |
| Contracts | XP, Gold | The largest steady source (section 6) |
| Boss kills | XP | Large first-kill bonus, smaller on repeats |
| Exploration | XP | First visit to each sector |
| Salvage | XP | Wrecks and marked salvage sites |
| PVP kills, boarding wins, siege participation | Ehre | Anti-farming rules in `world-and-combat.md` apply |

**Zone scaling:** XP from a zone drops sharply once you outrank it (for example, Küstengewässer gives 10% XP above rank 4), so players keep moving up the map.

## 4. Ship Tiers

Ships unlock by rank alone. Buying one costs Gold, which acts as a major sink.

| Tier | Ship | Rank | Gold cost |
|---|---|---|---|
| 1 | Cutter | 1 | Free (starter) |
| 2 | Corvette | 3 | 5,000 |
| 3 | Frigate | 4 | 25,000 |
| 4 | Man-o-War | 6 | 120,000 |
| 5 | Dreadnought | 8 | 600,000 |

Ships are **not tradeable**, so the auction house can't be used to bypass the rank gate.

## 5. Zone Access & Bosses

| Zone | Access rank | Boss | Format |
|---|---|---|---|
| Küstengewässer | 1 | Warlord Eisenzahn (Piratenclans) | Solo-able |
| Offene See | 3 | Kommodore von Hallen (Admiralty), Der Nebelfuchs (smuggler king) | Solo or small group |
| Umkämpfte Gewässer | 4 | Das Eiserne Geschwader (Admiralty elite fleet) | Group or battalion fight |
| Tiefsee | 6 | Der Leviathan, then Kaiserin Adelheid (final) | Group, scheduled event |

**Rewards.** Bosses no longer gate ship progression, so they are rewarding side content:
- **Eisenzahn:** mid-quality cannon, a title, and a first-kill XP bonus.
- **Von Hallen:** military cannons and armour-piercing ammo.
- **Nebelfuchs:** the Invisible Book and rare consumables.
- **Eiserne Geschwader:** elite cannons, a share of Dublonen, and a battalion treasury bonus.
- **Tiefsee bosses:** unique figureheads, elite gear, Dublonen, and lore logbook pages.

**Rules:**
- Bosses are shared sector encounters. Every participant above a damage threshold gets their own loot roll, so there is no kill-stealing.
- Respawn is on placeholder timers for the lower tiers and scheduled events for Umkämpfte Gewässer and Tiefsee.

## 6. Contracts

Each free port has an **Auftragstafel** (contract board) with daily and weekly rotation. Contracts are the main early XP source.

| Type | What you do | Typical zone | PVP exposure |
|---|---|---|---|
| Bounty | Sink a named NPC captain | Any NPC zone | Low |
| Escort | Shepherd a Liga convoy across sectors | Offene See | Medium |
| Raid | Attack and plunder a convoy | Offene See | Medium |
| Salvage | Retrieve cargo or a logbook from a marked wreck | Küstengewässer to Tiefsee | Medium |
| Delivery | Haul trade goods between ports on a timer | Across regions | High on long routes |
| Scouting | Visit several sectors and report back (Lookout bonus) | Any | Low to medium |
| Battalion | Shared goal, such as defending a lighthouse | Contested | High |

**Rules:**
- Boards refresh daily. Weekly contracts pay more and are the only contract source of Dublonen.
- Up to 5 active contracts. A daily cap (placeholder: 10) on XP-bearing completions, with Gold only after that, to prevent burnout grinding.
- Failure (ship sunk, timer expired, abandoned) carries no penalty beyond lost time.
- A seasonal **Admiralty Contracts** board with rotating special jobs ties into world events and cosmetic rewards.
- Contract templates are data-driven JSON, and boards are generated by a scheduled job (see `technical-architecture.md`).

## 7. Open Questions

- Final XP and Ehre numbers and pacing targets.
- Daily XP contract cap: too tight or too loose?
- Boss respawn rules: timers, scheduled events, or both?
- Can a player own several ships (a fleet or shipyard), or only one active ship?
- Do group members share contract progress?
- Confirm the full-PVP rank gate at Fähnrich.
