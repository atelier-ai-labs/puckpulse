# PP-017 product audit and audience discovery

**Audit date:** 2026-12-13
**Branch reviewed:** `dev` checkout
**Scope:** read-only product and code audit. No external posting, user research enrollment, roadmap state change or production change was performed.

## Decision this audit supports

PuckPulse should help casual and hardcore hockey fans understand the story behind the score. A casual fan needs a useful answer quickly. A curious fan should be able to open the underlying shot, expected-goal, probability or player evidence without learning a new vocabulary first. Betting remains an optional use of the analysis.

This document is a code baseline. It does not claim that a route is popular or that a user segment has been validated. Umami counts and a reliable returning-visitor baseline were unavailable in this checkout.

## What exists

### Primary fan journeys

| Journey | Current path | Evidence in code | Product reading |
| --- | --- | --- | --- |
| Find tonight's games | `/` → `Scoreboard` → selected game | [`App.jsx`](../frontend/src/App.jsx), [`Scoreboard.jsx`](../frontend/src/components/Scoreboard.jsx) | The strongest candidate for the daily entry point. It has upcoming, live, final and empty-day states. |
| Pregame research | `/` → upcoming card → `/tonight#game-{id}` | [`Scoreboard.jsx`](../frontend/src/components/Scoreboard.jsx), [`TonightPage.jsx`](../frontend/src/pages/TonightPage.jsx) | Existing facts include goalies, injuries, travel, form and odds. The pregame brief is a separate data path. |
| Understand a finished game | `/` or `/games/:gameId` → box score and `ShotMap` | [`GamePage.jsx`](../frontend/src/pages/GamePage.jsx), [`ShotMap.jsx`](../frontend/src/components/ShotMap.jsx) | Real NHL play-by-play supports shot and danger views. The explanatory layer is the main opportunity. |
| Follow a team | `/standings` → `/teams/:teamAbbrev` → follow | [`useFavoriteTeam.js`](../frontend/src/hooks/useFavoriteTeam.js), [`RosterPage.jsx`](../frontend/src/pages/RosterPage.jsx), [`MyTeamCard.jsx`](../frontend/src/components/MyTeamCard.jsx) | Following is local-browser state with a five-team limit. It is useful infrastructure, but not yet a clear home experience. |
| Explore player evidence | `/players` → `/players/:playerId` → `/compare` or `/time-machine` | [`LeaderboardPage.jsx`](../frontend/src/pages/LeaderboardPage.jsx), [`PlayerPage.jsx`](../frontend/src/pages/PlayerPage.jsx), [`ComparePage.jsx`](../frontend/src/pages/ComparePage.jsx), [`TimeMachinePage.jsx`](../frontend/src/pages/TimeMachinePage.jsx) | Strong depth for curious fans. The route grouping and definitions need a simpler entry path. |
| Play and share | `/pickem`, share redirects and `ShareButton` | [`PickemPage.jsx`](../frontend/src/pages/PickemPage.jsx), [`ShareButton.jsx`](../frontend/src/components/ShareButton.jsx), [`App.jsx`](../frontend/src/App.jsx) | Pick'em and share cards can create return and discovery loops. The owner still controls posting. |

### All application routes, grouped by current navigation

The desktop and mobile navigation are the same six sections in [`navSections.js`](../frontend/src/components/navSections.js). Detail routes are assigned to those sections by `sectionFor`. Pick'em is an additional desktop link and a phone tab destination under Scores.

**Scores and game day**

- `/` — scores and selected Game Center
- `/games/:gameId` — full game page, box score, preview, lineups, shot map and related insights
- `/tonight` — pregame facts for each game, with `?for=bet` and `?for=lineup` campaign framings
- `/pickem` — pick'em join, picks, rename and leaderboard
- `/g/:gameId`, `/s/:day`, `/c/:pair`, `/tm/:spec` — share redirects implemented alongside the route table in [`App.jsx`](../frontend/src/App.jsx)

**Betting and prediction records**

- `/bets` — market board, fair odds, value and betting research
- `/my-bets` — tracked bets and closing-line value
- `/report-card` — prediction record
- `/v/:day` — legacy value link redirected to `/bets`

**Standings and teams**

