import { Link, useLocation } from "react-router-dom";
import { useSchedule } from "../hooks/useSchedule.js";
import { useFollowedTeams } from "../hooks/useFavoriteTeam.js";
import { isValidISODate, relativeDayLabel, todayISO } from "../utils/dates.js";
import { getSelectedDate } from "../utils/selectedDate.js";
import { teamLogo } from "../utils/teamLogo.js";
import { phase, sortGames, stateKey, statusLabel } from "./gameStatus.js";
import { StateLabel } from "./ui/system.jsx";

// PP-026: the sticky desktop scoreboard rail shown on every tab and detail
// except Scores, where the page's own game list already is the board (two
// identical lists would be redundant). It reads the same one-per-day schedule
// subscription as the Scores page and stays mounted on Scores (rendering
// nothing) so the subscription, and its refresh timer, never restarts when
// the fan changes tabs. Phones don't show it (the bottom bar and the Scores
// tab serve them); CSS hides it below desktop width.

// The day the shell follows: the Scores day in the URL, else the day the open
// game was reached from, else today.
function railDate(location) {
  const fromSearch = (search) => {
    const value = new URLSearchParams(search).get("date");
    return isValidISODate(value) ? value : null;
  };
  if (location.pathname === "/") return fromSearch(location.search);
  const from = location.state?.from;
  if (typeof from === "string" && from.startsWith("/?")) return fromSearch(from.slice(1));
  return getSelectedDate();
}

const gameId = (pathname) => pathname.match(/^\/games\/(\d+)/)?.[1];

function rank(game, teams) {
  const ranks = [game.awayTeam?.abbrev, game.homeTeam?.abbrev].map((t) => teams.indexOf(t)).filter((i) => i >= 0);
  return ranks.length ? Math.min(...ranks) : -1;
}

function RailGame({ game, selected, from, replace }) {
  const p = phase(game);
  const showScore = p !== "upcoming";
  const away = game.awayTeam;
  const home = game.homeTeam;
  return (
    <li>
      <Link
        to={`/games/${game.id}`}
        state={{ from }}
        replace={replace}
        className={`rail-game${selected ? " rail-game-selected" : ""}`}
        aria-current={selected ? "true" : undefined}
        aria-label={`${away?.abbrev} at ${home?.abbrev}, ${statusLabel(game)}${showScore ? `, ${away?.score ?? 0} to ${home?.score ?? 0}` : ""}`}
      >
        <span className="rail-game-team">
          {away?.logo ? <img src={teamLogo(away.logo)} alt="" width="32" height="32" /> : <span className="rail-game-logo" />}
          <span className="rail-game-abbrev">{away?.abbrev || "—"}</span>
        </span>
        <span className="rail-game-mid">
          <StateLabel state={stateKey(game)}>{statusLabel(game)}</StateLabel>
          {showScore && <strong className="pp-num">{away?.score ?? 0} – {home?.score ?? 0}</strong>}
        </span>
        <span className="rail-game-team rail-game-team-home">
          <span className="rail-game-abbrev">{home?.abbrev || "—"}</span>
          {home?.logo ? <img src={teamLogo(home.logo)} alt="" width="32" height="32" /> : <span className="rail-game-logo" />}
        </span>
      </Link>
    </li>
  );
}

export default function ShellRail() {
  const location = useLocation();
  const date = railDate(location);
  const { games, status, retry } = useSchedule(date);
  const [following] = useFollowedTeams();
  if (location.pathname === "/") return null;

  const today = todayISO();
  const ordered = (() => {
    const sorted = sortGames(games);
    const mine = sorted.filter((g) => rank(g, following) >= 0).sort((a, b) => rank(a, following) - rank(b, following));
    return [...mine, ...sorted.filter((g) => rank(g, following) < 0)];
  })();
  const selectedId = gameId(location.pathname);
  // Back from a game opened here returns to where the fan started, not to the previous game.
  // A direct game link has no origin, so Back goes to Scores for that day.
  const from = selectedId
    ? (typeof location.state?.from === "string" ? location.state.from : date ? `/?date=${date}` : "/")
    : `${location.pathname}${location.search}`;

  return (
    <aside className="shell-rail" aria-label="Scoreboard">
      <h2 className="pp-eyebrow">{relativeDayLabel(date || today, today)} · Scoreboard</h2>
      {status === "loading" && <p className="rail-note">Loading games…</p>}
      {status === "error" && (
        <p className="rail-note status-error" role="alert">
          Scores are unavailable. <button type="button" className="link-button" onClick={retry}>Retry</button>
        </p>
      )}
      {status === "stale" && (
        <p className="rail-note" role="status">
          Showing the last scores we had. <button type="button" className="link-button" onClick={retry}>Retry</button>
        </p>
      )}
      {status === "ready" && ordered.length === 0 && <p className="rail-note">No games on this day.</p>}
      {ordered.length > 0 && (
        <ul className="rail-games">
          {ordered.map((game) => (
            <RailGame key={game.id} game={game} selected={selectedId === String(game.id)} from={from} replace={Boolean(selectedId)} />
          ))}
        </ul>
      )}
      <Link className="accent-link rail-all" to={date ? `/?date=${date}` : "/"}>All games on Scores →</Link>
    </aside>
  );
}
