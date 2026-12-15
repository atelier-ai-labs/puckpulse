// PP-016: one fan-facing "What to watch" line for an upcoming game, with the
// numbers behind it. Built only from the facts the Tonight board already has
// (GET /tonight: rest and travel, recent form from expected goals, and the
// likely starters), so it adds no model call and never states a value the
// board doesn't hold. It is not the betting-oriented pregame brief, and it
// never mentions odds, prices or picks.
//
// whatToWatch(board, {away, home}) -> {text, evidence: [...]} or null when no
// fact is strong enough to lead with (the insight is then hidden, not empty).
import { starter } from "./goalies.js";
import { formatPct } from "./odds.js";

export const MAX_WORDS = 25;
// A form gap smaller than this (in share of expected goals) isn't a story.
export const FORM_GAP = 0.05;
// Fewer games than this is too little form to lead with.
const MIN_FORM_GAMES = 5;

const SIDES = ["away", "home"];
export const wordCount = (text) => text.trim().split(/\s+/).filter(Boolean).length;
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const shortDate = (iso) => {
  const d = new Date(`${iso}T12:00:00`);
  return Number.isNaN(d.getTime()) ? null : d.toLocaleDateString([], { month: "short", day: "numeric" });
};

// A starter's status in plain words: confirmed only when a beat reporter says
// so; everything else (expected, NHL.com's lineup, our projection) is projected.
export function starterStatus(board, side) {
  const reported = board?.reported_starters?.[side];
  if (reported) {
    const confirmed = String(reported.status || "").toLowerCase() === "confirmed";
    return confirmed
      ? { confirmed: true, label: "Confirmed", source: "beat reporters via RotoWire" }
      : { confirmed: false, label: "Projected", source: `beat reporters via RotoWire (${reported.status || "unconfirmed"})` };
  }
  if (board?.nhl_starters?.[side]) return { confirmed: false, label: "Projected", source: "NHL.com projected lineup" };
  const top = board?.goalies?.[side]?.[0];
  if (top?.prob != null) return { confirmed: false, label: "Projected", source: `PuckPulse projection, ${formatPct(top.prob)} to start` };
  return null;
}

function goalieEvidence(board, teams) {
  const rows = SIDES.map((side) => {
    const g = board ? starter(board, side) : null;
    const status = starterStatus(board, side);
    return g && status ? { team: teams[side], value: `${g.name} · ${status.label}`, note: status.source } : null;
  }).filter(Boolean);
  return rows.length ? { label: "In net", window: "Tonight's starters; they can change until puck drop.", rows } : null;
}

const restDays = (board, side) => {
  const travel = board.travel?.[side];
  if (board.b2b?.[side] || travel?.rest_days === 0) return 0;
  return travel && travel.rest_days != null && travel.rest_days >= 0 ? travel.rest_days : null;
};

// One team on the second night of a back-to-back against a rested one.
function restInsight(board, teams) {
  const days = Object.fromEntries(SIDES.map((side) => [side, restDays(board, side)]));
  const tired = SIDES.find((side) => days[side] === 0);
  const rested = SIDES.find((side) => side !== tired);
  if (!tired || days[rested] == null || days[rested] < 1) return null;
  const text = `${teams[tired]} plays its second game in two nights, while ${teams[rested]} has had ${plural(days[rested], "day")} of rest. Watch the legs late.`;
  const rows = SIDES.map((side) => {
    const travel = board.travel?.[side];
    const last = travel?.last_game ? shortDate(travel.last_game) : null;
    const where = travel?.last_opponent ? `${travel.last_home ? "vs" : "at"} ${travel.last_opponent}` : null;
    const value = days[side] === 0 ? "2nd night of a back-to-back" : `${plural(days[side], "day")} of rest`;
    return { team: teams[side], value, note: [last && `last played ${last}`, where].filter(Boolean).join(" ") || null };
  });
  return { text, facts: [{ label: "Rest", window: "Days since each team's last game.", rows }] };
}

// One team clearly ahead on chances (share of expected goals) recently.
function formInsight(board, teams) {
  const form = Object.fromEntries(SIDES.map((side) => [side, board.form?.[side]]));
  const usable = SIDES.every((side) => form[side]?.xg_pct != null && form[side].games >= MIN_FORM_GAMES);
  if (!usable) return null;
  const gap = form.home.xg_pct - form.away.xg_pct;
  if (Math.abs(gap) < FORM_GAP) return null;
  const [ahead, behind] = gap > 0 ? ["home", "away"] : ["away", "home"];
  const sameWindow = form.away.games === form.home.games;
  const text = sameWindow
    ? `${teams[ahead]} has created ${formatPct(form[ahead].xg_pct)} of the expected goals over its last ${form[ahead].games} games; ${teams[behind]} ${formatPct(form[behind].xg_pct)}. Can ${teams[behind]} close that gap?`
    : `${teams[ahead]} created ${formatPct(form[ahead].xg_pct)} of expected goals in its last ${form[ahead].games} games; ${teams[behind]} ${formatPct(form[behind].xg_pct)} in ${form[behind].games}. Can ${teams[behind]} close the gap?`;
  const rows = SIDES.map((side) => ({
    team: teams[side],
    value: `${formatPct(form[side].xg_pct)} of expected goals · goals ${form[side].goals_for}–${form[side].goals_against}`,
    note: form[side].xg_for != null && form[side].xg_against != null
      ? `expected goals ${form[side].xg_for}–${form[side].xg_against}` : null,
  }));
  const window = form.away.games === form.home.games
    ? `Each team's last ${form.away.games} games (all situations, within the past 60 days).`
    : `Last ${form.away.games} games for ${teams.away}, ${form.home.games} for ${teams.home} (within the past 60 days).`;
  return { text, facts: [{ label: "Recent form", window, rows }] };
}

// Both starters known: the goalie matchup itself.
function goalieInsight(board, teams) {
  const names = Object.fromEntries(SIDES.map((side) => [side, starter(board, side)?.name]));
  const status = Object.fromEntries(SIDES.map((side) => [side, starterStatus(board, side)]));
  if (!SIDES.every((side) => names[side] && status[side])) return null;
  const both = SIDES.every((side) => status[side].confirmed);
  const text = `In net: ${names.away} for ${teams.away} against ${names.home} for ${teams.home}${both ? "" : " (not all confirmed yet)"}.`;
  return { text, facts: [] };
}

const CANDIDATES = [restInsight, formInsight, goalieInsight];

export function whatToWatch(board, teams) {
  if (!board || !teams?.away || !teams?.home) return null;
  for (const build of CANDIDATES) {
    const found = build(board, teams);
    if (!found || wordCount(found.text) > MAX_WORDS) continue;
    const goalies = goalieEvidence(board, teams);
    return { text: found.text, evidence: [...found.facts, ...(goalies ? [goalies] : [])] };
  }
  return null;
}
