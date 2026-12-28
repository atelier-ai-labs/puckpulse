# PuckPulse design handoff

This folder is the product and interface handoff for PuckPulse 2.0. It describes the accepted direction before implementation. The files are references for Verre and coding agents, not a claim that the prototype screens are live.

## Start here · December 2026

Open [the interactive reference](prototypes/puckpulse-2.0.html) locally in a browser from a checkout. GitHub source view shows code only. Auto follows the viewport. Desktop and Phone force previews. Test the real app at native widths. The prototype is self-contained and resets on reload.

The current [navigation contract](NAVIGATION.md) and screen specs supersede the earlier six-tab shell and older prototype layouts. Retain existing routes and working features. Written requirements govern behavior where the demo is incomplete. Demo games, shot coordinates, lineup combinations, projections and contest results are illustrative. Player snapshots span different seasons. Never ship the embedded data, opaque assets or mock handlers. Check asset rights before reuse.

## Walkthrough

For PP-026 open the approved [desktop](reference/desktop.png) and [phone](reference/phone.png) captures before editing. Both show Explore so you can isolate the shared navigation and rail. The [shell acceptance criteria](NAVIGATION.md#visual-review-for-pp-026) apply across tabs. Later orders own the content of each screen. If the agent has no browser, read the images directly and record what still needs hosted verification.

1. Start on My Team. Open Full Game Center and switch Shots to Danger. Use Back, then try tomorrow for a team off day.
2. In Scores, open Colorado at Dallas and switch teams in projected lines. Open a final. Try Beat the Pulse and reveal a prediction.
3. In Standings change scope, open Pittsburgh and tap a player. In Players search for Jack Hughes and inspect his game log.
4. In Explore open Player DNA and compare Koivunen’s linemates, shot map and impact. Return and try Crosby vs. Ovechkin. Other tools may be preview-only.
5. Switch to Desktop and select another game from the rail. Check the same flow on Phone. Some desktop details, including a sticky Scores list, are specified beyond the demo.

## Read order

1. [`PRODUCT_VISION.md`](PRODUCT_VISION.md) — who PuckPulse serves and what the product should help a fan do.
2. [`DESIGN_SYSTEM.md`](DESIGN_SYSTEM.md) — shared visual language and responsive rules.
3. [`GAMECENTER_SPEC.md`](GAMECENTER_SPEC.md) — the first detailed experience, including every game state and the lineup decision.
4. [`../PP-017-product-audit.md`](../PP-017-product-audit.md) — current routes, data sources, analytics gaps and the first product decision.

## Earlier prototypes

The prototype files are demonstrations of layout and interaction. They use replayed NHL games, hand-authored copy and local assets, including the shared fonts in `prototypes/fonts/`. They are not production API responses, model outputs, accessibility proof or permission to copy fixture data into the app.

- [`puckpulse-mobile.html`](prototypes/puckpulse-mobile.html) — mobile-first shell and game-day overview.
- [`mobile-lineups.html`](prototypes/mobile-lineups.html) — mobile lineups exploration.
- [`puckpulse-lines.html`](prototypes/puckpulse-lines.html) — desktop lineups and comparison exploration.
- [`puckpulse-off-day.html`](prototypes/puckpulse-off-day.html) — no-games state with next puck drop and a recent Game Center entry.
- [`devils-sabres.html`](prototypes/devils-sabres.html) — interactive shot and danger map example.

## Roadmap workstreams

| Workstream | Roadmap IDs | Handoff |
| --- | --- | --- |
| Audit and audience baseline | PP-017, PP-025 | [`../PP-017-product-audit.md`](../PP-017-product-audit.md), [`PRODUCT_VISION.md`](PRODUCT_VISION.md) |
| Shell | PP-018 baseline, PP-026 | [Navigation](NAVIGATION.md), [Design system](DESIGN_SYSTEM.md) |
| Home and schedule | PP-022, PP-027, PP-021 | [My Team](MY_TEAM_SPEC.md), [Scores](SCORES_SPEC.md) |
| Game states | PP-016, PP-019, PP-020, PP-028 | [Game Center](GAMECENTER_SPEC.md) |
| Standings and rosters | PP-029 | [Standings](STANDINGS_SPEC.md) |
| Players | PP-030 | [Profiles](PLAYERS_SPEC.md) |
| Analytics and sharing | PP-023, PP-031, PP-024 | [Player DNA](PLAYER_DNA_SPEC.md), [Product vision](PRODUCT_VISION.md) |
| Discovery and picks | PP-032, PP-033 | [Explore](EXPLORE_SPEC.md), [Beat the Pulse](BEAT_THE_PULSE_SPEC.md) |
| Release rehearsal | PP-034 | Walkthrough above and verification below |

## Verre handoff

After this package reaches dev, reconcile the ROADMAP.md proposal with the approved items in Atelier HQ. Check the proposed changes before approval. Start with PP-026. Do not restart PP-020 or reopen completed work. Each order carries its own References and Done when checks. Read the linked files in the checkout before editing. Keep each PR scoped to one order. Parallel work is possible only where dependencies and file ownership permit it.

## Implementation contract

- Build on `dev` and inspect the current code before editing it.
- Use existing NHL and PuckPulse data paths first. A prototype value is example content until a production endpoint and validation rule are named.
- Preserve loading, error, unavailable, upcoming, live, final and no-games states.
- Attach 1440px desktop and 390px mobile captures of the changed states to the PR. Include fixture, route, viewport, keyboard and touch results, test commands, observed differences and unverified cases. Request independent review against the reference before merge. Never submit prototype screenshots as implementation evidence.
- Keep responsible gambling language wherever betting research remains visible. Do not add paid services or automatic external posting.
- Every workstream has its own acceptance checks in [`ROADMAP.md`](../../ROADMAP.md). Read this folder and the relevant audit/spec before starting.

## Ownership and review

The owner approves product direction, external sharing and production release. Verre can propose the next bounded experiment from return visits, Raye's public-source evidence and direct feedback, then wait for owner review under the existing Atelier workflow.
