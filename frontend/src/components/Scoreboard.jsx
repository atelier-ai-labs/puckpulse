import { useEffect, useState, useSyncExternalStore } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { API_BASE } from "../config.js";
import { phase, sortGames, statusLabel } from "./gameStatus.js";
import { teamLogo } from "../utils/teamLogo.js";
import { todayISO } from "../utils/dates.js";
import { cachedResponse, rememberResponse } from "../utils/responseCache.js";
import { nhlVideoUrl } from "../utils/highlights.js";
import { pregameChance } from "../utils/seasonSim.js";
import { useFetchWithStatus } from "../hooks/useFetchWithStatus.js";
import FavoriteStar from "./FavoriteStar.jsx";
import GameHero from "./GameHero.jsx";
import GameLineups from "./GameLineups.jsx";
import PregameWinBar from "./PregameWinBar.jsx";
import ShotMap from "./ShotMap.jsx";
import WhatToWatch from "./WhatToWatch.jsx";
import { whatToWatch } from "../utils/whatToWatch.js";

const wide = () => window.matchMedia?.("(min-width: 800px)");
function watchWidth(notify) {
  const media = wide();
  media?.addEventListener("change", notify);
  return () => media?.removeEventListener("change", notify);
}
const isWide = () => wide()?.matches ?? false;

const scoresUrl = (date) => `${API_BASE}/games/date/${date || todayISO()}`;
const gamesIn = (response) => (Array.isArray(response?.games) ? response.games : undefined);

// Every card shows a US network (ESPN+/HULU/Disney+ -> ESPN+, TNT/HBO MAX -> TNT, ESPN+ when there's no
// US national), then the Canadian national one (SN family preferred over TVAS) if any.
// usOnly: a live card's clock leaves room for one network.
const US_ALIASES = { "ESPN+": "ESPN+", HULU: "ESPN+", "DISNEY+": "ESPN+", TNT: "TNT", "HBO MAX": "TNT" };
const CA_PREFERRED = ["SN", "SN1", "SNW", "SN+"];
function networks(game, usOnly = false) {
  const national = (game.tvBroadcasts || []).filter((b) => b.market === "N");
  const us = national.find((b) => b.countryCode === "US");
  const usName = us ? US_ALIASES[String(us.network).toUpperCase()] || us.network : "ESPN+";
  if (usOnly) return usName;
  const ca = national.filter((b) => b.countryCode === "CA").map((b) => b.network);
  const caName = ca.find((n) => CA_PREFERRED.includes(String(n).toUpperCase())) || ca[0];
  return caName ? `${usName} · ${caName}` : usName;
}

// chance: PuckPulse's pregame chance for this team (upcoming games only).
function TeamLine({ team, phase: gamePhase, isWinner, isLoser, chance }) {
  const showScore = gamePhase !== "upcoming";
  return (
    <span className={`game-card-team${isWinner ? " is-winner" : ""}${isLoser ? " is-loser" : ""}`}>
      {team?.logo ? <img className="game-card-logo" src={teamLogo(team.logo)} alt="" /> : <span className="game-card-logo" />}
      <span className="game-card-abbrev">{team?.abbrev || "—"}</span>
      <span className="gc-nickname">{team?.name?.default || team?.commonName?.default || team?.abbrev}</span>
      {gamePhase === "upcoming" && team?.record && <span className="game-card-record">{team.record}</span>}
      {showScore && <strong className="game-card-score">{team?.score ?? 0}</strong>}
      {!showScore && chance != null && <span className="game-card-chance">{Math.round(chance * 100)}%</span>}
    </span>
  );
}

function GameCard({ game, onOpen, mine, inputs, selected }) {
  const p = phase(game);
  const away = game.awayTeam;
  const home = game.homeTeam;
  const decided = p === "final" && away?.score != null && home?.score != null && away.score !== home.score;
  const awayWon = decided && away.score > home.score;
  // National TV stays up once the puck drops, so you can find the game you want to watch (not on finals).
  const tv = p === "final" ? "" : networks(game, p === "live");
  const recap = p === "final" ? nhlVideoUrl(game.threeMinRecap) : null;
  const chance = p === "upcoming" ? pregameChance(inputs, game.gameDate, home?.abbrev, away?.abbrev) : null;
  const odds = chance ? `, PuckPulse: ${away?.abbrev} ${Math.round((1 - chance.home) * 100)}%, ${home?.abbrev} ${Math.round(chance.home * 100)}%` : "";

  return (
    <div className="game-card-wrap">
      <button
        className={`scoreboard-game game-card-${p}${mine ? " game-card-mine" : ""}`}
        type="button"
        onClick={onOpen}
        aria-pressed={selected}
        aria-label={`${away?.abbrev} at ${home?.abbrev}, ${statusLabel(game)}${odds}`}
      >
        <span className="game-card-status">
          {p === "live" && <span className="live-dot" />}
          {statusLabel(game)}
          {tv && <span className="game-card-tv">{tv}</span>}
          {mine && <FavoriteStar />}
        </span>
        <TeamLine team={away} phase={p} isWinner={decided && awayWon} isLoser={decided && !awayWon} chance={chance && 1 - chance.home} />
        <TeamLine team={home} phase={p} isWinner={decided && !awayWon} isLoser={decided && awayWon} chance={chance?.home} />
      </button>
      {/* A sibling, not inside the button: links can't nest in buttons. */}
      {recap && (
        <a className="game-card-recap" href={recap} target="_blank" rel="noopener noreferrer"
          aria-label={`Watch the ${away?.abbrev} at ${home?.abbrev} recap on NHL.com`}>
          ▶ Recap
        </a>
      )}
    </div>
  );
}

