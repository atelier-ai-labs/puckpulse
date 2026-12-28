# PP-022 · My Team visual QA

Ran the production Vite build in Chrome with a fixed clock and synthetic NHL fixtures. These are UI examples, not historical results. The 390 × 844 session used emulated taps. At 1440 × 900 each tested action used focus, Tab, Shift+Tab to verify focus returned, then Enter. No horizontal overflow or uncaught browser errors were observed in the captured states.

| State | Mobile | Desktop |
| --- | --- | --- |
| Optional first visit | [390](first-390.png) | [1440](first-1440.png) |
| One favorite, live | [390](live-390.png) | [1440](live-1440.png) |
| Second team unavailable | [390](unavailable-390.png) | [1440](unavailable-1440.png) |
| Retry, pregame | [390](pregame-390.png) | [1440](pregame-1440.png) |

Verified at both widths

1. Skip the chooser to Scores. Seed NJD as the sole favorite and reload the root. My Team opens automatically.
2. Check the roster link points to /teams/NJD. Activate the live card and verify /games/2026020419.
3. With NJD and BOS followed, switch to Boston while its team schedule returns 503. The Devils game link disappears from the team content. The desktop league rail remains available.
4. Retry with a successful Boston response. Confirm the link for game 2026020420. Unfollow BOS and undo. The stored list goes from NJD and BOS to NJD and back to both in order. No non-GET requests were observed.

The My Team and launch-route suites passed 22 tests, including the matching game ID clock check. Real notification delivery, live NHL feeds and physical devices were outside this fixture run.
