// PP-031 Player DNA: the share card, the linemate split guard and shot-map geometry.
// Every number is served by GET /players/impact (PP-023) or GET /players/{id}/dna;
// nothing is recalculated here beyond display rounding and word choice.

import { GROUPS, formatMinutes, formatPercentile, formatTeamRank, formatValue, insight } from "./playerImpact.js";
import { formatSeasonLabel } from "./formatSeasonLabel.js";
import { teamColors } from "./teamColors.js";

export const CARD_WIDTH = 1080;
export const CARD_HEIGHT = 1350; // 4:5

const DASH = "—";

export function asOfLabel(asOf) {
  if (!asOf) return null;
  const date = new Date(asOf.length === 10 ? `${asOf}T12:00:00` : asOf);
  return Number.isNaN(date.getTime())
    ? null
    : date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function peerLine(metric, row) {
  const group = GROUPS[row.group];
  const parts = [];
  if (metric.league_percentile != null) {
    parts.push(`${formatPercentile(metric.league_percentile)} pct. of ${metric.league_peers} NHL ${group}`);
  }
  if (metric.team_rank != null) parts.push(`${formatTeamRank(metric)} ${row.team_abbrev}`);
  return parts.length ? parts.join(" · ") : "Not ranked: small sample or too few peers";
}

// The text of the card, separate from drawing so it can be tested and read as text.
export function cardModel(row, data) {
  const seasonId = data.season_id;
  const asOf = asOfLabel(data.as_of);
  const stats = [
    { label: "On-ice xG share", value: formatValue("xg_share", row.metrics.xg_share.value), peers: peerLine(row.metrics.xg_share, row) },
    { label: "Individual xG per 60", value: formatValue("ixg60", row.metrics.ixg60.value), peers: peerLine(row.metrics.ixg60, row) },
  ];
  const base = `${formatMinutes(row.toi_seconds)} min 5-on-5 · ${row.games_played ?? DASH} GP`;
  return {
    name: row.name,
    club: row.team_abbrev,
    season: `${formatSeasonLabel(seasonId)} regular season · 5-on-5`,
    asOf: asOf ? `As of ${asOf}` : "As-of date unavailable",
    sample: row.sample === "ok" ? base : `${base} · small sample, not ranked`,
    stats,
    takeaway: insight(row),
    brand: "PuckPulse",
    accent: teamColors(row.team_abbrev).accent,
    note: "xG is a model estimate of chance quality, not a player grade.",
    alt: `${row.name}, ${row.team_abbrev}: on-ice xG share ${stats[0].value}, individual xG per 60 ${stats[1].value}.`,
    filename: `puckpulse-${row.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}-${seasonId}.png`,
  };
}

function wrap(ctx, text, maxWidth) {
  const lines = [];
  let line = "";
  for (const word of String(text).split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > maxWidth) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

// Draws the card at exactly 1080 x 1350. Text only, so there are no images whose rights need clearing.
export function drawCard(canvas, model) {
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not supported in this browser.");
  const pad = 80;
  const inner = CARD_WIDTH - pad * 2;
  const font = (size, weight = 400) => {
    ctx.font = `${weight} ${size}px system-ui, -apple-system, "Segoe UI", sans-serif`;
  };
  ctx.fillStyle = "#0b1b2b";
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);
  ctx.fillStyle = model.accent;
  ctx.fillRect(0, 0, CARD_WIDTH, 18);
  ctx.textBaseline = "alphabetic";
  let y = 108;
  ctx.fillStyle = model.accent;
  font(36, 700);
  ctx.fillText(model.season.toUpperCase(), pad, y);
  y += 100;
  ctx.fillStyle = "#ffffff";
  // A slightly long name shrinks to stay on one line, which keeps room for the takeaway; a longer one still wraps.
  let nameSize = 84;
  font(nameSize, 800);
  while (nameSize > 60 && ctx.measureText(model.name).width > inner) {
    nameSize -= 4;
    font(nameSize, 800);
  }
  for (const l of wrap(ctx, model.name, inner)) {
    ctx.fillText(l, pad, y);
    y += Math.round(nameSize * 1.12);
  }
  font(40, 600);
  ctx.fillStyle = "#c9d6e2";
  ctx.fillText(`${model.club} · ${model.asOf}`, pad, y);
  y += 56;
  font(36, 600);
  for (const l of wrap(ctx, model.sample, inner)) {
    ctx.fillText(l, pad, y);
    y += 46;
  }
  y += 24;
  for (const s of model.stats) {
    ctx.fillStyle = "#13293f";
    ctx.fillRect(pad, y, inner, 210);
    ctx.fillStyle = "#c9d6e2";
    font(34, 600);
    ctx.fillText(s.label, pad + 30, y + 56);
    ctx.fillStyle = "#ffffff";
    font(100, 800);
    ctx.fillText(s.value, pad + 30, y + 156);
    ctx.fillStyle = "#c9d6e2";
    font(30, 500);
    const peers = wrap(ctx, s.peers, inner - 420).slice(0, 3);
    peers.forEach((l, i) => ctx.fillText(l, pad + 420, y + 120 + i * 38 - (peers.length - 1) * 19));
    y += 240;
  }
  y += 20;
  ctx.fillStyle = "#ffffff";
  // Shrink the takeaway until every line fits above the footer, never overlapping it.
  const footerTop = CARD_HEIGHT - 230;
  let size = 42;
  let lines;
  for (;;) {
    font(size, 600);
    lines = wrap(ctx, model.takeaway, inner);
    if (size <= 26 || y + lines.length * Math.round(size * 1.38) <= footerTop) break;
    size -= 2;
  }
  const step = Math.round(size * 1.38);
  const room = Math.max(1, Math.floor((footerTop - y) / step));
  if (lines.length > room) {
    lines = lines.slice(0, room);
    lines[room - 1] = `${lines[room - 1].replace(/[\s.,;:]+$/, "")}…`;
  }
  for (const l of lines) {
    ctx.fillText(l, pad, y);
    y += step;
  }
  ctx.fillStyle = "#9db0c2";
  font(28, 500);
  const noteLines = wrap(ctx, model.note, inner);
  noteLines.forEach((l, i) => ctx.fillText(l, pad, CARD_HEIGHT - 150 - (noteLines.length - 1 - i) * 36));
  ctx.fillStyle = "#7fd3ff";
  font(46, 800);
  ctx.fillText(model.brand, pad, CARD_HEIGHT - 80);
  return canvas;
}

export function canvasToBlob(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("The image could not be created."))), "image/png");
  });
}

