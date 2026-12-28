import { useLocation, useNavigate } from "react-router-dom";
import { API_BASE } from "../config.js";
import { phase, sortGames, stateKey, statusLabel, statusParts } from "./gameStatus.js";
import { teamLogo } from "../utils/teamLogo.js";
import { useSchedule } from "../hooks/useSchedule.js";
import { nhlVideoUrl } from "../utils/highlights.js";
import { pregameChance } from "../utils/seasonSim.js";
import { useFetchWithStatus } from "../hooks/useFetchWithStatus.js";
import { teamColors } from "../utils/teamColors.js";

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

// The row's status column: period over clock, with a small green dot while the puck is in play.
// Intermission and finals stay neutral (no red); upcoming shows the puck-drop time.
export function StatusStack({ game, tv = "", className = "game-card-status" }) {
  const p = phase(game);
  const [top, bottom] = statusParts(game);
  const playing = p === "live" && !game.clock?.inIntermission;
  return (
    <span className={`${className} status-${stateKey(game)}`}>
      <span className="status-top">{playing && <span className="live-dot" aria-hidden="true" />}{top}</span>
      {bottom && <span className="status-bottom">{bottom}</span>}
      {tv && <span className="game-card-tv">{tv}</span>}
    </span>
  );
}

const nickname = (team) => team?.commonName?.default || team?.name?.default || team?.abbrev || "—";

// chance: PuckPulse's pregame chance for this team (upcoming games only).
function TeamLine({ side, team, phase: gamePhase, isWinner, isLoser, chance }) {
  const showScore = gamePhase !== "upcoming";
  return (
    <span className={`game-card-team game-card-team-${side}${isWinner ? " is-winner" : ""}${isLoser ? " is-loser" : ""}`}>
      {team?.logo ? <img className="game-card-logo" src={teamLogo(team.logo)} alt="" /> : <span className="game-card-logo" />}
      <span className="gc-nickname">{nickname(team)}</span>
      {gamePhase === "upcoming" && team?.record && <span className="game-card-record">{team.record}</span>}
      {showScore && <strong className="game-card-score">{team?.score ?? 0}</strong>}
      {!showScore && chance != null && <span className="game-card-chance">{Math.round(chance * 100)}%</span>}
    </span>
  );
}

// mine: the followed team in this game (main team first), whose color runs down the row's left edge.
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
  const result = p !== "upcoming" && away?.score != null && home?.score != null ? ", " + away.score + " to " + home.score : "";
  const odds = chance ? `, PuckPulse: ${away?.abbrev} ${Math.round((1 - chance.home) * 100)}%, ${home?.abbrev} ${Math.round(chance.home * 100)}%` : "";
  const colors = mine ? teamColors(mine) : null;

  return (
    <div className="game-card-wrap">
      <button
        className={`scoreboard-game game-card-${p}${mine ? " game-card-mine" : ""}`}
        type="button"
        onClick={onOpen}
        style={colors ? { "--team-accent": colors.accent, "--team-panel": colors.panel } : undefined}
        aria-current={selected ? "true" : undefined}
        aria-label={`${away?.abbrev} at ${home?.abbrev}, ${statusLabel(game)}${result}${odds}${mine ? ", your team" : ""}`}
      >
        <span className="game-card-teams">
          <TeamLine side="away" team={away} phase={p} isWinner={decided && awayWon} isLoser={decided && !awayWon} chance={chance && 1 - chance.home} />
          <TeamLine side="home" team={home} phase={p} isWinner={decided && !awayWon} isLoser={decided && awayWon} chance={chance?.home} />
        </span>
        <StatusStack game={game} tv={tv} />
        <svg className="game-card-chevron" viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3.5l4.5 4.5L6 12.5" /></svg>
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

// The followed team playing in this game (the higher-ranked one if both are followed), or null.
const pinnedTeam = (game, pinTeams) => {
  const rank = pinRank(game, pinTeams);
  return rank >= 0 ? pinTeams[rank] : null;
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
// empty: what to show once the day has answered with no games (PP-021's off day).
export default function Scoreboard({ date = null, pinTeams = [], aside = null, empty = null }) {
  const navigate = useNavigate();
  const location = useLocation();
  // The game we came back from stays marked, by ID, through clock updates and re-sorting.
  const selection = location.state?.gameId;
  // The shell and this page share one subscription per day (PP-026), so
  // switching tabs never starts a second request or timer. Coming back from a
  // box score shows the scores we just had, then refreshes.
  const { games, status, updatedAt, retry } = useSchedule(date);

  // PuckPulse's pregame chances for upcoming games: the same model inputs the
  // game page and pick'em use (small, and cached), fetched only when needed.
  const anyUpcoming = games.some((g) => phase(g) === "upcoming");
  const { data: inputs } = useFetchWithStatus(anyUpcoming ? `${API_BASE}/season-sim` : null);

  // Remember which day we came from, so the box score's back link returns there.
  const openGame = (game) => {
    const from = `${location.pathname}${location.search}`;
    navigate(`/games/${game.id}`, { state: { from } });
  };

  const ordered = orderGames(games, pinTeams);
  // Every row opens its game directly, at every width; the side column (desktop) holds Beat the Pulse + swing.
  const split = ordered.length > 0;

  return (
    <section className={split ? "scoreboard gc-split" : "scoreboard"} aria-label="Today's NHL scoreboard">
      {status === "loading" && <p className="scoreboard-empty">Loading games…</p>}
      {status === "error" && (
        <p className="scoreboard-empty status-error" role="alert">
          Scores are unavailable right now. <button type="button" className="link-button" onClick={retry}>Retry</button>
        </p>
      )}
      {status === "stale" && (
        <p className="scoreboard-empty status-error" role="status">
          Showing the last scores we had{updatedAt ? `, from ${new Date(updatedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}` : ""}.{" "}
          <button type="button" className="link-button" onClick={retry}>Retry</button>
        </p>
      )}
      {status === "ready" && games.length === 0 && !empty && (
        <p className="scoreboard-empty">{date ? "No games on this day." : "No games scheduled today."}</p>
      )}
      <div className="scoreboard-games">
        {ordered.map((game) => (
          <GameCard key={game.id} game={game} mine={pinnedTeam(game, pinTeams)} inputs={inputs}
            selected={game.id === selection}
            onOpen={() => openGame(game)} />
        ))}
      </div>
      {status === "ready" && games.length === 0 && empty}
      {/* Beside the list on desktop (Beat the Pulse, then the swing); under it on a phone. */}
      {split ? <div className="scores-side">{aside}</div> : aside}
    </section>
  );
}
