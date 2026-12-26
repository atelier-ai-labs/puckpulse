// The app's top-level sections, shared by the desktop header and the
// mobile tab bar. Detail pages belong to the section you'd reach them from:
// games under Scores, teams under Standings, the model's track record
// under Playoffs, players under Players.
//
// PP-018 (from the PP-017 audit): Scores leads as the game-day entry, betting
// research leaves primary navigation, and Bets, My bets, Report card and
// Pick'em are reached through Explore instead. Every visible destination
// carries a one-sentence purpose (shown on Explore and in
// docs/PP-018-navigation-and-visual-system.md).
//
// PP-026 (docs/design/NAVIGATION.md): five destinations in one order on both
// layouts: My Team, Scores, Standings, Players, Explore. Playoffs and News are
// no longer tabs but stay routable and are listed on Explore.
export const SECTIONS = [
  { key: "myteam", label: "My Team", to: "/my-team", purpose: "See what changed for your team: its next game, latest result and standing." },
  { key: "scores", label: "Scores", to: "/", purpose: "See tonight's games, live scores and finals, then open any game for the story behind the score." },
  { key: "standings", label: "Standings", to: "/standings", purpose: "Check where every team sits in its division, conference and the league." },
  { key: "players", label: "Players", to: "/players", purpose: "Find league leaders and open any player's numbers, comparisons and history." },
  { key: "explore", label: "Explore", to: "/explore", purpose: "Find the extra tools: news, playoff odds, Pick'em, model trust pages and optional betting research." },
];

// What Explore lists, in groups. `betting: true` groups carry the
// responsible-gambling note wherever they are shown.
export const EXPLORE_GROUPS = [
  {
    key: "follow",
    title: "Follow the league",
    items: [
      { to: "/news", label: "News", purpose: "Catch up on headlines, injuries, fantasy notes and transactions." },
      { to: "/playoffs", label: "Playoffs", purpose: "Follow each team's playoff odds and why they moved." },
    ],
  },
  {
    key: "play",
    title: "Play and compare",
    items: [
      { to: "/pickem", label: "Pick'em", purpose: "Pick tonight's winners and see how you stack up against PuckPulse." },
      { to: "/explore/player-impact", label: "Player DNA", purpose: "See how a skater's team does with him on the ice, how his linemates do without him, and where he shoots." },
      { to: "/compare", label: "Compare players", purpose: "Put any two skaters or two goalies, today's or all-time, side by side." },
      { to: "/time-machine", label: "Time machine", purpose: "Replay a player's season in another era, from today back to 1917." },
    ],
  },
  {
    key: "trust",
    title: "How the model is doing",
    items: [
      { to: "/track-record", label: "Track record", purpose: "Check how PuckPulse's game predictions have done this season." },
      { to: "/draft-lottery", label: "Draft lottery", purpose: "See each team's chance at the first overall pick in the next NHL Draft." },
    ],
  },
  {
    key: "betting",
    title: "Betting research",
    betting: true,
    items: [
      { to: "/bets", label: "Bets", purpose: "Compare tonight's sportsbook lines with PuckPulse's fair odds." },
      { to: "/my-bets", label: "My bets", purpose: "Track the prices you tapped on Bets and see how they graded." },
      { to: "/report-card", label: "Report card", purpose: "See how PuckPulse's odds did against the sportsbooks." },
    ],
  },
];

// Every route in App.jsx and how a visitor reaches it, so none is orphaned
// (checked by navSections.test.js against App.jsx). Kinds:
//   section  - a visible destination in the header and tab bar
//   explore  - listed on Explore
//   detail   - opened from a page inside `from`
//   redirect - a share link or old URL that forwards to another route
//   owner    - an owner tool, deliberately unlinked (PP-017: "Hide (as now)")
//   fallback - unknown paths go home
export const ROUTE_MAP = {
  "/": { kind: "section", from: "scores" },
  "/standings": { kind: "section", from: "standings" },
  "/my-team": { kind: "section", from: "myteam" },
  "/players": { kind: "section", from: "players" },
  "/explore": { kind: "section", from: "explore" },
  "/playoffs": { kind: "explore", from: "explore" },
  "/news": { kind: "explore", from: "explore" },
  "/pickem": { kind: "explore", from: "explore" },
  "/explore/player-impact": { kind: "explore", from: "explore" },
  "/compare": { kind: "explore", from: "explore" },
  "/time-machine": { kind: "explore", from: "explore" },
  "/track-record": { kind: "explore", from: "explore" },
  "/draft-lottery": { kind: "explore", from: "explore" },
  "/bets": { kind: "explore", from: "explore" },
  "/my-bets": { kind: "explore", from: "explore" },
  "/report-card": { kind: "explore", from: "explore" },
  "/games/:gameId": { kind: "detail", from: "scores" },
  "/tonight": { kind: "detail", from: "scores" },
  "/teams/:teamAbbrev": { kind: "detail", from: "standings" },
  "/players/:playerId": { kind: "detail", from: "players" },
  "/g/:gameId": { kind: "redirect", to: "/games/:gameId" },
  "/t/:teamAbbrev": { kind: "redirect", to: "/teams/:teamAbbrev" },
  "/s/:day": { kind: "redirect", to: "/games/:gameId" },
  "/c/:pair": { kind: "redirect", to: "/compare" },
  "/tm/:spec": { kind: "redirect", to: "/time-machine" },
  "/v/:day": { kind: "redirect", to: "/bets" },
  "/leaderboard": { kind: "redirect", to: "/players" },
  "/post-kit": { kind: "owner" },
  "*": { kind: "fallback", to: "/" },
};

export function sectionFor(pathname) {
  if (pathname.startsWith("/standings") || pathname.startsWith("/teams")) return "standings";
  if (pathname.startsWith("/my-team")) return "myteam";
  if (pathname.startsWith("/players") || pathname.startsWith("/leaderboard") || pathname.startsWith("/compare") || pathname.startsWith("/time-machine")) return "players";
  if (
    pathname.startsWith("/explore") ||
    pathname.startsWith("/news") ||
    pathname.startsWith("/playoffs") ||
    pathname.startsWith("/track-record") ||
    pathname.startsWith("/draft-lottery") ||
    pathname.startsWith("/bets") ||
    pathname.startsWith("/my-bets") ||
    pathname.startsWith("/report-card") ||
    pathname.startsWith("/pickem")
  ) return "explore";
  return "scores";
}
