# Scores

Open the selected date with its game count and a day picker. Keep the full schedule reachable beyond yesterday and tomorrow. Use local dates and a stated timezone. Show All and Live when useful. Return to All when the last live fixture ends.

- Each row has one destination keyed by NHL game ID. Show abbreviations and marks, a scheduled time or scores, and explicit period, intermission, overtime, shootout or final status. Never show a 0–0 score for an upcoming game.
- Keep upcoming games visible even when odds or preview copy are missing. Link every matchup into [Game Center](GAMECENTER_SPEC.md) and restore the original date and filter on Back.
- Use a compact [Beat the Pulse](BEAT_THE_PULSE_SPEC.md) entry with remaining picks when eligible. Keep the first games visible on a phone. Desktop can put supporting content in the second column.
- Show one swing with a traceable change in win probability and a game link when supported. Follow with relevant headlines. Do not repeat the same story in the rail.
- Distinguish no live games, no games on this date, offseason, loading and fetch failure. Offer the next known puck drop and latest recap when available. A missing schedule is never proof that the league is idle.

Verify a mixed slate, a late game crossing midnight, no games, all finals, a partial preview feed and refresh during selection. Use the same schedule subscription as [the shell](NAVIGATION.md).
