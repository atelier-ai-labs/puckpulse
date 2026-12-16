// PP-019: one plain-language answer to "what am I looking at?" beside the
// shot map, danger map and win-probability chart. Deterministic copy built
// only from data the views already draw: the NHL play-by-play shot rows and
// PuckPulse xG from GET /games/{id}/shot-map, and the curve from
// GET /games/{id}/win-probability. No model call, no new data source, and
// never odds, prices, picks or advice on what to bet.

const SIDES = ["away", "home"];
// A shots-on-goal lead smaller than this isn't worth naming.
export const SHOT_GAP = 3;
// An expected-goals gap smaller than this (in goals) is treated as even.
export const XG_GAP = 0.3;
// With fewer unblocked attempts than this in the selected scope, say it's too early.
export const MIN_ATTEMPTS = 6;

const ordinal = (n) => ["", "1st", "2nd", "3rd"][n] || (n === 4 ? "overtime" : `${n - 3}OT`);
const xg = (value) => value.toFixed(2);
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const onGoal = (shot) => shot.event === "goal" || shot.event === "shot-on-goal";

// Totals for one side within the filters the map is using right now.
export function mapTotals(shots, { period = 0, danger = false, excludeEmpty = false } = {}) {
  const scoped = (shots || []).filter((shot) => !period || shot.period === period);
  // The empty-net checkbox only filters the danger map (as ShotMap does).
  const attempts = scoped.filter((shot) => !(danger && excludeEmpty && shot.strength === "EN"));
  return Object.fromEntries(SIDES.map((side) => {
    const mine = attempts.filter((shot) => shot.team === side);
    return [side, {
      shots: mine.filter(onGoal).length,
      attempts: mine.length,
      xg: mine.reduce((sum, shot) => sum + shot.xg, 0),
      goals: mine.filter((shot) => shot.goal).length,
    }];
  }));
}

// "In the 2nd", "So far", "Over the game".
function scope(period, live, currentPeriod) {
  if (period) return live && period === currentPeriod ? `In the ${ordinal(period)} so far` : `In the ${ordinal(period)}`;
  return live ? "So far" : "Over the game";
}

const leader = (totals, key, gap) => {
  const diff = totals.home[key] - totals.away[key];
  if (Math.abs(diff) < gap) return null;
  return diff > 0 ? "home" : "away";
};
const other = (side) => (side === "home" ? "away" : "home");

