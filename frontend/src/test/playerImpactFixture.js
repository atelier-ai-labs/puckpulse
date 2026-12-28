// A synthetic GET /players/impact response in the shape backend/player_impact.py serves.
// Names and numbers are made up for tests and QA captures; they are not real player data.

const metric = (value, league_percentile, league_peers, team_rank, team_peers, team_tied = false) => ({
  value, league_percentile, league_peers, team_rank, team_tied, team_peers,
});

export const skater = (id, name, team, pos, extra) => ({
  player_id: id, name, team_abbrev: team, position_code: pos, group: pos === "D" ? "D" : "F",
  season_id: 20262027, games_played: 32, toi_seconds: 22920, xgf: 15.1, xga: 12.4, ixg: 3.5,
  qualified: true, sample: "ok",
  metrics: { xg_share: metric(54.9, 79.3, 434, 3, 14), ixg60: metric(0.55, 20.4, 434, 12, 14) },
  ...extra,
});

export const IMPACT = {
  season_id: 20262027,
  as_of: "2026-12-21T09:30:00",
  rules: { floor_seconds: 7800, floor_share_of_median: 1 / 3, min_league_peers: 20, min_team_peers: 3 },
  groups: { F: { label: "forwards", players: 5, qualified: 3 }, D: { label: "defensemen", players: 1, qualified: 1 } },
  excluded: { other_season: 0, goalies: 2 },
  players: [
    skater(1, "Avery Lind", "PIT", "R", {
      xgf: 15.123, xga: 12.456,
      metrics: { xg_share: metric(54.83516, 79.3, 434, 3, 14), ixg60: metric(0.549738, 20.4, 434, 12, 14) },
    }),
    skater(2, "Bo Strand", "PIT", "C", {
      metrics: { xg_share: metric(51.5, 60.1, 434, 5, 14, true), ixg60: metric(1.21, 88.0, 434, 1, 14) },
    }),
    skater(3, "Cal Moreau", "BOS", "L", {
      metrics: { xg_share: metric(44.2, 12.0, 434, 11, 13), ixg60: metric(0.8, 50.0, 434, 6, 13) },
    }),
    skater(4, "Dane Okafor", "PIT", "D", {
      metrics: { xg_share: metric(52.0, 66.0, 230, 2, 7), ixg60: metric(0.2, 40.0, 230, 4, 7) },
    }),
    skater(5, "Eli Varga", "PIT", "C", {
      toi_seconds: 1500, games_played: 3, qualified: false, sample: "low_minutes", ixg: 0.4,
      metrics: { xg_share: metric(70.0, null, 434, null, 14), ixg60: metric(0.96, null, 434, null, 14) },
    }),
    skater(6, "Finn Hale", "BOS", "C", {
      toi_seconds: 0, games_played: 1, qualified: false, sample: "no_minutes", xgf: null, xga: null, ixg: 0,
      metrics: { xg_share: metric(null, null, 434, null, 13), ixg60: metric(null, null, 434, null, 13) },
    }),
  ],
};
