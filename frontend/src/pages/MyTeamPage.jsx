import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { API_BASE } from "../config.js";
import GoalAlerts from "../components/GoalAlerts.jsx";
import GameHero from "../components/GameHero.jsx";
import GameLink from "../components/GameLink.jsx";
import { phase } from "../components/gameStatus.js";
import { useSchedule } from "../hooks/useSchedule.js";
import HeadlineList from "../components/HeadlineList.jsx";
import PlayerSpotlight from "../components/PlayerSpotlight.jsx";
import MyTeamPulse from "../components/MyTeamPulse.jsx";
import { PlayoffLine, RecentResults, TeamPicker } from "../components/MyTeamCard.jsx";
import { playoffPace, usePlayoffLine, useTeamSchedule } from "../hooks/useMyTeamData.js";
import { StateLabel } from "../components/ui/system.jsx";
import { MAX_FOLLOWED, useFollowedTeams } from "../hooks/useFavoriteTeam.js";
import { useFetchWithStatus } from "../hooks/useFetchWithStatus.js";
import { gameTimeLabel, shortDateLabel } from "../utils/dates.js";
import { formatOdds } from "../utils/playoffRace.js";
import { ordinal } from "../utils/ordinal.js";
import { teamLogo } from "../utils/teamLogo.js";

const UNDO_MS = 8000;
const UP_NEXT = 3; // docs/design/MY_TEAM_SPEC.md: "up to three upcoming games"
const HEADLINES = 3;

const versus = (game) => `${game.home ? "vs" : "@"} ${game.opponent}`;
const score = (game) => `${game.team_score}–${game.opponent_score}`;
const resultWord = (game) => (game.result === "W" ? "Won" : game.result === "OTL" ? `Lost in ${game.last_period_type}` : "Lost");

// PP-022: the favorite-team home (docs/design/MY_TEAM_SPEC.md). Built on the
// existing foundations: the followed teams kept in this browser
// (useFavoriteTeam.js, no account), the team schedule summary
// (GET /teams/{abbrev}/schedule), the daily playoff line, team headlines and
// GoalAlerts. With no favorite it offers an optional chooser and a way on to
// Scores. Switching between followed teams only changes what is shown here:
// it never follows, unfollows or touches alert consent.
export default function MyTeamPage({ standings = [], playoffOddsByTeam = {} }) {
  const [following, { follow, unfollow, makeMain, restore }] = useFollowedTeams();
  const [selected, setSelected] = useState(null);
  const [undo, setUndo] = useState(null);
  useEffect(() => {
    if (!undo) return undefined;
    const timer = setTimeout(() => setUndo(null), UNDO_MS);
    return () => clearTimeout(timer);
  }, [undo]);

  const current = following.includes(selected) ? selected : following[0] || null;
  // A followed team still shows while the standings load or if they fail: the
  // abbreviation stands in for the name, and the schedule loads on its own.
  const rowFor = (abbrev) => standings.find((t) => t.team_abbrev === abbrev) || { team_abbrev: abbrev, team_name: abbrev };

  const stopFollowing = (abbrev) => {
    const before = following;
    unfollow(abbrev);
    setSelected(null);
    setUndo({ team: abbrev, before });
  };

  return (
    <main className="page my-team-page">
      {current ? (
        // Not keyed by team: switching keeps the alerts control mounted, so it
        // never re-checks or re-saves the subscription just to show another team.
        <TeamHome
          team={rowFor(current)}
          isMain={current === following[0]}
          followed={following.map(rowFor)}
          odds={playoffOddsByTeam[current]}
          teams={standings}
          onSelect={setSelected}
          onFollow={(abbrev) => { follow(abbrev); setSelected(abbrev); }}
          onMakeMain={makeMain}
          onUnfollow={stopFollowing}
        />
      ) : (
        <FirstVisit teams={standings} onFollow={follow} />
      )}
      {undo && (
        <p className="my-team-undo" role="status">
          Stopped following {undo.team} ·{" "}
          <button type="button" className="link-button" onClick={() => { restore(undo.before); setSelected(undo.team); setUndo(null); }}>Undo</button>
        </p>
      )}
      <p className="my-team-home-back">
        <Link className="accent-link" to="/">See all games on Scores →</Link>
      </p>
    </main>
  );
}

