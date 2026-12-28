import { ordinal } from "../utils/ordinal.js";
import { useState } from "react";
import { Link } from "react-router-dom";
import { teamLogo } from "../utils/teamLogo.js";
import { formatOdds } from "../utils/playoffRace.js";
import { gameTimeLabel } from "../utils/dates.js";
import { formatPct } from "../utils/pointsPace.js";
import GoalAlerts from "./GoalAlerts.jsx";
import GameLink from "./GameLink.jsx";
import { MAX_FOLLOWED, useFollowedTeams } from "../hooks/useFavoriteTeam.js";
import { playoffPace, usePlayoffLine, useTeamSchedule } from "../hooks/useMyTeamData.js";

const versus = (game) => `${game.home ? "vs" : "@"} ${game.opponent}`;

const pts = (n) => (Number.isInteger(n) ? n : n.toFixed(1));

export function PlayoffLine({ data, team }) {
  const pace = playoffPace(data, team);
  if (!pace) return null;

  // One clean line: what it takes, and where the team is headed (named, since
  // "You" read as the viewer). The likely range of the line is in the details.
  const nb = (text) => text.replace(/ /g, "\u00a0");
  const where = pace.pace != null ? nb(`${team.team_abbrev} on pace for ${pace.pace}`) : nb(`${team.team_abbrev} at ${pace.pts}`);
  const headline = `${nb(`Need ~${pts(pace.cutline)} pts`)} · ${where}`;
  const range = pace.low !== pace.high
    ? <p className="my-team-line-range">The line usually lands between {pts(pace.low)} and {pts(pace.high)} points.</p>
    : null;

  let body;
  if (pace.state === "clinched") body = <p className="my-team-line-status my-team-line-in">Clinched ✓</p>;
  else if (pace.state === "above") body = <p className="my-team-line-status my-team-line-in">Above the line</p>;
  else if (pace.state === "eliminated") body = <p className="my-team-line-status my-team-line-out">Eliminated</p>;
  else {
    const { w, l, otl } = pace.record;
    const now = pace.pointPctg ?? 0;
    body = (
      <>
        <div className="my-team-line-bar" role="img" aria-label={`Current points % ${formatPct(pace.pointPctg)}, needed ${formatPct(pace.reqPct)}`}>
          <span className="my-team-line-now" style={{ width: `${Math.min(100, now * 100)}%` }} />
          <span className="my-team-line-need" style={{ left: `${Math.min(100, pace.reqPct * 100)}%` }} />
        </div>
        <p className="my-team-line-need-text">
          Need {pace.ptsNeeded} in {pace.gamesRemaining} GP → {formatPct(pace.reqPct)} (now {formatPct(pace.pointPctg)})
        </p>
        <p className="my-team-line-record">Roughly {w}-{l}-{otl} the rest of the way</p>
      </>
    );
  }

  // Collapsed to one line by default (the card stays short); tap for the details.
  return (
    <details className="my-team-line" aria-label="Playoff line">
      <summary>
        <span className="my-team-game-label">
          Playoff line{pace.early && <span className="my-team-line-early"> · Early estimate</span>}
        </span>
        <span className="my-team-line-headline">{headline}</span>
      </summary>
      {body}
      {range}
    </details>
  );
}

function GameLine({ schedule }) {
  if (schedule.live) {
    const g = schedule.live;
    return (
      <GameLink className="my-team-game my-team-game-live" gameId={g.id} aria-label={`Live: ${versus(g)}, ${g.team_score}–${g.opponent_score}`}>
        <span className="my-team-game-label"><span className="live-dot" aria-hidden="true" />Live</span>
        <span className="my-team-game-main">
          {versus(g)} <strong>{g.team_score}–{g.opponent_score}</strong>
        </span>
        <span className="my-team-game-cta">Watch ›</span>
      </GameLink>
    );
  }
  const next = schedule.upcoming[0];
  if (!next) return <p className="my-team-game my-team-game-none">No games scheduled.</p>;
  return (
    <GameLink className="my-team-game" gameId={next.id} aria-label={`Next game: ${versus(next)}, ${gameTimeLabel(next.start_time_utc)}`}>
      <span className="my-team-game-label">Next</span>
      <span className="my-team-game-main">
        {next.opponent_logo && <img src={teamLogo(next.opponent_logo)} alt="" />}
        {versus(next)}
      </span>
      <span className="my-team-game-time">{gameTimeLabel(next.start_time_utc)}</span>
    </GameLink>
  );
}

