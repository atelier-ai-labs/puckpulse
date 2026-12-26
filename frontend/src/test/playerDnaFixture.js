// Synthetic GET /players/{id}/dna and GET /players/{id} responses, in the shapes backend/player_dna.py and api.py serve,
// for Avery Lind (player 1) in playerImpactFixture.js. Every name, location and number is made up for tests and QA
// captures; none of it is real player data.

const half = (toi_seconds, games, attempts, xgf, xga) => ({ toi_seconds, games, attempts, xgf, xga, xg_share: (100 * xgf) / (xgf + xga) });

const split = (teammate_id, teammate_name, position_group, matched_games, together, apart, exclusions = {}, team_abbrev = "PIT") => ({
  teammate_id, teammate_name, position_group, team_abbrev, matched_games, together, apart,
  exclusions: { missing_shifts: 0, incomplete_shifts: 0, player_out: 0, other_club: 0, ...exclusions },
});

const shot = (n, game_date, opponent, x, y, xg, event = "shot-on-goal") => ({
  id: `2026020${100 + n}-${n}`, game_id: 2026020100 + n, game_date, team_abbrev: "PIT", opponent, period: 1 + (n % 3), time: "10:00",
  event, goal: event === "goal", shot_type: "wrist", x, y, distance: Math.round(Math.hypot(89 - x, y) * 10) / 10, xg,
});

export const DNA = {
  player_id: 1,
  season_id: 20262027,
  linemates: {
    available: true, reason: null, through: "2026-12-20", rules: { min_attempts: 35, min_capture: 0.9 },
    games: { dressed: 32, missing_shifts: 1, incomplete_shifts: 1 }, below_sample: 4,
    splits: [
      split(2, "Bo Strand", "F", 28, half(15000, 28, 355, 12.4, 8.1), half(9600, 28, 214, 4.9, 6.4), { missing_shifts: 1, incomplete_shifts: 1, player_out: 2 }),
      split(11, "Gus Alder", "F", 25, half(12600, 25, 290, 9.8, 8.4), half(7200, 25, 166, 4.1, 4.4), { missing_shifts: 1 }),
      split(4, "Dane Okafor", "D", 30, half(9000, 30, 201, 7.0, 6.2), half(24000, 30, 548, 17.9, 18.8), { missing_shifts: 1, incomplete_shifts: 1 }),
      split(12, "Hal Brandt", "D", 29, half(8400, 29, 190, 6.6, 5.9), half(23000, 29, 520, 16.0, 17.2)),
      split(13, "Ivo Castellan", "F", 14, half(4200, 13, 96, 3.3, 3.6), half(6600, 14, 148, 4.7, 3.9), { player_out: 3, other_club: 9 }),
      split(14, "Jonas Alexandersson-Whitfield", "D", 27, half(3900, 25, 88, 2.7, 3.0), half(20400, 27, 470, 14.2, 13.6)),
      split(15, "Kit Marlow", "F", 21, half(1800, 15, 41, 1.6, 0.9), half(13200, 21, 300, 8.8, 9.9)),
    ],
  },
  shots: {
    available: true, reason: null, through: "2026-12-20", games_stored: 10, games_with_shots: 10,
    attempts: 11, goals: 2, xg: 1.11, unlocated: 1,
    shots: [
      shot(1, "2026-12-20", "WSH", 81, 6, 0.21, "goal"), shot(2, "2026-12-18", "BOS", 70, 18, 0.07),
      shot(3, "2026-12-15", "NYR", 62, -20, 0.05, "missed-shot"), shot(4, "2026-12-12", "PHI", 85, -4, 0.17),
      shot(5, "2026-12-09", "NJD", 74, 9, 0.12), shot(6, "2026-12-05", "CBJ", 78, 3, 0.24, "goal"),
      shot(7, "2026-11-29", "BUF", 55, 31, 0.02), shot(8, "2026-11-22", "DET", 80, 11, 0.13, "missed-shot"),
      shot(9, "2026-11-14", "MTL", 66, 24, 0.06), shot(10, "2026-11-07", "NYI", -20, 5, 0.01),
    ],
  },
};

const season = (season_id, teams, games_played, goals, assists, season_type = "regular_season") => ({
  season_id, season_type, teams, games_played, goals, assists, points: goals + assists,
});

export const PLAYER = {
  player_id: 1, first_name: "Avery", last_name: "Lind", position_code: "R", team_abbrev: "PIT", sweater_number: 41,
  season_stats: [{ season_id: 20262027, games_played: 32, goals: 6, assists: 14, points: 20, plus_minus: 3, shots: 61, pim: 8 }],
  advanced_stats: { season_id: 20262027, games_played: 32, icetime_seconds: 22920, corsi_for_pct: 0.52, xgoals_for_pct: 0.5484, pdo: 100.2 },
  advanced_percentiles: null, goalie_advanced_stats: null,
  war: {
    war: 0.42, gar: 2.6, games_played: 32, group: "forwards", rank: 171, of: 520,
    parts: { ev_offense: 1.31, ev_defense: 0.82, finishing: -0.55, power_play: -0.21, penalty_kill: 0, penalties: 0.3 },
  },
  career_totals: { regular_season: { games_played: 119, goals: 21, assists: 46, points: 67 }, playoffs: null },
  season_history: [
    season(20262027, "PIT", 32, 6, 14), season(20252026, "CHI / PIT", 71, 13, 27), season(20252026, "PIT", 5, 1, 1, "playoffs"),
    season(20242025, "CHI", 16, 2, 5),
  ],
};
