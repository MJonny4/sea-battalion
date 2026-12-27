---
name: Seabatallion Harbor
description: A warm privateer's harbor portal with walnut framing, brass edges and canvas reading panels.
colors:
  ink: "#34291f"
  paper: "#eee2ca"
  gold: "#dbb974"
  brass: "#99713c"
  rule: "#c7b28d"
  timber-panel: "#493321"
  content-ground: "#e4d4b5"
  button-brass: "#c9a362"
  button-brass-hover: "#e1bc76"
  button-ink: "#302216"
  disabled-ground: "#d1c2a5"
  disabled-ink: "#645544"
  heading-cream: "#f2dbac"
  navigation-ground: "#2b2118c9"
  navigation-cream: "#dec9a2"
  navigation-selected: "#67472d"
  navigation-gold: "#ffe3a2"
  notice-teal: "#29453f"
  notice-cream: "#f0e6d0"
  focus-gold: "#d3aa53"
  item-ground: "#e9dbbf"
  item-selected: "#dfcba7"
  item-hover: "#e0cdaa"
typography:
  display:
    fontFamily: "Cinzel, Georgia, serif"
    fontSize: "clamp(25px, 3vw, 40px)"
    fontWeight: 700
    lineHeight: 1.3
    letterSpacing: "-.025em"
  headline:
    fontFamily: "Cinzel, Georgia, serif"
    fontSize: "29px"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "-.025em"
  title:
    fontFamily: "Cinzel, Georgia, serif"
    fontSize: "17px"
    fontWeight: 600
    lineHeight: 1.5
  body:
    fontFamily: "'Public Sans', sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "'Public Sans', sans-serif"
    fontSize: "12px"
    lineHeight: 1.5
rounded:
  square: "0px"
  seal: "32px 32px 8px 8px"
spacing:
  compact: "8px"
  control-gap: "12px"
  panel-inset: "16px"
  region-gap: "20px"
  section-gap: "22px"
components:
  button-brass:
    backgroundColor: "{colors.button-brass}"
    textColor: "{colors.button-ink}"
    rounded: "{rounded.square}"
    padding: "10px 17px"
  button-brass-hover:
    backgroundColor: "{colors.button-brass-hover}"
  button-disabled:
    backgroundColor: "{colors.disabled-ground}"
    textColor: "{colors.disabled-ink}"
  framed-panel:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.square}"
  panel-heading:
    backgroundColor: "{colors.timber-panel}"
    textColor: "{colors.heading-cream}"
    typography: "{typography.title}"
    padding: "13px 17px"
  navigation-item:
    backgroundColor: "{colors.navigation-ground}"
    textColor: "{colors.navigation-cream}"
    padding: "10px 12px"
  navigation-selected:
    backgroundColor: "{colors.navigation-selected}"
    textColor: "{colors.navigation-gold}"
  cannon-option:
    backgroundColor: "{colors.item-ground}"
    textColor: "{colors.ink}"
    padding: "8px"
  cannon-option-selected:
    backgroundColor: "{colors.item-selected}"
  preview-notice:
    backgroundColor: "{colors.notice-teal}"
    textColor: "{colors.notice-cream}"
    padding: "7px 16px"
---

# Design System: Seabatallion Harbor

## Overview

**Creative North Star: "The Old Privateer's Harbor"**

This document captures the harbor page in `apps/game/src/pages/index.astro`, its Astro components, `apps/game/src/styles/harbor.css` and harbor scripts. Home, Ship → Cannons, Ship → Ammunition, Ship → Crew, Ship → Equipment, Ship → Shipyard, Ship → Overview and Missions connect to the authenticated saved captain and existing authoritative equipment, ammunition, crew and shipyard rules without entering the sea. Signed-out visitors see a labelled starter preview; a captain at sea sees a read-only saved snapshot. It does not define the sailing interface's `apps/game/src/pages/play.astro` / `apps/game/src/scripts/sailing/style.css` or establish a final design system for the complete game. All player-facing copy is English, superseding the earlier Spanish brief.

The owner chose an older, richer pirate portal: warm walnut, metal edges, original painted illustrations and gold accents. Canvas reading panels hold dense, practical figures; Cinzel supplies the historical character while Public Sans keeps labels and comparisons readable. A persistent masthead, captain plaque, resources and six English destinations establish one shared harbor shell.

