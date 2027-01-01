# PuckPulse roadmap

**Last reviewed:** 2026-12-21. This file follows the Atelier AI Labs roadmap standard (v1.0). Atelier HQ reads
it to suggest what to work on, so every item uses the same fields.

## Vision

PuckPulse helps casual and hardcore hockey fans understand the story behind the score. A casual fan should
get a quick insight such as “Buffalo created more quality chances than the 3–1 score suggests,” while a curious
fan can open shot maps, expected goals, win probabilities and the evidence behind them. Game-day experiences
should give people a reason to return before, during and after puck drop.

The existing betting tools remain available as one use of the analysis, with responsible research language
and no pressure to bet. A separate bettor-focused or paid experience is a later option if users return and
clearly ask for it. PuckPulse is also my main portfolio piece for applied-AI engineering jobs, so AI work that
teaches me something counts double.

**Rules for every item:**
- free tiers only (no paid AI APIs)
- no "locks" in any betting copy
- keep 21+ and 1-800-GAMBLER
- release only when no games are live

Architecture and setup are in [README.md](README.md).

## Current state

- Live at puckpulse.io. The repo moved to `atelier-ai-labs/puckpulse` on 2026-11-17.
- Working today: scores, standings (sortable by any column on desktop), goal alerts, pick'em, Bets under Explore
  with fair odds (30% model / 70% market), My bets graded with closing-line value, Value of the night, Swing
  of the night, pregame briefs, the data-check investigator, post drafts, and the AI assistant with streaming
  answers, Langfuse tracing and an LLM judge in its evals.
- On `dev`: Game Center shows real NHL shot maps and PuckPulse danger maps,
  with the pregame matchup state leading into the live view.
- Tonight already shows game facts and AI briefs. Its existing return tracking covers tagged betting and fantasy visitors only.
- Next major objective — Give fans a reason to return before, during and after each game.

## Roadmap

**What would bring someone back on the next game day?** Start the [2.0 handoff](docs/design/README.md) with PP-026. Keep PP-025 as the independent retention baseline. Preserve work in flight and review each implementation before moving on.

- Raye looks for recurring fan frustrations in public sources. Verre checks those reports against the
  current product, usage data and direct feedback. Record where evidence is thin or contradictory.
- For each experiment, Verre proposes one change, who it helps, what to measure, what would disprove the
  idea and when to review it. The owner approves product decisions under the existing Atelier workflow.
- After the review, record what changed, how many fans returned and what to keep, revise or stop.
  Reorder or defer items when the evidence changes. Finishing a feature alone does not establish success.
- Target `dev`. Check affected screens on desktop and mobile. The owner controls production releases
  and external posts. This plan grants no additional permissions.

### Phase 1 — Understand fans and simplify the app

#### PP-017 — Product audit and audience discovery

- **Status:** done
- **Priority:** P1
- **Size:** M · **Area:** growth
- **Goal:** Identify where fans get stuck and which features help them understand a game.

**Why it matters:** PuckPulse accumulated features before it had a clear audience. A small audit should guide product choices before more UI work.

**Requirements:**
- Verre audits the existing routes, components, data sources, analytics events and roadmap items, then Raye researches public hockey-fan frustrations using free sources.
- Classify current features as keep, improve, combine, hide or retire, with code evidence and a short reason for each.
- Record the current baseline for visits, returning visitors, game-day visits and meaningful interactions that are already measurable. Do not post externally.
- Before implementation or handoff, read `docs/design/README.md`, `docs/design/PRODUCT_VISION.md` and `docs/PP-017-product-audit.md`; this item produces the audit before visual changes.

**Done when:**
- A reviewed audit in `docs/` names the audience, the first retention question, the baseline date, any gaps in tracking and the smallest next product decision.
- The output identifies at most five high-value gaps and explicitly defers the rest.
- Cite research sources or explicitly record that there was insufficient evidence. Leave the product unchanged.

**Out of scope:** New UI, paid research, external posting, changing PP-011 cohorts, or choosing monetization.

**References:** `README.md`, `frontend/src`, `backend`, `intelligence`, `docs/PP-011-audience-test.md`

#### PP-025 — Measure return visits on another game day

- **Status:** planned
- **Priority:** P1
- **Size:** S · **Area:** growth
- **Goal:** Learn whether the new fan-first experience brings people back on another game day.

**Requirements:**
- Use Umami to count an eligible browser's first visit to Scores or Game Center on an NHL game day and its first return on a different game day within 14 days. Keep event names and local storage separate from PP-011. Exclude its tagged groups.
- Record the enrollment date and page. Count each browser once per study. Skip unavailable schedules and retry on later visits. Avoid personal identifiers.
- Before implementation, read `docs/design/README.md`, `docs/design/PRODUCT_VISION.md` and `docs/PP-017-product-audit.md`; preserve the PP-011 cohort and test integrity.

**Done when:**
- Tests cover same-day reloads, duplicate events, off days, a failed schedule request, day 14 versus day 15, and the existing PP-011 links.
- A test report shows x of n enrolled browsers returning, using only groups with 14 days of follow-up. Document how to capture the baseline and what would count as improvement or insufficient evidence before launch.

