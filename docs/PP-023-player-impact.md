# PP-023 Player impact exploration

**Route:** `/explore/player-impact` (listed on Explore under "Play and compare", and linked from each skater profile's Advanced (5-on-5) section as "Compare with league and team peers").
**Endpoint:** `GET /players/impact[?season=YYYYYYYY]` (`backend/api.py` `players_impact`).
**Calculations:** `backend/player_impact.py` only. The page formats numbers and picks words (`frontend/src/utils/playerImpact.js`) and calculates nothing.

## The question it answers

"Does his team get the better chances when he's on the ice, and does he create his own?" The page answers in plain language for one skater, then shows the two numbers behind the answer with their NHL positional percentile and team rank. It follows [`PLAYER_DNA_SPEC.md`](design/PLAYER_DNA_SPEC.md) items 1–3 and the "answer first, evidence second, raw detail third" principle in [`PRODUCT_VISION.md`](design/PRODUCT_VISION.md). Linemate splits, shot maps, the impact breakdown and the share card belong to PP-031 and are not built here.

## One calculation, two paths

```
player_advanced_stats ⨝ players ──► player_impact.build() ──► GET /players/impact ──► one row per skater
                                                                                  ├─► casual card (InsightCard)
                                                                                  └─► exact-values table (EvidenceTable)
```

- **Casual path.** Explore → Player impact. The default is the best qualifying forward by on-ice xG share, or `?player=` from a profile link. The page shows one plain sentence, then *Wins the chance battle* and *Creates his own chances* bars with "Better than N% of X NHL forwards" and "3rd of 14 PIT forwards". **See the exact numbers** focuses that player's row in the table and widens the filters if they hide it.
- **Advanced path.** The same page, under *The evidence*. It has definitions, sources and qualification rules in a native disclosure, position, team, sort and "Include small samples" filters, and a table of exact totals and rates. Choosing a name in the table loads that same row into the casual card.
- Both paths render the same row object. A test serves a share that disagrees with its own totals and checks that both paths show the served value (`PlayerImpactPage.test.jsx`, "displays the served values rather than recalculating them"). The player profile's existing percentile bars use the same `percentile`, `ixg_per_60` and `qualification_floor` functions (`api._percentile`, `api._ixg60`, `api._peer_stats`).

Filters live in the URL (`?group=D&team=PIT&sort=ixg60&all=1&player=…`), so a view can be shared or reloaded.

## Sources

| Field | Table column | Origin |
| --- | --- | --- |
| 5-on-5 seconds | `player_advanced_stats.icetime_seconds` | NHL stats API `skater/percentages` `timeOnIcePerGame5v5` (seconds per game, fractional, e.g. `930.426`) × `gamesPlayed`, rounded to the second by `ingest_advanced_stats.skater_stats`. Regular season (`gameTypeId=2`). |
| On-ice xGF, xGA | `xgoals_for`, `xgoals_against` | Sum of `player_game_5v5.onice_xgf` / `onice_xga`. These are PuckPulse xG (`xg_model.json`, version 1 when this was written) for every unblocked 5-on-5 shot for and against while the skater was on the ice per NHL shift charts (`ingest_xg.player_5v5`). |
| Individual xG | `individual_xgoals` | Sum of `player_game_5v5.ixg`, the PuckPulse xG of his own unblocked 5-on-5 shots. |
| Team, position, name | `players.team_abbrev`, `position_code` | Current NHL roster (`ingest_player_stats.py`). |
| As-of | `player_advanced_stats.updated_at` (latest) | The daily ingest run. |

## Definitions and qualification rules

| Measure | Formula | Unavailable when | Ranked when |
| --- | --- | --- | --- |
| **Five-on-five on-ice xG share** | `100 × xGF ÷ (xGF + xGA)` from the season totals | either total is missing, or `xGF + xGA = 0` | qualified, value present, and the rank rules below |
| **Individual xG per 60** | `ixG × 3600 ÷ 5-on-5 seconds` | ixG missing, or 0 (or missing) seconds | as above |
| **League positional percentile** | `100 × (below + ½ × ties) ÷ n` among qualifying skaters in the same group (forwards = C, L, R; defense = D) with a value | the skater doesn't qualify | `n ≥ 20` (`MIN_LEAGUE_PEERS`) |
| **Team rank** | `1 + (teammates with a higher value)` among qualifying skaters in the same group on his current team. Ties share the better rank and display as `T-2nd of 14`. Higher is better for both measures. | the skater doesn't qualify | `n ≥ 3` (`MIN_TEAM_PEERS`) |

- **Qualification floor.** At least ⅓ of the season's median 5-on-5 time over every skater with any 5-on-5 time (forwards and defense together; the upper median for an even count). This is the rule the profile page already used. The floor is served as `rules.floor_seconds` and shown in minutes on the page.
- **Small samples.** Below the floor, a skater keeps his values with a *Small sample* warning (`sample: "low_minutes"`). He gets no percentile or rank and is in no one else's peer group. With zero minutes (`sample: "no_minutes"`), rates are unavailable, never 0.
- **Goalies** are left out (`excluded.goalies`).
- **Seasons.** One season per response. A row from another season is dropped and counted (`excluded.other_season`) and never borrows time or totals. The page refuses a response whose season differs from the requested `?season=`.
- **Rounding.** The server returns unrounded values. The page rounds only for display: the casual card shows share to 1 dp and per-60 to 2 dp, and the table shows totals to 3 dp, share to 2 dp and per-60 to 3 dp. Percentiles display as whole-number ordinals.

## Response contract

```jsonc
{
  "season_id": 20262027, "as_of": "2026-12-21T09:30:00",
  "rules": { "floor_seconds": 7800, "floor_share_of_median": 0.333, "min_league_peers": 20, "min_team_peers": 3 },
  "groups": { "F": { "label": "forwards", "players": 520, "qualified": 434 }, "D": { … } },
  "excluded": { "other_season": 0, "goalies": 0 },
  "players": [{
    "player_id": 1, "name": "…", "team_abbrev": "PIT", "position_code": "R", "group": "F",
    "season_id": 20262027, "games_played": 32, "toi_seconds": 22920,
    "xgf": 15.123, "xga": 12.456, "ixg": 3.5, "qualified": true, "sample": "ok",
    "metrics": {
      "xg_share": { "value": 54.835, "league_percentile": 79.3, "league_peers": 434, "team_rank": 3, "team_tied": false, "team_peers": 14 },
      "ixg60":    { … }
    }
  }]
}
```

An empty `players` list means no 5-on-5 rows exist for the season. A database failure returns `503` with `{"detail": "Player impact numbers are unavailable right now."}`. The response is cached by `daily_cached` like the other daily-data endpoints.

## Limitations

- Regular season only. Playoff 5-on-5 is not ingested.
- **Traded players.** Season totals include every club he played for this season, but his team rank compares him with his *current* team. Splitting by team stint needs per-game team rows (`player_game_5v5.team_abbrev` exists), and that is left for PP-031.
- On-ice xGF/xGA cover only games with an NHL shift chart (`has_shifts`). Ice time comes from the NHL for every game, so a missing chart lowers both on-ice totals but leaves the share a ratio of what was observed. Individual xG doesn't need shifts.
- Per-game xG is rounded to 3 dp before it is summed and stored (`NUMERIC(8,3)`). Season TOI is rounded to the second. Everything after that is unrounded.
- The stored totals don't record which xG model version produced them.
- xG estimates chance quality. Neither number is a grade of the player. Linemates, opponents, zone starts and deployment all move them, and the page says so.

## States

| State | What the fan sees | Test |
| --- | --- | --- |
| Loading | `LOADING` label, "Loading 5-on-5 numbers" | `PlayerImpactPage.test.jsx` "shows a loading state…" |
| Unavailable (API/DB error) | `UNAVAILABLE` label, link to Players | "says the numbers are unavailable…"; backend `test_database_failure_is_unavailable` |
| Empty season | `NO DATA YET` label, "No 5-on-5 numbers yet" | "shows an empty state…"; backend `test_no_standings_season_is_empty` |
| Mismatched season | "Those numbers are for a different season" | "refuses to show another season's numbers…"; backend `test_mismatched_seasons_are_never_mixed_in` |
| Small sample / zero minutes | values kept, warning, no bars or ranks | "keeps a small sample's values…", "shows zero minutes as unavailable…"; backend `test_insufficient_sample_…`, `test_zero_minutes_…` |
| Ties | `T-5th of 14`; equal percentiles | "selects from the table… and shows ties"; backend `test_ties_share_a_team_rank…` |
| Unknown player / goalie link | note under the card | "says so when a linked player has no numbers" |

Reconciliation tests: `test_reconciles_from_unrounded_totals` (10.333 / 9.667 → 51.665%, displayed 51.7%, where rounding first would give 51.5%) and `test_known_totals_reconcile` (group counts plus exclusions equal the input rows, and every served value equals its formula applied to the totals served beside it).

## Design review against the prototype

The reference is `docs/design/prototypes/puckpulse-2.0.html` → Explore → Player DNA (Koivunen card), read from source at 390 × 844 and 1440 × 900 layout rules. It's a dated 2026–27 example. None of its data is used.

Kept from the prototype:
- the two headline numbers in the same order (on-ice xG share, then individual xG per 60)
- a percentile meter for each, with an "Nth percentile · NHL" and "3rd of 14 · PIT" line
- the 5-on-5 and minutes context line
- a short two-clause takeaway
- "How to read this card" as a native disclosure

Differences:
- **Layout.** No share-card art (portrait, number, branding, 4:5 frame, date footer). The card is a standard `pp-card`. The share card is PP-031.
- **Takeaway wording.** No named archetype title ("The quiet contributor"), because the spec forbids inferring a grade. The wording is generated from percentile bands (≥ 67 high, ≤ 33 low), and both clauses appear only when the evidence exists.
- **Bar label.** Percentile and eligible count. Ties receive half credit, so this differs from a strict count of peers beaten.
- **Scope.** No Linemates, Shot map, Impact (WAR parts) or Career tabs. These are PP-031 (and Career is already on the profile).
- **Added.** A league-wide filterable exact-values table, which the prototype doesn't show.

See [browser checks and captures](design/qa/PP-023/README.md). The tests use synthetic inputs. Physical-device testing and the deployed API remain unverified.

## Usability review (agent heuristic walkthrough, 2026-12-24)

This is not a test with fans. It's one walkthrough of the code, the CSS breakpoints and the rendered test DOM against the [`DESIGN_SYSTEM.md`](design/DESIGN_SYSTEM.md) review checklist. No browser rendering was possible in the agent run (see above).

| Check | Result |
| --- | --- |
| Can a casual fan start without knowing xG? | The plain-language summary leads. Neutral labels distinguish team chances from shots by the player. |
| A hardcore fan reaches exact data in one or two taps | Pass. One tap on *See the exact numbers*, or one tap to open the definitions. |
| Useful when data is delayed, missing or unavailable | Pass. Loading, unavailable, empty, mismatched-season, small-sample and zero-minute states are all covered. |
| Works at 390 px and 1440 px with keyboard and touch | Passed the offline Chrome walkthrough. The phone version puts full explanations under the definitions control. |
| Example values replaced by production data | Pass. The page reads only `/players/impact`. Prototype values are not used. |

**Next improvement:** replace the *Player* `<select>` with the existing type-ahead player search (`AllPlayerSearch`). With 400+ forwards in "All teams", scrolling a native list on a phone is likely the slowest step in the casual path. Measure it once events exist (PP-017 tracking gap 2) by counting picker changes per page view.