**Key Characteristics:**
- Warm material framing around light reading surfaces.
- Original harbor and equipment illustrations as the main subjects.
- Compact, square controls with explicit active and unavailable states.
- A shared shell that folds and stacks at narrow widths.
- Explicit sample, saved, live read-only, loading and error states.
- Existing account sign-in, real cannon purchase, fitting and removal, ammunition resupply and relief, crew hiring and assignment, sails, hull and figurehead purchase and fitting, hull purchase and selection, daily bounty management and existing ship services.

## Colors

Warm browns and canvas neutrals carry most of the interface; antique gold marks identity, selection and actions, while muted harbor greens support status and the preview notice. The frontmatter records reusable values from the harbor CSS; it does not introduce a replacement palette.

### Primary
- **Gold:** anchor seal and identity accent.
- **Button Brass / Button Brass Hover:** the enabled navigation action and its hover state.
- **Navigation Gold:** the current main destination's text; a gold inset line reinforces selection.
- **Focus Gold:** the visible keyboard outline.

### Neutral
- **Ink:** default reading text and cannon-option labels.
- **Paper:** framed reading panels.
- **Content Ground:** the continuous working area behind panels.
- **Timber Panel:** wood-textured headings and illustration captions.
- **Brass / Rule:** outer shell edges and internal separators respectively.
- **Heading Cream / Navigation Cream:** readable lettering on timber and dark navigation.
- **Item Ground / Item Selected / Item Hover:** cannon comparison states.
- **Disabled Ground / Disabled Ink:** the unavailable purchase control.
- **Notice Teal / Notice Cream:** the persistent preview notice.

**The Reading Surface Rule.** Keep specifications and explanatory text on light canvas surfaces; timber carries framing, identity and section headings.

## Typography

**Display Font:** Cinzel, falling back to Georgia and serif.
**Body Font:** Public Sans, falling back to sans-serif.

Both fonts are self-hosted under `apps/game/public/harbor/fonts/`, with their OFL license files. Font loading uses `swap`; Cinzel covers weights 500–700 and Public Sans 400–700. The base uses tabular numerals for aligned resources and statistics.

### Hierarchy
- **Display:** the wordmark uses the frontmatter's fluid role; tablet and phone rules set compact sizes.
- **Headline:** page titles use the headline role, reducing to 25px on phones.
- **Title:** wooden panel headings use the title role; the ship portrait caption is larger (22px desktop, 20px phone).
- **Body:** the root role establishes the rhythm; most working descriptions use 12–13px, with 1.7 line-height where the explanation needs space. Cannon descriptions cap at 68ch.
- **Label:** resources and compact labels use the label role. Secondary metadata is commonly 11px, with cannon metadata and preview help increasing to 12px on phones.

**The Two Voices Rule.** Use Cinzel for identity, destinations and headings; use Public Sans for working figures, descriptions and controls.

## Layout

The centered portal has a maximum width of 1320px. Desktop page gutters are 26px vertically and 28px horizontally; the main working area uses 26px 28px 30px padding. The shared shell orders state notice, illustrated masthead, captain/resources, account controls, six navigation destinations, content and footer.

Home pairs the harbor image with a 310px readiness column and a 20px gap. Three preparation regions share one framed row below. Ship uses a 355px inventory beside a flexible detail region, separated by 22px. Grid columns use `minmax(0, 1fr)` and framed regions have `min-width: 0` so content can shrink without page overflow.

At 1100px, gutters and panels tighten, readiness becomes 285px and inventory 300px. At 850px, the decorative masthead scene disappears, resources become two columns and the arsenal stacks; its cannon list can use two columns. At 600px, outer gutters and the portal border disappear, the brand and captain plaque stack, and a labelled menu button folds the six destinations into a two-column grid. Home and preparation regions stack; cannon choices use one column, specifications use two. Ship subsections scroll horizontally within their own strip rather than widening the page. Phone main padding is 23px 16px 26px.

The harbor image is cropped intentionally: 334px tall on desktop, 300px at tablet and 250px on phones. The cannon illustration preserves its aspect ratio and caps at 540px wide. Keep page-level content inside the viewport; local subsection scrolling is deliberate.

## Elevation & Depth

Depth comes mainly from actual walnut texture, thin brass edges and the original painterly scenes. The portal's ambient shadow separates the whole frame from the surrounding timber. A small inset highlight gives the brass action its edge; inset strokes reinforce navigation and cannon selection. These are structural material cues rather than floating cards.