**Out of scope:** Paid analytics, profiling, changing PP-011 or running a promotion.

**Depends on:** PP-017

**References:** `frontend/src/utils/tonightTest.js`, `frontend/src/hooks/useTonightReturn.js`

#### PP-018 — Declutter navigation and establish a reusable visual system

- **Status:** done
- **Priority:** P1
- **Size:** M · **Area:** fan
- **Goal:** Make the fan-first product understandable at a glance and establish a reusable visual system,
  ensuring betting stays accessible under explore.

**Why it matters:** The navigation should communicate one product purpose instead of exposing every experiment as a separate destination.

**Requirements:**
- Start from PP-017's audit. Keep, combine, hide or rename routes only where the decision is supported by that audit.
- Define reusable typography, color, spacing, cards, state labels and responsive patterns for Scores, Game Center, Tonight and analytics views.
- Keep advanced details available through progressive disclosure. Preserve responsible gambling copy wherever betting research remains visible.
- Before implementation, read `docs/design/README.md`, `docs/design/DESIGN_SYSTEM.md`, `docs/design/PRODUCT_VISION.md` and `docs/PP-017-product-audit.md`.

**Done when:**
- The approved navigation has a one-sentence purpose for each visible destination and no orphaned route.
- Shared components render consistently at a desktop and 390px mobile fixture with no horizontal overflow.
- Existing route, accessibility and frontend tests pass, and visual checks are recorded for dev.
- Betting research remains accessible through Explore, including Bets, My Bets and Report Card.

**Out of scope:** Rewriting every page, new data sources, paid services, or deleting existing features before the audit decision.

**Depends on:** PP-017

### Phase 2 — Make every game tell a story

#### PP-016 — Fan-first “What to watch” pregame insight

- **Status:** done
- **Priority:** P1
- **Size:** S · **Area:** fan
- **Goal:** Give a fan one useful reason to watch an upcoming game, with supporting evidence one tap away.

**Why it matters:** Game Center already explains a live game through shots and danger. The pregame state needs a similarly clear hook.

**Requirements:**
- On desktop Scores and the mobile card’s Tonight destination, show one plain-language “What to watch” insight of at most 25 words. Prefer recent form, rest, projected goalies or a matchup trend supported by existing data.
- “See the breakdown” reveals the supporting numbers, their time window and whether a starter is projected or confirmed. Hide the insight when evidence is missing.
- Reuse existing data and keep this fan-facing insight separate from the existing betting-oriented AI brief. Use only verified facts and leave out betting advice.
- In the selected pregame surface, show the PuckPulse pregame win-probability bar when the scoreboard prediction exists. Use the scoreboard prediction for pregame; the `/games/{id}/win-probability` endpoint is for live/final game data.
- When lineup data is available, add a Lines surface that defaults to one whole team with four forward lines, three defensive pairs and goalies. Add a team switch and Compare entry. Do not use an individual-unit selector as the default.
- Agents must read `docs/design/README.md`, `docs/design/GAMECENTER_SPEC.md`, `docs/design/DESIGN_SYSTEM.md` and `docs/PP-017-product-audit.md` before implementation.

**Done when:**
- Selecting one of two upcoming games on the Scores homepage shows only that game's hero, win bar, insight and evidence. On mobile, the compact card continues to the same game on Tonight. Keyboard and touch users can open and close it.
- A fixture with missing evidence retains its matchup, time and preview link without an empty panel or false zeroes.
- A lineup fixture shows one whole team with four lines, three pairs and goalies, with team switch and Compare. No individual-unit default selector remains.
- Live refresh shows the existing shot and danger views. Final, empty-schedule, Tonight tracking and frontend tests still pass. Record visual QA at desktop and 390px mobile on `dev`.

**Out of scope:** New model calls or providers, rewriting the existing AI brief, navigation changes, analytics changes, production release and external posting.

**Depends on:** PP-017

**References:** `frontend/src/components/Scoreboard.jsx`, `frontend/src/pages/TonightPage.jsx`, `intelligence/app/briefs.py`

#### PP-019 — Explain the live game without hiding the data

- **Status:** done
- **Priority:** P2
- **Size:** M · **Area:** fan
- **Goal:** Add a short plain-language explanation beside the existing shot map, danger map and win-probability views.

**Why it matters:** The maps are valuable to experienced fans but need a readable answer to “what am I looking at?”

**Requirements:**
- Reuse the existing NHL play-by-play and PuckPulse xG data. Explain a contrast such as leading in shots but trailing in chance quality. Match the selected period and empty-net filter.
- Keep the shot map and danger map interactive, accessible and available on mobile.
- Use deterministic copy first. Do not add a new paid AI dependency or make a live-game betting recommendation.
- Before implementation, read `docs/design/README.md`, `docs/design/GAMECENTER_SPEC.md`, `docs/design/DESIGN_SYSTEM.md` and `docs/PP-017-product-audit.md`.

