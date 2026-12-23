import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useTeamSchedule } from "../hooks/useMyTeamData.js";
import { gameTimeLabel, shortDateLabel } from "../utils/dates.js";
import { formatToi } from "../utils/format.js";
import TeamNews from "./TeamNews.jsx";
import TeamSummary from "./TeamSummary.jsx";
import SeasonSimulator from "./SeasonSimulator.jsx";
import TeamLines from "./TeamLines.jsx";
import StatAbbr from "./StatAbbr.jsx";
import StatGlossary from "./StatGlossary.jsx";

// Columns marked col-optional hide on phones so the table fits without
// sideways scrolling; the essentials stay.

function PlayerCell({ p, onSelectPlayer }) {
  return (
    <td className="col-team">
      <span className="roster-player">
        {p.headshot_url ? <img className="player-thumb" src={p.headshot_url} alt="" /> : <span className="player-thumb" />}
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

function SkaterTable({ label, players, onSelectPlayer }) {
  if (players.length === 0) return null;
  return (
    <>
      <SectionLabel label={label} count={players.length} />
      <div className="table-card roster-section">
        <table className="standings-table roster-table" aria-label={label}>
          <thead>
            <tr>
              <th className="col-rank">#</th>
              <th className="col-team">PLAYER</th>
              <th><StatAbbr term="GP" /></th>
              <th><StatAbbr term="G" /></th>
              <th><StatAbbr term="A" /></th>
              <th className="col-pts"><StatAbbr term="PTS" /></th>
              {/* On phones TOI stays and +/- hides (with SOG and PIM): TOI says more. */}
              <th className="col-optional"><StatAbbr term="+/-" /></th>
              <th><StatAbbr term="ATOI">TOI</StatAbbr></th>
              <th className="col-optional"><StatAbbr term="SOG" /></th>
              <th className="col-optional"><StatAbbr term="PIM" /></th>
            </tr>
          </thead>
          <tbody>
            {players.map((p) => (
              <tr key={p.player_id} onClick={() => onSelectPlayer(p.player_id)}>
                <td className="col-rank">{p.sweater_number ?? "—"}</td>
                <PlayerCell p={p} onSelectPlayer={onSelectPlayer} />
                <td>{p.games_played ?? "—"}</td>
                <td>{p.goals ?? "—"}</td>
                <td>{p.assists ?? "—"}</td>
                <td className="col-pts">{p.points ?? "—"}</td>
                <td className="col-optional">{p.plus_minus == null ? "—" : `${p.plus_minus > 0 ? "+" : ""}${p.plus_minus}`}</td>
                <td>{formatToi(p.avg_toi_seconds)}</td>
                <td className="col-optional">{p.shots ?? "—"}</td>
                <td className="col-optional">{p.pim ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function GoalieTable({ players, onSelectPlayer }) {
  if (players.length === 0) return null;
  return (
    <>
      <SectionLabel label="Goalies" count={players.length} />
      <div className="table-card roster-section">
        <table className="standings-table roster-table" aria-label="Goalies">
          <thead>
            <tr>
              <th className="col-rank">#</th>
              <th className="col-team">PLAYER</th>
              <th><StatAbbr term="GP" /></th>
              <th><StatAbbr term="W" /></th>
              <th><StatAbbr term="L" /></th>
              <th className="col-optional"><StatAbbr term="OTL" /></th>
              <th><StatAbbr term="GAA" /></th>
              <th className="col-pts"><StatAbbr term="SV%" /></th>
              <th className="col-optional"><StatAbbr term="SO" /></th>
            </tr>
          </thead>
          <tbody>
            {players.map((p) => (
              <tr key={p.player_id} onClick={() => onSelectPlayer(p.player_id)}>
                <td className="col-rank">{p.sweater_number ?? "—"}</td>
                <PlayerCell p={p} onSelectPlayer={onSelectPlayer} />
                <td>{p.games_played ?? "—"}</td>
                <td>{p.wins ?? "—"}</td>
                <td>{p.losses ?? "—"}</td>
                <td className="col-optional">{p.ot_losses ?? "—"}</td>
                <td>{p.goals_against_avg != null ? Number(p.goals_against_avg).toFixed(2) : "—"}</td>
                <td className="col-pts">{p.save_pctg != null ? Number(p.save_pctg).toFixed(3).replace(/^0/, "") : "—"}</td>
                <td className="col-optional">{p.shutouts ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

// Collapsed until tapped, and only then fetched, like the game preview's.
function LinesSection({ abbrev }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="team-lines">
      <details className="preview-lines" onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary><h2 className="roster-section-label">Lines</h2><span className="muted">From the last game</span></summary>
        {open && (
          <>
            <TeamLines abbrev={abbrev} showTeam={false} />
            <p className="preview-note">Who played together most at even strength, from the NHL&apos;s shift charts.</p>
          </>
        )}
      </details>
    </section>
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
      <strong>{data.live ? "Live" : "Next game"} · {game.home ? "vs" : "at"} {game.opponent}</strong>
      <span>{data.live ? "Game Center" : when} →</span>
    </Link>
  );
}

function RosterPanel({ team, roster, onSelectPlayer, onBack }) {
  const [params, setParams] = useSearchParams();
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
      <SkaterTable label="Forwards" players={forwards} onSelectPlayer={onSelectPlayer} />
      <SkaterTable label="Defense" players={defensemen} onSelectPlayer={onSelectPlayer} />
      <GoalieTable players={goalies} onSelectPlayer={onSelectPlayer} />
      {roster.length > 0 && !forwards.length && !defensemen.length && !goalies.length && <p>No players at this position.</p>}
      {!roster.length && <p>Roster unavailable.</p>}
      {team && <LinesSection abbrev={team.team_abbrev} />}
      {team && <TeamNews abbrev={team.team_abbrev} />}
      {team && <SeasonSimulator team={team} />}
      <StatGlossary labels={{ ATOI: "TOI" }} terms={["GP", "G", "A", "PTS", "+/-", "ATOI", "SOG", "PIM", "W", "L", "OTL", "GAA", "SV%", "SO"]} />
    </main>
  );
}

export default RosterPanel;
