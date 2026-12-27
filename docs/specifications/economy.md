# Seebataillon — Economy & Systems Design

*Part of the Seebataillon doc set → see also `game-design.md`, `progression-and-contracts.md`, `world-and-lore.md`, `world-and-combat.md`, `technical-architecture.md`*

## 1. Currencies

| Currency | Source | Sink |
|---|---|---|
| **Gold** | NPC skirmishes, trade, quests | Repairs, ammo, low-tier upgrades |
| **Dublonen** (premium) | Events, bosses, battalion contracts, or purchase | Elite items, cosmetics |
| **Ehre** (Honor) | PVP kills, battalion warfare only | Required for ranks 5–8 (lifetime total), elite skills, prestige titles |

Naming is German-flavored to match the game's identity — easy to swap to "Doubloons" / "Honor Points" if you want broader-audience clarity.

**Rank XP** is not a currency. It comes from PVE, contracts, and bosses and drives early ranks (see `progression-and-contracts.md`). Rank requirements count **lifetime Ehre earned**, not the current balance, so spending Ehre never costs you rank progress.

## 2. Items & Loot

- **Cannons** — damage & reload profile per type
- **Sails (Velas)** — contribute to the speed formula
- **Figureheads** — cosmetic + minor stat bonus
- **Hull Extensions** — cargo capacity / max HP
- **Consumables** — repair kits, ammo variants (round shot, chain shot, grapeshot, incendiary, armour-piercing), stealth items (Invisible Book)
- Loot tables scale by NPC tier / zone danger level, with richer drops in contested territory to incentivize PVP risk. Each NPC faction also has its own loot profile (see `world-and-lore.md`).

## 3. Crew Booster Values (starting point — tune later)

| Crew Role | Effect |
|---|---|
| Captain | +5% Gold payout |
| Cannoneer | −1.2s reload time |
| Navigator | +8% Velas efficiency |
| Quartermaster | +10% loot drop rate |
| Surgeon | +2% HP/min in-port regen |
| Lookout | +25% detection radius |
| Marines | +15% boarding strength |

## 4. Core Formulas

Carried over from your original spec, formalized as TypeScript for direct use alongside `technical-architecture.md`.

```typescript
interface ShipStats {
  baseSpeed: number;
  sails: { bonus: number; condition: number }[]; // condition 0–1, damaged by chain shot
  navigatorBonus: number;  // alpha, 0–1
}

function calculateSpeed(s: ShipStats): number {
  const sailTotal = s.sails.reduce((a, sail) => a + sail.bonus * sail.condition, 0);
  return (s.baseSpeed + sailTotal) * (1 + s.navigatorBonus);
}

interface ReloadStats {
  baseReload: number;
  cannoneerBonus: number; // beta, 0–1
  buffBonus: number;      // gamma, 0–1
}

function calculateReload(r: ReloadStats): number {
  return r.baseReload * (1 - r.cannoneerBonus) * (1 - r.buffBonus);
}

interface CannonDamage {
  cannonDamage: number;
  ammoDamage: number;
}

function calculateDamage(cannons: CannonDamage[], skillMultiplier: number): number {
  const raw = cannons.reduce((sum, c) => sum + c.cannonDamage + c.ammoDamage, 0);
  return raw * skillMultiplier;
}
```

## 5. Sinks & Faucets

Keeping this balanced is the whole game, so it's worth mapping explicitly:

**Faucets (currency in):** NPC kills, quest/contract rewards, trade-run margins, battalion zone income, PVP kill bonuses (Ehre).

**Sinks (currency out):** Repairs, ammo restocking, ship tier upgrades, cosmetic purchases, auction house fees and sales tax, port trade tax, battalion upkeep (if zones cost gold to maintain).

Recommend logging every transaction (per your original Economy Log spec) so you can graph inflation over time once there's real player data.

## 6. Battalion Treasury (ties to territory control)

Optional system: zones held by a battalion generate passive Gold/Dublonen income into a shared treasury, spendable on battalion-wide buffs or war funding. Gives battalions a reason to fight over territory beyond bragging rights.

## 7. Trade Goods & Regional Markets

Six trade goods are bought and sold at the free ports. Each region exports (cheap) and imports (expensive) specific goods, so profit comes from hauling cargo between regions.

| Good | Cheap in | Expensive in |
|---|---|---|
| Getreide (Grain) | Sturmriff | Nebelküste |
| Holz (Timber) | Eisfjorde, Sturmriff | Goldküste |
| Eisen (Iron) | Eisfjorde | Nebelküste, Goldküste |
| Tuch (Cloth) | Nebelküste, Goldküste | Sturmriff |
| Gewürze (Spices) | Goldküste | Eisfjorde |
| Rum | Nebelküste | Eisfjorde, Sturmriff |

**Route risk is the PVP hook.** Goldküste (southwest) to Eisfjorde (northeast) crosses Der Kessel: the best margins and the most raiders. Short coast-hugging hops are safer with thinner profit. Raiders get targets, haulers get risk, and the Quartermaster and Hull Extensions earn their slots.

**Pricing.** Types are in `technical-architecture.md`.

```typescript
function marketPrice(good: TradeGood, port: PortMarket): number {
  const base = good.basePrice * (port.regionMultiplier[good.id] ?? 1);
  return Math.round(base * (port.stockFactor[good.id] ?? 1));
}
```

- Each unit bought raises that good's `stockFactor` slightly, and each unit sold lowers it.
- Every market tick the factor decays back toward 1.0, and it is clamped to about 0.5–2.0 so prices can't spiral.
- A small port trade tax (placeholder: 2%) is a Gold sink.
- Looted convoy goods can be sold at any port market, which moves the price like any other sale.
- Cargo capacity comes from ship tier, Hull Extensions, and the Quartermaster.

## 8. Gear Auction House (Handelsbörse)

- **Global listings** for gear: cannons, sails, figureheads, hull extensions, and consumables. Trade goods use port markets, not the auction house.
- **Ships are not tradeable**, so the rank gate can't be bypassed. Crew tradeability is an open question.
- **Gold only** for listings (see open questions on Dublonen).
- **Fees:** a non-refundable listing fee (placeholder: 1%) plus a sales tax on completed sales (placeholder: 5%). Both are Gold sinks. Listings last 48 hours.
- **Delivery:** proceeds and unsold items arrive via `InGameMail`.
- Listing and buying are only available from free ports, so you can't trade mid-combat.

## 9. Trade Safety & Logging

- Every transaction (port trades and auction sales) goes to the Economy Log from your original spec.
- Price bounds on auction listings relative to a rolling median blunt manipulation.
- New accounts face trade limits (for example, a minimum rank and daily caps) to slow bots and real-money trading.
- Flag suspicious patterns: rapid transfers between accounts and extreme price outliers.

## 10. Open Balance Questions

- Should Dublonen be purchasable at launch, or earn-only until the economy is proven stable?
- Cap on Ehre gain per day to prevent burnout-grinding?
- Should losing a PVP battle carry cargo/gold loss consequences, or just zero gain?
- Can Dublonen-priced items be listed on the auction house, or is the premium currency kept off the market?
- Are crew members tradeable, or account-bound?
- Market recovery speed and clamp range: how long should a price spike last?
- Final fee and tax percentages once real Gold flow is measured.