// ---- GET /players/{id}/dna (backend/player_dna.py) -------------------------------

export const DNA_VIEWS = [
  ["linemates", "Linemates"],
  ["shots", "Shot map"],
  ["impact", "Impact"],
  ["career", "Career"],
];

// The response belongs to this player and season, or it isn't shown.
export function dnaFor(data, row, seasonId) {
  return data?.player_id === row.player_id && data.season_id === seasonId ? data : null;
}

// A split compares a teammate's xG share with the selected player and apart from him in matched games.
// The server applies the sample rule. Here a split must still name the teammate, give exposure for both
// halves and list exclusions; anything else is dropped, never guessed.
const isNum = (n) => typeof n === "number" && Number.isFinite(n);

function validHalf(h) {
  return Boolean(h) && isNum(h.toi_seconds) && h.toi_seconds > 0 && isNum(h.games) && h.games > 0 && isNum(h.xg_share);
}

export function validSplits(linemates) {
  const splits = Array.isArray(linemates?.splits) ? linemates.splits : [];
  return splits.filter(
    (s) => s && s.teammate_name && validHalf(s.together) && validHalf(s.apart) && s.exclusions && typeof s.exclusions === "object",
  );
}

export function plural(n, word) {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

// Half rink with the attacked net at the top, four pixels per foot like Game Center's map (utils/dangerMap.js),
// turned a quarter so his left stays on the left. Center ice is the bottom edge.
export const RINK = { width: 360, height: 412 };
export const shotPoint = ({ x, y }) => [180 - 4 * y, 8 + 4 * (100 - x)];

const EXCLUSION_LABELS = {
  missing_shifts: "no shift chart",
  incomplete_shifts: "incomplete shift chart",
  player_out: "the teammate played without him in the lineup",
  other_club: "the teammate played for another club",
};

export function exclusionText(exclusions) {
  const parts = Object.entries(exclusions)
    .filter(([, n]) => n > 0)
    .map(([k, n]) => `${n} game${n === 1 ? "" : "s"}: ${EXCLUSION_LABELS[k] ?? k.replace(/_/g, " ")}`);
  return parts.length ? parts.join("; ") : "none";
}
