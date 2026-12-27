# Seebataillon — World & Combat Design

*Part of the Seebataillon doc set → see also `game-design.md`, `progression-and-contracts.md`, `world-and-lore.md`, `economy.md`, `technical-architecture.md`*

## 1. Locked Decisions

| Area | Decision |
|---|---|
| Controls | Click-to-sail movement, auto-firing volleys (simple, Seafight-style) |
| PVP | Tiered zones: safe → opt-in → full PVP |
| Map | Sector grid, each sector is its own instance |

Everything below is built on those three choices. Numbers are placeholders to tune later.

## 2. The World Map

### 2.1 Sector grid

The world is a **6×6 grid of 36 sectors** (A1–F6). Each sector is an independent instance with its own ships, NPCs, and points of interest. Sailing off an edge hands you to the neighbouring sector. Sectors also double as the unit of territory battalions can hold.

### 2.2 Zone tiers

| Tier | Name | PVP | PVE | Sectors |
|---|---|---|---|---|
| 1 | Freihafen (Free Port) | None, harbour guns punish attackers | None, services only | 4 |
| 2 | Küstengewässer (Coastal Waters) | None | Low-tier NPCs | 10 |
| 3 | Offene See (Open Sea) | Opt-in (battle flag) | Mid-tier NPCs, convoys | 12 |
| 4 | Umkämpfte Gewässer (Contested Waters) | Full | High-tier NPCs, best loot | 8 |
| 5 | Tiefsee (Deep Sea) | Opt-in | Endgame bosses, rare wrecks | 2 |

Free ports offer trading, repair, mail, crew hiring, and the starter area. Rank gates: Offene See from Maat (3), Umkämpfte Gewässer from Fähnrich (4), Tiefsee from Kapitän (6). See `progression-and-contracts.md`.

### 2.3 Placeholder layout

Danger rises toward the centre, so the fiercest battalion conflicts converge in the middle. Free ports are spread around the edges so every region has a safe harbour.

```
     A    B    C    D    E    F
1   KG   KG   OS   OS   KG   FH
2   FH   OS   UG   UG   OS   KG
3   KG   OS   UG   TS   UG   OS
4   OS   UG   TS   UG   OS   KG
5   KG   OS   UG   UG   OS   FH
6   FH   KG   OS   OS   KG   KG

FH = Freihafen   KG = Küstengewässer   OS = Offene See
UG = Umkämpfte Gewässer   TS = Tiefsee
```

### 2.4 Travel & sector instances

- Crossing a sector at starter speed should take roughly 60–90 seconds, so corner to corner is about 6–9 minutes.
- Sailing off an edge removes you from one sector and spawns you at the matching opposite edge of the next.
- **Fast travel** between free ports costs Gold. Contested sectors are never fast-travel destinations.
- Safe and low-tier sectors can spin up overflow channels. Full-PVP sectors stay single-instance so battles are shared (cap to be decided, see Open Questions).

### 2.5 Points of interest

Resource islands, shipwrecks to salvage, fog banks (reduce detection range, which gives the Lookout a job), whirlpools, NPC trade convoys to escort or raid, and roaming sea monsters. Wind and weather are deferred as post-launch polish, since the core loop is click-to-sail.

## 3. PVP Rules

| Tier | Who can attack you | On sinking |
|---|---|---|
| Freihafen | Nobody | n/a |
| Küstengewässer | Nobody (PVE only) | Repair cost only |
| Offene See | Only players with a raised battle flag, and only flagged targets | Lose 10–25% of cargo, repair cost |
| Umkämpfte Gewässer | Anyone | Lose 25–50% of cargo, wreck drop, repair cost |
| Tiefsee | Flagged players only | As Offene See |

PVE deaths in any tier cost repairs only.

### 3.1 Battle flag (Kampfflagge)

- Raising the flag is instant. Lowering it requires 5 minutes out of combat.
- Entering Umkämpfte Gewässer auto-raises it.
- The flag is visible to everyone, so there are no surprises.

### 3.2 Rewards & anti-farming

- Ehre comes only from PVP kills.
- Diminishing returns on repeat kills of the same target: 100% → 50% → 25% → 0 within 24 hours.
- Ehre scales with the rank gap, and kills far below your rank give little or none.

### 3.3 Protection & anti-griefing

