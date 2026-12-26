import { useState } from "react";
import { Link } from "react-router-dom";
import { API_BASE } from "../config.js";
import { useFetchWithStatus } from "../hooks/useFetchWithStatus.js";
import { useSchedule, scheduleUrl } from "../hooks/useSchedule.js";
import { usePulse } from "../hooks/usePulse.js";
import { track } from "../utils/analytics.js";
import { gameTimeLabel, monthOf, relativeDayLabel, shiftMonth } from "../utils/dates.js";
import { nhlVideoUrl } from "../utils/highlights.js";
import { featuredFinal, followedNext, lastGameDay, listedGames, nextGameDay, seasonPhase, upcomingGames } from "../utils/offDay.js";
import { record } from "../utils/pickem.js";
import { phase, statusLabel } from "./gameStatus.js";
import GameLink from "./GameLink.jsx";
import { StateLabel } from "./ui/system.jsx";

// PP-021: a league-wide day without games. Shown by the Scores board only once
// the day's schedule has answered with no games (never on loading, errors or
// stale data). It reads the existing month calendar (at most this month plus
// one neighbor each way) and two days' schedules, once, with no polling.
const calendarUrl = (month) => `${API_BASE}/games/calendar/${month}`;
const action = (name) => () => track("off-day-action", { action: name });
const matchup = (g) => `${g.awayTeam?.abbrev || "—"} at ${g.homeTeam?.abbrev || "—"}`;

function useCalendar(month, enabled) {
  return useFetchWithStatus(enabled ? calendarUrl(month) : null);
}

function useOffDayPlan(date) {
  const month = monthOf(date);
  const current = useCalendar(month, true);
  const cal = current.data;
  const ready = current.status === "ready";
  const season = ready ? seasonPhase(date, cal) : "unknown";

  const nextHere = ready ? nextGameDay(date, [cal]) : null;
  const needNext = ready && !nextHere && season !== "before";
  const later = useCalendar(shiftMonth(month, 1), needNext);
  const prevHere = ready ? lastGameDay(date, [cal]) : null;
  const needPrev = ready && !prevHere && season !== "after";
  const earlier = useCalendar(shiftMonth(month, -1), needPrev);

  const opens = [cal, later.data].map((c) => c?.season_start).find((s) => s && s > date) || null;
  const nextDate = nextHere || (later.status === "ready" ? nextGameDay(date, [later.data]) : null)
    || (season === "before" || later.status === "ready" ? opens : null);
  const prevDate = prevHere || (season === "after" ? cal.season_end : null)
    || (earlier.status === "ready" ? lastGameDay(date, [earlier.data]) : null);

  const pending = (needed, part) => needed && part.status === "loading";
  return {
    status: current.status,
    listed: ready ? listedGames(date, cal) : 0,
    season,
    nextDate,
    nextPending: current.status === "loading" || pending(needNext, later),
    nextFailed: needNext && later.status === "error",
    prevDate,
    prevPending: current.status === "loading" || pending(needPrev, earlier),
    prevFailed: needPrev && earlier.status === "error",
  };
}

// A day's games. A 200 without a games array counts as unavailable, never as "no games".
function useDayGames(dateOrNull) {
  const { data, status } = useFetchWithStatus(dateOrNull ? scheduleUrl(dateOrNull) : null);
  const games = Array.isArray(data?.games) ? data.games : null;
  return { games: games || [], status: status === "ready" && !games ? "error" : status };
}

const dayLink = (day, today) => (day === today ? "/" : `/?date=${day}`);

