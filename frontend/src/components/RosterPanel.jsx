import { Link, useSearchParams } from "react-router-dom";
import { useTeamSchedule } from "../hooks/useMyTeamData.js";
import { gameTimeLabel, shortDateLabel } from "../utils/dates.js";
import { formatToi } from "../utils/format.js";
import TeamNews from "./TeamNews.jsx";
import TeamSummary from "./TeamSummary.jsx";
import SeasonSimulator from "./SeasonSimulator.jsx";
import TeamLines from "./TeamLines.jsx";
import StatGlossary from "./StatGlossary.jsx";

// Columns marked col-optional hide on phones so the table fits without
// sideways scrolling; the essentials stay.

function PlayerCell({ p, onSelectPlayer }) {
  return (
    <td className="col-team">
      <span className="roster-player">
        {p.headshot_url && <img className="player-thumb" loading="lazy" src={p.headshot_url} alt="" onError={(e) => { e.currentTarget.hidden = true; }} />}
        <span className="roster-bio">
          <a
            className="player-name-cell"
            href={`/players/${p.player_id}`}
            title={`${p.first_name} ${p.last_name}`}
            onClick={(e) => {
              e.stopPropagation();
              if (e.metaKey || e.ctrlKey || e.shiftKey) return;
              e.preventDefault();
              onSelectPlayer(p.player_id);
            }}
          >{p.first_name} {p.last_name}</a>
          <small>{[p.sweater_number != null && `#${p.sweater_number}`, { L: "LW", R: "RW" }[p.position_code] || p.position_code].filter(Boolean).join(" · ")}</small>
        </span>
      </span>
    </td>
  );
}

function SectionLabel({ label, count }) {
  return (
    <h2 className="roster-section-label">
      {label} <span className="roster-section-count">{count}</span>
    </h2>
  );
}

const SKATERS = [
  ["GP", "games_played"], ["G", "goals"], ["A", "assists"], ["PTS", "points"],
  ["+/-", "plus_minus", true], ["TOI", "avg_toi_seconds"], ["SOG", "shots", true], ["PIM", "pim", true],
];
const GOALIES = [
  ["GP", "games_played"], ["W", "wins"], ["L", "losses"], ["OTL", "ot_losses", true],
  ["GAA", "goals_against_avg"], ["SV%", "save_pctg"], ["SO", "shutouts", true],
];

function statValue(key, value) {
  if (value == null) return "—";
  if (key === "avg_toi_seconds") return formatToi(value);
  if (key === "plus_minus" && value > 0) return `+${value}`;
  if (key === "goals_against_avg") return Number(value).toFixed(2);
  if (key === "save_pctg") return Number(value).toFixed(3).replace(/^0/, "");
  return value;
}

