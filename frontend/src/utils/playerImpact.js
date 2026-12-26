// PP-023 player impact: wording and display formatting for the rows served by
// GET /players/impact (backend/player_impact.py). Every number is worked out
// once on the server; these helpers only round for display, pick words, and
// filter or sort the rows. The casual insight and the exact-values table both
// read the same row through these functions, so the two paths can't disagree.

import { ordinal } from "./ordinal.js";

export const METRICS = [
  {
    key: "xg_share",
    label: "On-ice xG share",
    plain: "Team chances",
    hint: "Share of the expected goals, for and against, while he's on the ice at 5-on-5",
  },
  {
    key: "ixg60",
    label: "Individual xG per 60",
    plain: "Own shots",
    hint: "Expected goals from his own shots per 60 minutes at 5-on-5",
  },
];

export const GROUPS = { F: "forwards", D: "defensemen" };

// Percentile bands for the plain-language clauses, matching the player page's bars.
export const HIGH = 67;
export const LOW = 33;

const DASH = "—";

// Display rounding, applied last.
export function formatShare(value, digits = 1) {
  return value == null ? DASH : `${value.toFixed(digits)}%`;
}

export function formatPer60(value, digits = 2) {
  return value == null ? DASH : value.toFixed(digits);
}

export function formatValue(key, value, exact = false) {
  return key === "xg_share" ? formatShare(value, exact ? 2 : 1) : formatPer60(value, exact ? 3 : 2);
}

export function formatTotal(value) {
  return value == null ? DASH : value.toFixed(3);
}

export function formatMinutes(seconds) {
  return seconds == null ? DASH : String(Math.round(seconds / 60));
}

export function formatPercentile(pct) {
  return pct == null ? DASH : ordinal(Math.round(pct));
}

// "3rd of 14", "T-2nd of 14" for a shared rank.
export function formatTeamRank(metric) {
  if (!metric || metric.team_rank == null) return DASH;
  return `${metric.team_tied ? "T-" : ""}${ordinal(metric.team_rank)} of ${metric.team_peers}`;
}

export function band(pct) {
  if (pct == null) return null;
  if (pct >= HIGH) return "high";
  if (pct <= LOW) return "low";
  return "mid";
}

// Why a rank is missing, in plain words (null when it isn't).
export function rankNote(row, metric, rules) {
  if (row.sample === "no_minutes") return "No 5-on-5 minutes yet, so there's nothing to rate or rank.";
  if (row.sample === "low_minutes") {
    return `Small sample: under ${formatMinutes(rules?.floor_seconds)} 5-on-5 minutes, so he isn't ranked yet.`;
  }
  if (metric.value == null) return "Not available: PuckPulse doesn't have this number for him yet.";
  if (metric.league_percentile == null && metric.team_rank == null) return "Too few qualifying peers to rank him.";
  return null;
}

// The plain-language answer: what happens with him on the ice, then what he creates himself.
// Two clauses, each only when its evidence exists. Never a grade.
export function insight(row) {
  const group = GROUPS[row.group] ?? "skaters";
  const share = row.metrics.xg_share;
  const own = row.metrics.ixg60;
  const parts = [];
  if (share.value == null) {
    parts.push("PuckPulse can't measure the chances with him on the ice yet.");
  } else if (share.value > 50) {
    parts.push(`${row.team_abbrev} gets the better of the scoring chances when he's on the ice at 5-on-5.`);
  } else if (share.value < 50) {
    parts.push(`Opponents get the better of the scoring chances when he's on the ice at 5-on-5.`);
  } else {
    parts.push("Scoring chances are split evenly when he's on the ice at 5-on-5.");
  }
  const ownBand = band(own.league_percentile);
  if (ownBand === "high") parts.push(`He creates more chances with his own shots than most NHL ${group}.`);
  else if (ownBand === "low") parts.push("His own shots generate less expected offense per 60 than most players at his position.");
  else if (ownBand === "mid") parts.push(`His own shots create a typical amount of chances for one of the NHL's ${group}.`);
  return parts.join(" ");
}

// Filters shared by the player picker and the table.
export function filterRows(players, { group = "F", team = "", qualifiedOnly = true } = {}) {
  return players.filter(
    (p) => p.group === group && (!team || p.team_abbrev === team) && (!qualifiedOnly || p.qualified),
  );
}

export const SORTS = {
  xg_share: { label: "On-ice xG share", value: (p) => p.metrics.xg_share.value },
  ixg60: { label: "Individual xG per 60", value: (p) => p.metrics.ixg60.value },
  toi: { label: "5-on-5 minutes", value: (p) => p.toi_seconds },
  name: { label: "Name", value: (p) => p.name },
};

// Best first; missing values last; name breaks ties so the order is stable.
export function sortRows(rows, key = "xg_share") {
  const get = (SORTS[key] ?? SORTS.xg_share).value;
  return [...rows].sort((a, b) => {
    const x = get(a);
    const y = get(b);
    if (key === "name") return String(x).localeCompare(String(y));
    if (x == null || y == null) return x == null ? (y == null ? 0 : 1) : -1;
    return y - x || a.name.localeCompare(b.name);
  });
}