Exact shadows and focus treatment live in the root `.impeccable/design.json`. The implemented preview has no timed transitions or keyframe animation: menu, screen, filter and selection changes are immediate.

## Shapes

Panels, actions and tabs are square with thin material-colored borders. The anchor seal alone has an arched top and gently rounded lower corners, using the frontmatter's seal shape. A small circular green status dot accompanies the written harbor status. Preserve these exceptions without rounding the working panels.

## Components

### Buttons

The brass action is compact and tactile, with a thin border and top inset highlight. It uses 13px semibold working text, a 43px minimum height and the frontmatter padding; phone minimum height becomes 44px. Enabled anchor actions lighten on hover. Purchase and fitting controls lose their highlight when disabled; adjacent help explains sign-in, live-session, balance, ownership and capacity requirements. Links, buttons and inputs have a 3px gold `:focus-visible` outline offset by 4px. State changes remain immediate; no motion treatment was added.

### Cards / Containers

Reading panels have paper backgrounds, square 1px brass-toned frames and wood-textured title bars. Internal spacing follows each task: inventory is compact (16px), readiness breathes slightly more, and the cannon specification uses 18px 22px 20px. Reuse the shared frame before inventing additional card styles.

### Navigation

Keep the exact main order: **Home, Logbook, Messages, Missions, Clan, Ship**. Home, Missions and Ship are native hash links with `aria-current="page"`; unfinished destinations are disabled buttons with visible “Pending” labels. The phone menu exposes `aria-expanded`. The ship subsection strip links Overview, Cannons, Ammunition, Crew, Equipment and Shipyard and identifies the current section. On narrow screens, an immediate local scroll reveals the current subsection without widening the page or adding animation.

### Cannon comparison

The inventory has two pressed-state filter buttons and a group of full-width cannon choice buttons. The selected choice combines background, border and inset stroke with `aria-pressed`; selecting a choice updates the adjacent name, description, figures, price and actual owned/fitted counts. Keyed Alpine rows retain focus on the selected choice as counts and filters update. Buying adds one copy to storage; fitting and free removal are separate controls. Buttons disable during requests and after uncertain outcomes until a successful refresh. Both catalogue pieces reuse one generic illustration: selection does not imply unique item artwork. Empty inventory has an explicit catalogue prompt.

### Ammunition supply

The ammunition screen reuses the arsenal layout, canvas frames and brass actions. The magazine panel shows fitted cannons, available Gold and relief requirements; supply rows show all five ammunition types, effects, stock limits and bundle prices. Dividers separate rows, and purchase controls wrap on narrow screens. Adjacent help explains insufficient Gold, magazine capacity and unavailable actions. Resupply and eligible free round-shot relief update saved stock without changing the selected sailing ammunition; an inline status confirms the saved action. Alpine CSP owns the keyed supply rows, relief control and status through the shared typed harbor store. Refresh and account changes clear that status; requests retain the common pending and uncertain-write protections.

### Crew complement

The crew screen reuses the arsenal layout, canvas frames, wood headings and brass actions. A divided summary shows assigned capacity, hired specialists and actual saved speed/reload; four specialist rows show effects, hired/assigned status, prices and separate hire, assign and stand-down controls. Long action labels wrap within the panel. Hiring assigns when a slot is free; standing down keeps the specialist hired, and reassignment is free. Adjacent help explains sample, live-session, sunk, uncertain, balance and capacity restrictions. Surgeon copy explicitly limits care to a living, moored ship in a sea session; visiting or hiring does not repair hull damage. Alpine CSP owns the roster and derived controls, and an inline status confirms saved changes.

### Equipment fittings

The equipment screen reuses the arsenal grid, canvas frames, wood headings and brass actions. A divided summary shows current hull HP, sailing speed and broadside damage; three catalogue rows cover sails, hull and figurehead. Each row shows actual owned, fitted and stored counts, occupied slots, price, and separate buy, fit and remove controls. Action labels wrap within narrow panels. Fit and removal previews show resulting hull HP/capacity, speed and damage, including assigned Navigator and sail condition. Fitting never heals; removing hull equipment clamps current HP to the new maximum. Buying adds storage, and free removal preserves ownership. Adjacent help explains unavailable actions and ownership, capacity and balance restrictions. Alpine CSP owns these rows and controls through the shared harbor state and request handling; an inline status confirms saved changes.

### Shipyard fleet

