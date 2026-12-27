# Seebataillon — Technical Architecture

*Part of the Seebataillon doc set → see also `game-design.md`, `progression-and-contracts.md`, `world-and-lore.md`, `world-and-combat.md`, `economy.md`*

## 1. Stack

Per your original analysis: **Web stack — TypeScript + Node.js** for backend/logic, likely paired with **React or Vue** for UI and **HTML5 Canvas or PixiJS** for the map/ocean rendering. Godot remains a solid runner-up if you want a heavier standalone client; Unity isn't recommended here given how data/schema-heavy this project is.

## 2. Data Model (TypeScript)

```typescript
interface Wallet {
  gold: number;
  dublonen: number;
  ehre: number;
}

interface CrewMember {
  role: 'Captain' | 'Cannoneer' | 'Navigator' | 'Quartermaster' | 'Surgeon' | 'Lookout' | 'Marines';
  bonusValue: number;
}

interface Ship {
  id: string;
  ownerId: string;
  tier: 'Cutter' | 'Corvette' | 'Frigate' | 'ManOWar' | 'Dreadnought';
  maxHp: number;
  currentHp: number;
  maxShield: number;
  baseSpeed: number;
  cannons: Cannon[];
  sails: Sail[];
  crew: CrewMember[];
  cargo: CargoItem[];
}

interface Battalion {
  id: string;
  name: string;
  memberIds: string[];
  treasury: Wallet;
  controlledZoneIds: string[];
}

interface BattleLogEntry {
  timestamp: number;
  attackerId: string;
  targetId: string;
  damageDealt: number;
  ammoType: string;
}

interface MailMessage {
  senderId: string;
  receiverId: string;
  subject: string;
  body: string;
  timestamp: number;
  read: boolean;
}
```

## 3. Phased Build Plan

Extending your original 3-phase plan with two more phases for battalions and rendering:

**Phase 1 — Economy Core** *(your original spec)*
Ship, wallet, and crew data structures; velocity/reload/damage formulas.

**Phase 2 — Mail & Logs** *(your original spec)*
`InGameMail` class, `BattleLog` recorder, human-readable log strings.

**Phase 3 — Special Abilities**
Stealth status state machine (Invisible Book), cooldown handling, pre-damage status checks.

**Phase 3b — Sector Runtime & Combat Loop** *(new)*
Sector rooms, click-to-sail movement, auto-volley loop, PVP flag rules, sector handoff (see section 6).

**Phase 3c — Progression & Contracts** *(new)*
Rank XP and Ehre resolution, zone-scaled XP, contract templates and daily boards, boss encounters (see section 7).

**Phase 3d — Trade & Auction House** *(new)*
Port markets, cargo, auction listings and fees, economy logging (see section 7).

**Phase 4 — Battalions & Territory** *(new)*
Battalion CRUD, zone ownership state, treasury income ticks, alliance/rivalry flags.

**Phase 5 — Rendering Layer** *(new)*
Canvas/PixiJS map rendering, React/Vue UI for menus, wiring live game state to the view layer.

## 4. Prompt Templates (for Fable 5 or your AI coding tool of choice)

Your Phase 1–3 prompts carry over unchanged. Here's a Phase 4 prompt in the same style:

```
PROMPT 4: "Using the Ship and Wallet structures from Phase 1, build a Battalion
system. Create a 'Battalion' class with methods for 'createBattalion(founderId, name)',
'joinBattalion(battalionId, playerId)', and 'claimZone(battalionId, zoneId)'. Add a
treasury Wallet that accrues Gold passively per tick based on the number of zones
controlled. Write a function that resolves a zone contest between two battalions
based on the total Ehre of participating members."
```

## 5. Suggested Project Structure

```
seebataillon/
├── src/
│   ├── models/       # Ship, Battalion, Wallet, CrewMember, etc.
│   ├── services/     # formulas, battle resolution, economy ticks
│   ├── routes/       # API endpoints (Express or similar)
│   └── data/         # static config (ship tiers, item tables)
├── client/           # React/Vue + Canvas/PixiJS front end
└── docs/             # this doc set
```

## 6. Sector Runtime & Combat Loop

Built on the locked decisions in `world-and-combat.md`: sector-grid instances, click-to-sail, auto volleys.

### 6.1 Sector model

```typescript
type ZoneTier = 'Freihafen' | 'Kuestengewaesser' | 'OffeneSee' | 'Umkaempft' | 'Tiefsee';

interface Sector {
  id: string;                        // "A1"–"F6"
  tier: ZoneTier;
  pvpRule: 'none' | 'optIn' | 'full';
  neighbors: { north?: string; south?: string; east?: string; west?: string };
  ownerBattalionId?: string;         // only meaningful for Umkaempft
  maxPlayers: number;
}
```

### 6.2 Client commands

Click-to-sail keeps the protocol tiny. Clients send intent only, and the server validates everything:

```typescript
type ClientCommand =
  | { type: 'moveTo'; x: number; y: number }
  | { type: 'setTarget'; targetId: string | null }
  | { type: 'setAmmo'; ammo: AmmoType }
  | { type: 'useAbility'; abilityId: string }
  | { type: 'toggleBattleFlag'; raised: boolean }
  | { type: 'boardTarget'; targetId: string };
```

### 6.3 Authoritative tick loop

Each sector runs as a game room. Around 5 Hz is plenty for click-to-sail, and clients interpolate between snapshots.

