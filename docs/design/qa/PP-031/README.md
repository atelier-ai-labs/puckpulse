# PP-031 Player DNA browser evidence

Chromium passed the checks below at 390 × 844 with touch and 1440 × 900 with keyboard activation. All screenshots and exports use synthetic data. No live NHL database or physical iPhone was used. Safari remains unverified.

## Reproduce

From the repository root, start the fixture server in a separate terminal with `node docs/design/qa/PP-031/fixture-server.mjs`. The shell scoreboard intentionally receives 503 responses. Build and serve the frontend locally.

```sh
npm --prefix frontend ci
VITE_API_BASE=http://127.0.0.1:8031 npm --prefix frontend run build
npm --prefix frontend run preview -- --host 127.0.0.1 --port 4131 --strictPort
```

With Playwright and its Chromium browser available, run `node docs/design/qa/PP-031/check.cjs` from the root. The script overwrites the captures in this folder. Prefixes identify the viewport width.

## Observations

| Capture | Observed at both sizes |
| --- | --- |
| profile, overview | Open Player DNA from /players/1 selects Avery Lind for 2026–27. |
| linemates | Show all expands to seven teammates with sample sizes. |
| shots, attempts | The net is at the top. Positive lateral y maps left. Eleven attempts include one unlocated attempt and one own-half attempt. Ten appear in the location list. |
| impact, career | WAR components are separate from the 5-on-5 figures. Career lists three seasons. |
| unavailable, unavailable-shots | Player 2 has explanations for missing shifts and shot locations. |
| card, long | The brand fits on one line. The two-line player name leaves room for the full takeaway in the exported image. |

The standard card downloaded as a 1080 × 1350 PNG without another API request. See [phone export](card-1080x1350.png) and [desktop export](1440-export.png). The card includes sample minutes, season, date and peer context with no URL. The long-name run overrides the fixture name in the browser.

Each normal player visit made one DNA request. No individual shot-map requests or uncaught page errors appeared. Captures had no horizontal page overflow. The initial DNA controls measured at least 44 × 44 CSS pixels. Desktop checks focused each target, tabbed away and back, verified visible focus and activated with Enter. This does not test the entire tab order. The floating Ask control can cover part of the evidence label at some mobile scroll positions.

## Design comparison

Like the reference in `docs/design/prototypes/puckpulse-2.0.html`, the page leads with a team-colored player card: an angled portrait banner, a season stat strip, two 5-on-5 bars with peer context and a short takeaway, above four detail tabs. Wide screens keep that stack, with a shallow full-width banner and the two bars side by side. The position, team and player filters sit in a collapsed row between the card and the tabs.

Intentional differences:

- The takeaway is headed "The short answer". The prototype's named label is left out because the design rules bar archetypes.
- Teammate splits are a list with minutes, games and exclusions, not a three-column table.
- The rink follows the documented coordinate convention, reversing the prototype's left and right.
- The share card is a separate text-only preview below the tabs, with a club-color stripe and no portrait or logo.

The fixtures have no portrait URL, so captures show the initials fallback. The crop of a real NHL portrait is unverified here.
