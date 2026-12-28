# PP-021 No-game days in Scores

## Run

```
# preview built with VITE_API_BASE=http://127.0.0.1:8031, served on 127.0.0.1:4131
NODE_PATH=<dir containing playwright> node docs/design/qa/PP-021/check.cjs
npm --prefix frontend test -- src/components/OffDay.test.jsx src/utils/offDay.test.js src/pages/ScoresPage.test.jsx src/components/Scoreboard.test.jsx src/components/PickemCard.test.jsx
```

`check.cjs` intercepts every API call with synthetic fixtures and aborts every other origin. It runs at 390px with touch and 1440px with the keyboard (visible focus asserted), and writes `390-*.png` / `1440-*.png` here: off-day, off-day-following, selected-date, favorite-later, past-day, offseason, incomplete, error, unavailable, busy-idle-favorite. It also checks a malformed 200 (`{}`) board answer without a capture. Captures come from Sol's run. The implementer had no permission to build or serve the preview.

## Behavior

- The board shows the off-day panel only after the selected day's schedule answers with no games. Loading, errors and stale data keep their existing states, and no lookups run for them.
- Data comes from existing contracts only. That's `/games/calendar/{YYYY-MM}` for the selected month (plus at most one neighboring month each way when needed) and `/games/date/{day}` for the next and previous listed game days. Each is fetched once and never polled.
- **Schedule answers:** a 200 without a `games` array is rejected before caching (`useSchedule`). The last verified games stay as stale, otherwise the day shows the error state. It is never read as an empty day.
- **Next puck drop:** only games with an explicit `FUT`/`PRE` state whose start is still ahead of the clock read when the panel mounts (no timer). Stale FUT, unknown states, live, final, postponed, suspended, cancelled and untimed games never count. Earliest first, in the viewer's time zone. A followed team playing later gets its own "Your team" line and never replaces the earliest start. If the next listed day has nothing still to start (e.g. when browsing a past day), the section becomes "Next game day" with only an accurate results or games link.
- **One prompt each:** the panel heading carries the board's "No games scheduled today." / "No games on this day." line, so the board doesn't repeat it. Following uses the page's single existing picker under the panel.
- **Latest final:** the score and status (a followed team's final first), a Game Center link, the NHL recap when posted, and that day's results.
- **Between games:** Following (when set), My Team, Playoff race (`/standings`), Player analytics (`/explore`), and Beat the Pulse with the current record (today only). The Pick'em card is unchanged.
- **Distinct states:** a league off day today vs a selected date; offseason (before the opener, showing it, or after the final, showing the last game and "schedule isn't posted"); incomplete (the calendar lists games but the board is empty, so no off-day claim and a retry); calendar unavailable (retry); scoreboard error (existing retry). A day with later starts or an idle favorite keeps the league slate.
- Analytics: `off-day-action` with `{ action }` for each link (next-game, next-game-followed, next-day, final, recap, last-day, my-team, standings, explore, pickem). Following still sends the existing `follow-team` event..

## Known limits

- Calendar days are NHL dates. Start times are shown in the viewer's zone, so a late game can carry a different local weekday than the date link.
- More than a month without games in season (an extended break) shows "No games are listed in the coming weeks".
- Not verified here: production preview, live NHL feed, screen readers.
