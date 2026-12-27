import { useRef, useState } from "react";
import { API_BASE } from "../config.js";
import { useFetchWithStatus } from "../hooks/useFetchWithStatus.js";
import { Disclosure, StateLabel } from "./ui/system.jsx";
import { DNA_VIEWS, RINK, asOfLabel, cardModel, canvasToBlob, dnaFor, drawCard, exclusionText, plural, shotPoint, validSplits } from "../utils/playerDna.js";
import { formatMinutes, formatShare } from "../utils/playerImpact.js";
import { formatSeasonLabel } from "../utils/formatSeasonLabel.js";
import { formatSigned } from "../utils/format.js";
import { ordinal } from "../utils/ordinal.js";
import { WAR_PARTS } from "../utils/warParts.js";

const FIRST_SPLITS = 6;

function Panel({ title, children }) {
  return (
    <section className="dna-view" aria-label={title}>
      <h3 className="pp-heading">{title}</h3>
      {children}
    </section>
  );
}

// Loading, a failed request, or a missing input: always said, never filled in.
function Missing({ title, status, children }) {
  const state = status === "loading" || status === "error" ? status : "unavailable";
  return (
    <Panel title={title}>
      <p role="status">
        <StateLabel state={state} />{" "}
        {state === "loading" ? "Fetching his numbers." : state === "error" ? "PuckPulse couldn't load this right now. Try again later." : children}
      </p>
    </Panel>
  );
}

function SplitHalf({ label, half, together }) {
  return (
    <p className="pp-num dna-half">
      {label}: <strong>{formatShare(half.xg_share)}</strong>{" "}
      <span className="dna-track" aria-hidden="true">
        <span style={{ width: `${half.xg_share}%` }} className={together ? "together" : undefined} />
      </span>
      <span>({formatMinutes(half.toi_seconds)} min, {half.games} GP, {half.attempts} attempts)</span>
    </p>
  );
}

// PP-031: matched linemate splits. Only shown when the data names the teammate, exposure and exclusions.
export function LinemateSplits({ row, linemates, status = "ready" }) {
  const [showAll, setShowAll] = useState(false);
  const splits = validSplits(linemates);
  const title = `With and without ${row.name}`;
  const rules = linemates?.rules;
  if (!splits.length) {
    return (
      <Missing title={title} status={status}>
        {linemates?.reason === "small_sample"
          ? `No teammate has ${rules.min_attempts} unblocked attempts both with and without him yet, so no comparison is shown.`
          : linemates?.reason === "no_usable_shifts"
            ? "None of his games has a complete NHL shift chart, so no comparison is shown."
            : `PuckPulse doesn't have validated shift overlap for ${row.name} yet, so no with-and-without comparison is shown.`}
      </Missing>
    );
  }
  const visible = showAll ? splits : splits.slice(0, FIRST_SPLITS);
  const { dressed, missing_shifts: missing, incomplete_shifts: incomplete } = linemates.games;
  return (
    <Panel title={title}>
      <p className="pp-muted">Each teammate’s 5-on-5 expected goal share in games they both played. A difference doesn’t prove one player caused it.</p>
      <ul className="dna-splits">
        {visible.map((s) => (
          <li key={`${s.teammate_id}-${s.team_abbrev}`}>
            <h4>
              {s.teammate_name}
              <span className="dna-delta" title="Percentage point difference">
                {formatSigned(s.together.xg_share - s.apart.xg_share, 1)} <small>pct pts</small>
              </span>
              <span className="pp-muted">{s.position_group === "D" ? "Defense" : "Forward"} · {s.team_abbrev} · {plural(s.matched_games, "matched game")}</span>
            </h4>
            <SplitHalf together label={`With ${row.name}`} half={s.together} />
            <SplitHalf label="Apart" half={s.apart} />
            <details className="dna-exclusions">
              <summary>Excluded games</summary>
              <p className="pp-muted">{exclusionText(s.exclusions)}.</p>
            </details>
          </li>
        ))}
      </ul>
      {splits.length > FIRST_SPLITS && (
        <button type="button" className="impact-action" aria-expanded={showAll} onClick={() => setShowAll((v) => !v)}>
          {showAll ? "Show fewer" : `Show all ${splits.length} teammates`}
        </button>
      )}
      <p className="pp-muted">
        Most shared ice first. Each side needs at least {rules.min_attempts} unblocked attempts, counting both teams
        {linemates.below_sample > 0 && `; ${plural(linemates.below_sample, "other teammate")} fell short`}. Opponents, roles and other linemates can vary.
      </p>
      <Disclosure summary="Which games and minutes count">
        <p className="pp-muted">
          Only time with five skaters and a goalie on each side: power plays, empty nets and 3-on-3 overtime are left out. A
          shot at a line change counts for the players who were out when it was taken. A game is left out when the NHL has no
          shift chart, or when the chart holds under {Math.round(rules.min_capture * 100)}% of the game&apos;s 5-on-5 attempts.
          For {row.name}, that&apos;s {missing + incomplete} of {plural(dressed, "game")} ({missing} missing, {incomplete}{" "}
          incomplete). A traded player gets a separate comparison for each club. Regular season
          {asOfLabel(linemates.through) && ` through ${asOfLabel(linemates.through)}`}, from NHL play-by-play and shift charts
          and PuckPulse&apos;s xG.
        </p>
      </Disclosure>
    </Panel>
  );
}

