import { finalWinner, offSchedule, pickable, pickOpen, revealFor } from "../utils/pickem.js";
import { teamLogo } from "../utils/teamLogo.js";
import { phase, statusLabel } from "./gameStatus.js";

const startTime = (iso) => new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const pct = (reveal) => Math.round(100 * Math.max(reveal.home_win_prob, 1 - reveal.home_win_prob));

// What the fan sees under a game's two buttons. Only the server's answer
// makes a pick "saved"; the model's pick appears only after that, and only
// from the stored pregame prediction (/pickem/me), never a live estimate.
function statusLine({ game, pick, saving, failed, reveal, open, offState, loading }) {
  if (offState) {
    return { text: offState === "postponed" ? "Postponed · not scored until it's played" : `${offState[0].toUpperCase()}${offState.slice(1)} · not scored`, tone: "muted" };
  }
  if (saving) return { text: `Saving your ${saving} pick…`, tone: "muted" };
  if (failed) {
    const kept = pick ? ` Your saved pick, ${pick}, stands.` : " No pick was saved.";
    return { text: `${failed.message}${kept}`, tone: "bad", alert: true };
  }
  if (!pick) {
    if (open) return { text: "Pick a winner to reveal PuckPulse's pregame choice", tone: "muted" };
    return { text: "Locked · no pick", tone: "muted" };
  }
  const winner = finalWinner(game);
  const yours = `You picked ${pick}`;
  if (reveal === undefined) {
    return { text: loading ? `${yours} · saved. Loading PuckPulse's pick…` : `${yours} · saved. PuckPulse's pick isn't available right now.`, tone: "ok" };
  }
  if (reveal === null) {
    return { text: `${yours} · saved. No stored PuckPulse pick for this game, so it isn't part of your head-to-head.`, tone: "ok" };
  }
  const model = `PuckPulse picked ${reveal.pick} (${pct(reveal)}%)`;
  if (winner) {
    const mark = (team) => (team === winner ? "✓" : "✗");
    return { text: `${winner} won · You ${pick} ${mark(pick)} · PuckPulse ${reveal.pick} ${mark(reveal.pick)}`, tone: "ok" };
  }
  return { text: `${yours} · ${model}`, tone: "ok" };
}

// One Beat the Pulse game: two team buttons and its state. `pulse` is usePulse().
export default function PulseGame({ game, pulse, as: Tag = "li", compact = false }) {
  if (!pickable(game)) return null;
  const id = String(game.id);
  const away = game.awayTeam.abbrev;
  const home = game.homeTeam.abbrev;
  const offState = offSchedule(game);
  const open = pickOpen(game);
  const pick = pulse.me?.picks?.[id] || null;
  const saving = pulse.saving?.[id];
  const failed = pulse.failed?.[id];
  const reveal = pick ? revealFor(pulse.me, id) : undefined;
  const line = statusLine({ game, pick, saving, failed, reveal, open, offState, loading: pulse.status === "loading" });
  const winner = finalWinner(game);
  const p = phase(game);
  const when = offState ? null : p === "upcoming" ? (open ? `Locks ${startTime(game.startTimeUTC)}` : "Locked") : statusLabel(game);

  const button = (team, logo) => {
    const chosen = pick === team;
    const isSaving = saving === team;
    return (
      <button type="button" aria-pressed={chosen} aria-busy={isSaving || undefined}
              className={`pulse-team${chosen ? " pulse-team-picked" : ""}${isSaving ? " pulse-team-saving" : ""}${winner === team ? " pulse-team-won" : ""}`}
              disabled={!open || Boolean(saving)} onClick={() => pulse.pick(game.id, team)}>
        {logo && <img src={teamLogo(logo)} alt="" width="28" height="28" />}
        <span>{team}</span>
        {chosen && <span className="pulse-check" aria-hidden="true">✓</span>}
      </button>
    );
  };

  return (
    <Tag className={`pulse-game${compact ? " pulse-game-compact" : ""}${offState ? " pulse-game-off" : ""}`}>
      <div className="pulse-game-head">
        <span className="pulse-game-title">{away} at {home}</span>
        {when && <span className="pulse-game-when pp-num">{when}</span>}
      </div>
      <div className="pulse-teams" role="group" aria-label={`Pick ${away} or ${home}`}>
        {button(away, game.awayTeam.logo)}
        {button(home, game.homeTeam.logo)}
      </div>
      <p className={`pulse-status pulse-status-${line.tone}`} role={line.alert ? "alert" : "status"}>{line.text}</p>
    </Tag>
  );
}
