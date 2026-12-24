import { useState } from "react";
import { Link } from "react-router-dom";
import { API_BASE } from "../config.js";
import { useFetchWithStatus } from "../hooks/useFetchWithStatus.js";
import { formatSeasonLabel } from "../utils/formatSeasonLabel.js";
import { formatSigned } from "../utils/format.js";

// Skaters and goalies get different game-log metrics (the NHL sends different keys for each).
const SKATER_LOG = [
  { key: "goals", label: "G" },
  { key: "assists", label: "A" },
  { key: "points", label: "PTS", highlight: true },
  { key: "plus_minus", label: "+/-", optional: true },
  { key: "shots", label: "SOG", optional: true },
  { key: "toi", label: "TOI", optional: true },
];
const GOALIE_LOG = [
  { key: "shots_against", label: "SA" },
  { key: "goals_against", label: "GA" },
  { key: "save_pctg", label: "SV%", highlight: true },
  { key: "toi", label: "TOI" },
];

const cellClass = (c) => [c.highlight && "col-pts", c.optional && "col-optional"].filter(Boolean).join(" ") || undefined;

function show(key, value) {
  if (value == null) return "—";
  if (key === "save_pctg") return Number(value).toFixed(3).replace(/^0/, "");
  if (key === "plus_minus") return formatSigned(value, 0);
  return value;
}

// Recent form: a one-line total over the last 5 or 10 games, with the real number of games when fewer were played.
function formLine(games, goalie) {
  if (goalie) {
    const sa = games.reduce((n, g) => n + (g.shots_against ?? 0), 0);
    const ga = games.reduce((n, g) => n + (g.goals_against ?? 0), 0);
    return sa ? `${ga} GA on ${sa} shots · ${show("save_pctg", (sa - ga) / sa)} SV%` : `${ga} GA`;
  }
  const sum = (key) => games.reduce((n, g) => n + (g[key] ?? 0), 0);
  return `${sum("goals")} G · ${sum("assists")} A · ${sum("points")} PTS · ${sum("shots")} SOG`;
}

// Recent form and game log for one season. seasonId is the season the profile shows, so a traded player's
// log (every club that season) matches his season line. Failure or an empty log leaves the rest of the page alone.
export default function PlayerGameLog({ player, seasonId }) {
  const [last, setLast] = useState(5);
  const [showAll, setShowAll] = useState(false);
  const goalie = player.position_code === "G";
  const columns = goalie ? GOALIE_LOG : SKATER_LOG;
  const url = `${API_BASE}/players/${player.player_id}/game-log${seasonId ? `?season=${seasonId}` : ""}`;
  const { data, status } = useFetchWithStatus(url);

  if (status === "loading") return <p className="muted" role="status">Loading game log…</p>;
  const games = status === "ready" ? data?.games ?? [] : [];
  if (status === "error" || games.length === 0) {
    return (
      <p className="muted player-log-empty" role="status">
        {status === "error" ? "The game log is unavailable right now." : `No game log for ${seasonId ? formatSeasonLabel(seasonId) : "this season"}.`}
      </p>
    );
  }
  const recent = games.slice(0, last);
  const short = recent.length < last;
  const visible = showAll ? games : games.slice(0, 10);
  return (
    <>
      <div className="player-form">
        <div className="view-toggle" role="group" aria-label="Recent form window">
          {[5, 10].map((n) => (
            <button key={n} type="button" aria-pressed={last === n}
                    className={last === n ? "view-toggle-btn view-toggle-btn-active" : "view-toggle-btn"} onClick={() => setLast(n)}>
              Last {n}
            </button>
          ))}
        </div>
        <p className="player-form-line">
          <strong>{formLine(recent, goalie)}</strong>
          <span> · {short ? `only ${recent.length} game${recent.length === 1 ? "" : "s"} played` : `${recent.length} games`}</span>
        </p>
      </div>
      <div className="table-card player-table-card">
        <table className="standings-table player-stats-table" aria-label="Game log">
          <thead>
            <tr>
              <th className="col-team">DATE</th>
              <th>OPP</th>
              {columns.map((c) => <th key={c.key} className={cellClass(c)}>{c.label}</th>)}
            </tr>
          </thead>
          <tbody>
            {visible.map((g) => (
              <tr key={g.game_id}>
                <td className="col-team">
                  {g.game_id ? <Link to={`/games/${g.game_id}`} aria-label={`Open game ${g.game_date}`}>{g.game_date}</Link> : g.game_date}
                </td>
                <td>{g.home ? "vs" : "@"} {g.opponent_abbrev}{g.team_abbrev && g.team_abbrev !== player.team_abbrev ? ` (${g.team_abbrev})` : ""}</td>
                {columns.map((c) => <td key={c.key} className={cellClass(c)}>{show(c.key, g[c.key])}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {games.length > 10 && (
        <button type="button" className="show-more-btn" onClick={() => setShowAll((v) => !v)}>
          {showAll ? "Show less" : `Show all ${games.length} games`}
        </button>
      )}
    </>
  );
}
