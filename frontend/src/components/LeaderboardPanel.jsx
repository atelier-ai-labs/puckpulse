import { teamLogo } from "../utils/teamLogo.js";
import { formatSeasonLabel } from "../utils/formatSeasonLabel.js";
import { useState, useMemo, useEffect } from "react";
import { glossaryEntry } from "../utils/statGlossary.js";
import StatGlossary from "./StatGlossary.jsx";
import AllPlayerSearch from "./AllPlayerSearch.jsx";
import { formatSigned, formatToi } from "../utils/format.js";

// The Players page fetches /players/leaders?view=table, which returns only
// the fields in backend PlayerLeaderTableRow (response_models/players.py).
// A new column here needs its field added to PlayerLeaderTableRow too, or
// it will render blank.
const SKATER_COLUMNS = [
  { key: "points", label: "PTS" },
  { key: "goals", label: "G" },
  { key: "assists", label: "A" },
  { key: "plus_minus", label: "+/-" },
  { key: "pim", label: "PIM" },
  { key: "shots", label: "SHOTS" },
  { key: "avg_toi_seconds", label: "TOI" },
  { key: "war", label: "WAR" },
  { key: "games_played", label: "GP" },
];

const GOALIE_COLUMNS = [
  { key: "wins", label: "W" },
  { key: "losses", label: "L" },
  { key: "ot_losses", label: "OTL" },
  { key: "goals_against_avg", label: "GAA" },
  { key: "save_pctg", label: "SV%" },
  { key: "shutouts", label: "SO" },
  { key: "war", label: "WAR" },
  { key: "games_played", label: "GP" },
];

const LOWER_IS_BETTER = new Set(["goals_against_avg", "losses", "ot_losses", "pim"]);
const LEADERBOARD_PAGE_SIZE = 50;