function FirstVisit({ teams, onFollow }) {
  return (
    <>
      <div className="page-header"><h1>My Team</h1></div>
      <section className="pp-card my-team-home-first" aria-labelledby="my-team-first">
        <h2 id="my-team-first" className="pp-heading">Follow a team, if you like</h2>
        <p className="pp-muted">
          Your team&apos;s next game, latest result and one thing worth knowing will wait for you here. It&apos;s saved in
          this browser only: no account, and you can stop following any time.
        </p>
        <div className="my-team-home-actions">
          {teams.length > 0
            ? <TeamPicker teams={teams} onPick={(abbrev) => abbrev && onFollow(abbrev)} />
            : <p className="pp-muted">The team list isn&apos;t available right now.</p>}
          <Link className="my-team-home-skip" to="/">Skip for now: continue to Scores ›</Link>
        </div>
      </section>
    </>
  );
}

function TeamHome({ team, isMain, followed, odds, teams, onSelect, onFollow, onMakeMain, onUnfollow }) {
  const schedule = useTeamSchedule(team.team_abbrev);
  const [mode, setMode] = useState(null); // null | "add"
  const abbrevs = followed.map((t) => t.team_abbrev);
  const data = schedule.data;
  const next = data?.live ? null : data?.upcoming?.[0] || null;
  const upNext = (data?.upcoming || []).slice(next ? 1 : 0).slice(0, UP_NEXT);

  const facts = team.wins != null ? [
    `${team.wins}-${team.losses}-${team.ot_losses}`,
    `${team.points} PTS`,
    team.division_sequence ? `${ordinal(team.division_sequence)} ${team.division}` : null,
    team.streak_code ? `${team.streak_code}${team.streak_count} streak` : null,
  ].filter(Boolean) : [];

  return (
    <>
      {followed.length > 1 && (
        <div className="my-team-home-switch" role="group" aria-label="Show one of your teams">
          {followed.map((t) => (
            <button key={t.team_abbrev} type="button" aria-pressed={t.team_abbrev === team.team_abbrev}
                    className={t.team_abbrev === team.team_abbrev ? "my-team-tab my-team-tab-on" : "my-team-tab"}
                    onClick={() => onSelect(t.team_abbrev)}>
              {t.logo_url && <img src={teamLogo(t.logo_url)} alt="" />}
              <span>{t.team_abbrev}</span>
              <span className="visually-hidden">{t.team_name !== t.team_abbrev ? `, ${t.team_name}` : ""}</span>
            </button>
          ))}
        </div>
      )}

      <div className="my-team-summary">
        <header className="my-team-home-identity">
          <Link className="my-team-identity" to={`/teams/${team.team_abbrev}`} aria-label={`${team.team_name}: roster and team page`}>
            {team.logo_url && <img className="my-team-logo" src={teamLogo(team.logo_url)} alt="" />}
            <span>
              <span className="my-team-kicker">{isMain ? "★ My team" : "Following"}</span>
              <h1 className="my-team-home-name">{team.team_name}</h1>
              <span className="my-team-roster-link">Team &amp; roster ›</span>
            </span>
          </Link>
          {odds != null && (
            <Link className="my-team-odds" to="/playoffs" aria-label={`Playoff odds ${formatOdds(odds)}, see the playoff race`}>
              <strong className="pp-num">{formatOdds(odds)}</strong>
              <span>playoff odds</span>
            </Link>
          )}
        </header>
        {facts.length > 0 && <p className="my-team-facts pp-num">{facts.join(" · ")}</p>}
      </div>
      <div className={upNext.length ? "my-team-board has-fixtures" : "my-team-board"}>
        <div className="my-team-now">
          {!data && !schedule.error ? (
            <p className="my-team-home-status"><StateLabel state="loading" /> Loading {team.team_abbrev}&apos;s schedule…</p>
          ) : !data ? (
            <ScheduleUnavailable team={team} onRetry={schedule.retry} />
          ) : (
            <>
              {schedule.error && (
                <p className="my-team-home-status" role="status">
                  Showing the last saved schedule: the NHL feed didn&apos;t answer.{" "}
                  <button type="button" className="link-button" onClick={schedule.retry}>Retry</button>
                </p>
              )}
              <section className="my-team-home-lead" aria-label="Next and latest games">
                {data.live || (data.plays_today && next)
                  ? <TodayGame fixture={data.live || next} live={Boolean(data.live)} team={team.team_abbrev} />
                  : next ? <NextGame game={next} /> : <NoGame />}
                {!data.live && !(data.plays_today && next) && data.recent?.[0] && <LatestResult game={data.recent[0]} />}
              </section>
              {(data.live || (data.plays_today && next)) && <MyTeamPulse gameId={(data.live || next).id} />}
            </>
          )}

        </div>
        <PlayerSpotlight team={team} />
        {upNext.length > 0 && (
          <section className="pp-section" aria-labelledby="my-team-up-next">
            <div className="my-team-home-title">
              <h2 id="my-team-up-next" className="pp-heading">Up next</h2>
              <span className="pp-muted">Your local time</span>
            </div>
            <ul className="my-team-home-fixtures">
              {upNext.map((g) => (
                <li key={g.id}>
                  <GameLink className="my-team-home-fixture" gameId={g.id} aria-label={`${versus(g)}, ${gameTimeLabel(g.start_time_utc)}: open the game`}>
                    <span className="my-team-game-main">
                      {g.opponent_logo && <img src={teamLogo(g.opponent_logo)} alt="" />}
                      {versus(g)}
                    </span>
                    <span className="my-team-game-time pp-num">{gameTimeLabel(g.start_time_utc)}</span>
                    <span className="my-team-home-arrow" aria-hidden="true">›</span>
                  </GameLink>
                </li>
              ))}
            </ul>
          </section>
        )}
        <div className="team-form"><TeamInsight team={team} recent={data?.recent || []} /></div>
      </div>
      <TeamHeadlines team={team} />

      <section className="pp-section my-team-home-manage" aria-labelledby="my-team-manage">
        <h2 id="my-team-manage" className="pp-eyebrow">Following and alerts</h2>
        <p className="pp-muted">
          Saved in this browser, no account needed. Switching teams above never changes your alerts; alerts stay off
          until you turn them on.
        </p>
        <div className="my-team-footer my-team-home-controls">
          <GoalAlerts teams={abbrevs} />
          {mode === "add" ? (
            <>
              <TeamPicker teams={teams} exclude={abbrevs} label="Add a team" onPick={(abbrev) => { setMode(null); if (abbrev) onFollow(abbrev); }} />
              <button type="button" className="link-button" onClick={() => setMode(null)}>Cancel</button>
            </>
          ) : (
            <>
              {followed.length < MAX_FOLLOWED && teams.length > 0 && (
                <button type="button" className="link-button" onClick={() => setMode("add")}>+ Add team</button>
              )}
              {!isMain && (
                <button type="button" className="link-button" onClick={() => onMakeMain(team.team_abbrev)}>Make {team.team_abbrev} my main team</button>
              )}
              <button type="button" className="link-button" onClick={() => onUnfollow(team.team_abbrev)}>Stop following {team.team_abbrev}</button>
            </>
          )}
        </div>
      </section>

      <p className="my-team-home-roster">
        <Link className="accent-link" to={`/teams/${team.team_abbrev}`}>Full {team.team_abbrev} roster →</Link>
      </p>
    </>
  );
}