The shipyard reuses the arsenal grid, canvas frames, wood headings and brass actions. Its divided fleet summary shows the active hull, owned count, current HP and sail/marine conditions. All five catalogue hulls appear with readable names, descriptions, owned/parked/active labels, base HP/speed/shield, cannon/sail/crew capacity, rank/Gold requirements and separate buy and select controls. Owned hull rows show stored HP, shield and sail/marine conditions; adjacent copy distinguishes base figures from fittings and explains stored-HP clamping on selection. Specifications use three columns, reducing to two on phones, and action labels wrap. Switching transfers fittings and assigned crew within capacity; excess gear returns to storage and excess crew stands down without losing ownership. Parked hulls never heal here. Alpine CSP owns the fleet rows and controls through the shared harbor state; adjacent help explains unavailable actions and an inline status confirms saved changes. The screen adds no artwork or motion.

### Missions

The daily bounty board reuses the arsenal grid, framed canvas, wood headings and brass actions. The harbor office shows active/ready counts, the UTC reset and remaining XP-bearing claims. Real catalogue jobs show objectives, saved progress, server-derived rewards, deadlines and available, active, ready, claimed, failed or expired states. Accept, abandon and claim use the common saved-captain boundary. Signed-out visitors see an explicit empty sign-in state; live, sunk and uncertain writes are blocked. Home links to the harbor office. Alpine CSP owns the board; it adds no motion or artwork.

### Ship overview and services

Overview reuses the arsenal grid and shared ship navigation. A divided readiness list shows actual HP, shield, sail/marine condition, derived speed, range, broadside damage, reload and cannon/sail/crew slots. Four service rows offer the existing battery refit, gunnery drills, Invisible Book purchase and condition resupply, with costs, effects, owned/ready states and adjacent rank/balance/session help. Hull repair and recovery remain explicitly tied to a sea session. Actions preserve hull HP, parked hulls and cooldowns; Alpine CSP owns the rows and saved-action status. Keyboard focus moves to the heading when a successful action disables its button. No new artwork or motion.

### Readiness, account controls and state notice

Readiness uses native labelled meter/progress elements and divided definition-list rows. The persistent live region identifies sample data, an authenticated save or a read-only last save while the captain is sailing. Load failures hide the content and clear resource figures. A labelled captain/password form uses the existing accounts; password inputs clear after each operation. Inputs have warm paper backgrounds, square brass borders, a 44px minimum height and 16px text; labels stack on phones. Refresh stays outside a native Captain settings disclosure; sign-out and export use brass actions inside it. The disclosure has a 44px keyboard-focusable summary and the shared gold focus ring. A contained deletion form uses a password field, an explicit required confirmation checkbox and separate delete/cancel actions. Cancel, closing the disclosure and completed requests clear the password and confirmation. Deletion is disabled for live captains and uncertain writes; sunk captains can still manage their account. Export copy identifies the last saved gameplay snapshot and states that it contains no login credentials or account-restoration capability. Successful sign-out or deletion returns focus to the sign-in name field. Inline alert/status regions report errors and outcomes. Alpine CSP owns the settings region, with no dialog, toast or added motion.

The shared account action row and Home readiness each offer a brass Set sail
link. These open `/play/` in the current tab by default and retain native new-tab
behavior. They become available after captain loading and remain unavailable
during requests or uncertain writes. Adjacent copy explains that opening the
chart does not launch a ship: the launcher checks the current cookie and the
player explicitly chooses Set sail. Play offers Return to harbor with clear
guest-loss copy and an inline result. A connected saved captain returns after a
server-confirmed final save and writer release; failed saves keep the sea session.

## Do's and Don'ts

### Do:
- **Do** preserve the warm walnut, metal edges, canvas reading areas and gold accent chosen by the owner.
- **Do** retain all six English navigation labels and visibly identify unavailable destinations.
- **Do** keep state notices, sample labels and disabled action explanations readable.
- **Do** preserve keyboard focus, pressed/current states, labelled native controls and local mobile subsection scrolling.
- **Do** retain the original asset prompts in PNG metadata and `docs/assets/harbor.json`, plus font license files.

### Don't:
- **Don't** apply these harbor-only tokens to the live game's existing interface without a separate decision.
- **Don't** present sample data as a saved ship or the last stored snapshot as a live feed.
- **Don't** replace the chosen warm material world with a pitch-dark presentation.
- **Don't** imply the two cannon entries have distinct artwork or that future cannon tiers are implemented.
- **Don't** treat the current roughly 8.6MB of PNG artwork as production-optimized delivery; size optimization remains before production use.


