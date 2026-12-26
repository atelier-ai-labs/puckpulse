import { useMemo } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { API_BASE } from "../config.js";
import { useFetchWithStatus } from "../hooks/useFetchWithStatus.js";
import { Disclosure, StateLabel } from "../components/ui/system.jsx";
import { LinemateSplits, ShareCard } from "../components/PlayerDna.jsx";
import { TEAMS } from "../seo/site.js";
import { formatSeasonLabel } from "../utils/formatSeasonLabel.js";
import {
  GROUPS,
  METRICS,
  SORTS,
  band,
  filterRows,
  formatMinutes,
  formatPercentile,
  formatTeamRank,
  formatTotal,
  formatValue,
  insight,
  rankNote,
  sortRows,
} from "../utils/playerImpact.js";

const POSITIONS = { C: "Center", L: "Left wing", R: "Right wing", D: "Defense" };

function seasonText(seasonId) {
  return seasonId ? `${formatSeasonLabel(seasonId)} season` : "this season";
}

function asOfText(asOf) {
  if (!asOf) return null;
  const date = new Date(asOf.length === 10 ? `${asOf}T12:00:00` : asOf);
  return Number.isNaN(date.getTime())
    ? null
    : date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function StatusPanel({ state, label, title, children }) {
  return (
    <section className="pp-card impact-status" aria-live="polite">
      <StateLabel state={state}>{label}</StateLabel>
      <h2 className="pp-heading">{title}</h2>
      {children}
    </section>
  );
}

function Meter({ metric, row, rules, groupLabel }) {
  const pct = metric.league_percentile;
  const level = band(pct);
  const note = rankNote(row, metric, rules);
  return (
    <>
      {pct != null && (
        <div className="adv-rank-bar" role="img" aria-label={`${formatPercentile(pct)} percentile among qualifying NHL ${groupLabel}`}>
          <span style={{ width: `${Math.max(pct, 2)}%` }} className={level === "high" ? "adv-high" : level === "low" ? "adv-low" : undefined} />
        </div>
      )}
      <p className="impact-peers">
        {pct != null && (
          <span><strong>{formatPercentile(pct)} percentile</strong> among {metric.league_peers} NHL {groupLabel}</span>
        )}
        {metric.team_rank != null && (
          <span><strong>{formatTeamRank(metric)}</strong> {row.team_abbrev} {groupLabel}</span>
        )}
      </p>
      {note && <p className="impact-note">{note}</p>}
    </>
  );
}

// The casual path: one plain answer, then the two numbers it rests on with their peer context.
function InsightCard({ row, rules, seasonId, onShowEvidence }) {
  const groupLabel = GROUPS[row.group];
  return (
    <article className="pp-card impact-card" aria-labelledby="impact-player-name">
      <p className="pp-eyebrow">{seasonText(seasonId)} · 5-on-5 · vs. NHL {groupLabel}</p>
      <div className="impact-identity">
        <h3 id="impact-player-name" className="pp-heading">
          <Link to={`/players/${row.player_id}`}>{row.name}</Link>
        </h3>
        <p className="pp-muted pp-num">
          {row.team_abbrev} · {POSITIONS[row.position_code] ?? row.position_code} · {formatMinutes(row.toi_seconds)} min ·{" "}
          {row.games_played ?? "—"} GP
        </p>
      </div>
      <p className="impact-answer">{insight(row)}</p>
      {row.sample !== "ok" && (
        <p className="impact-warning">
          <StateLabel state="unavailable">Small sample</StateLabel>{" "}
          {row.sample === "no_minutes"
            ? "He hasn't played 5-on-5 minutes this season."
            : `Fewer than ${formatMinutes(rules.floor_seconds)} 5-on-5 minutes: his numbers are shown but not ranked.`}
        </p>
      )}
      <ul className="adv-ranks">
        {METRICS.map((m) => (
          <li key={m.key} className="adv-rank">
            <div className="adv-rank-head">
              <span className="adv-rank-label">{m.plain}</span>
              <span className="adv-rank-value">{m.label} <strong>{formatValue(m.key, row.metrics[m.key].value)}</strong></span>
            </div>
            <span className="adv-rank-hint">{m.hint}.</span>
            <Meter metric={row.metrics[m.key]} row={row} rules={rules} groupLabel={groupLabel} />
          </li>
        ))}
      </ul>
      <button type="button" className="impact-action" onClick={onShowEvidence}>
        See the exact numbers
      </button>
    </article>
  );
}

function Definitions({ data }) {
  const rules = data.rules;
  const floorMin = formatMinutes(rules.floor_seconds);
  const asOf = asOfText(data.as_of);
  return (
    <Disclosure summary="What these numbers mean, where they come from, and who qualifies">
      <dl className="impact-defs">
        <dt>On-ice xG share (5-on-5)</dt>
        <dd>
          Of all the expected goals (xG) created by both teams while he&apos;s on the ice at five-on-five, the share his team
          created: 100 × xGF ÷ (xGF + xGA). Above 50% means his team gets the better chances during his shifts. Source:
          PuckPulse&apos;s xG model scored on every unblocked NHL play-by-play shot, credited to the skaters on the ice from
          NHL shift charts. Unavailable when he has no chances for or against.
        </dd>
        <dt>Individual xG per 60</dt>
        <dd>
          Expected goals from his own unblocked five-on-five shots, per 60 minutes: ixG × 3600 ÷ five-on-five seconds. It
          rewards both shooting often and shooting from good spots. Ice time comes from the NHL stats API. Unavailable with
          zero minutes.
        </dd>
        <dt>League positional percentile</dt>
        <dd>
          The share of qualifying NHL {GROUPS.F} (or {GROUPS.D}) with a lower value, ties counting half. Forwards and
          defensemen are ranked separately and goalies are never included. Shown only when at least{" "}
          {rules.min_league_peers} skaters in the group qualify.
        </dd>
        <dt>Team rank</dt>
        <dd>
          His place, best first, among qualifying teammates at his position on his current team, using the same rule and
          direction. Equal values share a rank (T-2nd). Shown only when at least {rules.min_team_peers} teammates qualify.
        </dd>
        <dt>Who qualifies</dt>
        <dd>
          Skaters with at least a third of the median skater&apos;s five-on-five ice time this season ({floorMin} minutes
          today). Players below that keep their numbers with a small-sample warning but get no percentile or rank and
          don&apos;t count toward anyone else&apos;s.
        </dd>
      </dl>
      <p className="pp-muted">
        <strong>Limits.</strong> Regular season only. A traded player&apos;s season totals include his earlier club, but his
        team rank is among his current team. On-ice xG covers only games with an NHL shift chart. Expected goals are a
        model estimate of chance quality, not a grade of the player. Opponents, linemates and deployment all affect these
        numbers.
      </p>
      <p className="pp-muted">
        {data.groups.F.qualified} of {data.groups.F.players} forwards and {data.groups.D.qualified} of{" "}
        {data.groups.D.players} defensemen qualify. PuckPulse xG and NHL stats, {seasonText(data.season_id)}
        {asOf ? `, updated ${asOf}` : ""}.
      </p>
    </Disclosure>
  );
}

function EvidenceTable({ rows, selectedId, onSelect }) {
  if (!rows.length) {
    return <p className="pp-muted impact-empty">No players match these filters.</p>;
  }
  return (
    <div className="impact-table-wrap">
      <table className="impact-table" aria-label="Exact 5-on-5 values">
        <thead>
          <tr>
            <th scope="col">Player</th>
            <th scope="col">Team</th>
            <th scope="col" className="num">Min</th>
            <th scope="col" className="num">xGF</th>
            <th scope="col" className="num">xGA</th>
            <th scope="col" className="num">xG share</th>
            <th scope="col" className="num">NHL pct.</th>
            <th scope="col" className="num">Team rank</th>
            <th scope="col" className="num">ixG</th>
            <th scope="col" className="num">ixG/60</th>
            <th scope="col" className="num">NHL pct.</th>
            <th scope="col" className="num">Team rank</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((p) => {
            const selected = p.player_id === selectedId;
            const share = p.metrics.xg_share;
            const own = p.metrics.ixg60;
            return (
              <tr
                key={p.player_id}
                id={`impact-row-${p.player_id}`}
                tabIndex={-1}
                className={selected ? "is-selected" : undefined}
                aria-current={selected ? "true" : undefined}
              >
                <th scope="row" data-label="Player">
                  <button type="button" className="link-button" onClick={() => onSelect(p)}>{p.name}</button>
                  {!p.qualified && <span className="impact-flag"> small sample</span>}
                </th>
                <td data-label="Team">{p.team_abbrev}</td>
                <td data-label="5-on-5 min" className="num">{formatMinutes(p.toi_seconds)}</td>
                <td data-label="xGF" className="num">{formatTotal(p.xgf)}</td>
                <td data-label="xGA" className="num">{formatTotal(p.xga)}</td>
                <td data-label="xG share" className="num">{formatValue("xg_share", share.value, true)}</td>
                <td data-label="xG share NHL pct." className="num">{formatPercentile(share.league_percentile)}</td>
                <td data-label="xG share team rank" className="num">{formatTeamRank(share)}</td>
                <td data-label="ixG" className="num">{formatTotal(p.ixg)}</td>
                <td data-label="ixG/60" className="num">{formatValue("ixg60", own.value, true)}</td>
                <td data-label="ixG/60 NHL pct." className="num">{formatPercentile(own.league_percentile)}</td>
                <td data-label="ixG/60 team rank" className="num">{formatTeamRank(own)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default function PlayerImpactPage() {
  const [params, setParams] = useSearchParams();
  const season = params.get("season");
  const url = `${API_BASE}/players/impact${season ? `?season=${encodeURIComponent(season)}` : ""}`;
  const { data, status } = useFetchWithStatus(url);

  const players = useMemo(() => data?.players ?? [], [data]);
  const playerId = Number(params.get("player")) || null;
  const requested = playerId ? players.find((p) => p.player_id === playerId) : null;
  const group = params.get("group") === "D" || params.get("group") === "F" ? params.get("group") : requested?.group ?? "F";
  const teamOptions = useMemo(() => [...new Set(players.map((p) => p.team_abbrev))].filter(Boolean).sort(), [players]);
  const team = teamOptions.includes(params.get("team")) ? params.get("team") : "";
  const qualifiedOnly = params.get("all") !== "1";
  const sort = SORTS[params.get("sort")] ? params.get("sort") : "xg_share";
  const rows = useMemo(() => sortRows(filterRows(players, { group, team, qualifiedOnly }), sort), [players, group, team, qualifiedOnly, sort]);
  const selected = playerId ? requested : rows[0] ?? null;
  const selectedHidden = selected && !rows.includes(selected);

  const update = (changes) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) {
      if (v == null || v === "") next.delete(k);
      else next.set(k, String(v));
    }
    setParams(next, { replace: true });
  };

  const showEvidence = () => {
    if (selectedHidden) update({ all: "1", group: selected.group, team: team && selected.team_abbrev !== team ? "" : team });
    // After the next render, so a row the filters just revealed exists before it takes focus.
    setTimeout(() => {
      const row = document.getElementById(`impact-row-${selected.player_id}`);
      row?.scrollIntoView?.({ block: "center" });
      row?.focus({ preventScroll: true });
    }, 0);
  };

  const pickerRows = selected && !rows.includes(selected) ? [selected, ...rows] : rows;
  const seasonMismatch = status === "ready" && data && season && String(data.season_id) !== season;

  let body;
  if (status === "loading" || status === "idle") {
    body = (
      <StatusPanel state="loading" title="Loading 5-on-5 numbers">
        <p className="pp-muted">Fetching every skater&apos;s chances for and against.</p>
      </StatusPanel>
    );
  } else if (status === "error" || !data || data.detail || !data.rules) {
    body = (
      <StatusPanel state="unavailable" title="Player impact is unavailable right now">
        <p className="pp-muted">
          PuckPulse couldn&apos;t load the 5-on-5 numbers. Try again later, or open a player from{" "}
          <Link to="/players">Players</Link> for his box score.
        </p>
      </StatusPanel>
    );
  } else if (seasonMismatch) {
    body = (
      <StatusPanel state="unavailable" title="Those numbers are for a different season">
        <p className="pp-muted">
          You asked for the {seasonText(Number(season))}, but the numbers returned are for the {seasonText(data.season_id)}.
          PuckPulse won&apos;t mix seasons. <Link to="/explore/player-impact">See the current season</Link>.
        </p>
      </StatusPanel>
    );
  } else if (!players.length) {
    body = (
      <StatusPanel state="no-games" label="No data yet" title="No 5-on-5 numbers yet">
        <p className="pp-muted">
          PuckPulse hasn&apos;t stored 5-on-5 numbers for the {seasonText(data.season_id)} yet. They appear once enough of
          the season&apos;s games have been processed.
        </p>
      </StatusPanel>
    );
  } else {
    body = (
      <>
        <section className="pp-section" aria-labelledby="impact-insight">
          <h2 id="impact-insight" className="pp-eyebrow">The short answer</h2>
          <div className="impact-controls" role="group" aria-label="Choose a player">
            <div className="view-toggle" role="group" aria-label="Position">
              {Object.entries({ F: "Forwards", D: "Defense" }).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={group === key ? "view-toggle-btn view-toggle-btn-active" : "view-toggle-btn"}
                  aria-pressed={group === key}
                  onClick={() => update({ group: key, player: null })}
                >
                  {label}
                </button>
              ))}
            </div>
            <label className="impact-field">
              <span>Team</span>
              <select value={team} onChange={(e) => update({ team: e.target.value, player: null })}>
                <option value="">All teams</option>
                {teamOptions.map((t) => <option key={t} value={t}>{TEAMS[t] ?? t}</option>)}
              </select>
            </label>
            <label className="impact-field impact-field-wide">
              <span>Player</span>
              <select value={selected?.player_id ?? ""} onChange={(e) => update({ player: e.target.value })}>
                {!selected && <option value="">Choose a player</option>}
                {pickerRows.map((p) => (
                  <option key={p.player_id} value={p.player_id}>{p.name} · {p.team_abbrev}</option>
                ))}
              </select>
            </label>
          </div>
          {selected ? (
            <>
              <InsightCard row={selected} rules={data.rules} seasonId={data.season_id} onShowEvidence={showEvidence} />
              <LinemateSplits row={selected} />
              <ShareCard key={selected.player_id} row={selected} data={data} />
            </>
          ) : !playerId && (
            <p className="pp-muted impact-empty">No players match these filters.</p>
          )}
          {playerId && !requested && (
            <p className="impact-note">
              That player has no 5-on-5 numbers for the {seasonText(data.season_id)}. Goalies aren&apos;t included: these are
              skater measures.
            </p>
          )}
        </section>

        <section className="pp-section" aria-labelledby="impact-evidence">
          <h2 id="impact-evidence" className="pp-eyebrow">The evidence</h2>
          <Definitions data={data} />
          <div className="impact-controls" role="group" aria-label="Table options">
            <label className="impact-field">
              <span>Sort by</span>
              <select value={sort} onChange={(e) => update({ sort: e.target.value })}>
                {Object.entries(SORTS).map(([key, s]) => <option key={key} value={key}>{s.label}</option>)}
              </select>
            </label>
            <label className="impact-check">
              <input type="checkbox" checked={!qualifiedOnly} onChange={(e) => update({ all: e.target.checked ? "1" : null })} />
              <span>Include small samples</span>
            </label>
          </div>
          <p className="pp-muted pp-num">
            {rows.length} {GROUPS[group]}{team ? ` on ${TEAMS[team] ?? team}` : ""}
            {qualifiedOnly ? ` with at least ${formatMinutes(data.rules.floor_seconds)} 5-on-5 minutes` : ""}. Totals to
            three decimals; percentages to two.
          </p>
          <EvidenceTable rows={rows} selectedId={selected?.player_id} onSelect={(p) => update({ player: p.player_id })} />
        </section>
      </>
    );
  }

  return (
    <main className="page impact-page">
      <Link className="back-link" to="/explore">&larr; Explore</Link>
      <div className="page-header"><h1>Player impact</h1></div>
      <p className="page-subtitle">
        Compare a skater with teammates and NHL peers at 5-on-5.
      </p>
      {body}
    </main>
  );
}
