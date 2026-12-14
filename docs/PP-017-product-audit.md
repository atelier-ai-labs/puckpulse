# PP-017 product audit and audience discovery

**Audit date:** 2026-12-13 (first draft) · **Reviewed:** 2026-12-14 against the `dev` checkout (commit `79aa879`)
**Baseline date:** 2026-12-14. Every usage number below is recorded as of this date, and none was available. See [Baseline](#baseline-as-of-2026-12-14).
**Scope:** read-only product and code audit. No product code, analytics, PP-011 cohort or production setting was changed, and nothing was posted externally.

## Summary

| Question | Answer |
| --- | --- |
| Audience | Casual and hardcore NHL fans who check games on game days. Bettors are an optional secondary audience, not the entry point ([`PRODUCT_VISION.md`](design/PRODUCT_VISION.md)). This audience is the owner's chosen direction and has not been validated with usage data. |
| First retention question | Does an enrolled browser that visits Scores or Game Center on an NHL game day return on a **different game day within 14 days**? PP-025 measures this separately from PP-011. |
| Baseline date | 2026-12-14. No usage counts were available. Only the events listed below exist. |
| Tracking gaps | No fan-first return signal. No events for selecting a game, opening a shot or danger map, using Game Center or opening a metric definition. Unfollow is not tracked. See [Tracking gaps](#tracking-gaps). |
| Smallest next product decision | Approve the PP-025 return measurement, with its thresholds and reading date, before PP-016 ships. While PP-016 is in progress, keep a selected game on Tonight when its betting board is missing. See [Smallest next decision](#smallest-next-decision). |
| Research | No independent research could be done in this review: web access was refused in the agent environment. The three public signals below were not re-checked. Evidence is **insufficient** to rank fan frustrations. |

## What exists

### Primary fan journeys

| Journey | Current path | Evidence in code | Product reading |
| --- | --- | --- | --- |
| Find tonight's games | `/` → `Scoreboard` → selected game | [`App.jsx`](../frontend/src/App.jsx), [`ScoresPage.jsx`](../frontend/src/pages/ScoresPage.jsx) lines 58–88, [`Scoreboard.jsx`](../frontend/src/components/Scoreboard.jsx) | This is the strongest candidate for the daily entry point. It has upcoming, live, final and empty-day states. Today's Scores page also stacks Pick'em, Swing of the Night, My Team and Top Headlines below the board. |
| Pregame research | `/` → upcoming card → `/tonight#game-{id}` (`Scoreboard.jsx` line 160) | [`TonightPage.jsx`](../frontend/src/pages/TonightPage.jsx), [`GamePreview.jsx`](../frontend/src/components/GamePreview.jsx) | Tonight has goalies, injuries, travel, form, odds and the pregame brief bullets (`TonightPage.jsx` lines 68–73, from `brief` in `api.py` `/tonight` line 2130). The game page preview shows the same brief again (`PregameBrief`, `GamePreview.jsx` line 167), and lineups (`GameLineups`, line 213) appear only there. |
| Understand a game | `/games/:gameId` → box score, `ShotMap`, `WinProbability` | [`GamePage.jsx`](../frontend/src/pages/GamePage.jsx) lines 427, 449–466, [`ShotMap.jsx`](../frontend/src/components/ShotMap.jsx) | Real NHL play-by-play feeds the shot and danger views. What's missing is a plain-language explanation. |
| Follow a team | `/standings` or Scores team picker → follow → `MyTeamCard` on Scores | [`useFavoriteTeam.js`](../frontend/src/hooks/useFavoriteTeam.js), [`MyTeamCard.jsx`](../frontend/src/components/MyTeamCard.jsx), [`GoalAlerts.jsx`](../frontend/src/components/GoalAlerts.jsx) | Following is stored in the browser, with a limit of five teams. It works as infrastructure, but there is no measured favorite-team home yet. |
| Explore player evidence | `/players` → `/players/:playerId` → `Compare` / `Time machine` links (`PlayerPanel.jsx` lines 280–281) | [`LeaderboardPage.jsx`](../frontend/src/pages/LeaderboardPage.jsx), [`PlayerPage.jsx`](../frontend/src/pages/PlayerPage.jsx), [`ComparePage.jsx`](../frontend/src/pages/ComparePage.jsx), [`TimeMachinePage.jsx`](../frontend/src/pages/TimeMachinePage.jsx) | This gives curious fans a lot of depth. Compare and Time machine are reached only from a player page or a share link. |
| Play and share | `/pickem`, `ShareButton`, share redirects | [`PickemPage.jsx`](../frontend/src/pages/PickemPage.jsx), [`ShareButton.jsx`](../frontend/src/components/ShareButton.jsx), [`App.jsx`](../frontend/src/App.jsx) lines 35–60, 260–267 | These can create return and discovery loops. The owner controls posting. |

### Routes and navigation

The desktop header ([`TopNav.jsx`](../frontend/src/components/TopNav.jsx)) and the phone tab bar ([`TabBar.jsx`](../frontend/src/components/TabBar.jsx)) show the same six sections from [`navSections.js`](../frontend/src/components/navSections.js): **Scores, Bets, Standings, Playoffs, Players, News**. Desktop also has a Pick'em link. On phones, Pick'em has no tab: it is reached through `PickemCard` on Scores, and `sectionFor` highlights Scores while it is open.

| Section | Routes (`App.jsx` lines 216–270) |
| --- | --- |
| Scores | `/`, `/games/:gameId`, `/tonight` (`?for=bet` / `?for=lineup` PP-011 framings), `/pickem`, `/post-kit`, share redirects `/g/:gameId`, `/s/:day`, `/c/:pair`, `/tm/:spec` |
| Bets | `/bets`, `/my-bets`, `/report-card`, live share route `/v/:day` (Value of the Night; SPA redirect → `/bets`) |
| Standings | `/standings`, `/teams/:teamAbbrev`, `/t/:teamAbbrev` |
| Playoffs | `/playoffs`, `/track-record`, `/draft-lottery` |
| Players | `/players`, `/players/:playerId`, `/compare`, `/time-machine`, legacy `/leaderboard` → `/players` |
| News | `/news` (headlines, injuries, fantasy and transactions views) |
| — | `*` → `/` |

There is also a global AI chat, `IntelligencePanel` (`App.jsx` line 212), on every page.

There is one contradiction in the code. [`seo/site.js`](../frontend/src/seo/site.js) keeps `/bets` out of the sitemap because "launch leads with non-betting pages", but **Bets is the second tab in primary navigation** on both desktop and phone.

## Data and capability map

| Capability | Current source and code | Known limitation |
| --- | --- | --- |
| Schedule, game state, box score, play-by-play | [`backend/nhl_games.py`](../backend/nhl_games.py), [`backend/api.py`](../backend/api.py) `/games/date/{game_date}`, `/games/{id}/boxscore` | Freshness and missing-game behavior need fixture coverage for every user-facing state. |
| Shot and danger maps | `api.py` `/games/{id}/shot-map`, [`ShotMap.jsx`](../frontend/src/components/ShotMap.jsx), [`dangerMap.js`](../frontend/src/utils/dangerMap.js) | xG comes from PuckPulse's own model. Its definition and limitations are not shown where the map is used. |
| Win probability and season simulation | [`backend/win_probability.py`](../backend/win_probability.py), [`backend/game_predictions.py`](../backend/game_predictions.py), [`seasonSim.js`](../frontend/src/utils/seasonSim.js) | The market blend and model accuracy are separate product questions. |
| Pregame facts and brief | [`backend/tonight.py`](../backend/tonight.py), `api.py` `/tonight` (lines 2063–2074), [`backend/pregame_briefs.py`](../backend/pregame_briefs.py), [`PregameBrief.jsx`](../frontend/src/components/PregameBrief.jsx) | `/tonight` is built from the betting board and returns `{"games": {}}` when the board is empty (gap 1). The brief copy is written for betting research. |
| Standings, teams, players | [`backend/ingest_standings.py`](../backend/ingest_standings.py), [`backend/nhl_players.py`](../backend/nhl_players.py), `api.py` | The depth is there, but the path from a headline insight to its detail page is weak. |
| News, injuries, transactions, fantasy | [`backend/news.py`](../backend/news.py), `/news`, `/injuries`, `/transactions`, `/fantasy` | Freshness and user value can't be judged without runtime metrics. |
| Feedback and alerts | [`FeedbackForm.jsx`](../frontend/src/components/FeedbackForm.jsx) (footer), [`backend/feedback.py`](../backend/feedback.py), [`push.js`](../frontend/src/utils/push.js) | Feedback rows can only be inserted by the API. The owner reads them with `feedback.py`. No counts were available to this review. |

## Feature classification

Each verdict is about how prominent a feature is and what to do with it next. **No code is changed by this audit.** Any retirement needs owner approval after a usage and dependency review.

| Feature | Verdict | Code evidence | Reason |
| --- | --- | --- | --- |
| Scores board with game states | **Keep** | `ScoresPage.jsx` line 70, `Scoreboard.jsx` | This is the daily entry point and the anchor for the game-day loop in the vision. |
| Shot and danger maps | **Keep** | `GamePage.jsx` line 427, `ShotMap.jsx`, `dangerMap.js` | Real play-by-play makes them PuckPulse's most distinctive evidence. |
| Win probability chart | **Keep** | `GamePage.jsx` line 466, `win_probability.py` | It is core to the live story. |
| Standings and team pages | **Keep** | `StandingsPage.jsx`, `RosterPage.jsx` → `RosterPanel.jsx` | This is basic fan reference material, and it is in the sitemap. |
| Player leaderboard and player page | **Keep** | `LeaderboardPage.jsx`, `PlayerPage.jsx` | It is the hardcore-fan evidence path that PP-023 builds on. |
| Feedback form | **Keep** | `SiteFooter.jsx` line 45, `api.py` `/feedback` | It is the only direct qualitative signal and is free. |
| Share buttons and share redirects | **Keep** | `ShareButton.jsx`, `App.jsx` lines 260–267 | They power discovery loops for PP-024, and the owner controls posting. |
| Favorite teams, `MyTeamCard`, goal alerts | **Improve** | `useFavoriteTeam.js`, `ScoresPage.jsx` line 74, `MyTeamCard.jsx` line 292 | These are the foundation for a return loop, but unfollow is not tracked and there is no measured favorite-team home (PP-022). |
| Tonight page (pregame facts) | **Improve** | `TonightPage.jsx` lines 111–113, `api.py` lines 2073–2074 | It holds valuable facts, but a game is dropped when its betting board is missing (gap 1). |
| Pregame brief and lineups on game preview | **Combine** | `GamePreview.jsx` lines 167, 213; `TonightPage.jsx` lines 68–73 | The brief already appears on both Tonight and the game preview, while lineups appear only on the game preview. One pregame source of truth is needed (PP-016): don't add the brief to Tonight again, and decide whether its betting-focused copy belongs in the fan-first pregame view. |
| Tonight + game page + Scores selection | **Combine** | `Scoreboard.jsx` line 160, `TonightPage.jsx`, `GamePage.jsx` | A pregame, live and postgame thread for one game is split across three surfaces (gap 3). |
| Stat glossary and abbreviations | **Improve** | `StatGlossary.jsx` and `StatAbbr.jsx`, used on Standings, Playoffs and GamePage, but not inside `ShotMap.jsx` | Definitions exist but not where xG and danger are shown (gap 4). |
| Global AI chat (`IntelligencePanel`) | **Improve** | `App.jsx` line 212; events `ai-panel-open`, `ai-question`, `ai-busy` | It is tracked, but whether it helps fans understand a game is unknown. The roadmap already asks to compare open versus question counts (ROADMAP.md, 2026-11-18 review row). |
| Pick'em | **Keep** | `PickemPage.jsx`, `ScoresPage.jsx` line 71, `GamePick.jsx` | It is a tracked return mechanic (`pickem-join`, `pickem-pick`). Its prominence is for PP-018 to decide. |
| Swing of the Night | **Keep** | `ScoresPage.jsx` line 72, `SwingOfTheNight.jsx`, `share-swing` | It is a ready-made "story behind the score" insight. |
| Compare and Time machine | **Keep** | `PlayerPanel.jsx` lines 280–281, `share-compare`, `share-time-machine` | They are progressive disclosure from a player page, which matches the "evidence second" principle. |
| News (headlines, digest, injuries, fantasy) | **Combine** | `NewsPage.jsx` lines 62–93, `TopHeadlines` on Scores line 88 | Headlines appear on both Scores and News. Injuries matter most inside the pregame view. No usage data was available. |
| Playoff odds and season simulator | **Keep** | `PlayoffsPage.jsx`, `SeasonSimulator.jsx` (team page), `odds-why`, `season-sim` | This is fan-facing model output, and it is tracked. |
| Track record, report card, draft lottery | **Hide** (as now: not in primary navigation) | Reached only by in-page links: `PlayoffsPage.jsx` lines 161, 257; `BetsPage.jsx` line 155; `GamePreview.jsx` line 97 | These are trust and specialist pages. Keep them reachable but secondary. |
| Bets, My bets, Value of the Night | **Hide** from primary navigation (proposal for PP-018) | `navSections.js` `SECTIONS[1]`; `seo/site.js` marks `/bets` and `/my-bets` `index: false` | The vision says betting is optional research and not the entry point. The sitemap already treats it that way, but the nav makes it the second tab. Keep the routes, responsible-gambling copy and shared links. |
| Post kit | **Hide** (as now) | `/post-kit` is not linked anywhere in `frontend/src`. Actions need `creatorKey` (`PostKitPage.jsx`) | It is an owner tool, not a fan feature. |
| Legacy redirect `/leaderboard` | **Keep** (redirect only) | `App.jsx` lines 268–269 | It preserves old shared links at no cost. |
| Value of the Night share route `/v/:day` | **Keep** (live share route, not legacy) | `ValueOfTheNight.jsx` line 74 creates `/v/{date}` share links daily; `frontend/public/staticwebapp.config.json` lines 33–34 rewrite `/v/*` to `/api/share` for link-preview cards (`api.py` line 2165); `App.jsx` line 267 sends in-app visits to `/bets` | Shared Value of the Night links depend on it for their preview cards. Hiding Bets in PP-018 must keep this route and its rewrite. |
| PP-011 tagged Tonight framings | **Keep unchanged** | `tonightTest.js`, `useTonightReturn.js` | This is an ongoing measurement. Changing cohorts is out of scope. |
| Anything to **retire** | None | — | A read-only audit has no usage evidence to justify removing anything. |

## Baseline as of 2026-12-14

PuckPulse uses Umami Cloud (free Hobby plan; [`analytics.js`](../frontend/src/utils/analytics.js), `docs/LEARNING.md`). Page views, including in-app route changes, are recorded automatically. Neither the Umami dashboard nor any exported count is in the repository or available to this review.

| Metric | Measurable today? | How | Value on 2026-12-14 |
| --- | --- | --- | --- |
| Visits / page views by route | Yes | Umami automatic page views | **Unavailable** (no dashboard access in this review) |
| Returning visitors (general) | Not reliably | Umami is cookieless, so it has no dedicated in-app return event for untagged visitors | **Not measured** |
| Returning visitors (PP-011 tagged groups only) | Yes, tagged groups only | `tonight-arrive` / `tonight-return` (`tonightTest.js` lines 45, 73) | **Unavailable.** The PP-011 post log and result in [`PP-011-audience-test.md`](PP-011-audience-test.md) are empty. |
| Game-day visits | Partly | Page views can be matched to the schedule by hand. No event marks a game-day visit. | **Not measured** |
| Meaningful interactions | Yes, for the events below | Umami custom events | **Unavailable** |

These explicit events exist in `frontend/src` (checked with a source search):

- `follow-team`: on follow and on making a new team the main team (`useFavoriteTeam.js` lines 70, 78)
- `goal-alerts-on` (`push.js` line 141)
- `feedback` (`FeedbackForm.jsx` line 45)
- `pickem-join`, `pickem-rename`, `pickem-pick` (`PickemPage.jsx`, `GamePick.jsx`)
- `tonight-arrive`, `tonight-return`, `tonight-game-open` (PP-011, `tonightTest.js`)
- `ai-panel-open`, `ai-question`, `ai-busy` (`IntelligencePanel.jsx`)
- `odds-why` (`PlayoffsPage.jsx` line 107)
- `season-sim` (`SeasonSimulator.jsx` line 127)
- `share-game`, `share-compare`, `share-time-machine`, `share-swing`, `share-value` (`ShareButton.jsx` line 47 and its callers)
- `installed-app-open`, `app-installed` (`main.jsx` lines 42–44)

Do not infer any count from source code. To record real numbers, the owner reads Umami for a stated window and adds them here with their date. That is not done in this PR.

## Tracking gaps

1. There is no fan-first return event. Return is tracked only for the PP-011 tagged groups. PP-025 must add separate storage and event names.
2. There is no event for selecting a game on the scoreboard, opening a shot or danger map, changing the map's period or filter, or opening a metric definition. These are candidate events, not baseline metrics.
3. Unfollowing a team is not tracked (`useFavoriteTeam.js` `unfollow`), so net following can't be measured.
4. Nothing records when Tonight shows a game list missing scheduled games, or "No games tonight" on a game day (gap 1).
5. No usage numbers are stored in the repository, so every baseline value depends on someone reading Umami by hand.

## Evidence signals (research)

**Status: insufficient evidence.** Raye's public-source research was not available to this review, and the agent's web fetch and web search were refused in this environment. The three links below were supplied with the first draft. This review did not re-open or check them. They are leads, not findings.

- [NHL App reviews (App Store)](https://apps.apple.com/us/app/nhl/id465092669?platform=ipad&see-all=reviews): reported to value upcoming players, goalies and schedule information, and to flag concerns about roster reliability.
- [r/hockey discussion](https://www.reddit.com/r/hockey/comments/1oa5nfd/): reported to ask why xG is shown as a percentage, which suggests it needs a plain definition where it is used.
- [r/nhl discussion](https://www.reddit.com/r/nhl/comments/1gdmh78/): reported to describe hunting manually for team statistics, which suggests an "answer first, evidence second" team path.

These do not establish audience size, competitor performance or willingness to pay. Before any of them is used to rank work, Raye should verify them and add at least two more independent free sources per frustration.

## Prioritized gaps (at most five)

1. **A selected pregame game can disappear from Tonight.** `TonightPage.jsx` lines 111–113 keep only scheduled games that have a betting board. `api.py` lines 2073–2074 return `{"games": {}}` when the board is empty. Tapping an upcoming game on the Scores board (`Scoreboard.jsx` line 160) can therefore end in "No games tonight", or the game can silently be missing. This was confirmed by reading the code. The first draft also reports six local replay cases (390px and 1150px Chrome, October 8, 2024 schedule, STL at SEA). This review did not re-run them. PP-016 should use the schedule as the source of truth for which games exist and show missing details explicitly.
2. **The first job is unclear.** Six top-level sections mix scores, betting, models, players and news, and Bets is the second tab despite the vision. Keep the routes and simplify the entry around the game-day loop (PP-018).
3. **Pregame, live and postgame are separate experiences.** The Scoreboard has the game states, Tonight has the facts and the brief, and GamePage repeats the brief and adds lineups and maps. The thread between them is thin (PP-016, PP-019, PP-020).
4. **Advanced metrics need a translation layer.** xG, danger and win probability are displayed, but `ShotMap.jsx` doesn't use the existing `StatGlossary` or `StatAbbr`, and no event records whether an explanation helped (PP-019).
5. **There is no fan-first retention signal.** Following, alerts and Pick'em exist, but the only return measurement covers PP-011's tagged groups (PP-025, then PP-022).

**Deferred until the first retention question is answered:** News consolidation, the value of the AI chat, Pick'em prominence, the visibility of season models and the draft lottery, installed-app behavior, data-freshness messaging for news and injuries, retiring any route, and any bettor-focused or paid experience.

## Smallest next decision

**Decision for the owner:** approve PP-025 as the first experiment before judging PP-016. The decision rule in [`ROADMAP.md`](../ROADMAP.md) requires every threshold to be a number and the reading to have a set date. Proposed values for PP-025's work order, to be confirmed by the owner (this audit does not decide them):

- **Enrollment:** a browser's first Scores or Game Center visit on an NHL game day, for 14 calendar days from launch. PP-011 tagged browsers are excluded.
- **Return:** a visit on a *different* game day within 14 days of enrollment.
- **Sample floor:** n ≥ 30 enrolled browsers. Below that, report "insufficient evidence".
- **Reading date:** 28 days after launch (14 days of enrollment plus 14 days of follow-up). The owner writes the calendar date into PP-025 when approving the launch.
- **What would count:** the first reading is the baseline. For a later change to count as an improvement, its return rate must beat this baseline by at least 10 percentage points with n ≥ 30 in each group, matching the margin and sample floor in PP-011's rule.

The first product change after that is the smallest fix in gap 1. In PP-016, keep a selected game on Tonight when its board or details are missing, and show an explicit "details unavailable" state. Do not change navigation or the visual foundations (PP-018) until this classification and baseline have been reviewed by the owner.

## Validation

- Routes checked against `App.jsx` (lines 216–270), `navSections.js`, `TopNav.jsx` and `TabBar.jsx`.
- Inbound links to secondary routes checked with a source search (`/post-kit` has none; `/compare` and `/time-machine` are linked only from `PlayerPanel.jsx`).
- Endpoints checked against `backend/api.py`, including `/tonight` (lines 2063–2074) and `/feedback`.
- Event list checked with a source search for `track(` under `frontend/src`, excluding tests. `BetsPage.jsx` has a local `track` helper for its price buttons that does not send analytics events.
- Not verified: Umami counts, production incidence, the first draft's six browser replay cases, and every external research link.