The harbor shell and screens are Astro components. Alpine CSP owns the mobile
menu, account controls, Home, cannons, ammunition, crew, equipment, shipyard,
missions and overview UI through `harbor-session.ts`, the single typed reactive
store and guarded request source. Each region has one renderer. DOM helpers
handle hash routing, keyboard focus and immediate local scrolling; initial tab
measurement waits until Alpine reveals the loaded content. Tailwind utilities
handle form/action layout; authored CSS preserves materials and typography
without enabling a global reset or adding motion.


## Planned harbor screens

| UI destination | Planned content | Existing functional foundation |
| --- | --- | --- |
| Home | Captain, active ship, resources, rank, readiness and useful shortcuts | Connected to authenticated saved progress; no sea join |
| Logbook | Dated history of combat, purchases, upgrades and rewards, with filters | Only three temporary session events exist; durable history is pending |
| Messages | Future mailbox | Explicitly TODO/pending, as authorized by the owner |
| Missions | Available and active missions, progress and rewards | Connected daily board with accept/abandon/claim, real progress, rewards and UTC deadlines |
| Clan | Future clan/battalion management | Requested destination; its backend does not exist yet |
| Ship | Owned ship, cannons, ammunition, crew, equipment and other hulls | Overview/services, cannons, ammunition, crew, equipment and shipyard connected |

Messages and Clan may appear marked **Pending** or **Coming soon**. Do not
simulate messages, members, unread counters, sending or clan creation. A clearly
identified design mockup may show a future screen without implying real functionality.

## Home screen

The first screen should place the player in the harbor and make the captain,
owned ship and next preparation task clear.

1. **Header:** original brand, illustration and captain panel.
2. **Resources:** actual Gold and progression; no invented Pearls or Crystals.
3. **Navigation:** the six requested destinations in consistent positions.
4. **Main region:** harbor scene, active ship and useful status summary.
   Artwork must leave enough room for readable data and actions.
5. **Preparation:** fitted cannons, stock, crew and active missions, with direct
   links and honest empty states.

Entering the sea is an explicit, separate action. Visiting Home must not
automatically create a sailing session. Account settings, sign-out, export and
deletion belong in the captain menu.

## Ship screen and secondary navigation

| UI subsection | Information and actions |
| --- | --- |
| Overview | Saved hull/conditions, damage, range, reload, speed and slots; battery refit, gunnery, Invisible Book and condition resupply |
| Cannons | Inventory and fittings, slots, type, damage, reload, price and requirements; buy, fit and remove |
| Ammunition | Types, stock, effects, bundle resupply and eligible free round-shot relief; connected to saved progress |
| Crew | Four hired/assigned specialists, capacity, saved speed/reload, prices/effects and hiring/assignment/standing down; connected to saved progress |
| Equipment | Sails, hull and figurehead; actual inventory/storage, slots, prices, buy/fit/remove and resulting hull/speed/damage comparisons; connected to saved progress |
| Shipyard | All five hulls, actual owned/parked/active status, stored HP/shield/sail/marine conditions, base stats and rank/Gold gates; separate purchase and selection connected to saved progress |

Cannons distinguishes storage, fitting and the selected piece's details.
Its layout leaves room for levels and new variants, but today's implementation
has standard/long cannons, a battery refit and training, not individual cannon
levels. Do not invent levels. Equipment level and captain rank must be distinct
when both systems exist.

Additional equipment should reuse this organization rather than adding a main
destination for every item. Prices, requirements and resulting stat changes stay
beside the associated action.

## Logbook, messages, missions and clan

- **Logbook:** date, event, filters and entry details. Durable history is
  later functional work; identify the existing log as “This session” while it is
  the only source.
- **Messages:** reserved as TODO. Inbox, sent mail and composing describe a future
  layout, not functional controls that must appear now.
- **Missions:** distinguish available, active and ready-to-claim jobs. Show real
  objectives, progress, rewards and deadlines; preserve current limits and validation.
- **Clan:** planned destination. Do not imply membership or fabricate a treasury
  or member list.


Logbook, Messages and Clan remain future content; Missions and Ship screens expose the saved-captain rules described above.
Use [the work plan](tasks/todo.md) for delivery order and
[runtime notes](tasks/todo.md#runtime-notes) for API, persistence and error behavior.
Completed migration work is recorded in the same work plan.
