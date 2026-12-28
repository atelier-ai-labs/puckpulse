// PP-031: what the Player DNA hero may show from GET /players/{id}. That response is always the player's current
// club and season, so anything from it is dropped when it doesn't match the 5-on-5 row on screen.

// "Avery Lind" -> ["Avery", "Lind"]; a single name is all last name.
export function nameParts(name) {
  const [first, ...rest] = String(name).trim().split(/\s+/);
  return rest.length ? [first, rest.join(" ")] : ["", first];
}

export function initials(name) {
  const [first, last] = nameParts(name);
  return `${first.charAt(0)}${last.charAt(0)}`.toUpperCase();
}

// Portrait, number and logo, only while he's still with the club the row names.
export function clubIdentity(player, row) {
  if (!player || player.player_id !== row.player_id || player.team_abbrev !== row.team_abbrev) return {};
  return { portrait: player.headshot_url || null, number: player.sweater_number ?? null, logo: player.team_logo_url || null };
}

// All-situations totals for the season on screen, or null.
export function seasonTotals(player, row, seasonId) {
  if (!player || player.player_id !== row.player_id) return null;
  const season = player.season_stats?.find((s) => s.season_id === seasonId);
  if (!season) return null;
  return {
    games: season.games_played ?? null,
    goals: season.goals ?? null,
    assists: season.assists ?? null,
    points: season.points ?? null,
    war: player.advanced_stats?.season_id === seasonId ? player.war?.war ?? null : null,
  };
}

// Type size in hero units (1/100 of the hero's width) that keeps a long name on one line of the banner's text half.
export function fitName(text, max) {
  return Math.min(max, Math.round((50 / (0.5 * Math.max(text.length, 1))) * 10) / 10);
}
