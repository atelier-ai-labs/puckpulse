# PP-027 Scores visual QA

Chrome ran against the production Vite build in this change with network responses supplied locally. The captures use synthetic games and a sample swing, with the clock fixed to December 22, 2026 at 2 PM Eastern. They illustrate the interface, not historical results.

## 390 × 844 mobile

![Scores after tapping the bottom navigation](app-390.png)

Emulated taps on Scores, Live and the Buffalo at New Jersey row opened /games/2026020419. Browser Back restored ?filter=live with two rows and Live pressed. Five games fit above the bottom bar on All. No page overflow.

## 1440 × 900 desktop

![Scores after keyboard navigation](app-1440.png)

Focused Scores, Live and the first matchup in turn. Tab and Shift+Tab restored focus to each target before Enter activated it. The same game and Back checks passed. One sticky schedule appeared, with Beat the Pulse and one swing beside it. No embedded preview or page overflow.

## Schedule checks at both widths

- Mixed slate with two live, one final and two upcoming games. Five rows rendered. Only the two unstarted games were offered for picks. The first row measured 52px with two 32px marks and the away team on the left.
- A previous-day URL with filter=live retained both live games, including after a 700ms delayed schedule response.
- Reloading that URL against an all-final response restored all five rows, clearing the filter and retaining the date.
- No uncaught browser errors. These checks cover fixture responses and navigation. They do not exercise a live NHL feed or a physical phone.