// explainMap(shots, filters, {teams, live, currentPeriod}) ->
// {text, guide, facts: [{label, away, home}], filters} — always returns an
// answer when there are shot rows, including a "too early" one.
export function explainMap(shots, { period = 0, danger = false, excludeEmpty = false } = {}, { teams, live = false, currentPeriod } = {}) {
  const totals = mapTotals(shots, { period, danger, excludeEmpty });
  const when = scope(period, live, currentPeriod);
  const name = (side) => teams[side];
  const shotPair = (side) => `${totals[side].shots}–${totals[other(side)].shots}`;
  const xgPair = (side) => `${xg(totals[side].xg)} expected goals to ${xg(totals[other(side)].xg)}`;
  const attempts = totals.away.attempts + totals.home.attempts;
  const emptyNote = danger && excludeEmpty ? " with empty-net attempts left out" : "";

  // Present tense while the game is on, past tense once it's final.
  const v = live
    ? { has: "has", hadChances: "has had", leads: "leads", is: "is", are: "are", were: "are" }
    : { has: "had", hadChances: "had", leads: "led", is: "was", are: "were", were: "were" };

  let text;
  if (attempts < MIN_ATTEMPTS) {
    text = `${when}, there ${attempts === 1 ? v.is : v.are} only ${plural(attempts, "unblocked attempt")}${emptyNote}: too few to say who had the better chances.`;
  } else {
    const shotLead = leader(totals, "shots", SHOT_GAP);
    const xgLead = leader(totals, "xg", XG_GAP);
    if (shotLead && xgLead && shotLead !== xgLead) {
      // The contrast the maps are best at showing, led by the view's own measure.
      text = danger
        ? `${when}, ${name(xgLead)} ${v.hadChances} the more dangerous chances (${xgPair(xgLead)}${emptyNote}), even though ${name(shotLead)} ${v.has} more shots on goal (${shotPair(shotLead)}).`
        : `${when}, ${name(shotLead)} ${v.has} more shots on goal (${shotPair(shotLead)}), but ${name(xgLead)} ${v.hadChances} the more dangerous chances: ${xgPair(xgLead)}.`;
    } else if (danger) {
      text = xgLead
        ? `${when}, ${name(xgLead)} ${v.hadChances} the more dangerous chances: ${xgPair(xgLead)}${emptyNote}. The hottest areas show where they came from.`
        : `${when}, chance quality ${v.is} close: ${name("away")} ${xg(totals.away.xg)} expected goals, ${name("home")} ${xg(totals.home.xg)}${emptyNote}.`;
    } else if (shotLead) {
      text = xgLead === shotLead
        ? `${when}, ${name(shotLead)} ${v.leads} in shots on goal (${shotPair(shotLead)}) and in chance quality (${xgPair(shotLead)}).`
        : `${when}, ${name(shotLead)} ${v.leads} in shots on goal (${shotPair(shotLead)}), but chance quality ${v.is} close (${name("away")} ${xg(totals.away.xg)}, ${name("home")} ${xg(totals.home.xg)} expected goals).`;
    } else {
      text = xgLead
        ? `${when}, shots on goal ${v.are} close (${name("away")} ${totals.away.shots}, ${name("home")} ${totals.home.shots}), but ${name(xgLead)} ${v.hadChances} the better chances: ${xgPair(xgLead)}.`
        : `${when}, the teams ${v.were} close in both shots on goal (${name("away")} ${totals.away.shots}, ${name("home")} ${totals.home.shots}) and chance quality.`;
    }
  }

  const guide = danger
    ? `Each unblocked attempt is weighted by its expected goals (xG). Hotter colors mean more dangerous chances from that area. ${name("away")} attacks left, ${name("home")} attacks right.`
    : `Each dot is a shot on goal; large dots are goals. ${name("away")} attacks left, ${name("home")} attacks right. Switch to Danger map to see chance quality.`;
  const facts = [
    { label: "Shots on goal", away: String(totals.away.shots), home: String(totals.home.shots) },
    { label: "Unblocked attempts", away: String(totals.away.attempts), home: String(totals.home.attempts) },
    { label: "Expected goals (xG)", away: xg(totals.away.xg), home: xg(totals.home.xg) },
    { label: "Goals on these attempts", away: String(totals.away.goals), home: String(totals.home.goals) },
  ];
  const filters = [
    period ? `${ordinal(period)} period only` : "All periods",
    danger ? (excludeEmpty ? "Empty-net attempts excluded" : "Empty-net attempts included") : "All shots on goal",
  ].join(" · ");
  return { text, guide, facts, filters };
}

const pct = (p) => `${Math.round(p * 100)}%`;

// explainWinProbability(data, {away, home, final}) -> {text, guide} or null.
// `data` is the win-probability response; p is the home team's chance.
// `winner` (an abbrev from the box score) names the final result when known.
export function explainWinProbability(data, { away, home, final = false, winner }) {
  const points = data?.points;
  if (!data?.available || !points?.length) return null;
  const teamFor = (p) => (p >= 0.5 ? home : away);
  const sideChance = (p) => (p >= 0.5 ? p : 1 - p);
  const start = data.pregame ?? points[0][1];
  const now = points[points.length - 1][1];
  const swing = data.swing;
  const swingTeam = swing && (swing.team === "home" ? home : away);
  const swingText = swing ? ` The biggest swing was ${swing.scorer || swingTeam}'s goal for ${swingTeam}.` : "";
  const opener = `Before puck drop, PuckPulse's model gave ${teamFor(start)} a ${pct(sideChance(start))} chance to win.`;
  let text;
  if (final) {
    const won = winner || teamFor(now);
    const favored = Math.abs(start - 0.5) > 0.001 && won === teamFor(start);
    text = `${opener} ${won} won${favored ? ", as favored" : ""}.${swingText}`;
  } else {
    text = `${opener} The model now gives ${teamFor(now)} ${pct(sideChance(now))}.${swingText}`;
  }
  const guide = `The line is ${home}'s chance to win through the game: above 50% favors ${home}, below favors ${away}. Dots are goals.`;
  return { text, guide };
}
