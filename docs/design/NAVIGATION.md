# PuckPulse 2.0 navigation

This is the target after PP-018. Preserve the routes recorded in [the audit](../PP-018-navigation-and-visual-system.md). Use the prototype for hierarchy, never for its routing logic.

| Destination | First question | Secondary paths |
| --- | --- | --- |
| My Team | What changed for my team? | Selected game, schedule, roster, team headlines |
| Scores | Who's playing and who's winning? | Any Game Center, daily picks, swing of the night |
| Standings | Who's in the race? | Team roster, playoff projections |
| Players | How does this player stack up? | Profiles, Player DNA, comparison |
| Explore | What else can I discover or play? | News, playoffs, Pick'em, research and tools |

## Shared shell

- For a neutral launch, open My Team with a favorite and Scores otherwise. Honor explicit URLs, history, shared game IDs and the fan's tab choice. Never redirect an explicit Scores visit just because a favorite exists.
- Keep the same order on both layouts. Mark the current page programmatically. On phones use a fixed bottom bar with safe-area padding and enough content inset to reach the last row. At narrower widths collapse to one column before controls collide.
- On desktop use top navigation and a sticky right rail across all five tabs and their details. Keep the selected date, live states, team marks, score or start time and selected game visible. On Scores the main list already serves as the board. Keep one persistent scoreboard visible while scrolling and avoid rendering two identical lists. The prototype's Scores sidebar demonstrates optional supporting content.
- Reuse one schedule source, refresh cycle and game ID across shell and page. Switching tabs must not create extra polling. Keep focus and scrolling stable through score updates. Bound long slates to the viewport with keyboard access to every game.
- Opening a matchup preserves the originating tab, filters, date and scroll position for Back. Updating the game state must retain the selected ID. When data fails, keep the last verified state with a timestamp or show unavailable and retry.
- Keep News, Playoffs and all existing Explore tools routable during the transition. Keep Tonight as a compatible preview path. Keep the owner post kit unlisted. No new top-level betting or Tonight tab.

## Visual review for PP-026

Compare [desktop](reference/desktop.png) and [phone](reference/phone.png) from the approved interactive reference at commit `114b12a`. These are input examples. Use freshly rendered PR captures for review.

- At 1440 × 900 center the five icon and label pairs in the header. Mark the active destination with ice-blue emphasis and an underline. Reserve roughly one third of the shell for the right scoreboard. Keep the favorite control accessible.
- Use one compact list with quiet dividers. Each matchup occupies one horizontal row around 52 CSS pixels high. Show the away team and score on the left, clock or status in the center, then home score and team on the right. Use roughly 32px-wide mark slots. Avoid a separate tall card for each matchup. On Scores keep a single sticky game list. Its page content belongs to PP-027.
- At 390 × 844 keep all five icon and label pairs visible in the bottom bar. Use at least 44px touch targets. Show active state with color and a marker. Check that the last actionable row clears the bar.
- Keep a chosen score date through a tab change. Check request counts by alternating Explore and Scores at least twice within a minute. Include the Pick'em card in this check.
- Record the reference and implementation together for all five tabs, keyed to the reviewed commit. A linked hosted comparison artifact on the PR counts as screenshot evidence. Inspect text hierarchy, contrast, alignment, logo legibility, focus and active markers even when the measured geometry passes. Identify the tab, viewport and actual difference for each requested correction.

## Evidence

Test an anonymous launch, favorite launch, explicit shared URL, long slate, empty date, delayed feed and Back from a selected game. Record the route and focus destination for each. Check all five tabs at 390 and 1440 CSS pixels.
