# PuckPulse 2.0 interface review

The frontend at 1456d77 is identical to the one integrated with dev 360dc86 in 8ea68d2. The production build and 894 backend tests passed on the combined tree. The frontend passed lint and 708 tests, and the unchanged intelligence service passed 233 tests.

## Walkthrough

[Main run](summary.json) across 320, 390, 768 and 1440 px passed 187 checks. Two large screens fit the entire slate. [Short-window run](short-viewport.json) passed 89 checks including both scroll restorations at 400 px height. Reproduce with the parent check.cjs and instructions, using dev 360dc86 for the baseline and the candidate's frontend. For the second run set the two larger HEIGHT values to 400 in a disposable copy and use --only=walkthrough --widths=768,1440 --skip-baseline.

The images use controlled data. Secondary endpoints listed under unfixtured returned 503, including team roster and featured comparison profiles. Check those populated views on a hosted build. The baseline is the already redesigned dev branch, so only the incremental UI changes are measured.

| Screen | 390 px | 1440 px |
| --- | --- | --- |
| gc-final | [Phone](390-gc-final.png) | [Desktop](1440-gc-final.png) |
| gc-live | [Phone](390-gc-live.png) | [Desktop](1440-gc-live.png) |
| gc-missing | [Phone](390-gc-missing.png) | [Desktop](1440-gc-missing.png) |
| gc-nogame | [Phone](390-gc-nogame.png) | [Desktop](1440-gc-nogame.png) |
| gc-pregame | [Phone](390-gc-pregame.png) | [Desktop](1440-gc-pregame.png) |
| players-dna | [Phone](390-players-dna.png) | [Desktop](1440-players-dna.png) |
| schedule-missing | [Phone](390-schedule-missing.png) | [Desktop](1440-schedule-missing.png) |
| schedule-stale | [Phone](390-schedule-stale.png) | [Desktop](1440-schedule-stale.png) |
| tab-explore | [Phone](390-tab-explore.png) | [Desktop](1440-tab-explore.png) |
| tab-myteam | [Phone](390-tab-myteam.png) | [Desktop](1440-tab-myteam.png) |
| tab-players | [Phone](390-tab-players.png) | [Desktop](1440-tab-players.png) |
| tab-scores | [Phone](390-tab-scores.png) | [Desktop](1440-tab-scores.png) |
| tab-standings | [Phone](390-tab-standings.png) | [Desktop](1440-tab-standings.png) |

## Review before release

- My Team adds two cold requests for player impact and the roster. Schedule polling was unchanged. Entry CSS grew 16,470 bytes (3.18 kB gzip), and JavaScript grew 13,917 bytes (5.02 kB gzip). Local median load differences ranged from −3 to +4 ms. Recheck on a phone with the old service worker.
- The lines API preserves observed units. The UI assigns positions only for a unique matching projected group from the same game. Verify deployment order with the API and confirm the Player DNA tables, read permissions, game logs and shot history coverage. Daily shot ingestion defaults to 100 missing games per run.
- Reconcile the saved Crosby profile's 6.848 individual xG with the 37-game replay's 6.804 at a matching cutoff. Check Mika's editorial comparison and follow-up status separately.
- Follow the [owner checklist and rollback instructions](../README.md#launch-checklist-owner). No production approval or live schedule check is implied. A stale or missing schedule or live game blocks launch.
