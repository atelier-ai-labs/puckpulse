import { Link } from "react-router-dom";
import { usePulse } from "../hooks/usePulse.js";
import { pickOpen } from "../utils/pickem.js";
import PulseGame from "./PulseGame.jsx";

// Beat the Pulse from a game page: pick this game before puck drop, then see
// PuckPulse's stored pregame pick once yours is saved. Without a pick'em
// name yet, a link to join instead. Shares saved state with every other entry.
export default function GamePick({ game }) {
  const pulse = usePulse(game.gameDate);
  if (!pickOpen(game)) return null;
  const away = game.awayTeam?.abbrev;
  const home = game.homeTeam?.abbrev;

  if (!pulse.key) {
    return (
      <Link className="pickem-link game-pick-join" to="/pickem">
        <span><strong>Beat the Pulse</strong> · pick {away} or {home} before puck drop</span>
        <span aria-hidden="true">›</span>
      </Link>
    );
  }

  return (
    <section className="boxscore-card game-pick" aria-label="Your pick">
      <PulseGame game={game} pulse={pulse} as="div" compact />
      <p className="pickem-hint">
        <Link className="accent-link" to="/pickem">All of tonight&apos;s picks and your record ›</Link>
      </p>
    </section>
  );
}