export function RecentResults({ games }) {
  if (!games.length) return null;
  return (
    <div className="my-team-recent">
      <span className="my-team-game-label">Last {games.length}</span>
      <ol>
        {games.map((g) => (
          <li key={g.id}>
            <GameLink
              gameId={g.id}
              className={`result-chip result-${g.result.toLowerCase()}`}
              title={`${g.result === "OTL" ? `Lost in ${g.last_period_type}` : g.result === "W" ? "Won" : "Lost"} ${g.team_score}–${g.opponent_score} ${versus(g)}`}
            >
              <span className="result-chip-outcome">{g.result === "OTL" ? "OT" : g.result}</span>
              <span className="result-chip-score">{g.team_score}–{g.opponent_score}</span>
              <span className="result-chip-opp">{versus(g)}</span>
            </GameLink>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function TeamPicker({ teams, value, onPick, label = "Follow a team", exclude = [] }) {
  const sorted = teams.filter((t) => !exclude.includes(t.team_abbrev)).sort((a, b) => a.team_name.localeCompare(b.team_name));
  return (
    <label className="team-picker">
      <span>{label}</span>
      <select value={value || ""} onChange={(e) => onPick(e.target.value || null)}>
        <option value="">Choose a team…</option>
        {sorted.map((t) => (
          <option key={t.team_abbrev} value={t.team_abbrev}>{t.team_name}</option>
        ))}
      </select>
    </label>
  );
}

// Your teams at a glance, on the Scores page: the season so far, playoff
// odds, the live or next game, and recent results. Following more than one
// team adds a row of logos to switch between them (main team first); goal
// alerts cover all of them.
// followed: standings rows of the followed teams, main first. onUnfollow
// (team, the followed list before) lets the page offer an undo, which
// outlives the card when the last team goes.
function MyTeamCard({ followed, oddsByTeam = {}, teams, onUnfollow }) {
  const [following, { follow, unfollow, makeMain }] = useFollowedTeams();
  const [selected, setSelected] = useState(null);
  const [mode, setMode] = useState(null); // null | "add" | "edit"
  const team = followed.find((t) => t.team_abbrev === selected) || followed[0];
  const isMain = team === followed[0];
  const schedule = useTeamSchedule(team.team_abbrev);
  const playoffLine = usePlayoffLine();
  const odds = oddsByTeam[team.team_abbrev];
  const abbrevs = followed.map((t) => t.team_abbrev);

  const facts = [
    `${team.wins}-${team.losses}-${team.ot_losses}`,
    `${team.points} PTS`,
    `${ordinal(team.division_sequence)} ${team.division}`,
    team.streak_code ? `${team.streak_code}${team.streak_count} streak` : null,
  ].filter(Boolean);

  return (
    <section className="my-team-card" aria-label={`${isMain ? "My team" : "Following"}: ${team.team_name}`}>
      {followed.length > 1 && (
        <div className="my-team-tabs" role="tablist" aria-label="Your teams">
          {followed.map((t) => (
            <button key={t.team_abbrev} type="button" role="tab" aria-selected={t === team} title={t.team_name}
                    className={t === team ? "my-team-tab my-team-tab-on" : "my-team-tab"}
                    onClick={() => { setSelected(t.team_abbrev); setMode(null); }}>
              {t.logo_url && <img src={teamLogo(t.logo_url)} alt="" />}
              <span>{t.team_abbrev}</span>
            </button>
          ))}
        </div>
      )}
      <div className="my-team-header">
        <Link className="my-team-identity" to={`/teams/${team.team_abbrev}`}>
          {team.logo_url && <img className="my-team-logo" src={teamLogo(team.logo_url)} alt="" />}
          <span>
            <span className="my-team-kicker">{isMain ? "★ My team" : "Following"}</span>
            <span className="my-team-name">{team.team_name}</span>
          </span>
        </Link>
        {odds != null && (
          <Link className="my-team-odds" to="/playoffs" aria-label={`Playoff odds ${formatOdds(odds)}, see the playoff race`}>
            <strong>{formatOdds(odds)}</strong>
            <span>playoff odds</span>
          </Link>
        )}
      </div>
      <p className="my-team-facts">{facts.join(" · ")}</p>
      <PlayoffLine data={playoffLine} team={team} />

      {schedule.data ? (
        <>
          <GameLine schedule={schedule.data} />
          <RecentResults games={schedule.data.recent} />
        </>
      ) : schedule.error ? (
        <p className="my-team-game my-team-game-none">Couldn't load the schedule.</p>
      ) : (
        <p className="my-team-game my-team-game-none">Loading schedule…</p>
      )}

      <div className="my-team-footer">
        {mode === "add" ? (
          <>
            <TeamPicker teams={teams} exclude={abbrevs} label="Add a team" onPick={(abbrev) => {
              setMode(null);
              if (abbrev) { follow(abbrev); setSelected(abbrev); }
            }} />
            <button type="button" className="link-button" onClick={() => setMode(null)}>Cancel</button>
          </>
        ) : mode === "edit" ? (
          <>
            {/* Without a label, the swapped-in links read as if Edit did nothing, and the next tap unfollowed. */}
            <span className="my-team-editing">Editing {team.team_abbrev}:</span>
            {!isMain && <button type="button" className="link-button" onClick={() => { makeMain(team.team_abbrev); setMode(null); }}>Make my main team</button>}
            <button type="button" className="link-button" onClick={() => {
              unfollow(team.team_abbrev);
              onUnfollow?.(team.team_abbrev, following);
              setSelected(null);
              setMode(null);
            }}>
              Stop following {team.team_abbrev}
            </button>
            <button type="button" className="link-button" onClick={() => setMode(null)}>Done</button>
          </>
        ) : (
          <>
            <GoalAlerts teams={abbrevs} />
            <Link className="my-team-sim-link" to={`/teams/${team.team_abbrev}#season-sim`}>Sim the season ›</Link>
            {followed.length < MAX_FOLLOWED && <button type="button" className="link-button" onClick={() => setMode("add")}>+ Add team</button>}
            <button type="button" className="link-button" onClick={() => setMode("edit")}>Edit</button>
          </>
        )}
      </div>
    </section>
  );
}

export default MyTeamCard;
