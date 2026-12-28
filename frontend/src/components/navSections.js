// The app's top-level sections, shared by the desktop header and the
// mobile tab bar. Detail pages belong to the section you'd reach them from:
// games under Scores, teams under Standings, the model's track record
// under Playoffs, players under Players.
//
// PP-018 (from the PP-017 audit): Scores leads as the game-day entry, betting
// research leaves primary navigation, and Bets, My bets, Report card and
// Pick'em are reached through Explore instead. Every
// section carries a one-sentence purpose (see
// docs/PP-018-navigation-and-visual-system.md); Explore rows a short hint.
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

// What Explore lists, in groups (PP-032, docs/design/EXPLORE_SPEC.md). Each
// row is one link with a short action hint and an icon key (ExplorePage).
// `betting: true` groups carry the responsible-gambling note wherever they
// are shown. The Pick'em route keeps its URL and is branded Beat the Pulse.
export const EXPLORE_GROUPS = [
  {
    key: "player-tools",
    title: "Player tools",
    items: [
      { to: "/explore/player-impact", label: "Player DNA", icon: "dna", hint: "Find any skater's 5-on-5 impact" },
      { to: "/compare", label: "Compare players", icon: "compare", hint: "Skaters or goalies, side by side" },
      { to: "/time-machine", label: "Time machine", icon: "history", hint: "How would a player score in another era?" },
    ],
  },
  {
    key: "around",
    title: "Around the NHL",
    items: [
      { to: "/playoffs", label: "Playoff race", icon: "trophy", hint: "All 32 teams by playoff odds" },
      { to: "/news", label: "News", icon: "news", hint: "Headlines from around the league" },
      { to: "/pickem", label: "Beat the Pulse", icon: "pick", hint: "Pick'em · You vs. the model" },
      { to: "/draft-lottery", label: "Draft lottery", icon: "lottery", hint: "Odds of landing the first pick" },
      { to: "/track-record", label: "Track record", icon: "target", hint: "How accurate are our predictions?" },
    ],
  },
  {
    key: "betting",
    title: "Betting research",
    betting: true,
    items: [
      { to: "/bets", label: "Bets", icon: "odds", hint: "Compare sportsbook prices with fair odds" },
      { to: "/my-bets", label: "My Bets", icon: "ticket", hint: "Your saved prices and results" },
      { to: "/report-card", label: "Report Card", icon: "grade", hint: "Our odds against the closing lines" },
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