const RESULTS = { goal: "Goal", "shot-on-goal": "Saved", "missed-shot": "Missed" };

const SHOT_REASONS = {
  no_attempts: "He has no unblocked 5-on-5 attempts this season.",
  no_locations: "The NHL hasn't given usable locations for his attempts.",
};

function HalfRink({ shots, label }) {
  // Goals last, so a cluster never covers one.
  const ordered = [...shots].sort((a, b) => Number(a.goal) - Number(b.goal));
  return (
    <svg className="dna-rink" viewBox={`0 0 ${RINK.width} ${RINK.height}`} role="img" aria-label={label}>
      <path d="M10 408V120Q10 8 122 8H238Q350 8 350 120V408Z" fill="#f0f5fb" stroke="#a3b8cc" strokeWidth="2" />
      <g fill="none" stroke="#d7788d" strokeWidth="1.5" opacity=".75">
        <path d="M31 52H329" />
        <circle cx="92" cy="132" r="60" />
        <circle cx="268" cy="132" r="60" />
        <path d="M10 408H350" strokeWidth="4" />
      </g>
      <path d="M10 308H350" stroke="#6295ce" strokeWidth="4" />
      <path d="M164 52A16 20 0 0 0 196 52Z" fill="#b3d6ee" />
      <path d="M168 52V40H192V52" fill="none" stroke="#b96877" strokeWidth="2" />
      {ordered.map((shot) => {
        const [x, y] = shotPoint(shot);
        return (
          <g key={shot.id} transform={`translate(${x} ${y})`}>
            <circle r={shot.goal ? 8 : 3 + Math.sqrt(shot.xg) * 7} fill={shot.goal ? "#ffc533" : "#1268cd"} fillOpacity={shot.goal ? 1 : 0.7}
              stroke={shot.goal ? "#453918" : "#fff"} strokeWidth="1.3" />
            {shot.goal && <circle r="3" fill="#453918" />}
          </g>
        );
      })}
    </svg>
  );
}

