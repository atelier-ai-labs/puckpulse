import { Link } from "react-router-dom";
import DivisionTabs from "../components/DivisionTabs.jsx";
import { LEAGUE_TAB, WILD_CARD_TAB, CONFERENCE_TABS } from "../config.js";
import StandingsTable from "../components/StandingsTable.jsx";
import StatGlossary from "../components/StatGlossary.jsx";

const STANDARD_TERMS = ["GP", "W", "TEAM_L", "OT", "TEAM_PTS", "GF", "GA", "DIFF", "L10", "STRK", "PO%"];
const ADVANCED_TERMS = ["GP", "TEAM_PTS", "xG%", "xGF", "xGA", "SF", "SA", "PDO"];
const TERM_LABELS = { TEAM_L: "L", TEAM_PTS: "PTS" };

const VIEWS = [
  { key: "standard", label: "Standard" },
  { key: "advanced", label: "Advanced" },
];

const WHOLE_TABLE_SCOPES = [LEAGUE_TAB, WILD_CARD_TAB, ...CONFERENCE_TABS];

function rankKey(scope) {
  if (scope === LEAGUE_TAB) return "league_sequence";
  if (scope === WILD_CARD_TAB || scope?.startsWith(`${WILD_CARD_TAB} —`)) return "wildcard_sequence";
  if (CONFERENCE_TABS.includes(scope)) return "conference_sequence";
  return "division_sequence";
}

function StandingsPage({
  search = "",
  onSearchChange,
  standings = [],
  favorite,
  modelDate,
  divisions,
  activeDivision,
  onSelectDivision,
  isSearching,
  visibleRows,
  onSelectTeam,
  playoffOddsByTeam,
  playoffOddsStatus,
  view,
  onViewChange,
  sortBy,
  sortDir,
  onSort,
  onClearSort,
}) {
  const mine = standings.find((t) => t.team_abbrev === favorite);
  const wild = rankKey(activeDivision) === "wildcard_sequence";
  const line = mine && standings.find((t) => t.conference === mine.conference && t.wildcard_sequence === 2);
  const gap = line && mine.points - line.points;
  const games = line && line.games_played - mine.games_played;
  return (
    <main className="standings-page">
      <div className="page-header page">
        <h1>Standings</h1>
        <input type="search" className="search-input" placeholder="Find a team" aria-label="Find a team"
          value={search} onChange={(e) => onSearchChange(e.target.value)} />
      </div>
      {mine && !isSearching && (
        <Link className="standings-favorite" to="/playoffs">
          <strong>★ {mine.team_abbrev} · {mine.points} PTS</strong>
          <span>{mine.division_sequence ? `#${mine.division_sequence} in ` : ""}{mine.division}</span>
          {line && mine.division_sequence > 3 && <span>
            {line === mine ? "Holds WC2" : gap === 0 ? "Tied on points with WC2" : `${Math.abs(gap)} ${Math.abs(gap) === 1 ? "pt" : "pts"} ${gap > 0 ? "above" : "below"} WC2`}
            {games > 0 && ` · ${games} game${games === 1 ? "" : "s"} in hand`}
          </span>}
          <b aria-hidden="true">›</b>
        </Link>
      )}
      <div className="standings-controls">
        <DivisionTabs
          divisions={divisions}
          active={activeDivision}
          onSelect={onSelectDivision}
          disabled={isSearching}
        />
        {/* Desktop only: phones show the standard stats as cards. */}
        <div className="view-toggle" role="group" aria-label="Stats view">
          {VIEWS.map((v) => (
            <button
              key={v.key}
              type="button"
              className={v.key === view ? "view-toggle-btn view-toggle-btn-active" : "view-toggle-btn"}
              aria-pressed={v.key === view}
              onClick={() => onViewChange(v.key)}
            >
              {v.label}
            </button>
          ))}
        </div>
      </div>
      {wild && !isSearching && <p className="standings-context">After each division’s top three, the next two teams in each conference qualify.</p>}
      <StandingsTable
        rows={visibleRows}
        rankBy={isSearching ? "division_sequence" : rankKey(activeDivision)}
        cutoff={!isSearching && !sortBy && !WHOLE_TABLE_SCOPES.includes(activeDivision)}
        cutoffMode={wild ? "wildcard" : "division"}
        onSelectTeam={onSelectTeam}
        playoffOddsByTeam={playoffOddsByTeam}
        view={view}
        sortBy={sortBy}
        sortDir={sortDir}
        onSort={onSort}
        onClearSort={onClearSort}
      />
      <p className="data-credit">
        {view === "standard" && modelDate && <span>Model as of {modelDate}. </span>}
        {view === "advanced"
          ? "5-on-5 advanced stats (xG%, xGF, xGA, shots, PDO) from PuckPulse's own expected goals (xG), built from NHL play-by-play."
          : "Playoff odds (PO%) blend goals with PuckPulse's own expected goals (xG), built from NHL play-by-play."}
        {view === "standard" && <> <Link to="/playoffs">See the playoff race →</Link></>}
      </p>
      <StatGlossary terms={view === "advanced" ? ADVANCED_TERMS : STANDARD_TERMS} labels={TERM_LABELS} />
      {playoffOddsStatus === "error" && (
        <div className="status-line status-error">
          Playoff odds unavailable — the PO% column may be incomplete.
        </div>
      )}
    </main>
  );
}

export default StandingsPage;
