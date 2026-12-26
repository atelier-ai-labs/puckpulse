# PP-023 · Player impact

Headless Chrome, offline production build. Synthetic totals for 49 skaters were passed through the Python calculation module. The resulting API-shaped data was served to the browser. No live NHL data or physical devices were used.

| Check | 390 × 844 touch emulation | 1440 × 900 keyboard |
| --- | --- | --- |
| Forward comparison | [Phone](390-overview.png) | [Desktop](1440-overview.png) |
| Focus selected row | [Phone](390-evidence.png) | [Desktop](1440-evidence.png) |
| Definitions | [Phone](390-definitions.png) | [Desktop](1440-definitions.png) |
| PIT defensemen | [Phone](390-defense.png) | [Desktop](1440-defense.png) |
| Small sample | [Phone](390-small.png) | [Desktop](1440-small.png) |
| Loading | [Phone](390-loading.png) | [Desktop](1440-loading.png) |
| No data | [Phone](390-empty.png) | [Desktop](1440-empty.png) |
| Unavailable | [Phone](390-unavailable.png) | [Desktop](1440-unavailable.png) |

- Opened a player by ID and season. Activated the evidence control and verified focus moved to that same skater. Expanded definitions.
- Changed to defense, filtered from 24 league players to eight PIT defenders, switched to forwards, included small samples and opened a low-minute player. Confirmed no percentile bars.
- Checked an unknown player ID and a season mismatch never displayed another player's card. No page overflow or uncaught errors in the tested states.
- Phone used taps and automated native selection. Desktop used focus, Tab, Shift+Tab, Enter, End and Space.
- Local checks included 18 Python calculation tests and 39 frontend tests, lint and a production build. Full API tests run in CI.