function ScheduleUnavailable({ team, onRetry }) {
  return (
    <section className="pp-card my-team-home-unavailable" aria-labelledby="my-team-unavailable">
      <StateLabel state="unavailable" />
      <h2 id="my-team-unavailable" className="pp-heading">Schedule unavailable</h2>
      <p className="pp-muted">
        We couldn&apos;t reach the NHL schedule for {team.team_name}. You&apos;re still following them; nothing was changed.
      </p>
      <button type="button" className="my-team-home-retry" onClick={onRetry}>Retry</button>
    </section>
  );
}

// Reuse the day's shared scoreboard. Never borrow another game's clock or
// substitute a missing score with zero while the two feeds catch up.
function TodayGame({ fixture, live, team }) {
  const { games, status, updatedAt } = useSchedule();
  const game = games.find((g) => g.id === fixture.id);
  const away = game?.awayTeam;
  const home = game?.homeTeam;
  if (!game || status !== "ready" || !updatedAt ||
      away?.abbrev !== (fixture.home ? fixture.opponent : team) ||
      home?.abbrev !== (fixture.home ? team : fixture.opponent) ||
      (live && phase(game) === "upcoming") ||
      (phase(game) !== "upcoming" && (away.score == null || home.score == null))) {
    return live ? <LiveGame game={fixture} /> : <NextGame game={fixture} />;
  }
  const playing = phase(game) === "live";
  return (
    <GameLink className={`gc my-team-match${playing ? " my-team-home-live" : ""}`} gameId={game.id}>
      <GameHero game={game} />
      <div className="my-team-match-footer">
        <span>{phase(game) === "upcoming" ? "Open preview" : "Open Game Center"} ›</span>
        {playing && <small>Updated {new Date(updatedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</small>}
      </div>
    </GameLink>
  );
}

function LiveGame({ game }) {
  return (
    <GameLink className="pp-card my-team-home-game my-team-home-live" gameId={game.id}>
      <StateLabel state="live" />
      <span className="my-team-home-matchup">
        {game.opponent_logo && <img src={teamLogo(game.opponent_logo)} alt="" />}
        {versus(game)} <strong className="pp-num" aria-live="polite">{score(game)}</strong>
      </span>
      <span className="my-team-game-cta">Open Game Center ›</span>
    </GameLink>
  );
}

function NextGame({ game }) {
  return (
    <GameLink className="pp-card my-team-home-game" gameId={game.id}>
      <span className="pp-eyebrow">Next game</span>
      <span className="my-team-home-matchup">
        {game.opponent_logo && <img src={teamLogo(game.opponent_logo)} alt="" />}
        {versus(game)}
      </span>
      <span className="pp-muted pp-num">{gameTimeLabel(game.start_time_utc)}</span>
      <span className="my-team-game-cta">Open preview ›</span>
    </GameLink>
  );
}

function NoGame() {
  return (
    <section className="pp-card my-team-home-game" aria-label="Next game">
      <StateLabel state="no-games" />
      <p className="pp-muted">No upcoming game is on the schedule yet.</p>
    </section>
  );
}

function LatestResult({ game }) {
  const when = shortDateLabel(game.date || game.start_time_utc);
  return (
    <GameLink className="pp-card my-team-home-game" gameId={game.id}>
      <span className="pp-eyebrow">Latest result{when ? ` · ${when}` : ""}</span>
      <span className="my-team-home-matchup">
        <span className={`my-team-home-result result-${game.result?.toLowerCase()}`}>{resultWord(game)}</span>
        <strong className="pp-num">{score(game)}</strong> {versus(game)}
      </span>
      <span className="my-team-game-cta">Review the game ›</span>
    </GameLink>
  );
}

// One relevant insight (DESIGN_SYSTEM.md insight block): the playoff race from
// the daily simulation when it covers the team, otherwise the team's recent
// form from its official results. Hidden when neither is available.
function TeamInsight({ team, recent }) {
  const line = usePlayoffLine();
  const pace = team.wins != null ? playoffPace(line, team) : null;
  const results = recent.length ? <RecentResults games={recent} /> : null;
  if (pace) {
    return (
      <>
        {results}
        <section className="pp-card my-team-home-insight" aria-labelledby="my-team-insight">
          <h2 id="my-team-insight" className="pp-eyebrow">Insight · Playoff race</h2>
          <PlayoffLine data={line} team={team} />
          <p className="pp-muted">PuckPulse daily season simulation, as of {shortDateLabel(line.as_of_date)}. An estimate, not a guarantee.</p>
        </section>
      </>
    );
  }
  const finished = recent.filter((g) => Number.isInteger(g.team_score) && Number.isInteger(g.opponent_score));
  if (finished.length < 3) return results;
  const wins = finished.filter((g) => g.result === "W").length;
  const gf = finished.reduce((n, g) => n + g.team_score, 0);
  const ga = finished.reduce((n, g) => n + g.opponent_score, 0);
  return (
    <section className="pp-card my-team-home-insight" aria-labelledby="my-team-insight">
      <h2 id="my-team-insight" className="pp-heading">Recent form</h2>
      {results}
      <p className="pp-body">
        {team.team_abbrev} won {wins} of its last {finished.length}, scoring <span className="pp-num">{gf}</span> and
        allowing <span className="pp-num">{ga}</span>.
      </p>

    </section>
  );
}

function TeamHeadlines({ team }) {
  const { data, status } = useFetchWithStatus(`${API_BASE}/news?team=${team.team_abbrev}&limit=${HEADLINES}`, { initialData: { headlines: [] } });
  const headlines = (data?.headlines || []).slice(0, HEADLINES);
  if (status !== "ready" || headlines.length === 0) return null;
  return (
    <section className="pp-section" aria-labelledby="my-team-headlines">
      <div className="my-team-home-title">
        <h2 id="my-team-headlines" className="pp-heading">{team.team_abbrev} headlines</h2>
        <Link className="accent-link" to="/news">All news ›</Link>
      </div>
      <HeadlineList headlines={headlines} />
    </section>
  );
}
