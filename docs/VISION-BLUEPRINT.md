# Seebataillon — Classic Naval MMO Vision Blueprint

**Status:** Active Blueprint (28 December 2026). Synthesized from classic naval-MMO reference research (11 visual references, arsenal catalog stats, ship design styling study, and mechanics bible) and adapted into a 100% original **Seebataillon** design.

---

## 1. Strict Two-Screen Split: Administration vs. Pure Gameplay

| Mode | Purpose | Visual & Layout Identity |
| :--- | :--- | :--- |
| **Harbor Portal** *(Administration)* | All out-of-sea management: Shipyard, Weapons/Ammo, Tavern/Crew, Merchant/Equipment, Quests, Cabin (Mail & Logbook), Battalion, Auction House, Leaderboard, Commendations. | **Dark walnut-plank timber shell** · 3-part top header (*Seebataillon Crest* · Illustrated **Set Sail** launch tile · Contextual **Tips & Tricks** scroll) · slim Captain/Currency bar · single horizontal wood-carved nav (`Home · Shipyard · Weapons · Tavern · Merchant · Cabin · Battalion · Auction · Quests`) · consistent **3-column district workspace** (left vertical art + gold ribbon · middle category icons & thumbnail grid · right large visual **Details** inspector + decisive `BUY / EQUIP` button). |
| **Sea Chart** *(Pure Gameplay)* | 100% live play: sailing, targeting, broadsides, harpoons, boarding, repair, looting, minimap nav, and Sea Radio chat. Zero admin menus, zero popup modals, zero webpage sidebar. | **Full-bleed ocean viewport** · faint ocean gridlines + top/left **coordinate rulers** (`01..N` / `AA..ZZ`) · top-right **ornate brass compass Minimap** with live white **camera-viewport rectangle** · top-left stacked **Target Plaque** · bottom-center walnut/brass **Command Dock** (`HP` · Combat Actions · **numbered `1–7` Icon Quickbar** with stock counts) · bottom-right translucent **Sea Radio Chat** (`Sector | Global`). |

---

## 2. World Scale, 4 Environmental Biomes & In-Sea Visual Craft

- **True Voyage Scale:** Large sector charts viewed through a **ship-following orthographic camera** with live white viewport rectangle tracking inside the top-right compass minimap (moving from `1600 × 1000` single-screen boards toward larger multi-cell sectors as maps expand).
- **4 Distinct Biomes:**
  1. **Tropical / Gold Coast (`1/1`):** Sunlit emerald-turquoise water, palm beaches, white sandy shoals & pulsing shoreline surf foam.
  2. **Open Sapphire Sea (`1/2`):** Deep cobalt ocean with crisp wave crests.
  3. **Stormy Contested / Volcanic (`2/1`, `3/1`):** Dark olive-slate / abyssal charcoal waters, basalt rock, warm amber highlights.
  4. **Arctic Ice Fjords (`2/2`):** Glacial navy sea, snow-capped stone fortress, drifting ice floes & floating chests.
- **In-Sea Readability & Combat VFX:**
  - **Transparent under-ship nameplates:** Gold `[TAG]` + white captain name, aqua NPC names, ornate crimson-gold boss banner, and razor-sharp color-ramped HP bars directly beneath hulls so sails are never obscured.
  - **Dashed water-level rings:** Bright yellow = locked target, crimson = aggressive/hostile, emerald = own ship.
  - **Broadside VFX:** Billowing white-gray arcing cannon smoke plumes, muzzle flashes, ammo-colored volleys (gold iron, cyan AP, blazing orange incendiary), bold red outlined damage numbers, active deck flames & dark smoke on damaged ships (`≤ 55% HP`), and grounded timber wrecks/lockboxes.

---

## 3. Core Ship Roster, Blender `.glb` Standard & 3-Stage Hull Damage States

- **Focused Core Roster (Extensible Design Architecture):** Skip hundreds of skins in v1; polish a tight 5–6 hull core ladder (*Alder Cutter → Corsair Corvette → Ironclad Frigate → Bastion Man-o-War → Sovereign Dreadnought*, plus optional distinct silhouettes like a War-Junk or Bone Ship) backed by an extensible **Ship Design + 4-Slot Gem** model.
- **Blender `.glb` Craft Standard:** Deeply curved billowing 2–3 tier sails, long diagonal bowsprit + triangular jibs, bold sail emblems/border trim, bright sunlit deck/stern highlights, and soft diagonal water shadows.
- **3-Stage Hull State (Visuals + Speed Coupled):**
  1. **`100% – 50% HP` (Normal):** Full proud sail trim, full sail speed.
  2. **`50% – 25% HP` (Damaged):** Sails drop out of speed (hull/rowers carry escape), deck smoke & flames appear.
  3. **`≤ 25% HP` (Demasted / Burning):** Foremast & jibs blown away, mainmast collapsed/tattered across deck, heavy flames, reduced limp speed — restored immediately when repaired above threshold.
