# PP-018 navigation and visual system

**Date:** 2026-12-14 · **Builds on:** [PP-017 product audit](PP-017-product-audit.md) · **Source of truth in code:** [`navSections.js`](../frontend/src/components/navSections.js), [`system.css`](../frontend/src/styles/system.css), [`ui/system.jsx`](../frontend/src/components/ui/system.jsx)

## Navigation decisions and the audit row behind each

| Change | PP-017 evidence |
| --- | --- |
| **Bets** leaves the header and tab bar. Bets, My bets and Report card are listed under **Explore → Betting research**, with the responsible-gambling note. | Feature classification: "Bets, My bets, Value of the Night — **Hide** from primary navigation (proposal for PP-018)… Keep the routes, responsible-gambling copy and shared links." Gap 2: "Bets is the second tab despite the vision." |
| `/bets`, `/my-bets`, `/report-card` and the `/v/:day` share redirect keep working unchanged. `/bets` stays out of the sitemap. | Same row; "Value of the Night share route `/v/:day` — **Keep**… Hiding Bets in PP-018 must keep this route and its rewrite." |
| The desktop-only **Pick'em** header link moves into Explore, so desktop and phone show the same six destinations. Pick'em is still promoted on Scores (`PickemCard`, `GamePick`). | Pick'em: "**Keep**… Its prominence is for PP-018 to decide." Phones already had no Pick'em tab. |
| **Track record** and **Draft lottery** are also listed on Explore, and remain linked from Playoffs. | "Track record, report card, draft lottery — **Hide** (as now: not in primary navigation)… Keep them reachable but secondary." |
| **Compare** and **Time machine** are also listed on Explore, and remain linked from the player page. | "Compare and Time machine — **Keep**… progressive disclosure from a player page." Listing them on Explore adds a second, secondary entry. |
| Scores, Standings, Playoffs, Players and News are unchanged. | All **Keep**, except News (**Combine**), whose consolidation the audit defers until the retention question is answered. |
| `/post-kit` stays unlinked. | "Post kit — **Hide** (as now)… an owner tool, not a fan feature." |
| Nothing is retired or renamed. | "Anything to **retire** — None." |

Not changed, because the audit defers them: News consolidation, the AI chat, the visibility of season models and the draft lottery, and retiring any route.

## Visible destinations and their purpose

Header (desktop) and tab bar (phone) show the same six destinations, in this order:

| Destination | Purpose |
| --- | --- |
| Scores `/` | See tonight's games, live scores and finals, then open any game for the story behind the score. |
| Standings `/standings` | Check where every team sits in its division, conference and the league. |
| Playoffs `/playoffs` | Follow each team's playoff odds and why they moved. |
| Players `/players` | Find league leaders and open any player's numbers, comparisons and history. |
| News `/news` | Catch up on headlines, injuries, fantasy notes and transactions. |
| Explore `/explore` | Find the extra tools: Pick'em, model trust pages and optional betting research. |

Explore lists, in this order:

| Group | Destination | Purpose |
| --- | --- | --- |
| Play and compare | Pick'em `/pickem` | Pick tonight's winners and see how you stack up against PuckPulse. |
| | Compare players `/compare` | Put any two skaters or two goalies, today's or all-time, side by side. |
| | Time machine `/time-machine` | Replay a player's season in another era, from today back to 1917. |
| How the model is doing | Track record `/track-record` | Check how PuckPulse's game predictions have done this season. |
| | Draft lottery `/draft-lottery` | See each team's chance at the first overall pick in the next NHL Draft. |
| Betting research (21+ note shown) | Bets `/bets` | Compare tonight's sportsbook lines with PuckPulse's fair odds. |
| | My bets `/my-bets` | Track the prices you tapped on Bets and see how they graded. |
| | Report card `/report-card` | See how PuckPulse's odds did against the sportsbooks. |

## No orphaned route

`ROUTE_MAP` in `navSections.js` classifies every route in `App.jsx`: section, Explore entry, detail page (with the section it is opened from), redirect (with its target), the one owner tool, or the fallback. `navSections.test.js` reads `App.jsx` and fails if a route is added without a classification, if a classified route no longer exists, or if an Explore link points to a missing route.

| Kind | Routes |
| --- | --- |
| Section | `/`, `/standings`, `/playoffs`, `/players`, `/news`, `/explore` |
| Explore | `/pickem`, `/compare`, `/time-machine`, `/track-record`, `/draft-lottery`, `/bets`, `/my-bets`, `/report-card` |
| Detail | `/games/:gameId`, `/tonight` (Scores); `/teams/:teamAbbrev` (Standings); `/players/:playerId` (Players) |
| Redirect | `/g/:gameId`, `/t/:teamAbbrev`, `/s/:day`, `/c/:pair`, `/tm/:spec`, `/v/:day`, `/leaderboard` |
| Owner tool (deliberately unlinked) | `/post-kit` |
| Fallback | `*` → `/` |