// Your team's game goes first, then the usual order (live, upcoming, final).
// Where a game ranks among the followed teams' (main team first), or -1.
const pinRank = (game, pinTeams) => {
  const ranks = [game.awayTeam?.abbrev, game.homeTeam?.abbrev].map((t) => pinTeams.indexOf(t)).filter((i) => i >= 0);
  return ranks.length ? Math.min(...ranks) : -1;
};

function orderGames(games, pinTeams) {
  const sorted = sortGames(games);
  if (!pinTeams.length) return sorted;
  const mine = sorted.filter((g) => pinRank(g, pinTeams) >= 0).sort((a, b) => pinRank(a, pinTeams) - pinRank(b, pinTeams));
  return [...mine, ...sorted.filter((g) => pinRank(g, pinTeams) < 0)];
}

// date: "YYYY-MM-DD" for another day, or null for today (which also
// refreshes every minute; other days don't change often enough to poll).
// Today is fetched by its date, not the NHL's "score/now" feed: that feed
// keeps showing last night's games until late morning, which put
// yesterday's finals under today's date.
// pinTeams: the followed teams, main first; their games lead the list.
export default function Scoreboard({ date = null, pinTeams = [] }) {
  const navigate = useNavigate();
  const location = useLocation();
  const desktop = useSyncExternalStore(watchWidth, isWide);
  const [selection, setSelection] = useState(location.state?.gameId);
  // Coming back from a box score: show the scores we just had, then refresh.
  // The cache holds the API's response as-is ({games: [...]}), the same as
  // useFetchWithStatus, since the pick'em page fetches this URL too.
  const [games, setGames] = useState(() => gamesIn(cachedResponse(scoresUrl(date))) ?? []);
  const [status, setStatus] = useState(() => (gamesIn(cachedResponse(scoresUrl(date))) ? "ready" : "loading"));
  useEffect(() => {
    let active = true;
    // Re-read "today" on each refresh, so a page left open past midnight moves on.
    const load = () => {
      const url = scoresUrl(date);
      return fetch(url)
        .then((response) => {
          if (!response.ok) throw new Error("scoreboard unavailable");
          return response.json();
        })
        .then((data) => {
          if (!active) return;
          rememberResponse(url, data);
          setGames(gamesIn(data) ?? []);
          setStatus("ready");
        })
        .catch(() => active && setStatus("error"));
    };
    load();
    const timer = date ? null : window.setInterval(load, 60_000);
    return () => { active = false; if (timer) window.clearInterval(timer); };
  }, [date]);

  // PuckPulse's pregame chances for upcoming games: the same model inputs the
  // game page and pick'em use (small, and cached), fetched only when needed.
  const anyUpcoming = games.some((g) => phase(g) === "upcoming");
  const { data: inputs } = useFetchWithStatus(anyUpcoming ? `${API_BASE}/season-sim` : null);

  // Remember which day we came from, so the box score's back link returns there.
  // Tonight's games that haven't started open their section of Tonight (PP-011):
  // the facts for tonight's decision, with a link on to the full preview.
  const openGame = (game) => {
    const from = `${location.pathname}${location.search}`;
    if (!date && phase(game) === "upcoming") navigate(`/tonight#game-${game.id}`, { state: { from, via: "scoreboard" } });
    else navigate(`/games/${game.id}`, { state: { from } });
  };

  const ordered = orderGames(games, pinTeams);
  const current = ordered.find((g) => g.id === selection) || ordered[0];
  // On phones the compact cards still take you straight to the full game.
  const split = desktop && Boolean(current);
  const scheduled = current && phase(current) === "upcoming";
  const chance = scheduled && pregameChance(inputs, current.gameDate, current.homeTeam?.abbrev, current.awayTeam?.abbrev);
  // The selected upcoming game's Tonight facts, for its "What to watch" line (PP-016). Only fetched for the
  // desktop pregame surface; a missing board just hides the insight.
  const { data: tonight } = useFetchWithStatus(split && scheduled ? `${API_BASE}/tonight?date=${date || todayISO()}` : null);
  const insight = split && scheduled
    ? whatToWatch(tonight?.games?.[String(current.id)], { away: current.awayTeam?.abbrev, home: current.homeTeam?.abbrev })
    : null;

  return (
    <section className={split ? "scoreboard gc-split" : "scoreboard"} aria-label="Today's NHL scoreboard">
      {status === "loading" && <p className="scoreboard-empty">Loading games…</p>}
      {status === "error" && <p className="scoreboard-empty status-error">Scores are unavailable right now.</p>}
      {status === "ready" && games.length === 0 && (
        <p className="scoreboard-empty">{date ? "No games on this day." : "No games scheduled today."}</p>
      )}
      <div className="scoreboard-games">
        {ordered.map((game) => (
          <GameCard key={game.id} game={game} mine={pinRank(game, pinTeams) >= 0} inputs={inputs}
            selected={split ? current.id === game.id : undefined}
            onOpen={() => split ? setSelection(game.id) : openGame(game)} />
        ))}
      </div>
      {split && (
        <div className="gc gc-feature" key={current.id}>
          <GameHero game={current} awayRecord={current.awayTeam.record} homeRecord={current.homeTeam.record} />
          {scheduled ? (
            <div className="gc-preview">
              <strong>{networks(current)}</strong>
              <PregameWinBar away={current.awayTeam.abbrev} home={current.homeTeam.abbrev} chance={chance} />
              <WhatToWatch insight={insight} />
              <GameLineups gameId={current.id} away={current.awayTeam} home={current.homeTeam} projectedOnly />
            </div>
          ) : (
            <ShotMap game={current} live={phase(current) === "live"} compact />
          )}
          <button type="button" className="gc-open" onClick={() => openGame(current)}>
            {scheduled ? "Game preview" : "Full game center"} →
          </button>
        </div>
      )}
    </section>
  );
}