- `/standings` — searchable, sortable standings and playoff odds
- `/teams/:teamAbbrev` — roster and team details
- `/t/:teamAbbrev` — shared team redirect

**Playoffs and season models**

- `/playoffs` — playoff odds and historical movement
- `/track-record` — prediction track record
- `/draft-lottery` — draft lottery model

**Players and exploration**

- `/players` — player leaderboard
- `/players/:playerId` — player detail
- `/compare` — player comparison
- `/time-machine` — player season comparison
- `/leaderboard` — legacy redirect to `/players`

**News and creator tools**

- `/news` — headlines, injuries, fantasy and transactions
- `/post-kit` — owner-facing post draft and share kit
- `*` — redirects to `/`

The route list is implementation evidence, not a recommendation to expose every route in primary navigation.

## Data and capability map

| Capability | Current source and code | Known limitation |
| --- | --- | --- |
| Schedule, game state, box score, play-by-play | [`backend/nhl_games.py`](../backend/nhl_games.py), [`backend/api.py`](../backend/api.py) routes `/games/date/{game_date}`, `/games/{id}/boxscore` | Freshness and missing-game behavior need fixture coverage for every user-facing state. |
| Shot and danger maps | [`backend/api.py`](../backend/api.py) `/games/{id}/shot-map`, [`frontend/src/components/ShotMap.jsx`](../frontend/src/components/ShotMap.jsx), [`frontend/src/utils/dangerMap.js`](../frontend/src/utils/dangerMap.js) | xG is PuckPulse's model output. Definitions and rink/source limitations need to be visible at the point of use. |
| Win probability and season simulation | [`backend/win_probability.py`](../backend/win_probability.py), [`backend/game_predictions.py`](../backend/game_predictions.py), [`frontend/src/utils/seasonSim.js`](../frontend/src/utils/seasonSim.js) | The market blend and model performance remain separate product questions. |
| Pregame facts and brief | [`backend/tonight.py`](../backend/tonight.py), [`backend/pregame_briefs.py`](../backend/pregame_briefs.py), [`frontend/src/pages/TonightPage.jsx`](../frontend/src/pages/TonightPage.jsx), [`frontend/src/components/PregameBrief.jsx`](../frontend/src/components/PregameBrief.jsx) | Brief copy is currently written for a betting research app. It should remain separate while fan-first copy is tested. |
| Standings, teams and players | [`backend/ingest_standings.py`](../backend/ingest_standings.py), [`backend/nhl_players.py`](../backend/nhl_players.py), [`backend/api.py`](../backend/api.py) | The site has depth, but the relationship between a headline insight and the relevant detail page is weak. |
| News, injuries, transactions and fantasy | [`backend/news.py`](../backend/news.py), `/news`, `/injuries`, `/transactions`, `/fantasy` | The audit cannot establish freshness or user value without runtime metrics. |
| Feedback and notifications | [`frontend/src/components/FeedbackForm.jsx`](../frontend/src/components/FeedbackForm.jsx), [`backend/feedback.py`](../backend/feedback.py), [`frontend/src/utils/push.js`](../frontend/src/utils/push.js) | Feedback submission and opt-in goal alerts exist. Their rates are unavailable here. |

## Analytics baseline

Page views are automatic through the Umami tracker described in [`analytics.js`](../frontend/src/utils/analytics.js). Explicit event coverage found in code includes:

- `follow-team`
- `goal-alerts-on`
- `feedback`
- `pickem-join`, `pickem-rename`, `pickem-pick`
- `tonight-arrive`, `tonight-return`, `tonight-game-open`
- `ai-panel-open`, `ai-question`, `ai-busy`
- `odds-why`
- `season-sim`
- share events from [`ShareButton.jsx`](../frontend/src/components/ShareButton.jsx)
- `installed-app-open`, `app-installed`

The current code does not give this audit a dedicated event for selecting a scoreboard game, opening a shot or danger map, expanding a pregame insight, or opening a postgame takeaway. Those are candidate events, not baseline metrics. `PP-011` already has a tagged `bet`/`lineup` return test in [`tonightTest.js`](../frontend/src/utils/tonightTest.js). A fan-first return study must use separate storage and event names.

