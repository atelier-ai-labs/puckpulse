import { Link } from "react-router-dom";
import { usePulse } from "../hooks/usePulse.js";
import { useSchedule } from "../hooks/useSchedule.js";
import { pickable, pickOpen, slate } from "../utils/pickem.js";
import PulseGame from "./PulseGame.jsx";

// Beat the Pulse on My Team (PP-033): pick your team's game tonight right
// here, before puck drop, with the same saved state as Scores and Explore.
// After the lock it stays only if you made a pick. Uses the shared schedule
// subscription, so it adds no request of its own beyond /pickem/me.
export default function MyTeamPulse({ gameId }) {
  const { games } = useSchedule(null);
  const pulse = usePulse();
  const game = games.find((g) => g.id === gameId);
  if (!game || !pickable(game)) return null;
  const open = pickOpen(game);
  const away = game.awayTeam.abbrev;
  const home = game.homeTeam.abbrev;

  if (!pulse.key) {
    if (!open) return null;
    return (
      <Link className="pp-card my-team-pulse-join" to="/pickem">
        <span className="pp-eyebrow">Beat the Pulse</span>
        <span>Pick {away} or {home} before puck drop, then see PuckPulse&apos;s pick</span>
        <span className="my-team-game-cta">Play ›</span>
      </Link>
    );
  }
  const saved = pulse.me?.picks?.[String(game.id)];
  if (!open && !saved) return null;
  const { open: tonight, picked } = slate(games, pulse.me);

  return (
    <section className="pp-card my-team-pulse" aria-labelledby="my-team-pulse">
      <div className="pulse-section-head">
        <h2 id="my-team-pulse" className="pp-eyebrow">Beat the Pulse</h2>
        <Link className="accent-link" to="/pickem">
          {tonight.length > 1 ? `${picked} of ${tonight.length} picked · full slate ›` : "Your record ›"}
        </Link>
      </div>
      <PulseGame game={game} pulse={pulse} as="div" compact />
    </section>
  );
}
