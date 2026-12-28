import { HIGH, LOW } from "./playerImpact.js";

const valid = (value) => Number.isFinite(value) && value >= 0 && value <= 100;

// Use published five-on-five comparisons, never infer a player's effect from
// his team's results. Prefer the less obvious story among qualified forwards.
export function pickSpotlight(team, impact, roster) {
  if (!Array.isArray(impact?.players) || !Array.isArray(roster) ||
      !impact.season_id || (team.season_id && team.season_id !== impact.season_id)) return null;
  const active = new Map(roster.filter((p) => p?.team_abbrev === team.team_abbrev &&
    p.season_id === impact.season_id).map((p) => [p.player_id, p]));
  const stories = [];
  for (const row of impact.players) {
    if (!row?.qualified || row.group !== "F" || row.team_abbrev !== team.team_abbrev ||
        row.season_id !== impact.season_id || !row.name || !Number.isInteger(row.player_id) ||
        !active.has(row.player_id)) continue;
    const share = row.metrics?.xg_share;
    const own = row.metrics?.ixg60?.league_percentile;
    if (!valid(share?.value) || share.value <= 50 || !valid(share.league_percentile) ||
        share.league_percentile < HIGH || !valid(own)) continue;
    if (own <= LOW || own >= HIGH) {
      stories.push({ row, player: active.get(row.player_id), share, own, quiet: own <= LOW });
    }
  }
  return stories.sort((a, b) => Number(b.quiet) - Number(a.quiet) ||
    b.share.league_percentile - a.share.league_percentile || a.row.player_id - b.row.player_id)[0] ?? null;
}
