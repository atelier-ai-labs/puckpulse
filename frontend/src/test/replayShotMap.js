// PP-019 replay fixture: a full NJD at BUF game in the exact shape of
// GET /games/{id}/shot-map (backend/api.py game_shot_map). The rows are
// hand-built, not a real game's feed: NJD outshoots BUF but BUF has the
// better chances overall, the 2nd period runs the other way, and the 3rd
// ends with an empty-net goal, so every filter changes the answer.
let id = 0;
const rows = (count, fields) => Array.from({ length: count }, (_, n) => ({
  id: ++id, time: `${String(2 + n).padStart(2, "0")}:${String(10 + n).padStart(2, "0")}`,
  player: fields.team === "away" ? "Jack Hughes" : "Tage Thompson", shot_type: "wrist",
  event: "shot-on-goal", goal: false, strength: "EV", rebound: false, rush: false,
  x: fields.team === "away" ? -60 + n : 60 - n, y: n % 2 ? 8 : -8, distance: 30,
  ...fields,
}));

export const replayGame = {
  id: 2026020419, gameState: "OFF",
  awayTeam: { abbrev: "NJD", score: 1 }, homeTeam: { abbrev: "BUF", score: 3 },
  linescore: { byPeriod: [1, 2, 3].map((number) => ({ periodDescriptor: { number, periodType: "REG" }, away: number === 2 ? 1 : 0, home: number === 2 ? 0 : 1 })) },
};

export const replayShotMap = {
  available: true, game_id: replayGame.id, away: "NJD", home: "BUF",
  shots: [
    // 1st: NJD 9 shots on goal for 0.42 xG; BUF 5 for 0.95.
    ...rows(9, { period: 1, team: "away", xg: 0.04 }),
    ...rows(2, { period: 1, team: "away", xg: 0.03, event: "missed-shot" }),
    ...rows(4, { period: 1, team: "home", xg: 0.15 }),
    ...rows(1, { period: 1, team: "home", xg: 0.35, event: "goal", goal: true, player: "Rasmus Dahlin" }),
    // 2nd: NJD 7 for 1.00; BUF 3 for 0.19.
    ...rows(6, { period: 2, team: "away", xg: 0.12 }),
    ...rows(1, { period: 2, team: "away", xg: 0.28, event: "goal", goal: true, player: "Nico Hischier" }),
    ...rows(3, { period: 2, team: "home", xg: 0.05 }),
    ...rows(1, { period: 2, team: "home", xg: 0.04, event: "missed-shot" }),
    // 3rd: NJD 4 for 0.24; BUF 6 for 1.30, 0.90 of it an empty-net goal.
    ...rows(4, { period: 3, team: "away", xg: 0.06 }),
    ...rows(5, { period: 3, team: "home", xg: 0.08 }),
    ...rows(1, { period: 3, team: "home", xg: 0.9, event: "goal", goal: true, strength: "EN", player: "Alex Tuch" }),
  ],
};