**Done when:**
- A replay fixture shows the same explanation for the same data and updates when the selected period or map changes.
- A live, final, unavailable-map and no-game fixture each have a useful state with no broken controls.
- Desktop and 390px mobile checks plus existing frontend tests pass.

**Depends on:** PP-016

#### PP-020 — Evidence-backed postgame takeaway

- **Status:** done
- **Priority:** P2
- **Size:** M · **Area:** fan
- **Goal:** Explain what decided a finished game and whether the score reflected the chances.

**Requirements:**
- Show one concise takeaway followed by expandable evidence from shots, danger, xG, goalie performance and turning points.
- Distinguish observed facts from interpretation. Omit claims that lack evidence.
- Link back to the relevant Game Center view.
- Before implementation, read `docs/design/README.md`, `docs/design/GAMECENTER_SPEC.md`, `docs/design/DESIGN_SYSTEM.md` and `docs/PP-017-product-audit.md`.

**Done when:**
- A finished-game fixture renders a takeaway that can be traced to displayed metrics and selected plays.
- The same game has a useful mobile layout, and unavailable or incomplete data degrades safely.
- A manual review covers at least one close game and one lopsided game before release.

**Depends on:** PP-019

### Phase 3 — Give fans reasons to return and share

#### PP-021 — Make no-game days useful

- **Status:** planned
- **Priority:** P2
- **Size:** S · **Area:** fan
- **Goal:** Give fans a useful next action when no NHL games are scheduled.

**Requirements:**
- Show the next puck drop, a concise recent-game insight or recap, and a clear path to follow a team or explore an existing analytics view.
- Keep the state calm and compact. Do not fabricate news or turn an off day into a dashboard of unrelated features.
- Before implementation, read `docs/design/README.md`, `docs/design/DESIGN_SYSTEM.md`, `docs/design/PRODUCT_VISION.md` and `docs/PP-017-product-audit.md`.
- Distinguish a league-wide off day from an idle favorite and link back into Scores.
- Read docs/design/README.md and the referenced screen spec. Open docs/design/prototypes/puckpulse-2.0.html locally and use production data contracts only.

**Done when:**
- A no-games fixture has useful desktop and mobile states, while later starts, the offseason and schedule errors remain distinct.
- The next-game link, team follow action and recent-game link work with keyboard and touch.
- Existing empty-scoreboard tests pass.
- A busy league night with an idle favorite still shows the league slate.
- Record 390px mobile and 1440px desktop screenshots, keyboard and touch checks, and relevant test results in the PR for independent review.

**Depends on:** PP-020, PP-027

**References:**
- docs/design/README.md
- docs/design/NAVIGATION.md
- docs/design/DESIGN_SYSTEM.md
- docs/design/SCORES_SPEC.md
- docs/design/prototypes/puckpulse-2.0.html

#### PP-022 — Favorite-team home experience

- **Status:** done
- **Priority:** P2
- **Size:** M · **Area:** fan
- **Goal:** Let a returning fan see the next meaningful update for a favorite team without losing the league-wide view.

**Requirements:**
- Use the existing favorite-team and alert foundations. Show upcoming game, latest result, one relevant insight and a way back to all games.
- Make following optional, reversible and usable without an account using the existing local preferences.
- Before implementation, read `docs/design/README.md`, `docs/design/PRODUCT_VISION.md`, `docs/design/DESIGN_SYSTEM.md` and `docs/PP-017-product-audit.md`. Use the accepted whole-team lineup default when a lineup is shown: four lines, three pairs and goalies, with team switch and Compare; do not reintroduce individual-unit selectors as the default.
- On neutral launch use My Team with a favorite and Scores otherwise. Link the team identity to the roster and each fixture to its own game.
- Read docs/design/README.md and the referenced screen spec. Open docs/design/prototypes/puckpulse-2.0.html locally and use production data contracts only.

**Done when:**
- First visit, one favorite, multiple favorites, unfollow and unavailable-schedule fixtures all render safely.
- The favorite-team view shares the visual system and passes mobile, accessibility and frontend checks.
- Explicit deep links bypass the default. Switching favorites leaves alert consent unchanged.
- Record 390px mobile and 1440px desktop screenshots, keyboard and touch checks, and relevant test results in the PR for independent review.

**Depends on:** PP-026

**References:** docs/design/README.md, docs/design/NAVIGATION.md, docs/design/DESIGN_SYSTEM.md,
docs/design/MY_TEAM_SPEC.md, docs/design/prototypes/puckpulse-2.0.html

#### PP-023 — Analytics exploration for curious fans

- **Status:** done
- **Priority:** P2
- **Size:** M · **Area:** analytics
- **Goal:** Create one focused exploration that lets a fan move from a plain-language insight to the underlying team or player evidence.

**Requirements:**
- Focus the exploration on player impact relative to league and team peers.
- Show a clear default explanation, then expose definitions, filters and exact values without requiring betting knowledge.
- Reuse existing data and document limitations.
- Before implementation, read `docs/design/README.md`, `docs/design/PRODUCT_VISION.md`, `docs/design/DESIGN_SYSTEM.md` and `docs/PP-017-product-audit.md`.
- Document sources and qualification rules for five-on-five xG share, individual xG per 60, league positional percentile and team rank.
- Read docs/design/README.md and the referenced screen spec. Open docs/design/prototypes/puckpulse-2.0.html locally and use production data contracts only.