// Accent-insensitive, case-insensitive: "Stutzle" finds Stützle.
const plain = (text) => (text ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

function formatStatValue(key, value) {
  if (value == null) return "—";
  if (key === "goals_against_avg") return Number(value).toFixed(2);
  if (key === "save_pctg") return Number(value).toFixed(3);
  if (key === "avg_toi_seconds") return formatToi(value);
  if (key === "war") return formatSigned(value, 2);
  return value;
}

function getVisiblePages(current, total) {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const pages = [1];
  if (current > 3) pages.push("…");
  for (let p = Math.max(2, current - 1); p <= Math.min(total - 1, current + 1); p++) pages.push(p);
  if (current < total - 2) pages.push("…");
  pages.push(total);
  return pages;
}

function LeaderboardPanel({ players, onSelectPlayer, initialView, onViewChange, seasonId }) {
  const [group, setGroup] = useState(initialView?.group ?? "skaters");
  const [sortKey, setSortKey] = useState(initialView?.sortKey ?? "points");
  const [sortDir, setSortDir] = useState(initialView?.sortDir ?? "desc");
  const [search, setSearch] = useState(initialView?.search ?? "");
  const [minimum, setMinimum] = useState(initialView?.minimum ?? false);
  const [page, setPage] = useState(initialView?.page ?? 1);

  // Report the view so the page can restore it when Back returns here.
  useEffect(() => {
    onViewChange?.({ group, sortKey, sortDir, search, page, minimum });
  }, [group, sortKey, sortDir, search, page, minimum, onViewChange]);

  const [more, setMore] = useState(false);
  const columns = group === "goalies" ? GOALIE_COLUMNS : SKATER_COLUMNS;

  const handleGroupChange = (nextGroup) => {
    if (nextGroup === group) return;
    setMore(false);
    setGroup(nextGroup);
    setSortKey(nextGroup === "goalies" ? "wins" : "points");
    setSortDir("desc");
    setPage(1);
  };

  const handleSort = (key) => {
    if (key === sortKey) {
      setSortDir((d) => (d === "desc" ? "asc" : "desc"));
    } else {
      setSortKey(key);
      setSortDir(LOWER_IS_BETTER.has(key) ? "asc" : "desc");
    }
    setPage(1);
  };

  const handleSearchChange = (value) => {
    setSearch(value);
    setPage(1);
  };

  const isSearching = search.trim().length > 0;
  const rosterIds = useMemo(() => new Set(players.map((p) => p.player_id)), [players]);

  // Rank the whole position group before filtering so a name search keeps
  // the player's place among peers. Equal values share a rank.
  const ranked = useMemo(() => {
    const pool = players.filter(({ position_code: pos, games_played: gp }) => {
      if (group === "goalies") return pos === "G" && (!minimum || gp >= 10);
      if (group === "defense") return pos === "D";
      if (group === "forwards") return ["C", "L", "R", "F"].includes(pos);
      return pos !== "G";
    });
    pool.sort((a, b) => {
      if (a[sortKey] == null || b[sortKey] == null) return Number(a[sortKey] == null) - Number(b[sortKey] == null);
      return (a[sortKey] - b[sortKey]) * (sortDir === "asc" ? 1 : -1);
    });
    const ranks = new Map();
    return pool.map((p, i) => {
      const value = p[sortKey];
      if (value != null && !ranks.has(value)) ranks.set(value, i + 1);
      return { ...p, rank: ranks.get(value) ?? "—" };
    });
  }, [players, group, sortKey, sortDir, minimum]);

  const sorted = useMemo(() => {
    if (!isSearching) return ranked;
    const q = plain(search.trim());
    return ranked.filter(
      (p) => plain(`${p.first_name} ${p.last_name}`).includes(q) || plain(p.team_abbrev).includes(q)
    );
  }, [ranked, search, isSearching]);

  const totalPages = Math.max(1, Math.ceil(sorted.length / LEADERBOARD_PAGE_SIZE));
  const effectivePage = Math.min(page, totalPages);
  const startIdx = (effectivePage - 1) * LEADERBOARD_PAGE_SIZE;
  const paged = sorted.slice(startIdx, startIdx + LEADERBOARD_PAGE_SIZE);

  const rangeStart = sorted.length === 0 ? 0 : startIdx + 1;
  const rangeEnd = Math.min(startIdx + LEADERBOARD_PAGE_SIZE, sorted.length);

  const goalie = group === "goalies";
  const groupLabel = group === "defense" ? "defensemen" : group;
  const primary = goalie ? ["games_played", "save_pctg", "goals_against_avg", "wins"] : ["games_played", "goals", "assists", "points"];
  const shown = [...primary];
  if (!shown.includes(sortKey)) shown[3] = sortKey;
  const phoneColumns = shown.map((key) => columns.find((col) => col.key === key));
  const sortButton = ({ key, label }) => (
    <button key={key} type="button" onClick={() => handleSort(key)} aria-pressed={sortKey === key}
            aria-label={`Sort by ${label}${sortKey === key ? (sortDir === "desc" ? ", descending" : ", ascending") : ""}`}>
      {label}{sortKey === key && <span className="sort-indicator">{sortDir === "desc" ? "▼" : "▲"}</span>}
    </button>
  );

  return (
    <div className="leaderboard-panel">
      <div className="page-header page players-heading">
        <h1>Players</h1>
        <small>{seasonId && `${formatSeasonLabel(seasonId)} · `}Regular season</small>
      </div>
      <div className="leaderboard-controls">
        <div className="leaderboard-group-tabs" role="group" aria-label="Position">
          {["skaters", "forwards", "defense", "goalies"].map((key) => (
            <button key={key} type="button" aria-pressed={group === key}
                    className={group === key ? "division-tab division-tab-active" : "division-tab"}
                    onClick={() => handleGroupChange(key)}>
              {key.toUpperCase()}
            </button>
          ))}
        </div>
        <input
          type="search" className="search-input leaderboard-search"
          placeholder="Find a player..."
          aria-label="Find a player or team"
          value={search}
          onChange={(e) => handleSearchChange(e.target.value)}
        />
      </div>

      <div className="player-count">
        <div className="status-line" aria-live="polite">
          {isSearching
            ? `${sorted.length} result${sorted.length === 1 ? "" : "s"} for "${search.trim()}" · Ranked among ${ranked.length} ${groupLabel}${totalPages > 1 ? ` — page ${effectivePage} of ${totalPages}` : ""}`
            : totalPages > 1
              ? `Showing ${rangeStart}–${rangeEnd} of ${sorted.length} — page ${effectivePage} of ${totalPages}`
              : `Showing top ${Math.min(LEADERBOARD_PAGE_SIZE, sorted.length)} of ${sorted.length}`}
        </div>
        {goalie && (
          <button type="button" className="goalie-minimum" aria-pressed={minimum}
                  onClick={() => { setPage(1); setMinimum(!minimum); }}>
            {minimum && <span aria-hidden="true">✓ </span>}10+ GP
          </button>
        )}
      </div>

      <div className="table-card leaderboard-table-card">
        <table className="standings-table">
          <thead>
            <tr>
              <th className="col-rank">#</th>
              <th className="col-team">PLAYER</th>
              {columns.map((col) => (
                <th
                  key={col.key}
                  className={col.key === sortKey ? "sortable-col sortable-col-active" : "sortable-col"}
                  onClick={() => handleSort(col.key)}
                  aria-sort={col.key === sortKey ? (sortDir === "asc" ? "ascending" : "descending") : undefined}
                >
                  <button type="button" className="sort-header-btn" title={glossaryEntry(col.label)?.name}>
                    {col.label}{col.key === sortKey ? (sortDir === "asc" ? " ▲" : " ▼") : ""}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {paged.length === 0 && (
              <tr>
                <td colSpan={2 + columns.length} className="no-results">No players match your search.</td>
              </tr>
            )}
            {paged.map((p) => (
              <tr key={p.player_id} onClick={() => onSelectPlayer(p.player_id)}>
                <td className="col-rank">{p.rank}</td>
                <td className="col-team">
                  {p.team_logo_url && <img className="leaderboard-team-logo" src={teamLogo(p.team_logo_url)} alt="" />}
                  <span className="team-abbrev">{p.team_abbrev}</span>
                  <a className="team-name team-link" href={`/players/${p.player_id}`}
                     onClick={(event) => {
                       event.stopPropagation();
                       if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                       event.preventDefault();
                       onSelectPlayer(p.player_id);
                     }}
                     title={`${p.first_name} ${p.last_name}`}>{p.first_name} {p.last_name}</a>
                </td>
                {columns.map((col) => (
                  <td key={col.key} className={col.key === sortKey ? "col-pts" : ""}>
                    {formatStatValue(col.key, p[col.key])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className={goalie ? "players-phone is-goalie" : "players-phone"}>
        <div className="players-columns">
          <span>#</span>
          <button type="button" aria-expanded={more} onClick={() => setMore(!more)}>PLAYER <span>{more ? "−" : "+ Stats"}</span></button>
          {phoneColumns.map(sortButton)}
        </div>
        {more && (
          <div className="players-more">
            {columns.filter(({ key }) => !shown.includes(key)).map(sortButton)}
          </div>
        )}
        <div className="leaderboard-mobile-list" aria-label={`${group} player cards`}>
          {paged.length === 0 && <div className="leaderboard-mobile-empty">No players match your search.</div>}
          {paged.map((p) => (
            <button
              className="leaderboard-row"
              key={p.player_id}
              type="button"
              aria-label={`Open ${p.first_name} ${p.last_name} profile`}
              aria-description={`Rank ${p.rank}, ${p.team_abbrev}, ${p.position_code}, ${phoneColumns.map(({ key, label }) => `${label} ${formatStatValue(key, p[key])}`).join(", ")}`}
              onClick={() => onSelectPlayer(p.player_id)}
            >
              <span className="leaderboard-row-rank">{p.rank}</span>
              {p.team_logo_url ? <img className="leaderboard-team-logo" src={teamLogo(p.team_logo_url)} alt="" /> : <span className="leaderboard-team-logo" />}
              <span className="leaderboard-row-player">
                <strong>{p.first_name} {p.last_name}</strong>
                <small>
                  {p.team_abbrev} · {{ L: "LW", R: "RW" }[p.position_code] || p.position_code}
                  {!goalie && sortKey !== "avg_toi_seconds" && p.avg_toi_seconds != null && <> · <span>{formatToi(p.avg_toi_seconds)}</span> TOI</>}
                </small>
              </span>
              {phoneColumns.map(({ key }) => (
                <span key={key} className={key === sortKey ? "player-stat active" : "player-stat"}>
                  {key === "save_pctg" ? formatStatValue(key, p[key]).replace(/^0\./, ".") : formatStatValue(key, p[key])}
                </span>
              ))}
            </button>
          ))}
        </div>
      </div>

      {totalPages > 1 && (
        <nav className="pagination" aria-label="Leaderboard pagination">
          <button
            className="pagination-btn"
            disabled={effectivePage === 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            aria-label="Previous page"
          >
            ‹ Prev
          </button>
          <div className="pagination-pages">
            {getVisiblePages(effectivePage, totalPages).map((p, idx) =>
              p === "…" ? (
                <span key={`ellipsis-${idx}`} className="pagination-ellipsis">…</span>
              ) : (
                <button
                  key={p}
                  className={p === effectivePage ? "pagination-btn pagination-btn-active" : "pagination-btn"}
                  onClick={() => setPage(p)}
                  aria-label={`Page ${p}`}
                  aria-current={p === effectivePage ? "page" : undefined}
                >
                  {p}
                </button>
              )
            )}
          </div>
          <button
            className="pagination-btn"
            disabled={effectivePage === totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            aria-label="Next page"
          >
            Next ›
          </button>
        </nav>
      )}
      {isSearching && (
        <AllPlayerSearch query={search} exclude={rosterIds} onSelectPlayer={onSelectPlayer} />
      )}
      <StatGlossary terms={columns.map((col) => col.label)} />
    </div>
  );
}

export default LeaderboardPanel;
