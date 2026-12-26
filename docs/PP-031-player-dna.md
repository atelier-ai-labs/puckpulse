# PP-031 Player DNA

**Route:** `/explore/player-impact?player=<id>&season=<id>&view=linemates|shots|impact|career`. Reached from Explore ("Player DNA") and from a skater's profile ("Open Player DNA"). It extends the [PP-023](PP-023-player-impact.md) page.

## Data path

```
war.py (nightly) ──► war_v2_games: every game's 5-on-5 stints ─┐
ingest_xg.py ──► team_game_5v5: attempts by play-by-play ──────┴► ingest_player_dna.py ──► player_linemates ─┐
NHL play-by-play, once per game ────────────────────────────────► ingest_player_dna.py ──► player_shots_5v5 ─┴► GET /players/{id}/dna
player_season_history, player_war ───────────────────────────────────────────────────────────────────────────► GET /players/{id} (existing)
```

`GET /players/impact` and `GET /players/{id}` are unchanged. For each selected player the page makes one `/dna` request and one `/players/{id}` request, both as soon as he's shown. The hero uses the second for his portrait, number, club logo, season totals and WAR, and Impact and Career reuse that response. The 5-on-5 numbers don't wait for it. The portrait, number and logo appear only when his club matches the one on screen, and the totals and WAR only when the season matches. The browser never requests individual games. The local `~/.cache/puckpulse` cache isn't used.

## Linemate splits

One teammate's on-ice xG share (100 × xGF ÷ (xGF + xGA)) with the selected player, next to that same teammate's share without him, over the same games. The selected player's own time without the teammate is in neither half.

| Check | Rule |
| --- | --- |
| Game and season | Regular season, one season id |
| Matched game | Both had 5-on-5 time for the same club |
| Team stint | One split per club. A traded pair is never blended |
| Manpower | Five different skaters of one club against five of the other, one goalie each, and the shot's situation code is 5-on-5 |
| Shift boundary | On the ice for start < t ≤ end, so a shot at a change belongs to the group that was out |
| Missing shifts | Game excluded and counted |
| Incomplete shifts | Excluded and counted when a regulation period has no 5-on-5 time, when stints hold under 90% of the 5-on-5 unblocked attempts in `team_game_5v5`, or when that count is missing |
| Sample | At least 35 unblocked attempts (both teams) in each half, the prototype's rule. Splits below it are counted, not shown |
| Denominator | No xG for or against means no share, never 0% |

Each split serves both exposures (seconds, games, attempts, xGF, xGA), matched games and these exclusions: no shift chart, incomplete chart, games the teammate played without him in the lineup, and games for another club.

The 90% line is a judgment, not a measured value. Check the excluded counts after the first production run.

## Shot locations

His own unblocked 5-on-5 attempts, stored so he always attacks x = +89. The events and rink limits match Game Center's `/games/{id}/shot-map`, and a test compares the two. The map turns that a quarter so the net is at the top and his left stays on the left. The prototype mirrors left and right, so this differs from it on purpose.

An attempt without a usable location is counted but not drawn. If some of his games aren't stored yet, the page says the totals are partial.

## Limits

- Stints carry xG to four decimals. Shares are computed from those sums and rounded only for display.
- Season-by-season history is all-situations box scores. Earlier seasons' 5-on-5 xG isn't served.
- WAR parts exist only for the current season, so Impact is unavailable for any other.
- The share card's season totals include every club a traded player played for, but the card shows his current club.
