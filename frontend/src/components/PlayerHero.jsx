import { useState } from "react";
import { Link } from "react-router-dom";
import { StateLabel } from "./ui/system.jsx";
import { TEAMS } from "../seo/site.js";
import { formatSigned } from "../utils/format.js";
import { formatSeasonLabel } from "../utils/formatSeasonLabel.js";
import { asOfLabel } from "../utils/playerDna.js";
import { clubIdentity, fitName, initials, nameParts, seasonTotals } from "../utils/playerHero.js";
import { GROUPS, METRICS, band, formatMinutes, formatPercentile, formatTeamRank, formatValue, insight, rankNote } from "../utils/playerImpact.js";
import { teamColors } from "../utils/teamColors.js";

const POSITIONS = { C: "Center", L: "Left wing", R: "Right wing", D: "Defense" };

// The NHL portrait the rest of the app uses, or his initials when there isn't one or it won't load.
function Portrait({ url, name, loading }) {
  const [failed, setFailed] = useState(null);
  if (url && failed !== url) return <img className="dna-hero-photo" src={url} alt="" onError={() => setFailed(url)} />;
  return loading ? null : <span className="dna-hero-initials" aria-hidden="true">{initials(name)}</span>;
}

function SeasonStrip({ totals, loading, seasonId }) {
  const label = `${formatSeasonLabel(seasonId)} regular season, all situations`;
  if (!totals && !loading) return <p className="dna-hero-strip dna-hero-strip-empty">{label}: unavailable right now.</p>;
  const items = [
    ["GP", totals?.games], ["G", totals?.goals], ["A", totals?.assists], ["PTS", totals?.points],
    ["WAR", totals?.war == null ? null : formatSigned(totals.war, 2)],
  ];
  return (
    <div className="dna-hero-strip" aria-busy={loading || undefined}>
      <p>{label}</p>
      <ul aria-label={label}>
        {items.map(([unit, value]) => <li key={unit}><b>{value ?? "—"}</b> {unit}</li>)}
      </ul>
    </div>
  );
}

function Measure({ metric: m, row, rules }) {
  const groupLabel = GROUPS[row.group];
  const metric = row.metrics[m.key];
  const pct = metric.league_percentile;
  const level = band(pct);
  const note = rankNote(row, metric, rules);
  return (
    <li>
      <p className="dna-hero-measure">
        <small>{m.plain}</small> <span>{m.label}</span> <strong>{formatValue(m.key, metric.value)}</strong>
      </p>
      <p className="dna-hero-hint">{m.hint}.</p>
      {pct != null && (
        <div className="dna-hero-bar" role="img" aria-label={`${formatPercentile(pct)} percentile among qualifying NHL ${groupLabel}`}>
          <span style={{ width: `${Math.max(pct, 2)}%` }} className={level === "low" ? "is-low" : undefined} />
        </div>
      )}
      {(pct != null || metric.team_rank != null) && (
        <p className="impact-peers">
          {pct != null && <span><strong>{formatPercentile(pct)} percentile</strong> among {metric.league_peers} NHL {groupLabel}</span>}
          {metric.team_rank != null && <span><strong>{formatTeamRank(metric)}</strong> {row.team_abbrev} {groupLabel}</span>}
        </p>
      )}
      {note && <p className="impact-note">{note}</p>}
    </li>
  );
}

// PP-031: the selected skater first. Who he is in his club's colors, then the two 5-on-5 numbers with their peer
// context and one plain answer. `player` is GET /players/{id}, or null; the 5-on-5 numbers never wait for it.
export function PlayerHero({ row, data, player, playerStatus, onShowEvidence }) {
  const { panel, edge, accent, onPanel } = teamColors(row.team_abbrev);
  const { portrait, number, logo } = clubIdentity(player, row);
  const [first, last] = nameParts(row.name);
  const loading = playerStatus === "loading";
  const asOf = asOfLabel(data.as_of);
  return (
    <article className="dna-hero" aria-labelledby="impact-player-name"
      style={{ "--team-panel": panel, "--team-edge": edge, "--team-accent": accent, "--team-on-panel": onPanel }}>
      <div className="dna-hero-body">
        <div className="dna-hero-id">
          <div className="dna-hero-banner">
            <div className="dna-hero-panel" aria-hidden="true">
              {number != null && <span className="dna-hero-number">{number}</span>}
            </div>
            <Portrait url={portrait} name={row.name} loading={loading} />
            <p className="dna-hero-team">
              {/* The banner is dark in both themes, so it always takes the logo made for dark. */}
              {logo && <img src={logo.replace(/_light\.svg$/, "_dark.svg")} alt="" />}
              {TEAMS[row.team_abbrev] ?? row.team_abbrev}
            </p>
            <h2 id="impact-player-name" className="dna-hero-name">
              <Link to={`/players/${row.player_id}`}>
                {first && <span style={{ "--fit": fitName(first, 8) }}>{first}</span>}{" "}
                <b style={{ "--fit": fitName(last, 12.2) }}>{last}</b>
              </Link>
            </h2>
            <p className="dna-hero-role">
              {number != null && <>#{number} <i aria-hidden="true">/</i> </>}
              {POSITIONS[row.position_code] ?? row.position_code} <i aria-hidden="true">/</i> {row.team_abbrev}
            </p>
          </div>
          <SeasonStrip totals={seasonTotals(player, row, data.season_id)} loading={loading} seasonId={data.season_id} />
        </div>
        <div className="dna-hero-evidence">
          <p className="dna-hero-scope">
            <b>5-on-5</b> <span>{formatMinutes(row.toi_seconds)} min · {row.games_played ?? "—"} GP · vs. NHL {GROUPS[row.group]}</span>
          </p>
          {row.sample !== "ok" && (
            <p className="impact-warning">
              <StateLabel state="unavailable">Small sample</StateLabel>{" "}
              {row.sample === "no_minutes"
                ? "He hasn't played 5-on-5 minutes this season."
                : `Fewer than ${formatMinutes(data.rules.floor_seconds)} 5-on-5 minutes: his numbers are shown but not ranked.`}
            </p>
          )}
          <ul className="dna-hero-measures">
            {METRICS.map((m) => <Measure key={m.key} metric={m} row={row} rules={data.rules} />)}
          </ul>
          <div className="dna-hero-take">
            <h3>The short answer</h3>
            <p>{insight(row)}</p>
          </div>
          <div className="dna-hero-foot">
            <button type="button" className="dna-hero-more" onClick={onShowEvidence}>See the exact numbers</button>
            <button type="button" className="dna-hero-more" onClick={() => {
              const card = document.getElementById("dna-card");
              card?.focus({ preventScroll: true });
              card?.scrollIntoView({ block: "start" });
            }}>Share card ↓</button>
            <span>{asOf ? `As of ${asOf}` : "As-of date unavailable"}</span>
          </div>
        </div>
      </div>
    </article>
  );
}
