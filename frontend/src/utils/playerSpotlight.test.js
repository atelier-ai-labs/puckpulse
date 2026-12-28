import { pickSpotlight } from "./playerSpotlight.js";

const team = { team_abbrev: "PIT", season_id: 20262027 };
const player = { ...team, player_id: 1 };
const row = {
  ...player, name: "Example Forward", group: "F", qualified: true,
  metrics: { xg_share: { value: 55, league_percentile: 81 }, ixg60: { league_percentile: 26 } },
};
const impact = { season_id: team.season_id, players: [row] };

it("prefers a less obvious story but can also highlight a strong shooter", () => {
  const shooter = { ...row, player_id: 2, metrics: { ...row.metrics, ixg60: { league_percentile: 90 } } };
  const data = { ...impact, players: [shooter, row] };
  expect(pickSpotlight(team, data, [shooter, player])).toMatchObject({ row, quiet: true });
  expect(pickSpotlight(team, data, [shooter])).toMatchObject({ row: shooter, quiet: false });
});

it("hides missing, stale or mismatched team and season data", () => {
  expect(pickSpotlight(team, null, [player])).toBeNull();
  expect(pickSpotlight(team, impact, [])).toBeNull();
  expect(pickSpotlight({ ...team, team_abbrev: "BOS" }, impact, [player])).toBeNull();
  expect(pickSpotlight({ ...team, season_id: 20272028 }, impact, [player])).toBeNull();
  expect(pickSpotlight(team, impact, [{ ...player, season_id: 20252026 }])).toBeNull();
});

it.each([
  { qualified: false }, { group: "D" }, { metrics: {} }, { team_abbrev: "BOS" },
  { metrics: { ...row.metrics, ixg60: { league_percentile: null } } },
  { metrics: { ...row.metrics, xg_share: { value: 48, league_percentile: 72 } } },
])("omits unsupported comparisons %o", (change) => {
  expect(pickSpotlight(team, { ...impact, players: [{ ...row, ...change }] }, [player])).toBeNull();
});
