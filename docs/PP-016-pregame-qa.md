# PP-016 pregame browser checks

On 2026-12-15, Codex tested PR #463's local production build in Chrome using
Playwright and offline fixtures. The two games, ratings, form and lineups
are test data. The results below cover the release candidate for `dev`.

| Viewport | Dark and light theme results | Document width |
| --- | --- | --- |
| 1280 × 900 | Switched from STL at SEA to BOS at FLA on Scores. The selected game, win bar and insight changed together. Also opened BOS at FLA on Tonight. | 1280 px |
| 390 × 844 | Tapped the BOS at FLA card on Scores. Tonight opened the corresponding game at `#game-2024020004` with its win bar and insight. | 390 px |

The away leader (STL) and home leader (FLA) each had ten games of data
against six for the opponent. Both headlines reported the correct windows
and identified the metric as expected goals. The breakdown opened with
Enter on desktop and a tap on mobile, then closed with Space. Lines opened
with a whole team. Switching to the home team and selecting Compare showed
both teams, each with four forward lines, three pairs and two goalies.
The document stayed within the viewport during these checks.

## Hosted dev follow-up

Pending deployment of this branch. On `dev`, repeat the two viewport checks
with an upcoming matchup. Check the breakdown against the live data and
exercise Lines when projections are available. Record the deployed commit
and results here. A missing projection does not verify the Compare layout.
