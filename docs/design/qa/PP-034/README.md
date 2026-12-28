# PP-034 release rehearsal

**Local rehearsal complete.** Candidate `569e1a9` against dev `cbb0219` in headless Chromium with synthetic responses. [187 passed, zero failed, two skipped](summary.json). [89 supplemental checks passed](short-viewport.json), including both skipped scroll checks. No deployment or release approval.

### Walkthrough results

- **Fixed.** Players now exposes one main landmark while loading, when ready and on errors. The original walkthrough detected the missing landmark at all four widths. The rerun passed on all four. Loaded profiles and rosters provide their landmarks in PlayerPanel and RosterPanel.
- **Scroll.** At 768 and 1440 the three-game slate fit without scrolling. Repeating the walkthrough with those widths at 500px height exercised browser Back successfully. To reproduce, set both heights to 500 in a temporary copy of check.cjs next to the original and run with `--only=walkthrough --widths=768,1440` using a separate evidence folder to preserve the main captures.
- **Pass:** everything else at 320, 390, 768 and 1440, as listed in `summary.json` `checks`:
  - nav, active marker, keyboard order, touch targets and tab-bar clearance;
  - Game Center pregame, live, final and missing game, with Back keeping the selection;
  - no-games, missing-schedule and stale-schedule states;
  - profile → DNA → Back, Scores, Standings and My Team controls;
  - the desktop rail and all 11 Explore links;
  - no page errors and no sideways overflow in any of the 52 captures.
- **Unfixtured (answered 503, so those panels show their unavailable state):** brief, lineup, news, game log, the featured Compare players, playoff-line, season-sim and swing-of-the-night. At 1440 the Explore link sweep also hits bets, digest, draft-lottery, era, playoff-odds history, track-record, report-card and value-of-the-night.

## Run

Use two Vite production previews built with `VITE_API_BASE=http://127.0.0.1:8031`: the candidate on `127.0.0.1:4131` and the baseline, origin/dev `cbb0219`, on `127.0.0.1:4132`. No API server is needed. The script answers port 8031 itself through browser routes.

```
NODE_PATH=<dir containing playwright> PP_TARGET_SHA=<candidate sha> \
  node docs/design/qa/PP-034/check.cjs            # add --runs=5, --skip-baseline, --widths=1440 or --only=walkthrough|traffic|perf
```

- **Offline:** the API answers come from `frontend/src/test/postgameFixtures.js`, `playerDnaFixture.js` and `playerImpactFixture.js`, plus small inline schedule, standings, leaders and team-schedule fixtures that use the production contracts. Any other API path gets a 503 and is listed under `walkthrough[width].unfixtured`. Other origins are aborted and listed under `externalOriginsAborted`. Service workers are blocked.
- **Inputs:** 320, 390 and 768 use touch taps; 1440 uses the keyboard (Shift+Tab/Tab to confirm `:focus-visible`, then Enter). Keyboard tab order through the five destinations is checked at every width.
- **Output:** viewport captures named `<width>-<view>.png` and a machine-readable `summary.json` with every check marked `pass`, `fail` or `skip`, plus a reason. The capture helper withholds any screen that shows key-like text (`pp_…`). Beat the Pulse is never joined, so no recovery code exists to capture.
- **Exit code:** 1 if any check fails or the launch-gate self-test fails.

## Coverage (candidate)

| View | Captures (`<w>` = 320, 390, 768, 1440) | Checks |
| --- | --- | --- |
| My Team, Scores, Standings, Players, Explore | `<w>-tab-<key>.png` | Reached through the visible nav, `aria-current` marker, no sideways overflow. At ≤640: last control clears the tab bar and tab items are ≥44px. |
| Game Center pregame / live / final | `<w>-gc-pregame`, `gc-live`, `gc-final` | Opened from a Scores row. Right layout for the state, live clock, Danger/Shot map toggle on the final. "← Scores" returns with that row marked current. Browser Back restores scroll position. |
| Game missing | `<w>-gc-missing` | Alert with Back and no rink. |
| No games today | `<w>-gc-nogame` | Off-day panel with a Game Center link. |
| Schedule missing / stale | `<w>-schedule-missing`, `schedule-stale` | A 503 shows an alert. A failed refresh (fake clock +61 s) keeps the 3 verified games with a timestamped status. Neither state may say "No games". |
| Profile → Player DNA | `<w>-players-dna` | `/players` → `/players/1` → `/explore/player-impact?player=1` → Back. |
| Other flows | none | Full slate on legacy live links and Next day. The original rehearsal predates removal of the Live filter. My Team → game → "← My Team". Standings League scope → `/teams/NJD` → Back. At 1440: a rail game opened from Explore returns via "← Explore", and every Explore link resolves to its own route. |

