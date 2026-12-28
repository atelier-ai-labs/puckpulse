// PP-020 postgame fixtures: two finished games in the shapes of
// GET /games/{id}/boxscore, /shot-map and /win-probability.
//
// The NHL record values (score, shots on goal, scorers, times, event IDs,
// goalie lines) are copied from the NHL's public feeds for two real games:
//   - close:     MTL 4 at MIN 3 (OT), 2026-12-19, game 2026020573
//   - lopsided:  OTT 5 at CHI 2, 2026-12-20, game 2026020577
// The shot locations and xG values are hand-built for the test, not
// PuckPulse model output; the win-probability swing is hand-built too.

const REG = (number) => ({ number, periodType: "REG", maxRegulationPeriods: 3 });
const OT = { number: 4, periodType: "OT", maxRegulationPeriods: 3 };

let next = 900000;
// `count` shot-map rows for one side, all with the same xG and event.
function rows(count, team, xg, fields = {}) {
  return Array.from({ length: count }, (_, n) => ({
    id: ++next, period: 1 + (n % 3), time: `${String(1 + (n % 19)).padStart(2, "0")}:00`,
    team, player: "Skater", shot_type: "wrist", event: "shot-on-goal", goal: false, strength: "EV",
    rebound: false, rush: false, x: team === "away" ? -60 : 60, y: 0, distance: 30, xg, ...fields,
  }));
}
// One located goal, with the official event ID so evidence can link to it.
const goal = (id, team, period, time, player, xg, strength = "EV") => ({
  id, period, time, team, player, shot_type: "wrist", event: "goal", goal: true, strength,
  rebound: false, rush: false, x: team === "away" ? -75 : 75, y: 2, distance: 15, xg,
});
const scored = (eventId, number, periodType, time, team, name, awayScore, homeScore, extra = {}) => ({
  eventId, timeInPeriod: time, teamAbbrev: { default: team }, name: { default: name },
  awayScore, homeScore, strength: "ev", goalModifier: "none", assists: [], ...extra,
});
const goalie = (playerId, name, toi, shotsAgainst, saves) => ({
  playerId, sweaterNumber: 30, name: { default: name }, toi, shotsAgainst, saves, goalsAgainst: shotsAgainst - saves,
});

// ── Close: MTL 4 at MIN 3 in overtime. MIN outshot MTL 45–20. ──
export const closeGame = {
  id: 2026020573, gameState: "OFF", gameDate: "2026-12-19", gameType: 2,
  gameOutcome: { lastPeriodType: "OT" },
  awayTeam: { abbrev: "MTL", score: 4, placeName: { default: "Montréal" }, commonName: { default: "Canadiens" } },
  homeTeam: { abbrev: "MIN", score: 3, placeName: { default: "Minnesota" }, commonName: { default: "Wild" } },
  linescore: {
    byPeriod: [
      { periodDescriptor: REG(1), away: 2, home: 0 },
      { periodDescriptor: REG(2), away: 0, home: 1 },
      { periodDescriptor: REG(3), away: 1, home: 2 },
      { periodDescriptor: OT, away: 1, home: 0 },
    ],
    totals: { away: 4, home: 3 },
  },
  teamGameStats: [{ category: "sog", awayValue: 20, homeValue: 45 }],
  summary: {
    scoring: [
      { periodDescriptor: REG(1), goals: [
        scored(115, 1, "REG", "05:24", "MTL", "C. Caufield", 1, 0),
        scored(217, 1, "REG", "13:06", "MTL", "N. Suzuki", 2, 0),
      ] },
      { periodDescriptor: REG(2), goals: [scored(658, 2, "REG", "16:40", "MIN", "K. Kaprizov", 2, 1, { strength: "pp" })] },
      { periodDescriptor: REG(3), goals: [
        scored(812, 3, "REG", "05:11", "MIN", "B. Brink", 2, 2),
        scored(835, 3, "REG", "06:33", "MTL", "A. Newhook", 3, 2),
        scored(868, 3, "REG", "08:25", "MIN", "K. Kaprizov", 3, 3, { strength: "pp" }),
      ] },
      { periodDescriptor: OT, goals: [scored(1025, 4, "OT", "00:36", "MTL", "D. Larkin", 4, 3)] },
    ],
  },
  playerByGameStats: {
    awayTeam: { forwards: [], defense: [], goalies: [goalie(31, "J. Fowler", "60:36", 45, 42), goalie(32, "J. Dobes", "00:00", 0, 0)] },
    homeTeam: { forwards: [], defense: [], goalies: [goalie(41, "J. Wallstedt", "60:13", 20, 16), goalie(42, "F. Gustavsson", "00:00", 0, 0)] },
  },
};