function NextPuckDrop({ plan, today, following }) {
  const { games, status } = useDayGames(plan.nextDate);
  // The clock is read once when the panel mounts (no timer: the off day never polls).
  const [now] = useState(() => Date.now());
  const upcoming = upcomingGames(games, now);
  const game = upcoming[0] || null;
  const yours = followedNext(games, following, now);
  let heading = plan.season === "before" && plan.nextDate ? "Season opener" : "Next puck drop";
  let body;
  if (plan.nextPending || (plan.nextDate && status === "loading")) {
    body = <p className="off-day-detail">Finding the next puck drop…</p>;
  } else if (!plan.nextDate) {
    body = (
      <p className="off-day-detail">
        {plan.nextFailed ? "Couldn't check the coming weeks." : plan.season === "after" ? "Next season's schedule isn't posted yet." : "No games are listed in the coming weeks."}
      </p>
    );
  } else {
    const day = relativeDayLabel(plan.nextDate, today);
    const finals = games.filter((g) => phase(g) === "final").length;
    const live = games.some((g) => phase(g) === "live");
    const asResults = !game && !live && finals > 0 && plan.nextDate !== today;
    const dayGamesLink = (
      <Link className="off-day-link" to={dayLink(plan.nextDate, today)} onClick={action("next-day")}>
        {plan.nextDate === today ? "Today's games" : `${day}'s ${asResults ? "results" : "games"}`}
      </Link>
    );
    if (status === "error") {
      body = (
        <>
          <strong className="off-day-value">{day}</strong>
          <p className="off-day-detail">Start times are unavailable right now.</p>
          <div className="off-day-links">{dayGamesLink}</div>
        </>
      );
    } else if (!game) {
      // Nothing still to start that day (played, live, postponed, cancelled or untimed): no preview, just the day.
      heading = "Next game day";
      body = (
        <>
          <strong className="off-day-value">{day}</strong>
          <p className="off-day-detail">
            {live ? "Games are under way." : finals > 0 ? `${finals} ${finals === 1 ? "result" : "results"}` : "No games still to start."}
          </p>
          <div className="off-day-links">{dayGamesLink}</div>
        </>
      );
    } else {
      const extra = yours && yours !== game ? yours : null;
      body = (
        <>
          <strong className="off-day-value pp-num">{gameTimeLabel(game.startTimeUTC, today)}</strong>
          <p className="off-day-detail">
            First up: {matchup(game)}{upcoming.length > 1 ? ` · ${upcoming.length} games` : ""}
          </p>
          {extra && (
            <p className="off-day-detail pp-num">Your team: {matchup(extra)} · {gameTimeLabel(extra.startTimeUTC, today)}</p>
          )}
          <div className="off-day-links">
            <GameLink gameId={game.id} className="off-day-link" onClick={action("next-game")}
              aria-label={`Open ${matchup(game)} in Game Center`}>Preview {matchup(game)}</GameLink>
            {extra && (
              <GameLink gameId={extra.id} className="off-day-link" onClick={action("next-game-followed")}
                aria-label={`Open ${matchup(extra)} in Game Center`}>Preview {matchup(extra)}</GameLink>
            )}
            {dayGamesLink}
          </div>
        </>
      );
    }
  }
  return (
    <div className="off-day-item">
      <h3 className="off-day-eyebrow">{heading}</h3>
      {body}
    </div>
  );
}

function LatestFinal({ plan, today, following }) {
  const { games, status } = useDayGames(plan.prevDate);
  const game = featuredFinal(games, following);
  if (!plan.prevDate && !plan.prevPending && !plan.prevFailed) return null; // nothing played yet
  let body;
  if (plan.prevPending || (plan.prevDate && status === "loading")) {
    body = <p className="off-day-detail">Finding the latest final…</p>;
  } else if (!plan.prevDate || status === "error") {
    body = <p className="off-day-detail">Recent results are unavailable right now.</p>;
  } else if (!game) {
    body = (
      <>
        <p className="off-day-detail">Results from {relativeDayLabel(plan.prevDate, today)} aren&apos;t posted yet.</p>
        <div className="off-day-links">
          <Link className="off-day-link" to={dayLink(plan.prevDate, today)} onClick={action("last-day")}>{relativeDayLabel(plan.prevDate, today)}&apos;s games</Link>
        </div>
      </>
    );
  } else {
    const recap = nhlVideoUrl(game.threeMinRecap);
    const finals = games.filter((g) => phase(g) === "final").length;
    body = (
      <>
        <strong className="off-day-value pp-num">
          {game.awayTeam.abbrev} {game.awayTeam.score}, {game.homeTeam.abbrev} {game.homeTeam.score}
        </strong>
        <p className="off-day-detail">{statusLabel(game)} · {relativeDayLabel(plan.prevDate, today)}</p>
        <div className="off-day-links">
          <GameLink gameId={game.id} className="off-day-link" onClick={action("final")}
            aria-label={`Open ${matchup(game)} final in Game Center`}>Shots and danger</GameLink>
          {recap && (
            <a className="off-day-link" href={recap} target="_blank" rel="noopener noreferrer" onClick={action("recap")}
              aria-label={`Watch the ${matchup(game)} recap on NHL.com`}>▶ Recap</a>
          )}
          <Link className="off-day-link" to={dayLink(plan.prevDate, today)} onClick={action("last-day")}>
            {finals > 1 ? `All ${finals} results` : "Results"}
          </Link>
        </div>
      </>
    );
  }
  return (
    <div className="off-day-item">
      <h3 className="off-day-eyebrow">{plan.season === "after" ? "Last game of the season" : "Latest final"}</h3>
      {body}
    </div>
  );
}

