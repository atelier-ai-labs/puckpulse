// Explore's featured head-to-head (PP-032), from two GET /players/{id}
// responses. An example pair: shown only when both profiles load with a
// played season in common, then opened straight in Compare.
import { isGoalie } from "./compare.js";

export const FEATURED_PAIR = { a: 8471675, b: 8471214 }; // Sidney Crosby, Alex Ovechkin

// "2025–26" from 20252026.
export const seasonLabel = (id) => `${String(id).slice(0, 4)}–${String(id).slice(6, 8)}`;

// "SC" from Sidney Crosby: shown under the headshot, so a missing or broken
// image still leaves a readable mark.
export function initials(player) {
  const first = (s) => (String(s || "").trim().match(/\p{L}/u)?.[0] || "").toUpperCase();
  return first(player?.first_name) + first(player?.last_name);
}

function latestSeason(player) {
  return (player?.season_stats || [])
    .filter((s) => s.season_id && s.games_played > 0)
    .reduce((best, s) => (!best || s.season_id > best.season_id ? s : best), null);
}

// { season, stat, a, b } when both are real profiles of the same kind
// (skaters or goalies) whose latest played season is the same; else null.
export function featuredComparison(pa, pb) {
  const valid = (p) => p && p.player_id && p.last_name;
  if (!valid(pa) || !valid(pb) || isGoalie(pa) !== isGoalie(pb)) return null;
  const sa = latestSeason(pa);
  const sb = latestSeason(pb);
  if (!sa || !sb || sa.season_id !== sb.season_id) return null;
  const stat = isGoalie(pa) ? "wins" : "points";
  const side = (p, s) => ({
    id: p.player_id, name: p.last_name, initials: initials(p), headshot: p.headshot_url || null, value: s[stat], games: s.games_played,
  });
  return { season: sa.season_id, stat, a: side(pa, sa), b: side(pb, sb) };
}