function RosterTable({ label, players, onSelectPlayer }) {
  const [params, setParams] = useSearchParams();
  if (!players.length) return null;
  const goalie = label === "Goalies";
  const columns = goalie ? GOALIES : SKATERS;
  const param = goalie ? "goalies" : "skaters";
  const [requested, dir] = (params.get(param) || "").split(":");
  const key = columns.find(([, field]) => field === requested)?.[1] || (goalie ? "save_pctg" : "points");
  const asc = dir === "asc";
  function sort(field) {
    const next = new URLSearchParams(params);
    const ascending = key === field ? !asc : field === "goals_against_avg";
    next.set(param, `${field}:${ascending ? "asc" : "desc"}`);
    setParams(next, { replace: true });
  }
  const sorted = [...players].sort((a, b) => {
    if (a[key] == null || b[key] == null) return Number(a[key] == null) - Number(b[key] == null);
    return (a[key] - b[key]) * (asc ? 1 : -1);
  });
  const cellClass = (field, optional) => [optional && "col-optional", field === key && "col-pts"].filter(Boolean).join(" ");
  return (
    <>
      <SectionLabel label={label} count={players.length} />
      <div className="table-card roster-section">
        <table className="standings-table roster-table" aria-label={label}>
          <thead>
            <tr>
              <th className="col-team">PLAYER</th>
              {columns.map(([title, field, optional]) => (
                <th key={field} className={cellClass(field, optional)} aria-sort={key === field ? (asc ? "ascending" : "descending") : undefined}>
                  <button type="button" onClick={() => sort(field)}>{title}</button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sorted.map((p) => (
              <tr key={p.player_id} onClick={() => onSelectPlayer(p.player_id)}>
                <PlayerCell p={p} onSelectPlayer={onSelectPlayer} />
                {columns.map(([, field, optional]) => (
                  <td key={field} className={cellClass(field, optional)}>{statValue(field, p[field])}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

const POSITION_FILTERS = [
  { key: "all", label: "All" },
  { key: "F", label: "Forwards" },
  { key: "D", label: "Defense" },
  { key: "G", label: "Goalies" },
];

function NextMatchup({ abbrev }) {
  const { data, error } = useTeamSchedule(abbrev);
  const game = data?.live || data?.upcoming?.[0];
  if (!game?.id) {
    return <p className="roster-matchup pp-muted">{error ? "Schedule unavailable" : data ? "No upcoming game scheduled" : "Loading schedule…"}</p>;
  }
  const when = game.start_time_utc ? gameTimeLabel(game.start_time_utc) : shortDateLabel(game.date) || "Time TBD";
  return (
    <Link className="roster-matchup pp-card" to={`/games/${game.id}`}>
      <strong>{data.live && <i className="live-dot" />}{data.live ? "Live" : "Next game"} · {game.home ? "vs" : "at"} {game.opponent}
        {data.live && game.team_score != null && game.opponent_score != null && <span> · {game.team_score}–{game.opponent_score}</span>}
      </strong>
      <span>{data.live ? "Game Center" : when} →</span>
    </Link>
  );
}

function RosterPanel({ team, roster, onSelectPlayer, onBack }) {
  const [params, setParams] = useSearchParams();
  const lines = Boolean(team && params.get("view") === "lines");
  function selectView(showLines) {
    const next = new URLSearchParams(params);
    if (showLines) next.set("view", "lines");
    else next.delete("view");
    setParams(next, { replace: true });
  }
  const position = POSITION_FILTERS.find((f) => f.key === params.get("position"))?.key ?? "all";
  function setPosition(key) {
    const next = new URLSearchParams(params);
    if (key === "all") next.delete("position");
    else next.set("position", key);
    setParams(next, { replace: true });
  }
  const show = (key) => position === "all" || position === key;
  const forwards = show("F") ? roster.filter((p) => ["C", "L", "R"].includes(p.position_code)) : [];
  const defensemen = show("D") ? roster.filter((p) => p.position_code === "D") : [];
  const goalies = show("G") ? roster.filter((p) => p.position_code === "G") : [];

  return (
    <main className="roster-panel">
      <button className="back-link" onClick={onBack}>&larr; Standings</button>
      <TeamSummary team={team} />
      {team && <NextMatchup abbrev={team.team_abbrev} />}
      {team && (
        <div className="team-views" role="group" aria-label="Team view">
          <button type="button" aria-pressed={!lines} onClick={() => selectView(false)}>Roster</button>
          <button type="button" aria-pressed={lines} onClick={() => selectView(true)}>Lines</button>
        </div>
      )}
      {lines ? (
        <section className="team-lines" aria-label="Last game combinations">
          <TeamLines abbrev={team.team_abbrev} showTeam={false} roster={roster} />
        </section>
      ) : (
        <>
          <div className="view-toggle roster-filters" role="group" aria-label="Position filter">
            {POSITION_FILTERS.map((f) => (
              <button
                key={f.key}
                type="button"
                className={f.key === position ? "view-toggle-btn view-toggle-btn-active" : "view-toggle-btn"}
                aria-pressed={f.key === position}
                onClick={() => setPosition(f.key)}
              >
                {f.label}
              </button>
            ))}
          </div>
          <RosterTable label="Forwards" players={forwards} onSelectPlayer={onSelectPlayer} />
          <RosterTable label="Defense" players={defensemen} onSelectPlayer={onSelectPlayer} />
          <RosterTable label="Goalies" players={goalies} onSelectPlayer={onSelectPlayer} />
          {roster.length > 0 && !forwards.length && !defensemen.length && !goalies.length && <p>No players at this position.</p>}
          {!roster.length && <p>Roster unavailable.</p>}
        </>
      )}
      {team && <TeamNews abbrev={team.team_abbrev} />}
      {team && <SeasonSimulator team={team} />}
      {!lines && <StatGlossary labels={{ ATOI: "TOI" }} terms={["GP", "G", "A", "PTS", "+/-", "ATOI", "SOG", "PIM", "W", "L", "OTL", "GAA", "SV%", "SO"]} />}
    </main>
  );
}

export default RosterPanel;