// Today's Beat the Pulse standing, from the same saved picks as the Pick'em card.
function PulseLine() {
  const { me } = usePulse();
  return (
    <Link className="off-day-link" to="/pickem" onClick={action("pickem")}>
      {me?.record ? `Beat the Pulse: ${record(me.record.correct, me.record.graded)}` : "Beat the Pulse"}
    </Link>
  );
}

// Following a team stays with the page's one follow picker, right under this panel (no second prompt here).
function BetweenGames({ isToday, following, teams }) {
  const names = following.map((t) => teams.find((row) => row.team_abbrev === t)?.team_name || t);
  return (
    <div className="off-day-item">
      <h3 className="off-day-eyebrow">Between games</h3>
      {following.length > 0 && <p className="off-day-detail">Following {names.join(", ")}</p>}
      <div className="off-day-links">
        {following.length > 0 && <Link className="off-day-link" to="/my-team" onClick={action("my-team")}>My Team</Link>}
        <Link className="off-day-link" to="/standings" onClick={action("standings")}>Playoff race</Link>
        <Link className="off-day-link" to="/explore" onClick={action("explore")}>Player analytics</Link>
        {isToday && <PulseLine />}
      </div>
    </div>
  );
}

function OffDayBody({ date, boardDate, today, following, teams, onRetry }) {
  const plan = useOffDayPlan(date);
  const { retry } = useSchedule(boardDate);
  const isToday = date === today;
  // The board's "no games" line lives here, once, as the panel's heading (the board doesn't repeat it).
  const noGames = isToday ? "No games scheduled today." : "No games on this day.";

  if (plan.status === "error") {
    return (
      <section className="off-day" aria-labelledby="off-day-title">
        <div className="off-day-head">
          <h2 id="off-day-title" className="off-day-title">{noGames}</h2>
          <StateLabel state="unavailable" />
        </div>
        <p className="off-day-detail" role="status">
          Couldn&apos;t check the schedule around this day.{" "}
          <button type="button" className="link-button" onClick={onRetry}>Retry</button>
        </p>
      </section>
    );
  }
  if (plan.listed > 0) {
    // The calendar expects games the scoreboard didn't return: never call that an off day.
    return (
      <section className="off-day" aria-labelledby="off-day-title">
        <div className="off-day-head">
          <h2 id="off-day-title" className="off-day-title">Schedule check</h2>
          <StateLabel state="unavailable">Incomplete</StateLabel>
        </div>
        <p className="off-day-detail" role="status">
          The NHL calendar lists {plan.listed} {plan.listed === 1 ? "game" : "games"} on this day, but the scoreboard came back empty.{" "}
          <button type="button" className="link-button" onClick={() => { retry(); onRetry(); }}>Retry</button>
        </p>
      </section>
    );
  }
  const offseason = plan.season === "before" || plan.season === "after";
  return (
    <section className="off-day" aria-labelledby="off-day-title">
      <div className="off-day-head">
        <h2 id="off-day-title" className="off-day-title">{noGames}</h2>
        {offseason && <StateLabel state="no-games">Offseason</StateLabel>}
        {offseason && <p className="off-day-detail off-day-sub">The NHL is between seasons.</p>}
      </div>
      <div className="off-day-grid">
        <NextPuckDrop plan={plan} today={today} following={following} />
        <LatestFinal plan={plan} today={today} following={following} />
        <BetweenGames isToday={isToday} following={following} teams={teams} />
      </div>
    </section>
  );
}

// date: the selected "YYYY-MM-DD"; boardDate: null for today (the board's subscription key).
export default function OffDay(props) {
  const [attempt, setAttempt] = useState(0);
  // A retry remounts the body, which re-requests whatever failed (once per click).
  return <OffDayBody key={`${props.date}:${attempt}`} {...props} onRetry={() => setAttempt((n) => n + 1)} />;
}
