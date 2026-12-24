# PP-030 Players browser evidence

Offline production build in headless Chrome with synthetic season, trade, roster and game-log data. These captures illustrate the UI and do not report real player performance.

| Screen | 390 × 844 touch emulation | 1440 × 900 keyboard |
| --- | --- | --- |
| Search and sort | [Skaters](390-players.png) · [Goalies](390-goalies.png) | [Skaters](1440-players.png) · [Goalies](1440-goalies.png) |
| Jack Hughes | [Profile](390-skater.png) · [Log](390-skater-log.png) | [Profile](1440-skater.png) · [Log](1440-skater-log.png) |
| Nico Daws | [Profile](390-goalie.png) · [Log](390-goalie-log.png) | [Profile](1440-goalie.png) · [Log](1440-goalie-log.png) |
| Compare | [Skaters](390-skater-compare.png) · [Goalies](390-goalie-compare.png) | [Skaters](1440-skater-compare.png) · [Goalies](1440-goalie-compare.png) |
| Direct link, empty log | [Phone](390-missing.png) | [Desktop](1440-missing.png) |

Both widths passed the following checks without horizontal page overflow or uncaught page errors.

- Found Stützle with the unaccented query, then searched NJD. Sorted using the phone selector and direction control or desktop stat header. Opened profiles via taps or keyboard focus, Tab, Shift+Tab and Enter. Native selection and text entry used browser automation.
- Switched to Last 10. Verified ten skater games and expanded all twelve with earlier club labels. Confirmed the goalie sample stayed at three games. Log requests carried the displayed season. Opened a separate goalie via a direct link with no log.
- Kept the first player selected, checked incompatible choices were disabled and compared Hughes with Hischier and Daws with Allen. Returned through each profile to the original NJD search. Current season rates and games precede career numbers.
- Production build passed. The initial targeted run passed 29 leaderboard and comparison tests. See branch CI for the complete suite including the new stable-ID and season regression tests.