- **Grounded Sea Monsters:** Partially submerged silhouettes (breaching whales, coiling serpents, deep squids) with frothy water ripples hugging their bodies.

---

## 4. Original Gold + Doubloon Arsenal & Progression (Zero Pay-to-Win)

- **Shared-Stage Icon Direction:** 100% original Seebataillon icon sets where every Harpoon shares one ship-deck stage, every Ammo shares one dark powder-room stage, every Cannon shares one oak gun-deck stage, and every Ship renders a preview from its real Blender `.glb`.
- **Cannons with Real Trade-Offs (Hard `1.5s` Reload Floor):**
  - Caliber ladder (`6-Pdr → 12-Pdr → 18-Pdr → 30-Pdr`) + specialty archetypes (*Rapid Culverin* fast reload, *Heavy Siege Mortar* slow hard hitter, *Admiralty Cannon* bonus XP/Gold, *Repair Cannon* for allied Battalion healing).
- **Gold vs. Doubloon Ammunition:**
  - *Gold:* Round Shot, Chain Shot (slow), Grapeshot (boarding), Heavy/Hollow Shot (Gold workhorse).
  - *Doubloon / Elite:* Incendiary (burn DoT), Venom (heavier DoT), Armor-Piercing / Explosive (burst + crit), Frostflame (slow/freeze proc), Shrapnel (bonus NPC/Boss dmg), Ward-Breaker (anti-shield), Repair Shot (allied HP heal).
- **5-Tier Harpoon Ladder:** *Copper* (starter/Gold) → *Lead* (Gold) → *Bronze* (Gold workhorse) → *Iron* (Doubloons) → *Steel* (endgame/event Doubloons).
- **Tactical Quickbar Action Items:** *Black Gunpowder* (damage), *Armor Plates* (mitigation), *Swiftwind* (speed), *Emergency Patch* (instant heal), *Dragonfire Rocket* (targeted strike), *Contact Mine* (area trap).
- **Modular Ship Builds (Real Trade-Offs, No "Max Everything"):**
  - Optional **Shield (`VP`)** layer competing with Hull HP for expansion/gem slots.
  - **Ship Castles** (*Forecastle / Topcastle / Aftcastle / Wardhouse* with unique non-duplicate modules) + **5-Slot Ship Gems** (2 Offensive, 2 Defensive, 1 Special) + **Rank Trials unlocking permanent Cannon Slots**.
  - **Crew Boarding Gear** (*Axes, Chainmail, Flintlocks* → Boarding Attack vs. Defense × Marines, separate NPC boarding loot).
- **Cooperative PvE & Battalion Islands:**
  - **Damage-Share Loot** on NPCs/Admirals + **Kill-Triggered Sector Admirals**.
  - **Battalion Islands** fortified with buildable **Defensive / Balanced / Offensive Defense Towers** (conquered by top total damage dealt to towers; owning Battalion gains `+10%` richer glitters, `-10%` ammo burn in sector, small Harbor discount, and automated tower cover).

---

## 5. Phased Execution Roadmap

1. **Phase 1 — Full-Bleed Sea Chart, Live Minimap Viewport Box, Command Quickbar & In-Sea VFX** *(current milestone)*
2. **Phase 2 — Classic Dark-Timber 3-Column Harbor Portal & Original Shared-Stage Icon Art**
3. **Phase 3 — 3D Ship Silhouette Upgrade, `≤ 25%` Demasted State & Grounded Monsters**
4. **Phase 4 — Expanded Arsenal, Castles/Gems/Action Items & Battalion Island Towers**
5. **Phase 5 — Self-Hosting Docker Smoke Check**

### Explicit v1 Non-Goals
- No hundreds of cosmetic skins in v1
- No Atlantis / submarines layer
- No pay-to-win packs, lootboxes, or extra currencies beyond Gold & Doubloons
