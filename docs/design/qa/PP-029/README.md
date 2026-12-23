# PP-029 Standings to team roster

Headless Chrome, offline production build. Standings and logos come from the approved PuckPulse 2.0 prototype. Simulated records, schedule and player data exercise edge cases. These are not current NHL results. No live API, real device or account was used.

| Screen | 390 × 844 touch emulation | 1440 × 900 keyboard |
| --- | --- | --- |
| Metropolitan | [Phone](390-division.png) | [Desktop](1440-division.png) |
| Wild Card | [East](390-Wild.png) · [West](390-Wild-west.png) | [East](1440-Wild.png) · [West](1440-Wild-west.png) |
| Conference | [East](390-Conference.png) · [West](390-Conference-west.png) | [East](1440-Conference.png) · [West](1440-Conference-west.png) |
| League | [Phone](390-League.png) | [Desktop](1440-League.png) |
| Eastern sorted by DIFF | [Phone](390-sorted.png) | [Desktop](1440-sorted.png) |
| New Jersey, no upcoming game | [Phone](390-roster.png) | [Desktop](1440-roster.png) |
| Defense filter | [Phone](390-defense.png) | [Desktop](1440-defense.png) |

## Interaction results

- Passed both widths. Switched modes, selected Western and Eastern and confirmed 10 wild card candidates, 16 conference teams and 32 league teams. Reviewed ties, missing odds for NYR and LAK, qualification lines, the favorite summary, and the persistent desktop scoreboard against the prototype.
- Sorted Eastern by goal differential. Opened NJD from the standings, selected Defense, opened a player by ID and verified the route. The player fixture reports BUF to exercise a trade. Back returned to NJD with Defense selected. Standings restored Eastern, identical sorted row order and the previous scroll offset (401 px on mobile and 203 px on desktop).
- Phone used taps with browser automation for native select values. Desktop used focus, Tab and Shift+Tab, Enter and Home/End. No page overflow or uncaught errors in the exercised views.
- Production build and lint passed. PlayerPage and RosterPanel passed 9 tests including the traded-player regression. See the commit checks for the full suite.
