// "Beat PuckPulse" pick'em: the player's key (kept in this browser, shown
// as a recovery code) and the API calls. Keys only travel in POST bodies:
// never in URLs, analytics events or share text.
import { API_BASE } from "../config.js";
import { shortDateLabel } from "./dates.js";

const KEY = "puckpulse:pickem-key";
const keyListeners = new Set();

export function savedKey() {
  try {
    return window.localStorage.getItem(KEY);
  } catch {
    return null; // storage blocked: they can still paste their recovery code each visit
  }
}

export function saveKey(key) {
  try {
    if (key) window.localStorage.setItem(KEY, key);
    else window.localStorage.removeItem(KEY);
  } catch {
    // nothing to do
  }
  keyListeners.forEach((notify) => notify()); // every Beat the Pulse entry follows a join, restore or reset
}

export function onKeyChange(notify) {
  keyListeners.add(notify);
  return () => keyListeners.delete(notify);
}

// A request that hasn't answered in this long is reported as unconfirmed, never as saved.
export const REQUEST_TIMEOUT_MS = 10_000;

async function post(path, body) {
  const controller = typeof AbortController === "function" ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS) : null;
  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller?.signal,
    });
  } catch (err) {
    const error = new Error(err?.name === "AbortError" ? "timeout" : "network");
    error.status = 0;
    error.timeout = err?.name === "AbortError";
    throw error;
  } finally {
    if (timer) clearTimeout(timer);
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.detail || "Something went wrong. Try again.");
    error.status = response.status;
    throw error;
  }
  return data;
}

export const joinPickem = (name) => post("/pickem/join", { name });
export const renamePickem = (key, name) => post("/pickem/rename", { key, name });
export const fetchMe = (key, date) => post("/pickem/me", date ? { key, date } : { key });
export const makePick = (key, gameId, team) => post("/pickem/pick", { key, game_id: gameId, team });

const NOT_STARTED = new Set(["FUT", "PRE"]);
const FINAL = new Set(["FINAL", "OFF"]);
const OFF_SCHEDULE = { PPD: "postponed", CNCL: "cancelled", SUSP: "suspended" };

// A pick'em game: a regular-season or playoff game. Picks lock at puck drop.
export const pickable = (game) => game?.gameType === 2 || game?.gameType === 3;
// Postponed or cancelled: shown apart, never offered for a pick (null when on schedule).
export const offSchedule = (game) => OFF_SCHEDULE[game?.gameScheduleState] || null;
export const pickOpen = (game, now = Date.now()) =>
  pickable(game) && !offSchedule(game) && NOT_STARTED.has(game.gameState) && now < new Date(game.startTimeUTC).getTime();

export function record(correct, graded) {
  if (!graded) return "No results yet";
  return `${correct}-${graded - correct} (${Math.round((100 * correct) / graded)}%)`;
}

// "26–14 · 65%" for the paired head-to-head (same games for both sides).
export function wl(correct, games) {
  if (!games) return "—";
  return `${correct}–${games - correct} · ${Math.round((100 * correct) / games)}%`;
}

// The winner of a final game on the scoreboard, or null.
export function finalWinner(game) {
  if (!FINAL.has(game?.gameState)) return null;
  const a = game.awayTeam?.score, h = game.homeTeam?.score;
  if (!Number.isInteger(a) || !Number.isInteger(h) || a === h) return null;
  return h > a ? game.homeTeam.abbrev : game.awayTeam.abbrev;
}

// The model's revealed pick for a saved game: undefined while unknown
// (not loaded, or an older API), null when there's no stored pregame pick.
export function revealFor(me, gameId) {
  const picks = me?.puckpulse_picks;
  if (!picks || !Object.hasOwn(picks, String(gameId))) return undefined;
  return picks[String(gameId)];
}

// Tonight's slate for Beat the Pulse: open games, games locked or final, and
// postponed/cancelled ones apart. Counts drive Scores, My Team and Explore.
export function slate(games, me, now = Date.now()) {
  const eligible = (games || []).filter(pickable);
  const off = eligible.filter((g) => offSchedule(g));
  const onSchedule = eligible.filter((g) => !offSchedule(g));
  const open = onSchedule.filter((g) => pickOpen(g, now));
  const picked = open.filter((g) => me?.picks?.[String(g.id)]).length;
  return { eligible, onSchedule, open, off, picked };
}

const OUTCOME_TEXT = { won: "won", lost: "lost", tied: "tied" };
export const outcomeText = (outcome) => OUTCOME_TEXT[outcome] || "in progress";

// The user-initiated result card's text: a settled night only, truthful for
// ties and losses, and never the recovery code or any link carrying it.
export function shareText(paired, site = "https://puckpulse.io/pickem") {
  const night = paired?.last_night;
  if (!night || !["won", "lost", "tied"].includes(night.outcome)) return null;
  const when = shortDateLabel(night.date);
  const n = night.games;
  const head = night.outcome === "won" ? `I beat the Pulse on ${when}`
    : night.outcome === "tied" ? `I tied the Pulse on ${when}`
      : `The Pulse beat me on ${when}`;
  const score = `Me ${night.you}–${n - night.you}, PuckPulse ${night.puckpulse}–${n - night.puckpulse} on the same ${n} ${n === 1 ? "game" : "games"}.`;
  const streak = night.streak > 0 ? ` ${night.streak}-night winning streak.` : "";
  // All-time: /pickem/me pairs every saved pick, not one season.
  const total = paired.games ? ` All-time: me ${paired.you}–${paired.games - paired.you}, PuckPulse ${paired.puckpulse}–${paired.games - paired.puckpulse}.` : "";
  return `${head}. ${score}${streak}${total} Beat the Pulse, free NHL pick'em: ${site}`;
}
