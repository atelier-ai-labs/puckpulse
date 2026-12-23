import { useEffect, useState } from "react";
import { API_BASE } from "../config.js";
import { cachedResponse, rememberResponse } from "../utils/responseCache.js";
import { pointsPace } from "../utils/pointsPace.js";

// Data behind the My team card (Scores) and the My Team home (PP-022), moved
// out of MyTeamCard.jsx so both can share it.

const LIVE_REFRESH_MS = 30_000;
const STALE_LINE_DAYS = 7;

// Loads the team's schedule summary; refreshes every 30s while a game is live.
// retry() loads it again (after an error), keeping whatever copy is showing.
export function useTeamSchedule(abbrev) {
  const url = `${API_BASE}/teams/${abbrev}/schedule`;
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState(() => {
    const cached = cachedResponse(url);
    return cached ? { abbrev, data: cached, error: false } : { abbrev: null, data: null, error: false };
  });
  const retry = () => {
    setState((s) => ({ ...s, error: false }));
    setAttempt((n) => n + 1);
  };

  useEffect(() => {
    let cancelled = false;
    let timer = null;
    const load = () =>
      fetch(url)
        .then((res) => (res.ok ? res.json() : Promise.reject(new Error(res.status))))
        .then((data) => {
          if (cancelled) return;
          rememberResponse(url, data);
          setState({ abbrev, data, error: false });
          if (data.live) timer = setTimeout(load, LIVE_REFRESH_MS);
        })
        .catch(() => {
          if (cancelled) return;
          // Keep the copy showing only if it is this team's; never carry another team's schedule over.
          setState((s) => ({
            abbrev,
            data: s.abbrev === abbrev ? s.data : cachedResponse(url) ?? null,
            error: true,
          }));
        });
    load();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [abbrev, url, attempt]);

  // Ignore a previous team's data while the new team's loads (its last copy shows meanwhile, if there is one).
  return state.abbrev === abbrev ? { ...state, retry } : { data: cachedResponse(url) ?? null, error: false, retry };
}

// The playoff line from the daily sim (GET /playoff-line): once-a-day data,
// shown from the cache first. Never fetches /season-sim.
export function usePlayoffLine() {
  const url = `${API_BASE}/playoff-line`;
  const [data, setData] = useState(() => cachedResponse(url) ?? null);
  useEffect(() => {
    let cancelled = false;
    fetch(url)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(res.status))))
      .then((body) => {
        if (cancelled || !body || typeof body !== "object" || !body.cutline) return;
        rememberResponse(url, body);
        setData(body);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [url]);
  return data;
}

function isStale(asOf, now = Date.now()) {
  if (!asOf) return true;
  return now - new Date(`${asOf}T12:00:00Z`).getTime() > STALE_LINE_DAYS * 86_400_000;
}

// The team's points pace against the playoff line, or null when the daily
// line is missing, stale, finished or doesn't cover the team.
export function playoffPace(data, team) {
  if (!data || data.games_remaining === 0 || isStale(data.as_of_date)) return null;
  const row = data.teams?.[team.team_abbrev];
  if (!row) return null;
  return pointsPace(data.cutline?.[row.conference], { ...row, clinch_indicator: team.clinch_indicator }, data.season_games);
}