export const closeShotMap = {
  available: true, game_id: closeGame.id, away: "MTL", home: "MIN",
  shots: [
    // MTL: 20 on goal (4 goals), 6 misses — 2.10 xG.
    goal(115, "away", 1, "05:24", "Cole Caufield", 0.18),
    goal(217, "away", 1, "13:06", "Nick Suzuki", 0.32),
    goal(835, "away", 3, "06:33", "Alex Newhook", 0.12),
    goal(1025, "away", 4, "00:36", "Dylan Larkin", 0.25),
    ...rows(16, "away", 0.06),
    ...rows(6, "away", 0.045, { event: "missed-shot" }),
    // MIN: 45 on goal (3 goals), 12 misses — 4.25 xG.
    goal(658, "home", 2, "16:40", "Kirill Kaprizov", 0.22, "PP"),
    goal(812, "home", 3, "05:11", "Bobby Brink", 0.15),
    goal(868, "home", 3, "08:25", "Kirill Kaprizov", 0.28, "PP"),
    ...rows(30, "home", 0.05),
    ...rows(8, "home", 0.09),
    ...rows(4, "home", 0.24),
    ...rows(12, "home", 0.035, { event: "missed-shot" }),
  ],
};

// Newhook's go-ahead goal in the 3rd (6:33 = game second 2793) as the biggest swing.
export const closeWinProbability = {
  available: true, pregame: 0.58, playoff: false,
  points: [[0, 0.58], [2793, 0.55], [2793, 0.32], [3636, 0]],
  goals: [{ second: 2793, team: "away", scorer: "A. Newhook", before: 0.55, after: 0.32 }],
  swing: { second: 2793, team: "away", scorer: "A. Newhook", before: 0.55, after: 0.32 },
};

// ── Lopsided: OTT 5 at CHI 2. Shots on goal were even (28–29). ──
export const lopsidedGame = {
  id: 2026020577, gameState: "OFF", gameDate: "2026-12-20", gameType: 2,
  gameOutcome: { lastPeriodType: "REG" },
  awayTeam: { abbrev: "OTT", score: 5, placeName: { default: "Ottawa" }, commonName: { default: "Senators" } },
  homeTeam: { abbrev: "CHI", score: 2, placeName: { default: "Chicago" }, commonName: { default: "Blackhawks" } },
  linescore: {
    byPeriod: [
      { periodDescriptor: REG(1), away: 2, home: 0 },
      { periodDescriptor: REG(2), away: 1, home: 0 },
      { periodDescriptor: REG(3), away: 2, home: 2 },
    ],
    totals: { away: 5, home: 2 },
  },
  teamGameStats: [{ category: "sog", awayValue: 28, homeValue: 29 }],
  summary: {
    scoring: [
      { periodDescriptor: REG(1), goals: [
        scored(123, 1, "REG", "05:18", "OTT", "J. Spence", 1, 0),
        scored(204, 1, "REG", "07:14", "OTT", "D. Batherson", 2, 0, { strength: "pp" }),
      ] },
      { periodDescriptor: REG(2), goals: [scored(2611509, 2, "REG", "18:15", "OTT", "M. Amadio", 3, 0)] },
      { periodDescriptor: REG(3), goals: [
        scored(2612651, 3, "REG", "05:39", "OTT", "D. Batherson", 4, 0),
        scored(2611653, 3, "REG", "07:57", "CHI", "S. Rinzel", 4, 1),
        scored(2611776, 3, "REG", "17:55", "CHI", "O. Moore", 4, 2),
        scored(2611786, 3, "REG", "18:53", "OTT", "T. Stützle", 5, 2, { goalModifier: "empty-net" }),
      ] },
    ],
  },
  playerByGameStats: {
    awayTeam: { forwards: [], defense: [], goalies: [goalie(51, "L. Ullmark", "59:53", 29, 27), goalie(52, "S. Ersson", "00:00", 0, 0)] },
    homeTeam: { forwards: [], defense: [], goalies: [goalie(61, "D. Commesso", "55:23", 27, 23), goalie(62, "S. Martin", "00:00", 0, 0)] },
  },
};

export const lopsidedShotMap = {
  available: true, game_id: lopsidedGame.id, away: "OTT", home: "CHI",
  shots: [
    // OTT: 28 on goal (4 goals + 1 empty-net goal), 8 misses — 3.41 xG without the empty net.
    goal(123, "away", 1, "05:18", "Jake Spence", 0.35),
    goal(204, "away", 1, "07:14", "Drake Batherson", 0.30, "PP"),
    goal(2611509, "away", 2, "18:15", "Michael Amadio", 0.22),
    goal(2612651, "away", 3, "05:39", "Drake Batherson", 0.28),
    goal(2611786, "away", 3, "18:53", "Tim Stützle", 0.9, "EN"),
    ...rows(15, "away", 0.06),
    ...rows(8, "away", 0.13),
    ...rows(8, "away", 0.04, { event: "missed-shot" }),
    // CHI: 29 on goal (2 goals), 5 misses — 1.95 xG.
    goal(2611653, "home", 3, "07:57", "Sam Rinzel", 0.25),
    goal(2611776, "home", 3, "17:55", "Oliver Moore", 0.18),
    ...rows(20, "home", 0.05),
    ...rows(7, "home", 0.07),
    ...rows(5, "home", 0.006, { event: "missed-shot" }),
  ],
};