**Done when:**
- A casual path and an advanced path reach the same evidence without duplicated calculations.
- Empty, loading and unavailable states are tested, and one short usability review records the next improvement.
- Known totals reconcile before rounding. Zero minutes, ties, insufficient samples and mismatched seasons have explicit tests.
- Record 390px mobile and 1440px desktop screenshots, keyboard and touch checks, and relevant test results in the PR for independent review.

**Depends on:** PP-030

**References:** docs/design/README.md, docs/design/NAVIGATION.md, docs/design/DESIGN_SYSTEM.md,
docs/design/PLAYER_DNA_SPEC.md, docs/design/prototypes/puckpulse-2.0.html

#### PP-024 — Share a game insight and learn from fans

- **Status:** planned
- **Priority:** P2
- **Size:** S · **Area:** growth
- **Goal:** Make one useful insight easy for the owner to share and make reader feedback actionable.

**Requirements:**
- Create a shareable, source-labeled insight format without auto-posting. Posting remains the owner's decision.
- Add a lightweight feedback path that records the question, page, date and whether the fan found the insight useful. Avoid collecting unnecessary personal data.
- Before sharing, define the comparison, minimum sample, decision rule and follow-up date using PP-025. Keep clicks separate from return visits.
- Before implementation, read `docs/design/README.md`, `docs/design/PRODUCT_VISION.md`, `docs/design/DESIGN_SYSTEM.md` and `docs/PP-017-product-audit.md`.

**Done when:**
- The owner can create and copy one insight from a finished or upcoming game on desktop and mobile.
- Feedback and share events are deduplicated, documented and visible in a simple report.
- After 14 days of follow-up, review x of n returning browsers alongside feedback and Raye’s research. Record one next decision or explain why the evidence is inconclusive.

**Out of scope:** Automatic social posting, paid promotion, accounts solely for feedback, or a new community product.

**Depends on:** PP-020, PP-025

#### PP-035 — Mika, the morning post writer

- **Status:** done
- **Priority:** P2
- **Size:** L · **Area:** ai
- **Goal:** Turn the existing morning post drafter into Mika, a hockey analyst with her own voice who finds
  stories interesting enough to make fans open PuckPulse.

**Why it matters:** The drafter already finds stories, checks its own drafts and learns from what I post, edit or
skip. It reads bland because it knows only three kinds of story and is told to write plainly.

**Requirements:**
- Upgrade `backend/post_drafts.py` and `intelligence/app/posts.py`. Mika replaces the drafter; she is not a second
  agent, schedule or service.
- Code finds the new kinds of story, each with a minimum sample size: players well above or below their expected
  goals, teams winning on poor underlying numbers, and linemates or pairs who do much better together.
- A claim that a team is better with a player needs the numbers with and without him, not only his on-ice share.
- Give Mika a voice: competitive, witty, obsessed with stats and a little sarcastic. Hockey first, numbers second.
- She remembers past stories and predictions beyond the current 14 days, so she can return to one later.
- One morning run. "Nothing worth posting today" is a valid result.

**Done when:**
- At least three new kinds of story appear in the candidates, with tests for the sample minimums.
- Every number still traces to the facts or a tool result, and the existing checks and evals pass.
- I have compared drafts from at least 10 past nights, old voice against Mika's, and approved hers.
- She can bring back an earlier story when its numbers have changed, and says what changed.

**Out of scope:** Automatic publishing, new paid services, generated graphics, several runs a day, engagement
tracking, her own Slack app and Goonertopia.

### PuckPulse 2.0 — Responsive product rollout

#### PP-026 — Shared navigation and persistent desktop scoreboard

- **Status:** done
- **Priority:** P1
- **Goal:** Follow any game without losing the current destination.

**Requirements:**
- Read docs/design/README.md and the referenced screen spec. Open docs/design/prototypes/puckpulse-2.0.html locally and use production data contracts only.
- Reuse the shared tokens and one schedule subscription. Preserve every public route while adding five destinations, favorite-aware entry and a sticky desktop scoreboard.

**Done when:**
- All five tabs support game selection and Back with the date and filters intact. Direct links still open the intended game.
- A long slate remains reachable while scrolling, and changing tabs does not multiply schedule requests. Mobile content clears the bottom bar.
- Record 390px mobile and 1440px desktop screenshots, keyboard and touch checks, and relevant test results in the PR for independent review.

**Out of scope:** Screen rewrites and new polling services.

**Depends on:** PP-018

**References:** docs/design/README.md, docs/design/NAVIGATION.md, docs/design/DESIGN_SYSTEM.md,
docs/design/prototypes/puckpulse-2.0.html

#### PP-027 — League Scores and daily game selection

- **Status:** done
- **Priority:** P2
- **Goal:** Find any game by date and follow it through the final.

