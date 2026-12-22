# Game Center specification

## Scope

Game Center is the game-day spine. It must make one selected game understandable before puck drop, during play and after the final. The accepted examples include the Devils–Sabres replay and other fixture data. Those values are demonstrations, not production content.

## Entry and responsive layout

### Desktop

- Keep the shared [scoreboard](NAVIGATION.md) visible beside Game Center across desktop tabs.
- Selecting an upcoming game keeps the matchup visible and opens its preview surface.
- Selecting a live or final game opens the existing interactive Game Center surface.
- The hero sits above the selected state. Supporting evidence remains beside or below it without hiding the primary score/state.

### Mobile

- Use a native sports-app flow. Compact cards remain scannable and stack in schedule order.
- Tapping an upcoming game opens its Game Center preview. Preserve existing Tonight deep links to that same preview. The selected game identity must survive when supporting betting or brief details are unavailable.
- Tapping a live or final card opens the Game Center page with the hero, state, insight and map in reading order.
- Do not require horizontal scrolling or hover. Keep controls touch-sized and preserve back navigation.

## State model

| State | Required content | Map behavior |
| --- | --- | --- |
| Upcoming | teams, records when available, `VS`, start time, venue, networks, win probability when available, What to watch, Game preview | no shot/danger map; show preview action |
| Live | teams, score, period/clock, venue, live network, current insight, map controls | show available live attempts and clear freshness state |
| Intermission | score, period intermission, last/current insight and next action | retain map and period context |
| Final | score, result, concise takeaway, evidence, recap/share and full Game Center | show shot map and danger map when available |
| No games | “No games scheduled today”, next puck drop or calm off-day action when available | no map |
| Loading | stable shell and loading message | no false zeros |
| Error | clear retry/unavailable message and whatever cached context is safe | never imply a complete map |
| Unavailable details | preserve game identity, state, time and preview route; label missing source | omit unsupported insight or metric |

## Pregame

The selected upcoming game shows one “What to watch” line of at most 25 words. It uses verified existing data such as recent form, rest, projected goalies or a matchup trend. “See the breakdown” reveals the supporting values, time window, source status and projected/confirmed label.

On desktop this belongs under the selected scoreboard hero. On mobile the compact card leads to the same game and insight in the upcoming Game Center state. This fan-facing block stays separate from the existing betting-oriented three-bullet brief.

The first robustness fix is required before polishing copy. The October 8, 2024 local replay found that a selected STL–SEA game could disappear when `/tonight` returned an empty or partial betting board. Use the schedule as the source of game identity and show an explicit unavailable-details state. This was six local browser cases, not a production-incidence claim.

## Live and final maps

- Keep Shot map and Danger map as explicit views.
- Keep period filtering, empty-net handling and selected-shot inspection where the data supports them.
- Pair every advanced view with one plain-language explanation and a link or disclosure for definitions.
- Use the existing NHL play-by-play and PuckPulse xG data paths. A new AI call is not required for the first implementation.
- Do not show a map before puck drop. Do not claim a complete map when coordinates or source data are missing.

## Lineups — accepted behavior

The default lineup view is one whole team at a time. It shows the complete available lineup together:

- four forward lines;
- three defensive pairs;
- starting and backup goalies;
- scratches and injury/status labels when available;
- source and projected/confirmed status.

The user can switch teams and enter Compare to see both teams' whole lineups in a deliberate comparison view. The whole-team default, team switch and Compare action supersede older designs that selected one individual unit at a time. Agents must not reintroduce the old unit-selector model unless a new approved decision changes this spec.

Lineups are progressive disclosure. Keep the whole-team scan useful first, then allow a fan to expand a line, pair or goalie for player detail. A missing lineup must preserve the matchup and label the source state rather than showing an empty team.

## Data contract and example boundary

Production implementation should use the existing schedule, box score, lineup, brief, shot-map and prediction paths. The backend `/games/{id}/win-probability` route in `backend/api.py` serves live/final game data. Pregame probability belongs to the scoreboard prediction returned for upcoming games, so the pregame win bar must not call the live/final endpoint or show a false zero while it loads. Prototype screenshots may show replayed Devils–Sabres or October 2024 values. They are visual examples only and must be replaced by the current API response in production. Tests should use fixtures that cover two upcoming games, partial details, empty schedules, live, final and unavailable maps.

## Acceptance checks

- A selected upcoming game remains selectable when its betting board is empty or contains a different subset of games.
- Desktop and 390px mobile show the same selected game identity and clear state.
- Upcoming has no shot/danger map. Live/final map availability follows the backend response.
- What to watch opens by keyboard and touch, names its source/status and never invents a value.
- Lineups default to one whole team with four lines, three pairs and goalies. Team switch and Compare work. No individual-unit default selector remains.
- Loading, error, unavailable details, no-games, live, intermission and final states are readable and tested.
- Existing frontend tests and affected backend tests pass. Visual QA records the `dev` build at desktop and mobile widths.
