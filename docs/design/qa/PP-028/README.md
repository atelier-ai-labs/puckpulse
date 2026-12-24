# PP-028 Game Center browser checks

Tested the production build of c00b613c021a54b94f3ef76df23c54aa2f77294f in headless Chrome with offline synthetic NJD–BUF fixtures. Each link shows the viewport at the relevant step. Pregame names and scores are illustrative. No live feeds or physical devices were used.

| State | 390 × 844 touch emulation | 1440 × 900 keyboard |
| --- | --- | --- |
| Pregame lineup comparison | [Phone](390-pregame.png) | [Desktop](1440-pregame.png) |
| Live | [Phone](390-live.png) · [Danger](390-live-danger.png) | [Desktop](1440-live.png) · [Danger](1440-live-danger.png) |
| Intermission | [Phone](390-intermission.png) · [Danger](390-intermission-danger.png) | [Desktop](1440-intermission.png) · [Danger](1440-intermission-danger.png) |
| Final | [Phone](390-final.png) · [Danger](390-final-danger.png) | [Desktop](1440-final.png) · [Danger](1440-final-danger.png) |
| No shot locations | [Phone](390-unavailable.png) | [Desktop](1440-unavailable.png) |
| Game missing | [Phone](390-missing.png) | [Desktop](1440-missing.png) |

All twelve state and viewport combinations passed with no uncaught page errors or horizontal page overflow. The phone run tapped controls. The desktop run focused each target, used Tab and Shift+Tab to check focus return, then Enter to activate and Space for the checkbox. This covers the exercised controls only.

- Opened projected lines and switched among NJD, BUF and Compare. Verified four forward lines for each displayed team and no pregame shot map.
- In live, intermission and final states, checked the probability chart and state-specific text. Filtered 27 shots to 10 in period two, advanced to shot 8 of 10 and reset to all periods.
- Switched to Danger map, excluded empty-net attempts and checked 28 attempts became 27 and BUF xG changed from 2.30 to 1.40. Opened and closed definitions. Reload restored the initial shot view and explanation.
- Checked missing-game and missing-location messages with no misleading rink.