**Requirements:**
- Read docs/design/README.md and the referenced screen spec. Open docs/design/prototypes/puckpulse-2.0.html locally and use production data contracts only.
- Connect date, Live filtering and game rows to the shared board. Preserve selection through incomplete previews and clock changes.

**Done when:**
- Mixed, all-final and delayed fixtures retain the right game ID. The last live game ending leaves a usable list.
- Desktop has a single persistent scoreboard and one swing story. Phone users reach the schedule before secondary content.
- Record 390px mobile and 1440px desktop screenshots, keyboard and touch checks, and relevant test results in the PR for independent review.

**Out of scope:** New prediction models or pick grading.

**Depends on:** PP-026

**References:** docs/design/README.md, docs/design/NAVIGATION.md, docs/design/DESIGN_SYSTEM.md,
docs/design/SCORES_SPEC.md, docs/design/prototypes/puckpulse-2.0.html

#### PP-028 — Unify Game Center entry and responsive states

- **Status:** done
- **Priority:** P2
- **Goal:** Open one consistent game from any board or team page.

**Requirements:**
- Read docs/design/README.md and the referenced screen spec. Open docs/design/prototypes/puckpulse-2.0.html locally and use production data contracts only.
- Reuse PP-016, PP-019 and PP-020. Keep the preview, lineups, win probability, shot and danger maps tied to one scheduled game through state changes.

**Done when:**
- A preview survives a missing betting feed. Switching teams shows all available lines, pairs and goalies together.
- Live, intermission and final replays retain map toggles, accessible evidence and a working return path.
- Record 390px mobile and 1440px desktop screenshots, keyboard and touch checks, and relevant test results in the PR for independent review.

**Out of scope:** Rebuilding the xG model or changing betting tools.

**Depends on:** PP-020, PP-022, PP-027

**References:** docs/design/README.md, docs/design/NAVIGATION.md, docs/design/DESIGN_SYSTEM.md,
docs/design/GAMECENTER_SPEC.md, docs/design/prototypes/puckpulse-2.0.html

#### PP-029 — Standings to team roster

- **Status:** done
- **Priority:** P2
- **Goal:** Follow the playoff race into any team and roster.

**Requirements:**
- Read docs/design/README.md and the referenced screen spec. Open docs/design/prototypes/puckpulse-2.0.html locally and use production data contracts only.
- Preserve sorting, scope and playoff links. Open the team route directly from a row and link players by ID.

**Done when:**
- Division, wild card, conference and league fixtures handle ties and unavailable odds.
- A keyboard and touch round trip from a sorted table through a roster and player restores the selected scope.
- Record 390px mobile and 1440px desktop screenshots, keyboard and touch checks, and relevant test results in the PR for independent review.

**Out of scope:** New playoff simulations.

**Depends on:** PP-026

**References:** docs/design/README.md, docs/design/NAVIGATION.md, docs/design/DESIGN_SYSTEM.md,
docs/design/STANDINGS_SPEC.md, docs/design/prototypes/puckpulse-2.0.html

#### PP-030 — Player search, profiles and comparison

- **Status:** done
- **Priority:** P2
- **Goal:** Find a player and compare their season with a peer.

**Requirements:**
- Read docs/design/README.md and the referenced screen spec. Open docs/design/prototypes/puckpulse-2.0.html locally and use production data contracts only.
- Reuse leaderboard, player and comparison routes. Connect roster links, search, recent form, game log and career.

**Done when:**
- Skater and goalie fixtures use distinct metrics. Missing logs, short samples and traded players retain the correct season.
- Fans can choose two compatible players and return to the original search or roster.
- Record 390px mobile and 1440px desktop screenshots, keyboard and touch checks, and relevant test results in the PR for independent review.

**Out of scope:** New metrics and Player DNA calculations.

**Depends on:** PP-029

**References:** docs/design/README.md, docs/design/NAVIGATION.md, docs/design/DESIGN_SYSTEM.md,
docs/design/PLAYERS_SPEC.md, docs/design/prototypes/puckpulse-2.0.html

#### PP-031 — Player DNA context and share card

- **Status:** done
- **Priority:** P2
- **Goal:** Explain the gap between individual production and team results.

**Requirements:**
- Read docs/design/README.md and the referenced screen spec. Open docs/design/prototypes/puckpulse-2.0.html locally and use production data contracts only.
- Use validated player metrics from PP-023. Show available linemate splits, shot locations, impact and career with a dated 4:5 share card.

**Done when:**
- A matched split names the teammate, exposure and exclusions. Missing shifts hide unsupported comparisons.
- A user can export a legible 1080 × 1350 card with season, sample and peer context, no URL and no automatic posting.
- Record 390px mobile and 1440px desktop screenshots, keyboard and touch checks, and relevant test results in the PR for independent review.

**Out of scope:** A proprietary player grade, new models or social posting.

**Depends on:** PP-023

**References:** docs/design/README.md, docs/design/NAVIGATION.md, docs/design/DESIGN_SYSTEM.md,
docs/design/PLAYER_DNA_SPEC.md, docs/design/prototypes/puckpulse-2.0.html

#### PP-032 — Explore discovery and research links

