import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import GameCalendar from "../components/GameCalendar.jsx";
import Scoreboard from "../components/Scoreboard.jsx";
import MyTeamCard, { TeamPicker } from "../components/MyTeamCard.jsx";
import OffDay from "../components/OffDay.jsx";
import PickemCard from "../components/PickemCard.jsx";
import SwingOfTheNight from "../components/SwingOfTheNight.jsx";
import TopHeadlines from "../components/TopHeadlines.jsx";
import { useSchedule } from "../hooks/useSchedule.js";
import { useFollowedTeams } from "../hooks/useFavoriteTeam.js";
import { setSelectedDate } from "../utils/selectedDate.js";
import { isValidISODate, longDateLabel, relativeDayLabel, shiftDate, todayISO } from "../utils/dates.js";

const UNDO_MS = 8000;
const timeZoneName = () => Intl.DateTimeFormat().resolvedOptions().timeZone?.replace(/_/g, " ") || "your local time";

// The selected day lives in the URL (/?date=2026-10-06), so the back
// button, refreshes, and shared links all keep it. No date = today.
function ScoresPage({ standings = [], playoffOddsByTeam = {} }) {
  const [following, { follow, restore }] = useFollowedTeams();
  // "Stopped following PIT · Undo" for a few seconds after an unfollow on the card.
  const [undo, setUndo] = useState(null); // { team, before }
  useEffect(() => {
    if (!undo) return undefined;
    const timer = setTimeout(() => setUndo(null), UNDO_MS);
    return () => clearTimeout(timer);
  }, [undo]);
  const myTeams = following.map((abbrev) => standings.find((t) => t.team_abbrev === abbrev)).filter(Boolean);
  const [searchParams, setSearchParams] = useSearchParams();
  const today = todayISO();
  const param = searchParams.get("date");
  const date = isValidISODate(param) ? param : today;
  const isToday = date === today;
  useEffect(() => { setSelectedDate(isToday ? null : date); }, [date, isToday]);
  const { games: dayGames, status: dayStatus } = useSchedule(isToday ? null : date);
  const countLabel = dayStatus === "ready" || dayStatus === "stale"
    ? ` · ${dayGames.length} ${dayGames.length === 1 ? "game" : "games"}` : "";
  const [calendarOpen, setCalendarOpen] = useState(false);
  const closeCalendar = useCallback(() => setCalendarOpen(false), []);

  // The Live filter lives in the URL too, so Back from a game restores it. It applies to any day:
  // a late game can still be live on yesterday's slate. The board drops it when nothing is live.
  const filter = searchParams.get("filter") === "live" ? "live" : "all";
  const setFilter = useCallback((next) => {
    setSearchParams((prev) => {
      const params = new URLSearchParams(prev);
      if (next === "live") params.set("filter", "live"); else params.delete("filter");
      return params;
    }, { replace: true });
  }, [setSearchParams]);

  const goTo = (next) => {
    setSearchParams(next === today ? {} : { date: next });
    setCalendarOpen(false);
  };

  return (
    <main className="page">
      <div className="scores-intro">
        <div className="page-header scores-header">
          <h1>Scores</h1>
          <div className="date-bar" role="group" aria-label="Choose a day">
            <button type="button" className="date-bar-step" onClick={() => goTo(shiftDate(date, -1))} aria-label="Previous day">‹</button>
            <div className="date-bar-picker-wrap">
              <button
                type="button"
                className="date-bar-picker"
                aria-haspopup="dialog"
                aria-expanded={calendarOpen}
                aria-label={`${relativeDayLabel(date, today)}, open calendar`}
                onClick={() => setCalendarOpen((open) => !open)}
              >
                {relativeDayLabel(date, today)}
                <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4" /></svg>
              </button>
              {calendarOpen && (
                <GameCalendar value={date} today={today} onSelect={goTo} onClose={closeCalendar} />
              )}
            </div>
            <button type="button" className="date-bar-step" onClick={() => goTo(shiftDate(date, 1))} aria-label="Next day">›</button>
            {!isToday && (
              <button type="button" className="date-bar-today" onClick={() => goTo(today)}>Today</button>
            )}
          </div>
        </div>
        {isToday && <PickemCard />}
        <div className="day-strip" role="group" aria-label="Quick days">
          {[[-1, "Yesterday"], [0, "Today"], [1, "Tomorrow"]].map(([n, label]) => {
            const target = shiftDate(today, n);
            return (
              <button key={label} type="button" className="day-strip-button" aria-pressed={date === target} onClick={() => goTo(target)}>{label}</button>
            );
          })}
        </div>
        {/* Scores first: the games lead, with your team's game pinned to the top.
            Your team's card and the headlines follow; the morning digest lives on News. */}
        <p className="page-subtitle scores-date">{longDateLabel(date)}{countLabel} · times in {timeZoneName()}</p>
      </div>
      <Scoreboard key={date} date={isToday ? null : date} pinTeams={following} filter={filter} onFilter={setFilter}
        aside={isToday ? <div className="scores-aside"><SwingOfTheNight /></div> : null}
        empty={<OffDay date={date} boardDate={isToday ? null : date} today={today} following={following}
          teams={standings} />} />
      {myTeams.length > 0 ? (
        <MyTeamCard followed={myTeams} oddsByTeam={playoffOddsByTeam} teams={standings}
                    onUnfollow={(team, before) => setUndo({ team, before })} />
      ) : standings.length > 0 && following.length === 0 ? (
        <div className="my-team-prompt">
          <TeamPicker teams={standings} onPick={(abbrev) => abbrev && follow(abbrev)} />
          <span>Pin your team's next game, results, and playoff odds here.</span>
        </div>
      ) : null}
      {undo && (
        <p className="my-team-undo" role="status">
          Stopped following {undo.team} ·{" "}
          <button type="button" className="link-button" onClick={() => { restore(undo.before); setUndo(null); }}>Undo</button>
        </p>
      )}
      {isToday && <TopHeadlines />}
    </main>
  );
}

export default ScoresPage;