## Visual system

Defined in [`frontend/src/styles/system.css`](../frontend/src/styles/system.css) and [`frontend/src/components/ui/system.jsx`](../frontend/src/components/ui/system.jsx). The `--pp-*` color tokens are **aliases of the existing theme roles** in `theme.css`, so they follow light and dark mode and no current page changes color. The reference hex values in [`DESIGN_SYSTEM.md`](design/DESIGN_SYSTEM.md) were not adopted: that document says existing primitives stay authoritative until a reviewed PR adopts a token, and changing the palette would restyle every page.

| Part | What exists |
| --- | --- |
| Color | `--pp-bg`, `--pp-surface`, `--pp-rail`, `--pp-ink`, `--pp-dim`, `--pp-rule`, `--pp-ice`, `--pp-hot`, `--pp-gold` |
| Typography | `--pp-font-display` / `--pp-font-text`, sizes `--pp-text-xs` to `--pp-text-xl`; classes `.pp-eyebrow`, `.pp-heading`, `.pp-body`, `.pp-muted`, `.pp-num` (tabular numerals) |
| Spacing and shape | `--pp-space-1` to `--pp-space-5` (4–24px; 12–16px default gap), `--pp-radius` 14px, `--pp-tap` 44px minimum touch target |
| Cards | `<Card>`: a `section` with a heading, or one whole-card link with a visible focus ring. No nested card chrome. |
| State labels | `<StateLabel state>` for `upcoming`, `live`, `intermission`, `final`, `no-games`, `loading`, `error`, `unavailable`. Text always carries the meaning. `stateKey(game)` in `gameStatus.js` maps an NHL game to its state. |
| Progressive disclosure | `<Disclosure summary>`: a native `<details>` with a 44px summary row. |
| Betting copy | `<ResponsibleGamblingNote>`: 21+ and 1-800-GAMBLER. |
| Responsive patterns | `.pp-grid`: `repeat(auto-fill, minmax(min(100%, 260px), 1fr))`, so it is one column at 390px and never wider than the viewport. `.pp-stack` and `.pp-section` set `min-width: 0` so long content wraps instead of widening the page. Cards use `overflow-wrap: anywhere`. |

Explore is the first page built from these parts. Scores, Game Center, Tonight and the analytics pages adopt them as their own workstreams (PP-016, PP-019 to PP-023) touch them. This PR does not rewrite those pages.

## Checks

### Automated (run in this PR)

- `bash .verre/checks.sh`: backend tests, intelligence tests, frontend lint and frontend tests all pass, including the existing route, accessibility and page tests.
- New tests: `navSections.test.js` (six destinations, a one-sentence purpose for each, betting routes under Explore, every `App.jsx` route classified, no orphan), `TopNav.test.jsx` (desktop and phone show the same sections and highlight Explore on betting pages), `ExplorePage.test.jsx` (Bets, My bets and Report card links, responsible-gambling note, disclosure), `ui/system.test.jsx` (state labels, card, note, `stateKey`).

### Visual checks for dev

Codex checked the local production build of PR #462 at `4032e9c` on 2026-12-15 with Playwright and Chrome.
The browser used fixture responses, including a populated schedule and a sample Pick'em leaderboard.
This covers the candidate for dev. The hosted dev deployment still needs a smoke test after merge.

Both light and dark themes passed at 1280×900 and 390×844. The table reports document scroll width
in CSS pixels. All 24 layouts matched the viewport width and showed six navigation links.
Scores highlighted Scores. Explore and the four destinations opened from it highlighted Explore.
Clicks from Explore reached Bets, My bets, Report card and Pick'em. Explore and all three betting
pages displayed 21+ and 1-800-GAMBLER. The betting disclosure opened in all four Explore layouts.

| Page | Desktop light / dark | Mobile light / dark |
| --- | --- | --- |
| `/explore` | 1280 / 1280 | 390 / 390 |
| `/` (Scores) | 1280 / 1280 | 390 / 390 |
| `/bets` | 1280 / 1280 | 390 / 390 |
| `/my-bets` | 1280 / 1280 | 390 / 390 |
| `/report-card` | 1280 / 1280 | 390 / 390 |
| `/pickem` | 1280 / 1280 | 390 / 390 |
