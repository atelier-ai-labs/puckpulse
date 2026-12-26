// PP-021: what a fan can do on a day without NHL games. Pure helpers over the
// existing contracts: GET /games/calendar/{YYYY-MM} ({ season_start,
// season_end, days: [{ date, games }] }, in-season game days only) and
// GET /games/date/{date} ({ games }). No new endpoint, no polling.
import { phase } from "../components/gameStatus.js";

const days = (calendars) =>
  calendars.flatMap((c) => (Array.isArray(c?.days) ? c.days : []))
    .filter((d) => d?.date && d.games > 0)
    .map((d) => d.date)
    .sort();

// The first listed game day after `date`, or null.
export function nextGameDay(date, calendars) {
  return days(calendars).find((d) => d > date) || null;
}

// The last listed game day before `date`, or null.
export function lastGameDay(date, calendars) {
  return days(calendars).filter((d) => d < date).at(-1) || null;
}

// How many games the calendar lists on `date` (0 when none or unknown).
export function listedGames(date, calendar) {
  return (calendar?.days || []).find((d) => d.date === date)?.games || 0;
}

// "before" the season opens, "after" it ends, "in" between, or "unknown"
// when the calendar has no bounds.
export function seasonPhase(date, calendar) {
  const start = calendar?.season_start;
  const end = calendar?.season_end;
  if (!start || !end) return "unknown";
  if (date < start) return "before";
  if (date > end) return "after";
  return "in";
}

const involves = (game, teams) => teams.includes(game.awayTeam?.abbrev) || teams.includes(game.homeTeam?.abbrev);
const byStart = (a, b) => String(a.startTimeUTC).localeCompare(String(b.startTimeUTC));

// Only an explicit not-started state counts (phase() reads unknown states as upcoming),
// and postponed, suspended or cancelled games are never a puck drop.
const NOT_STARTED = new Set(["FUT", "PRE"]);
const OFF_SCHEDULE = new Set(["PPD", "SUSP", "CNCL"]);
const playable = (g, now) => NOT_STARTED.has(g.gameState) && !OFF_SCHEDULE.has(g.gameScheduleState)
  && Date.parse(g.startTimeUTC) > now;

// A day's games still to start after `now` (ms), earliest first. Live, final, postponed,
// cancelled, untimed, unknown-state and stale FUT games (start already past) never count.
export function upcomingGames(games, now = Date.now()) {
  return games.filter((g) => playable(g, now)).sort(byStart);
}

// The next puck drop of the day: the earliest playable start (never a later favorite), or null.
export function featuredNext(games, now = Date.now()) {
  return upcomingGames(games, now)[0] || null;
}

// A followed team's first playable game that day, if any (shown apart, not as the puck drop).
export function followedNext(games, following = [], now = Date.now()) {
  return upcomingGames(games, now).find((g) => involves(g, following)) || null;
}

// The recap to feature from the last game day: a followed team's final, else the latest final.
// Only decided finals with both scores count; postponed or ungraded games never pose as a result.
export function featuredFinal(games, following = []) {
  const finals = games
    .filter((g) => phase(g) === "final" && Number.isInteger(g.awayTeam?.score) && Number.isInteger(g.homeTeam?.score))
    .sort(byStart);
  return finals.find((g) => involves(g, following)) || finals.at(-1) || null;
}