- Rank gate: full-PVP sectors require Fähnrich (rank 4) or higher.
- 15-second spawn protection after leaving port or changing sectors.
- Free-port harbour guns hit anyone who attacks inside the sector.
- First-sinking insurance for new players.

## 4. Combat System

### 4.1 Player inputs

- **Click water:** sail to that point.
- **Click enemy:** lock target.
- **Ammo selector:** swap ammo type (short swap cooldown of about 3s).
- **Abilities:** a few cooldown buttons.

Positioning is deliberately simple, so most tactical decisions are loadout, ammo choice, and ability timing.

### 4.2 Auto-volley loop

Each server tick, if a target is locked, in range, and the reload timer has elapsed, the ship fires a volley automatically:

1. Damage resolves via `calculateDamage()` (see `economy.md`).
2. Ammo is consumed.
3. The reload timer resets via `calculateReload()`.

Damage falls off with distance: full damage inside about 60% of max range, scaling down to about 60% damage at max range. Crits come from skills, as in the original spec.

### 4.3 Damage model

Incoming damage hits **Shield first, then Hull HP**. Sails carry a separate **condition** value (0–100%) that scales their speed contribution:

`V = (V_base + Σ(V_sail_i × condition_i)) × (1 + α_navigator)`

A ship with shredded sails is slow. That's the hook for chain shot below.

### 4.4 Ammo types

| Ammo | Effect | Best against |
|---|---|---|
| Round Shot (Rundkugel) | Standard hull damage | General use |
| Chain Shot (Kettenkugel) | Low hull damage, heavy sail damage | Fast ships, fleeing targets |
| Grapeshot (Traubenhagel) | Low hull damage, weakens the target's marines | Setting up a boarding |
| Incendiary (Brandkugel) | Damage over time | Slow, high-HP ships |
| Armour-Piercing | Ignores part of the shield | Shield-heavy ships |

No ammo is best everywhere, so swapping at the right moment is the main in-combat skill.

### 4.5 Abilities

- **Emergency Repairs (Notreparatur):** restores a % of HP over time.
- **Smoke Screen (Nebelwand):** breaks enemy target locks and briefly reduces incoming damage.
- **Full Sail (Volle Fahrt):** burst of speed, but you can't fire while it's active.
- **Invisible Book:** the stealth item from the original spec. It breaks on attack or damage, then triggers a cooldown.

### 4.6 Boarding & capture (Marines)

The name means "sea battalion," which is naval infantry, so boarding is the signature mechanic. It is auto-resolved, which fits the simple control scheme:

- **Eligibility:** the target is below about 30% hull HP and in close range.
- **Execution:** the attacker starts **Entern (Board)**, a 5-second countdown the target can break by escaping or by sinking the attacker's ship.
- **Resolution:** the attacker's marine strength is compared against the defender's, plus some variance.
- **Win:** loot a share of the cargo plus a Gold prize value for the ship, plus bonus Ehre.
- **Loss:** the attacker loses their marines (replenished for a fee).

Grapeshot counters marines, and the Marines crew role boosts boarding strength.

### 4.7 Wrecks

A sunk ship leaves a salvageable wreck for about 2 minutes. In full-PVP sectors anyone can loot it, and in opt-in sectors the killer gets 30 seconds of exclusive access first.

### 4.8 PVE enemies

Five NPC factions (full details in `world-and-lore.md`): Piratenclans, Admiralitätsreste, Handelsliga convoys, Schmuggler, and the Geisterflotte plus sea monsters in the Tiefsee. NPCs run the same volley loop as players, with patrol, aggro-radius, and pursue behaviour.

### 4.9 Battalion sieges (preview)

Contested sectors contain a **Leuchtturm (lighthouse)** capture point. Hold it uncontested for N minutes to claim the sector. The defending battalion is notified by mail. Full design belongs to Phase 4.

## 5. Open Questions

- Player cap per sector, and behaviour at the cap in full-PVP sectors (queue, overflow, or hard cap)?
- Should locked targets auto-pursue, or should the player steer manually?
- Boarding: auto-resolve only, or add a short minigame later?
- Captured ships: keep as spare ships, or sell-only?
- Exact Ehre anti-farming numbers and rank-gate thresholds.
- Wind and weather: post-launch polish, or cut entirely?