**Baseline vs. candidate (metrics only, at 390 and 1440)**

The builds made three schedule requests each during tab changes and two simulated minutes. Explore loads two real player profiles for its comparison. That adds two API requests on a cold visit and four across two visits (24 to 28 overall). JavaScript grew by 45,251 bytes and CSS by 18,841 bytes in the measured bundles. These are local measurements with synthetic services. Review payload size on a real mobile connection before launch.

- **Cold loads:** for My Team, Scores, Standings, Players, Explore, live game and final game, the medians of `--runs` cold loads: API and static request counts, JS and CSS files and bytes (decoded and transfer), DCL, load, FCP and settled time (network idle minus its 500 ms window).
- **Refresh traffic:** schedule, pick'em and total API requests after a load, after switching Explore↔Scores twice, and after two fake-clock minutes.
- **Review flags:** any regression is listed under `perf.comparison.flags` / `traffic.flags`. These need human review and do not fail the run on their own.

The script does not repeat earlier QA. PP-028 covers period filters and shot stepping, PP-031 the DNA views and card export, PP-033 Beat the Pulse scoring and PP-021 off-day variants. Those READMEs remain the evidence for them.

## Launch checklist (owner)

- [x] `summary.json` from this run is committed: `totals.fail` = 0, every `skip` has an explained reason, `externalOriginsAborted` and `unfixtured` were reviewed.
- [ ] The 390 and 1440 captures for all five tabs and the Game Center states are attached to the PR for independent review against `docs/design/reference/`.
- [ ] Every `perf.comparison.flags` and `traffic.flags` entry is accepted or fixed. No extra schedule polling compared with the baseline.
- [ ] Review remaining limitations in [PP-021](../PP-021/README.md) and [PP-033](../PP-033/README.md), including local versus Eastern dates near midnight and the existing server lock for postponed games.
- [x] Lint and build passed. Frontend 686 tests, backend 881 tests and intelligence 226 tests passed. The Python suites were run at their last applicable changes.
- [ ] **No-live-games rule (blocking):** merge to `main` deploys, so merge only when a current schedule shows no live game. A missing or stale schedule blocks launch, because a missing schedule is never proof the league is idle (SCORES_SPEC). The owner decides what counts as stale and whether to keep a margin before puck drop. No limit is set here.
  - *Optional advisory aid:* save the schedule response, then run `node docs/design/qa/PP-034/check.cjs --gate <file> --fetched-at <ISO time> [--max-age-min=N] [--lead-min=N]`.
  - **Blocked (exit 2):** a missing or malformed schedule, or any `LIVE`/`CRIT` game. It also blocks when the schedule is undated or older than the owner's `--max-age-min`, or a game starts within the owner's `--lead-min`.
  - **Unverified (exit 3):** no freshness limit was given.
  - **Clear (exit 0):** only with an owner-supplied freshness limit.
  - The gate's output informs the decision. It does not replace the owner's check.
- [ ] **Owner release approval:** ______ (name, date, candidate SHA). Without this line filled in, nothing ships.

## Rollback

1. Production frontend deploys from pushes to `main` (`.github/workflows/azure-static-web-apps-ashy-sky-01e4eba1e.yml`). To roll back, revert the release merge on `main` (`git revert -m 1 <merge sha>`), get owner approval and push it outside live games. The same CI test-then-deploy path runs.
2. The PWA service worker keeps the old bundle until it updates. Confirm that the update banner appears and that a reload serves the reverted bundle hash.
3. The backend is separate (`backend-deploy.yml`). PP-033 only added `/pickem/me` fields, so an older frontend ignores them and a frontend rollback alone should be safe. Confirm this against the actual diff before relying on it. Revert the backend only if it is itself at fault.
4. Afterwards, run this script against the reverted build as the new candidate. The baseline comparison should show no differences.

## Limitations

- Synthetic data only. 503-answered endpoints (see `unfixtured`, e.g. season-sim, lineups, rosters, game log, news) render their unavailable state, not real content.
- Headless Chromium with emulated touch. Safari/WebKit, physical phones, screen readers and real network latency are untested.
- Timings come from local loopback on one machine with cold contexts and service workers blocked. They are comparable between the two builds, not predictive of production. PWA precache, CDN and compression aren't measured.
- Refresh behavior relies on Playwright's fake clock over about two minutes, not a full game.
- The baseline gets no UI assertions, because its screens predate PP-021/031/032/033.
- The advisory gate was exercised only on synthetic inputs and local files (self-test in `summary.json`). It never fetched a live schedule.
- A bare `/` restores the fan's last tab (`useLaunchRoute`), so the script opens Scores at the explicit `/?filter=all`. Neutral and favorite launch were not re-tested here.