// PP-031: his own shots, every one attacking the net at the top.
export function PlayerShots({ row, shots, status = "ready" }) {
  if (!shots?.available) {
    return (
      <Missing title="Where he shoots" status={status}>
        {SHOT_REASONS[shots?.reason] ?? `PuckPulse hasn't stored shot locations for ${row.name} yet.`}
      </Missing>
    );
  }
  const inHalf = shots.shots.filter((s) => s.x >= 0);
  const far = shots.shots.length - inHalf.length;
  const summary = `${plural(shots.attempts, "unblocked attempt")}, ${plural(shots.goals, "goal")}, ${shots.xg.toFixed(2)} xG`;
  const gaps = [
    shots.games_stored < shots.games_with_shots &&
      `This covers ${shots.games_stored} of the ${shots.games_with_shots} games he had a shot in; the rest aren't stored yet, so these totals are partial.`,
    shots.unlocated > 0 && `${plural(shots.unlocated, "attempt")} had no usable location and can't be mapped.`,
    far > 0 && `${plural(far, "attempt")} from his own half ${far === 1 ? "is" : "are"} listed below but not on the map.`,
  ].filter(Boolean);
  return (
    <Panel title="Where he shoots">
      <p className="pp-num">
        <strong>His own shots at 5-on-5:</strong> {summary}
        {asOfLabel(shots.through) && `, through ${asOfLabel(shots.through)}`}.
      </p>
      {gaps.map((text) => <p key={text} className="pp-muted">{text}</p>)}
      <HalfRink shots={inHalf} label={`${row.name}'s shot locations, attacking the net at the top. ${summary}. Every attempt is listed below.`} />
      <p className="pp-muted">Gold with a dark center marks a goal. A larger blue dot is a better chance. Blocked shots and power plays aren&apos;t included.</p>
      <Disclosure summary={`List every attempt (${shots.shots.length})`}>
        <table className="dna-table" aria-label="Every mapped attempt">
          <thead>
            <tr><th scope="col">Date</th><th scope="col">Vs.</th><th scope="col">Result</th><th scope="col" className="num">Feet</th><th scope="col" className="num">xG</th></tr>
          </thead>
          <tbody>
            {shots.shots.map((s) => (
              <tr key={s.id}>
                <td>{asOfLabel(s.game_date)}</td><td>{s.opponent}</td><td>{RESULTS[s.event] ?? s.event}</td>
                <td className="num">{Math.round(s.distance)}</td><td className="num">{s.xg.toFixed(3)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Disclosure>
    </Panel>
  );
}

// The model's estimate, kept apart from the observed 5-on-5 results above it.
function ModelImpact({ player, seasonId, status }) {
  const war = player?.war;
  const title = "What the model credits him for";
  if (!player || !war?.parts || player.advanced_stats?.season_id !== seasonId) {
    return <Missing title={title} status={status}>PuckPulse has no wins above replacement (WAR) breakdown for him this season.</Missing>;
  }
  return (
    <Panel title={title}>
      <p>
        <strong className="pp-num">{formatSigned(war.war, 2)} WAR</strong> · {ordinal(war.rank)} of {war.of} {war.group} ·{" "}
        {plural(war.games_played, "game")}
      </p>
      <p className="pp-muted">Goals each part added over an average player, in all situations:</p>
      <ul className="war-parts">
        {WAR_PARTS.map(([key, label]) => <li key={key}><span>{label}</span><strong>{formatSigned(war.parts[key], 1)}</strong></li>)}
      </ul>
      <p className="pp-muted">
        A model estimate, not an observed result. The 5-on-5 parts adjust for linemates and opponents. WAR also counts the gap to
        a replacement-level call-up.
      </p>
    </Panel>
  );
}

// The player API's season_history, one row per NHL regular season.
function CareerSeasons({ player, status }) {
  const seasons = (player?.season_history ?? []).filter((s) => s.season_type === "regular_season");
  const title = "Career by season";
  if (!seasons.length) return <Missing title={title} status={status}>PuckPulse has no season-by-season history for him yet.</Missing>;
  return (
    <Panel title={title}>
      <table className="dna-table" aria-label="Career by season">
        <thead>
          <tr>
            <th scope="col">Season</th><th scope="col">Team</th><th scope="col" className="num">GP</th><th scope="col" className="num">G</th>
            <th scope="col" className="num">A</th><th scope="col" className="num">PTS</th>
          </tr>
        </thead>
        <tbody>
          {seasons.map((s) => (
            <tr key={s.season_id}>
              <th scope="row">{formatSeasonLabel(s.season_id)}</th><td>{s.teams || "—"}</td><td className="num">{s.games_played ?? "—"}</td>
              <td className="num">{s.goals ?? "—"}</td><td className="num">{s.assists ?? "—"}</td><td className="num">{s.points ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="pp-muted">NHL regular seasons, all situations. The current season is in progress. PuckPulse doesn&apos;t have earlier seasons&apos; 5-on-5 xG here.</p>
    </Panel>
  );
}

// PP-031: the views under the hero. One request for linemates and shots together; Impact and Career read the
// `player` response the page already has. Key it by player, so nothing carries over from the last one.
export function PlayerDna({ row, seasonId, view, onView, player = null, playerStatus = "loading" }) {
  const dnaFetch = useFetchWithStatus(`${API_BASE}/players/${row.player_id}/dna?season=${seasonId}`);
  const dna = dnaFor(dnaFetch.data, row, seasonId);
  return (
    <section className="pp-card dna-panel dna-views" aria-labelledby="dna-views">
      <h2 id="dna-views" className="pp-eyebrow">Behind the numbers · {row.name}</h2>
      <div className="view-toggle dna-tabs" role="group" aria-label="Player DNA view">
        {DNA_VIEWS.map(([key, label]) => (
          <button key={key} type="button" className={view === key ? "view-toggle-btn view-toggle-btn-active" : "view-toggle-btn"}
            aria-pressed={view === key} onClick={() => onView(key)}>
            {label}
          </button>
        ))}
      </div>
      {view === "linemates" && <LinemateSplits row={row} linemates={dna?.linemates} status={dnaFetch.status} />}
      {view === "shots" && <PlayerShots row={row} shots={dna?.shots} status={dnaFetch.status} />}
      {view === "impact" && <ModelImpact player={player} seasonId={seasonId} status={playerStatus} />}
      {view === "career" && <CareerSeasons player={player} status={playerStatus} />}
    </section>
  );
}

// PP-031: a 4:5 share card, exported as a 1080 x 1350 PNG download only when the user asks.
export function ShareCard({ row, data }) {
  const model = cardModel(row, data);
  const canvasRef = useRef(null);
  const [state, setState] = useState("idle");

  const save = async () => {
    setState("working");
    try {
      const canvas = drawCard(canvasRef.current ?? document.createElement("canvas"), model);
      const blob = await canvasToBlob(canvas);
      const href = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = href;
      a.download = model.filename;
      a.click();
      setTimeout(() => URL.revokeObjectURL(href), 1000);
      setState("done");
    } catch {
      setState("error");
    }
  };

  return (
    <section className="pp-card dna-panel dna-share" aria-labelledby="dna-card">
      <h2 id="dna-card" tabIndex={-1} className="pp-eyebrow">Share card</h2>
      <figure className="dna-card" aria-label="Share card preview" style={{ "--card-accent": model.accent }}>
        <p className="dna-card-eyebrow">{model.season}</p>
        <h4 className="dna-card-name">{model.name}</h4>
        <p className="dna-card-meta">{model.club} · {model.asOf}</p>
        <p className="dna-card-meta">{model.sample}</p>
        {model.stats.map((s) => (
          <div key={s.label} className="dna-card-stat">
            <span>{s.label}</span>
            <strong>{s.value}</strong>
            <small>{s.peers}</small>
          </div>
        ))}
        <p className="dna-card-take">{model.takeaway}</p>
        <p className="dna-card-foot"><span>{model.note}</span><b>{model.brand}</b></p>
      </figure>
      <canvas ref={canvasRef} hidden aria-hidden="true" />
      <button type="button" className="impact-action" onClick={save} disabled={state === "working"}>
        {state === "working" ? "Creating image…" : "Save card as image (1080 × 1350)"}
      </button>
      <p className="pp-muted" role="status">
        {state === "done" && "Image saved to your downloads. Nothing was posted."}
        {state === "error" && "The image couldn't be created in this browser."}
        {state === "idle" && "Saved only when you press the button. PuckPulse never posts it for you."}
      </p>
    </section>
  );
}