- **Status:** planned
- **Priority:** P2
- **Goal:** Reach comparisons, news, forecasts and existing research in one place.

**Requirements:**
- Read docs/design/README.md and the referenced screen spec. Open docs/design/prototypes/puckpulse-2.0.html locally and use production data contracts only.
- Group current destinations according to the Explore spec. Include a supported feature comparison and direct Pick’em access.

**Done when:**
- All visible rows reach working routes and restore scroll on return. A missing featured player leaves the tools accessible.
- Bets, My Bets and Report Card remain together with the responsible gambling notice. Existing shared links still resolve.
- Record 390px mobile and 1440px desktop screenshots, keyboard and touch checks, and relevant test results in the PR for independent review.

**Out of scope:** Deleting routes, new gambling features and automated promotion.

**Depends on:** PP-026, PP-030, PP-031

**References:**
- docs/design/README.md
- docs/design/NAVIGATION.md
- docs/design/DESIGN_SYSTEM.md
- docs/design/EXPLORE_SPEC.md
- docs/design/prototypes/puckpulse-2.0.html

#### PP-033 — Beat the Pulse daily picks

- **Status:** planned
- **Priority:** P2
- **Goal:** Play against the model on the same games without wagering.

**Requirements:**
- Read docs/design/README.md and the referenced screen spec. Open docs/design/prototypes/puckpulse-2.0.html locally and use production data contracts only.
- Build on existing Pick’em identity, recovery and grading. Connect My Team, Scores and Explore with a common saved result, model reveal and voluntary result card.

**Done when:**
- A saved pick appears across all three entries. Closed, failed and missing-model cases never create fictitious results.
- Paired records, accuracy, streak and share text reconcile with settled fixtures including ties and corrections. Existing history survives.
- Record 390px mobile and 1440px desktop screenshots, keyboard and touch checks, and relevant test results in the PR for independent review.

**Out of scope:** Leagues, prizes, paid features, new sign-in or automatic sharing.

**Depends on:** PP-022, PP-027, PP-032

**References:**
- docs/design/README.md
- docs/design/NAVIGATION.md
- docs/design/DESIGN_SYSTEM.md
- docs/design/BEAT_THE_PULSE_SPEC.md
- docs/design/prototypes/puckpulse-2.0.html

#### PP-034 — Responsive release rehearsal

- **Status:** planned
- **Priority:** P2
- **Goal:** Document whether PuckPulse 2.0 is ready for owner review.

**Requirements:**
- Read docs/design/README.md and the referenced screen spec. Open docs/design/prototypes/puckpulse-2.0.html locally and use production data contracts only.
- Run the design walkthrough with actual routes and controlled data. Compare navigation, keyboard access, refresh traffic and load performance against dev. Record blockers and rollback steps.

**Done when:**
- All five destinations and game states have reproducible evidence at 320, 390, 768 and 1440 CSS pixels. Regression results and baseline differences are recorded.
- A release checklist links unresolved defects, states the no-live-games rule and leaves release to the owner.
- Record 390px mobile and 1440px desktop screenshots, keyboard and touch checks, and relevant test results in the PR for independent review.

**Out of scope:** Deployment, production changes and feature expansion.

**Depends on:** PP-021, PP-028, PP-031, PP-032, PP-033

**References:**
- docs/design/README.md
- docs/design/NAVIGATION.md
- docs/design/DESIGN_SYSTEM.md
- docs/design/prototypes/puckpulse-2.0.html

### Maintenance and seasonal work

#### PP-015 — Update frontend dependencies for security alerts

- **Status:** planned
- **Priority:** P1
- **Goal:** Update frontend dependencies in package-lock.json to resolve Dependabot security alerts for glob
  and minimatch.

**Done when:**
- frontend/package-lock.json vulnerabilities in glob and minimatch are resolved by updating the packages.
- npm test passes cleanly after the update.

#### PP-010 — Playoff series odds

- **Status:** blocked
- **Priority:** P3
- **Size:** L · **Area:** model
- **Goal:** Each playoff series shows win chances by game count, with a bracket that updates after every game.

**Why it matters:** Once the playoffs start, the regular-season pages matter less. This keeps PuckPulse useful
into June.

**Done when:**
- Each series shows win chances by game count.
- The bracket updates after every game.

**Depends on:** The calendar: start in March 2027, before the playoffs.

### Completed

#### PP-001 — Pydantic models for the AI's tool inputs

- **Status:** done
- **Priority:** P1
- **Size:** S · **Area:** ai
- **Goal:** Every assistant tool validates its input with a strict schema, so a bad call from the model gets a
  clear error it can read and fix.

**Why it matters:** Today a bad tool call can fail in confusing ways. This is also one of the top things
applied-AI job postings ask for.

**Requirements:**
- One Pydantic model per tool in `intelligence/app/tools.py`.
- A failed validation goes back to the model as a readable error instead of an exception.

**Done when:**
- Every tool in `intelligence/app/tools.py` validates its input with a Pydantic model.
- A bad call returns a clear error to the model.
- The evals still pass.