**Unavailable on 2026-12-13:** Umami dashboard counts, unique visitors, return rates, event rates, campaign sample sizes, route-level latency and production error rates. Do not infer them from source code.

## Evidence signals to validate

These are anecdotal signals supplied for follow-up research, not findings established by this audit.

- [An NHL App review](https://apps.apple.com/us/app/nhl/id465092669?platform=ipad&see-all=reviews) values upcoming players, goalies and schedule information while flagging roster reliability as a concern.
- [A hockey discussion](https://www.reddit.com/r/hockey/comments/1oa5nfd/) asks why xG is expressed as a percentage, suggesting that the metric needs a plain-language definition at the point of use.
- [Another discussion](https://www.reddit.com/r/nhl/comments/1gdmh78/) describes manually finding team statistics, suggesting a useful “answer first, evidence second” team path.

They support testing clarity and data freshness. They do not establish audience size, competitor performance or willingness to pay, and they are not current production metrics.

## Prioritized gaps

1. **The selected pregame game can disappear when details are incomplete.** A verified local replay found that Chrome at 390px and 1150px, using the `dev` build and an October 8, 2024 schedule, rendered “No games tonight” for selected STL at SEA when `/tonight` returned `games: {}`. When the response contained only Boston, the selected STL–SEA game was silently absent. With its board present, it opened normally. Six cases were tested. This is a fixture finding, not a production-incidence claim. `Scoreboard.jsx` → `TonightPage.jsx` (the game filter around lines 108–144) currently depends on the board response, while [`backend/api.py`](../backend/api.py) around lines 2063–2075 returns `{}` when the betting board is empty. PP-016 should use the schedule as the source of game identity and show missing details explicitly.
2. **The first job is unclear.** Six top-level sections expose a mix of scores, betting, news, models, players and tools. Keep the routes, but simplify the entry story around the game-day loop.
3. **Pregame, live and postgame are separate experiences.** The Scoreboard has the state machine, Tonight has the facts and GamePage has the maps, but the user-facing thread between them is thin.
4. **Advanced metrics need a translation layer.** xG, danger and win probability are available, yet the code does not show a shared definition or an event for learning from an explanation.
5. **Favorite-team state and retention evidence lack a measured destination.** Browser-local following, alerts and campaign returns exist, but there is no clearly measured favorite-team home journey or core Game Center insight return signal.

All gaps beyond these five are deferred until the first retention question is answered.

## Smallest next decision

The first retention question is testable: does an enrolled browser return within 14 days on a different game day? Measure that in PP-025 with separate storage and event names before judging PP-016. For the product itself, build one fan-facing pregame “What to watch” insight on `dev`, using the schedule as the source of game identity and the current compact-card path to Tonight. The first small fix should preserve a selected game when its betting board or supporting details are missing, with an explicit unavailable-details state. Before changing navigation or visual foundations, verify the PP-017 classification and baseline. If the insight is understandable on desktop and 390px mobile and produces a measurable open signal, proceed to the live explainer. If evidence is missing or the interaction is ignored, revise the copy and data path before adding another feature.

## Audit outcome

- **Keep:** Scores/Game Center, shot and danger maps, standings, player/team evidence, Pick'em, favorite-team and alert foundations, feedback, share infrastructure, and optional betting research.
- **Improve:** Pregame-to-live-to-postgame continuity, metric explanations, team/player discovery, mobile hierarchy, data freshness messaging and event coverage.
- **Combine:** The visible game-day entry points into one Scores → Tonight/Game Center journey. Keep underlying routes and shared links working.
- **Hide:** Specialized model and creator tools from primary navigation until a user journey needs them.
- **Retire:** Nothing from this read-only audit. Any retirement requires owner approval after usage and dependency review.

## Validation

- Route inventory checked against [`App.jsx`](../frontend/src/App.jsx) and [`navSections.js`](../frontend/src/components/navSections.js).
- Capability and endpoint inventory checked against [`backend/api.py`](../backend/api.py) and the referenced frontend components.
- Explicit event inventory checked with source search under `frontend/src`.
- Six local browser cases used replayed data. No production incidence or usage counts were verified. Metrics requiring Umami access remain marked unavailable.
