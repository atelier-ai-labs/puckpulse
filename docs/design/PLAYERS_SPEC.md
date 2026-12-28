# Players

Use the existing leaderboard, player and comparison routes. Search names and team abbreviations with accent-insensitive matching. Separate skaters and goalies. Show the active season, competition, position group, sorting metric and any qualification minimum. Keep full results reachable.

## Player profile

- Lead with identity, team, position, season and a compact stat line. For goalies use appearances, wins, save percentage, GAA and shutouts. Use stable IDs even when a jersey number or current club is missing.
- Overview gives a sentence supported by the displayed data and recent form with last five or ten games. Show actual games played in a short sample. Game log opens opponents and results. Career keeps seasons distinct.
- [Player DNA](PLAYER_DNA_SPEC.md) explains on-ice versus individual results. Use a visible unavailable state when a season lacks inputs. Keep the rest of the profile usable.
- Compare opens a second player search with the first selection retained. Compare like positions and equal season scopes. Show rates and totals with games played. Indicate when lower is better. Keep existing historic comparisons available.
- Returning restores the originating search, roster or leaderboard. Do not replace the profile with a generic leader when lookup fails.

Test two skaters, two goalies, a mid-season trade, a player with fewer than five games, missing analytics and a deep link. Use Jack Hughes for the full profile walkthrough and Koivunen for the distinct DNA example.