```typescript
const TICK_MS = 200;

function tick(sector: SectorRoom, now: number) {
  for (const ship of sector.ships) {
    stepMovement(ship, TICK_MS);                 // advance toward waypoint
    if (!ship.targetId) continue;

    const target = sector.getShip(ship.targetId);
    if (target && canEngage(ship, target, sector) && now >= ship.nextVolleyAt) {
      resolveVolley(ship, target);               // uses calculateDamage()
      ship.nextVolleyAt = now + calculateReload(ship.reloadStats) * 1000;
    }
  }
  sector.broadcastSnapshot();
}
```

`canEngage` checks range, stealth state, and the sector's PVP rule (battle flags, zone tier, rank gate). That is where Phase 3's stealth logic plugs in.

### 6.4 Sector handoff

When a ship crosses an edge: serialize its state, remove it from sector A, add it at the opposite edge of sector B, apply 15s spawn protection. Start with all 36 rooms in a single Node process. If load demands it, shard rooms across processes by sector ID with Redis pub/sub for handoffs.

### 6.5 Persistence

Live positions and combat state stay in memory. Persist to the DB: wallets, ships, logs, mail, and sector ownership.

### 6.6 Prompt template

```
PROMPT 3b: "Using the Ship, Wallet, and stealth system from earlier phases, build a
SectorRoom class that holds ships and NPCs for one sector of a 6x6 grid. Implement
a 5 Hz tick loop with click-to-sail movement (moveTo waypoints), target locking,
and automatic volleys using calculateDamage() and calculateReload(). Add a
canEngage() function enforcing PVP rules by zone tier (none / opt-in via battle
flag / full) and a handoffShip() method that moves a ship to a neighbouring sector."
```

## 7. Progression, Contracts & Market Models

Mirrors `progression-and-contracts.md` and `economy.md`.

### 7.1 Rank resolution

```typescript
interface PlayerProgress {
  playerId: string;
  rankXp: number;
  lifetimeEhre: number;   // never decreases; spending Ehre does not affect rank
}

const RANK_REQUIREMENTS = [
  { rank: 1, xp: 0,       ehre: 0 },
  { rank: 2, xp: 500,     ehre: 0 },
  { rank: 3, xp: 2000,    ehre: 0 },
  { rank: 4, xp: 6000,    ehre: 0 },
  { rank: 5, xp: 15000,   ehre: 500 },
  { rank: 6, xp: 35000,   ehre: 2000 },
  { rank: 7, xp: 75000,   ehre: 5000 },
  { rank: 8, xp: 150000,  ehre: 12000 },
];

function resolveRank(p: PlayerProgress): number {
  let rank = 1;
  for (const r of RANK_REQUIREMENTS) {
    if (p.rankXp >= r.xp && p.lifetimeEhre >= r.ehre) rank = r.rank;
    else break;
  }
  return rank;
}
```

### 7.2 Contracts

```typescript
type ContractType =
  | 'bounty' | 'escort' | 'raid' | 'salvage' | 'delivery' | 'scouting' | 'battalion';

interface ContractTemplate {
  id: string;
  type: ContractType;
  zoneTier: ZoneTier;
  minRank: number;
  objective: Record<string, unknown>;   // type-specific parameters
  reward: { gold: number; xp: number; dublonen?: number; itemIds?: string[] };
  expiresInHours: number;
}

interface ContractInstance {
  id: string;
  templateId: string;
  portId: string;
  acceptedBy?: string;
  progress: number;
  expiresAt: number;
}
```

Templates live in `src/data/contracts/` as JSON. A scheduled job generates each port's daily and weekly board from them.

### 7.3 Markets & auction house

```typescript
interface TradeGood {
  id: 'grain' | 'timber' | 'iron' | 'cloth' | 'spices' | 'rum';
  basePrice: number;
}

interface PortMarket {
  portId: string;                              // free-port sector id, e.g. "A2"
  regionMultiplier: Record<string, number>;    // below 1 = cheap here, above 1 = dear here
  stockFactor: Record<string, number>;         // drifts back toward 1.0 each tick
}

interface AuctionListing {
  id: string;
  sellerId: string;
  itemId: string;
  quantity: number;
  priceGold: number;
  listedAt: number;
  expiresAt: number;                           // 48 hours after listing
}
```

### 7.4 Prompt templates

```
PROMPT 3c: "Using the player and ship structures from earlier phases, build a
progression system. Create PlayerProgress { rankXp, lifetimeEhre } and a
resolveRank() function driven by a RANK_REQUIREMENTS table, where ranks 1-4 need
only XP and ranks 5-8 also need lifetime Ehre. Add awardXp(playerId, source,
amount) with zone scaling so XP from zones below the player's rank is reduced.
Then build a ContractBoard service that generates daily contracts per port from
JSON templates and tracks accept, progress, and complete."
```

```
PROMPT 3d: "Build a PortMarket service with a marketPrice() function using
regionMultiplier and stockFactor, where buying raises stockFactor, selling lowers
it, and a tick decays it toward 1.0 within clamped bounds. Then build an
AuctionHouse service with createListing(), buy(), and expireListings(), charging
a listing fee and sales tax, delivering proceeds through InGameMail, and logging
every transaction to the Economy Log."
```

## 8. Open Technical Questions

- WebSocket library: Socket.io vs. native `ws` (the transport itself is settled, see section 6)
- Persistence: Postgres (relational, good fit for economy/logs) vs. MongoDB (flexible schema)?
- Auth approach — custom, or a service like Auth0/Clerk?
- Hosting target — matters for how aggressively to optimize the render loop.
- Market ticks: update port prices on a schedule, or compute lazily on read from the last update?
- Auction house indexing: which DB indexes keep search fast by item type, price, and expiry?
- Contract board generation: scheduled job vs. generate-on-first-visit per port?
