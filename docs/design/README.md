# PuckPulse design handoff

This folder is the product and interface handoff for PuckPulse 2.0. It describes the accepted direction before implementation. The files are references for Verre and coding agents, not a claim that the prototype screens are live.

## Read order

1. [`PRODUCT_VISION.md`](PRODUCT_VISION.md) — who PuckPulse serves and what the product should help a fan do.
2. [`DESIGN_SYSTEM.md`](DESIGN_SYSTEM.md) — shared visual language and responsive rules.
3. [`GAMECENTER_SPEC.md`](GAMECENTER_SPEC.md) — the first detailed experience, including every game state and the lineup decision.
4. [`../PP-017-product-audit.md`](../PP-017-product-audit.md) — current routes, data sources, analytics gaps and the first product decision.

## Prototypes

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
| Navigation and shared visual language | PP-018 | [`DESIGN_SYSTEM.md`](DESIGN_SYSTEM.md), [`PRODUCT_VISION.md`](PRODUCT_VISION.md) |
| Pregame Game Center | PP-016 | [`GAMECENTER_SPEC.md`](GAMECENTER_SPEC.md), [`DESIGN_SYSTEM.md`](DESIGN_SYSTEM.md) |
| Live and postgame explanation | PP-019, PP-020 | [`GAMECENTER_SPEC.md`](GAMECENTER_SPEC.md) |
| Return loop and favorite teams | PP-021, PP-022 | [`PRODUCT_VISION.md`](PRODUCT_VISION.md), [`DESIGN_SYSTEM.md`](DESIGN_SYSTEM.md) |
| Analytics, sharing and feedback | PP-023, PP-024 | [`PRODUCT_VISION.md`](PRODUCT_VISION.md), [`../PP-017-product-audit.md`](../PP-017-product-audit.md) |

## Implementation contract

- Build on `dev` and inspect the current code before editing it.
- Use existing NHL and PuckPulse data paths first. A prototype value is example content until a production endpoint and validation rule are named.
- Preserve loading, error, unavailable, upcoming, live, final and no-games states.
- Check a wide desktop viewport and a 390px mobile viewport. Check keyboard focus and touch-sized controls.
- Keep responsible gambling language wherever betting research remains visible. Do not add paid services or automatic external posting.
- Every workstream has its own acceptance checks in [`ROADMAP.md`](../../ROADMAP.md). Read this folder and the relevant audit/spec before starting.

## Ownership and review

The owner approves product direction, external sharing and production release. Verre can propose the next bounded experiment from return visits, Raye's public-source evidence and direct feedback, then wait for owner review under the existing Atelier workflow.