**Out of scope:** Changing what the tools do or which tools exist.

#### PP-002 — A token budget and a cost for every question

- **Status:** done
- **Priority:** P1
- **Size:** M · **Area:** ai
- **Goal:** Know what one question costs in tokens and time, and stop runaway questions cleanly.

**Why it matters:** "Reliability, latency and cost" comes up in every AI engineering interview, and a cap
protects the free tiers.

**Done when:**
- Each answer records its tokens and time in Langfuse.
- A question that goes over budget stops cleanly.
- The average cost per question is visible.

**Out of scope:** Paid models or paid tiers.

#### PP-003 — Closing-line value in My bets

- **Status:** done
- **Priority:** P1
- **Size:** M · **Area:** betting
- **Goal:** Each tracked bet shows the closing price and whether it beat it, with a running total.

**Why it matters:** Beating the closing line is the best sign a bet was smart, even when it loses. It turns My
bets into a real bet journal.

**Done when:**
- Each tracked bet shows the closing price and whether it beat it, with a running total at the top.

**References:** b36788b (2026-10-29), `frontend/src/pages/MyBetsPage.jsx`

#### PP-004 — Smart alerts

- **Status:** done
- **Priority:** P1
- **Size:** M · **Area:** growth
- **Goal:** Ship at least one new alert type that matters, such as "your team's playoff odds jumped 15%",
  "tonight's starter just changed", or breaking news like a big trade or signing.

**Why it matters:** Goal alerts are what bring people back. A few alerts that matter could do more for
retention than any new page.

**Requirements:**
- Lives behind the existing alert settings, and is opt-in.

**Done when:**
- At least one new alert type (such as breaking news) ships behind the existing alert settings, opt-in.
- It doesn't add noise.

#### PP-006 — Post agent: stop always picking "Swing"

- **Status:** done
- **Priority:** P2
- **Size:** S · **Area:** ai
- **Goal:** The post drafting agent picks a wider variety of stories instead of almost always the swing of the
  night.

**Why it matters:** More varied drafts are more interesting to post.

**Requirements:**
- An eval for variety, plus a nudge in the agent's instructions.

**Done when:**
- An eval measures how varied the picks are.
- Over two weeks the picks aren't all the same kind of story.

#### PP-008 — Sort standings on phones

- **Status:** done
- **Priority:** P2
- **Size:** S · **Area:** fan
- **Goal:** Phones can sort the standings with a small "Sort by" menu.

**Why it matters:** Desktop can sort by any column, but phones show cards with no headers, so sorting doesn't
work there.

**Done when:**
- Phones can sort standings by the same stats as desktop.

**References:** 4fb0b55 (desktop sorting)

#### PP-009 — Trade simulator v2

- **Status:** done
- **Priority:** P2
- **Size:** M · **Area:** model
- **Goal:** The "what if" simulator handles goalies and a player missing part of the season.

**Why it matters:** Both come up all the time in real trade and injury talk.

**Done when:**
- You can trade a goalie and set a player out for N games.
- The playoff odds respond sensibly.

#### PP-011 — Tonight's games, ready for a fair test of who it's for

- **Status:** done
- **Priority:** P1
- **Size:** M · **Area:** growth
- **Goal:** Give PuckPulse one clear job: the site for tonight's hockey decision, whether that's a bet, a
  fantasy lineup or a pick'em pick. One "Tonight" page brings each game's facts together, built on the pregame
  briefs, with two framings ready for the audience test (PP-014).

**Why it matters:** Today PuckPulse has a lot of features but no single reason to visit: ESPN and NHL.com already
cover general info. Bettors, fantasy players and pick'em players all ask the same question on game day ("what
do I do about tonight?") and need the same facts.

**Requirements:**
- A Tonight page: per game, the confirmed or likely goalies, injuries, back-to-backs and travel, recent form
  beyond the record, and the odds and how they've moved. Scannable in about a minute per game.
- Tapping a game on the scoreboard opens its part of Tonight. The scoreboard stays on top, and the home page
  stays uncluttered.
- Two framings of the same page, the same data and the same layout: "before you bet" and "before you set your
  lineup". Only the wording changes.
- Each framing gets its own tagged link (/tonight?for=bet and /tonight?for=lineup), so Umami can tell the two
  groups apart, plus Umami events for opening a game and coming back on a later game day.
- Research, not advice: no picks or "locks", and the 21+ and 1-800-GAMBLER notes stay on the betting framing.

**Done when:**
- The Tonight page is live and every game on the scoreboard opens its section.
- Both framings and their tagged links work, ready for PP-014.

**Out of scope:** Running the test (PP-014). Paid ads or promotion. New data sources that cost money. Redesigning
the home page.

#### PP-012 — Scoreboard fixes

- **Status:** done
- **Priority:** P2
- **Goal:** Fix scoreboard display and layout issues on PuckPulse.

**Done when:**
- every scoreboard card shows a US network: market N, countryCode US, with ESPN+/HULU/Disney+ as ESPN+ and
  TNT/HBO MAX as TNT, or ESPN+ when there is no US national
