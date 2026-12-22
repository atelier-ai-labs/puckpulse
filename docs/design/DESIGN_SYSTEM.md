# PuckPulse design system

This is a compact handoff system for all five fan-facing destinations. Existing app primitives remain the implementation authority until a workstream adopts a token or component through a reviewed PR.

PP-018 implements the shared tokens, card, state label, disclosure and responsive grid in `frontend/src/styles/system.css` and `frontend/src/components/ui/system.jsx`, with the `--pp-*` colors aliased to the current theme roles. See [`../PP-018-navigation-and-visual-system.md`](../PP-018-navigation-and-visual-system.md) for the original implementation and how to adopt the parts. [Navigation](NAVIGATION.md) defines the new shell.

## Visual character

PuckPulse should feel like a modern sports broadcast with a calm analytics surface. Use a deep navy shell, bright ice-blue action color, restrained team-color accents and generous information hierarchy. Team colors identify teams. They should not be used as the only signal for a state.

## Tokens

| Token | Dark reference | Light reference | Use |
| --- | --- | --- | --- |
| `--pp-bg` | `#090f1a` | `#eff4f9` | page background |
| `--pp-surface` | `#111b2b` | `#ffffff` | cards and panels |
| `--pp-rail` | `#162943` | `#eaf3fb` | selected or secondary surface |
| `--pp-ink` | `#f2f6fc` | `#101f34` | primary text |
| `--pp-dim` | `#a0b0c6` | `#53647a` | supporting text |
| `--pp-rule` | `#263248` | `#dce4ef` | dividers |
| `--pp-ice` | `#5dcaff` | `#006fb4` | action, focus and selected state |
| `--pp-hot` | `#ff6b77` | `#c91f38` | danger, home-team or alert accent |
| `--pp-gold` | `#ffc75b` | `#ab6500` | probability or attention accent |

Use theme-aware pairs instead of hardcoded light-only or dark-only surfaces. Keep text readable against its actual surface. Use color with a label, shape or position whenever it carries meaning.

## Type and layout

- Use the existing display face for short sports headings and the existing text face for body copy and data.
- Use tabular numerals for scores, times, percentages and aligned stats.
- Prefer sentence case for controls and explanatory copy. Reserve uppercase for short labels such as `FINAL`, `LIVE` and section eyebrows.
- Use a 12–16px compact gap scale and a 14px default panel radius. Avoid nested card chrome.
- Desktop Game Center uses a scoreboard rail beside a selected game surface. Mobile stacks the matchup, insight and detail surfaces in reading order.
- A 390px viewport is a required visual check. Do not depend on hover, fixed-height cards or horizontal scrolling.

## Components

- **Top navigation** — My Team, Scores, Standings, Players and Explore in that order. Use top navigation and a persistent desktop scoreboard, then a bottom bar on phones. Follow [Navigation](NAVIGATION.md) for entry behavior.
- **Game card** — matchup, state, start time or clock, network and one clear action. Upcoming cards may show probability and records when data exists.
- **Game hero** — away and home identity, state, score or `VS`, venue and relevant record. Team crests are supporting identity, never the only label.
- **Insight block** — one short answer, one expandable evidence path, source/time status and an unavailable state.
- **Data surface** — exact values, definitions and filters. The map or table remains usable without the explanatory copy.
- **State label** — distinguish `UPCOMING`, `LIVE`, `INTERMISSION`, `FINAL`, `NO GAMES`, `LOADING`, `ERROR` and `UNAVAILABLE`.
- **Lineup surface** — whole-team default view described in [`GAMECENTER_SPEC.md`](GAMECENTER_SPEC.md), with team switch and Compare entry.

## Accessibility and content

- Use native buttons, links, disclosure controls and headings. Preserve visible focus.
- Keep essential meaning in text, with `aria-live` only for changing score/game state.
- Explain xG, danger and probability in plain language before showing a formula or percentage.
- Never present projected lineups or goalies as confirmed. Label the source and the update time when available.
- Keep 21+ and 1-800-GAMBLER wherever betting research is shown.

## Review checklist

- Does a casual fan know what to do next without understanding xG?
- Can a hardcore fan reach the exact supporting data in one or two taps?
- Does the screen remain useful when data is delayed, missing or unavailable?
- Does it work at desktop and 390px mobile widths with keyboard and touch?
- Are example values clearly replaced by validated production data before release?