- next to it goes the Canadian national network: market N, countryCode CA, preferring SN/SN1/SNW/SN+ over
  TVAS, or nothing if there is none
- live cards show the US one only
- tests use real games: COL at STL shows ESPN+, NJD at PIT shows ESPN+, EDM at MIN shows TNT · SN1, WPG at VGK
  shows NHLN · SNW

### Deferred

- PP-007 can wait until fans show demand for deeper betting research. Existing tools stay available.
- PP-013 gives way to owner-controlled sharing in PP-024. No automated posting is authorized.
- PP-014 asks a different audience question. Use PP-025 for fan retention and leave the original tagged links,
  test plan and any existing results intact.

#### PP-007 — Revisit the 30% model / 70% market split

- **Status:** deferred
- **Priority:** P2
- **Size:** S · **Area:** model
- **Goal:** Make the fair-odds split follow the evidence once there are enough graded games.

**Why it matters:** The fair odds lean on the market because the model hasn't beaten it yet. The split should
follow the evidence, either way.

**Done when:**
- The report card numbers are checked, and the split is kept or changed with the reason written down.

**Depends on:** 500+ graded games on the report card (246 on 2026-11-17 at about 47 a week, so around late
December).

#### PP-013 — Creating a Twitter bot

- **Status:** deferred
- **Priority:** P2
- **Goal:** Create a Twitter bot to share updates or highlights automatically.

**Done when:**
- Twitter bot posts automated updates or highlights.
- Runs cleanly on schedule without errors.

#### PP-014 — Run the bettor-vs-fantasy test

- **Status:** deferred
- **Priority:** P2
- **Size:** S · **Area:** growth
- **Goal:** Find out which audience actually comes back: post the two Tonight links (PP-011) and compare how many
  of each group return over two weeks.

**Why it matters:** A fair test lets users pick the audience, instead of a guess. It's also the first run of the
studio's way of finding users (Atelier HQ's HQ-016).

**Requirements:**
- The winning rule is written down before anything is posted: a framing wins if at least 20% of the visitors it
  sends come back on another game day within 14 days, beats the other by at least 10 percentage points, and
  has at least 30 visitors. Compare return rates, never raw traffic.
- Both are posted on the same days, in communities of a similar size, with the same kind of post.
- Posting is the owner's. Verre and the agents never post, reply or message on the owner's behalf.

**Done when:**
- Both framings have run for two weeks, and the return rate of each group is reported as "x of n".
- The result is written up here: which audience won, or that neither did, and what PuckPulse focuses on next.

**Out of scope:** Paid ads or promotion. Choosing the audience before the test ends.

**Depends on:** PP-011

## Future ideas

### Mika after 2.0

These are possible releases, pending owner review. Keep PP-035's morning drafts private and publishing manual.
Around January 11, 2027, review two weeks of drafts, edits, skips, fan feedback and return visits (PP-025).
Look for stories that helped a fan understand something they missed. Use that evidence to choose the first experiment.

**2.1 candidate — Mika on PuckPulse**

Start with Mika's Take in Game Center. Compare her pregame, live and postgame observations with the existing
explanations. Keep the simpler version unless her writing improves accuracy and usefulness within free tiers.
Label commentary, link the supporting stats and keep the numbers directly accessible. Fall back to the existing
view when evidence is missing or stale.

- **My Team · Mika's Notebook** — Explain one trend for the fan's team without repeating Player Spotlight.
- **Player DNA · Mika's Scouting Report** — Put individual production alongside on-ice impact, peer rankings and sample size.
- **Explore · Mika's Desk** — Collect approved morning briefs, weekly discoveries and follow-ups in a linkable archive.
  Keep the existing navigation.

**2.2 candidate — Mika on X (deferred PP-013)**

Try a dedicated account that identifies Mika as an AI analyst. Start with owner-approved posts linking to the
relevant PuckPulse evidence. Learn from edits, engagement and return visits. Follow up on earlier takes and
correct mistakes publicly. Consider live reactions, milestones, postgame analysis and weekly threads later.

Automated posting requires separate owner approval. Before enabling it, test fact checks, stale-data rejection,
duplicate prevention, posting limits and a manual stop. Hold uncertain drafts for review.

### Other ideas

- Compare rink recording biases and their effect on expected goals.
- Explore skating speed and zone time with NHL EDGE data.
- Make game insights easier to find through search with pre-rendered pages.
- Consider a separate paid analytics or betting experience only if returning users ask for it.

## Dated checks

Not roadmap work; reminders kept here so they aren't lost.

| When | Check |
|---|---|
| ~2027-01-11 | Review Mika's first two weeks and decide whether to trial Mika's Take in Game Center. |
| 2026-11-18 | Umami: compare `ai-panel-open` with `ai-question` (do people who open the AI actually ask something?) |
| ~2026-11-30 | Google Search Console: did the "Duplicate without user-selected canonical" fix pass validation? |
| Early each month | Neon: compute hours used vs. the free 100 (it hit 80% in October) |
| Anytime | Delete the old, unused images under `ghcr.io/nmagera07/` (optional cleanup) |
