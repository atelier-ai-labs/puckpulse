import { useEffect, useMemo, useRef, useState } from "react";
import { API_BASE } from "../config.js";
import { teamLogo } from "../utils/teamLogo.js";
import { drawDanger, point } from "../utils/dangerMap.js";
import { explainMap } from "../utils/gameExplainer.js";
import GameExplainer from "./GameExplainer.jsx";

const periodLabel = (n) => ["All", "1st", "2nd", "3rd", "OT"][n] || `${n - 3}OT`;
const results = { "shot-on-goal": "Saved", "missed-shot": "Missed", goal: "Goal" };
const types = {
  wrist: "Wrist shot", snap: "Snap shot", slap: "Slap shot", backhand: "Backhand",
  "tip-in": "Tip-in", deflected: "Deflection", "wrap-around": "Wraparound",
};
const strength = { EV: "Even strength", SH: "Shorthanded", PP: "Power play", EN: "Empty net" };

function RinkEnd() {
  return (
    <g stroke="#d7788d" strokeWidth="2" fill="none">
      <path d="M44 23V317 M44 126L0 114 M44 214L0 226" />
      <path d="M300 0V340" stroke="#6295ce" strokeWidth="6" />
      <path d="M44 149h15q20 21 0 42H44Z" fill="#b3d6ee" />
      <path d="M44 157H33Q27 157 27 163V177Q27 183 33 183H44Z" stroke="#b96877" strokeWidth="3" />
      {[82, 258].map((y) => (
        <g key={y} transform={`translate(124 ${y})`}>
          <circle r="60" />
          <circle r="4" fill="#d7788d" />
          <path d="M-17 -65v8m34 -8v8m-34 114v8m34 -8v8M-23 -6h16v-13M-23 6h16v13M23 -6H7v-13M23 6H7v13" />
          <circle cx="196" r="4" fill="#d7788d" />
        </g>
      ))}
    </g>
  );
}

function Rink({ shots, selected, onSelect, danger }) {
  const canvas = useRef(null);
  useEffect(() => {
    const context = canvas.current?.getContext("2d");
    if (context) drawDanger(context, shots);
  }, [shots, danger]);

  // Keep the nearest point selectable on touch screens, even near a cluster.
  // The previous / next buttons also reach overlapping attempts by keyboard.
  function pick(event) {
    const box = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - box.left) * 800 / box.width;
    const y = (event.clientY - box.top) * 340 / box.height;
    let distance = 20 * 800 / box.width;
    let nearest;
    for (const shot of shots) {
      const [px, py] = point(shot);
      const d = Math.hypot(x - px, y - py);
      if (d < distance) {
        distance = d;
        nearest = shot;
      }
    }
    if (nearest) onSelect(nearest);
  }
  const ordered = [...shots].sort((a, b) => Number(a.goal) - Number(b.goal));
  return (
    <div className="gc-rink-wrap">
      <div className="gc-rink">
        {danger && <canvas ref={canvas} width="800" height="340" aria-hidden="true" />}
        <svg viewBox="0 0 800 340" role="img" onClick={pick}
          aria-label={`${shots.length} ${danger ? "unblocked attempts weighted by expected goals" : "shots on goal"}. Use previous and next to inspect each shot.`}>
          <g opacity={danger ? 0.44 : 0.68}>
            <RinkEnd />
            <g transform="translate(800 0) scale(-1 1)"><RinkEnd /></g>
            <path d="M400 0V340" stroke="#df7086" strokeWidth="5" />
            <circle cx="400" cy="170" r="60" fill="none" stroke="#6295ce" strokeWidth="3" />
            <circle cx="400" cy="170" r="5" fill="#6295ce" />
          </g>
          <rect width="800" height="340" rx="112" stroke="#a3b8cc" strokeWidth="4" fill="none" />
          {ordered.map((shot) => {
            const [x, y] = point(shot);
            return (
              <g key={shot.id} transform={`translate(${x} ${y})`}>
                <title>{shot.player} · {shot.time} · {shot.xg.toFixed(3)} xG</title>
                <circle r={shot.goal ? 11 : danger ? 4 : 6.7} stroke="#fff" strokeWidth={shot.goal ? 2.6 : 1.3}
                  fill={shot.team === "away" ? "#dc2b49" : "#1268cd"} fillOpacity={shot.goal ? 1 : 0.86} />
                {shot.goal && <circle r="4" fill="white" />}
              </g>
            );
          })}
          {selected && (
            <g transform={`translate(${point(selected).join(" ")})`} fill="none" pointerEvents="none">
              <circle r={selected.goal ? 16 : 12} stroke="#fff" strokeWidth="6" />
              <circle r={selected.goal ? 16 : 12} stroke="#0b1e35" strokeWidth="3" />
            </g>
          )}
        </svg>
      </div>
    </div>
  );
}

function useShotFeed(gameId, live) {
  const [data, setData] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    let timer;
    async function load() {
      try {
        const res = await fetch(`${API_BASE}/games/${gameId}/shot-map`, { signal: controller.signal });
        if (!res.ok) throw new Error("Unavailable");
        const value = await res.json();
        if (!controller.signal.aborted) setData(value);
      } catch {
        if (!controller.signal.aborted) setData((previous) => previous?.available ? previous : { error: true });
      } finally {
        if (live && !controller.signal.aborted) timer = setTimeout(load, 30000);
      }
    }
    load();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [gameId, live]);
  return data;
}

function ScoringRail({ game, shots, selected, onSelect }) {
  const periods = game.linescore?.byPeriod || [];
  const goals = shots.filter((s) => s.goal);
  const official = new Map((game.summary?.scoring || []).flatMap((p) =>
    (p.goals || []).map((g) => [g.eventId, g])
  ));
  return (
    <aside className="gc-summary">
      <div className="gc-sheet">
        <table aria-label="Scoring by period">
          <thead><tr><th>Scoring</th>{periods.map(({ periodDescriptor: pd }) => (
            <th key={pd.number}>{pd.periodType === "SO" ? "SO" : periodLabel(pd.number)}</th>
          ))}<th>Tot</th></tr></thead>
          <tbody>
            {["away", "home"].map((side) => {
              const team = game[side + "Team"];
              return (
                <tr key={side}>
                  <th><span className="gc-team-tag"><i className={`gc-dot gc-${side}`} />{team.abbrev}</span></th>
                  {periods.map((row) => <td key={row.periodDescriptor.number}>{row[side] ?? "–"}</td>)}
                  <td>{team.score}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="gc-plays">
        {goals.map((goal) => {
          const result = official.get(goal.id);
          return (
            <button key={goal.id} type="button" className="gc-play" aria-pressed={selected?.id === goal.id}
              onClick={() => onSelect(goal)}>
              <span className="gc-info">
                <b className={`gc-code gc-${goal.team}`}>{game[goal.team + "Team"].abbrev}</b>
                {periodLabel(goal.period)} · {goal.time}{goal.strength === "EN" && " · EN"}
              </span>
              <span className="gc-name">{goal.player}</span>
              {result && <span className="gc-at-score">{result.awayScore}–{result.homeScore}</span>}
            </button>
          );
        })}
      </div>
    </aside>
  );
}

function ShotDetail({ shot, game, index, count, step }) {
  const team = game[shot.team + "Team"];
  const logo = teamLogo(team.darkLogo || team.logo);
  return (
    <div className="gc-selected">
      <div className="gc-focusline" aria-live="polite">
        {logo && <img alt={team.abbrev} src={logo} />}
        <div>
          <div className="gc-row">
            <span className="gc-person">{shot.player}</span>
            <span className="gc-kind">{results[shot.event]} · {periodLabel(shot.period)} · {shot.time}</span>
          </div>
          <div className="gc-description">
            {types[shot.shot_type] || "Shot"} · {shot.distance} ft · {strength[shot.strength]} ·{" "}
            <span className="gc-value">{shot.xg < 0.001 ? "<0.001" : shot.xg.toFixed(3)} xG</span>
          </div>
        </div>
      </div>
      <div className="gc-stepper">
        <button type="button" onClick={() => step(-1)} aria-label="Previous shot">‹</button>
        <span className="gc-position">{index + 1} / {count}</span>
        <button type="button" onClick={() => step(1)} aria-label="Next shot">›</button>
      </div>
    </div>
  );
}

// Both callers key by game ID so a new matchup never inherits a previous map.
// `focus` ({key, view, excludeEmpty, shot}) opens a requested view, as the
// PP-020 postgame evidence links do; a new `key` applies it again.
export default function ShotMap({ game, live, compact = false, focus = null }) {
  const data = useShotFeed(game.id, live);
  const [period, setPeriod] = useState(0);
  const [danger, setDanger] = useState(focus?.view === "danger");
  const [excludeEmpty, setExcludeEmpty] = useState(Boolean(focus?.excludeEmpty));
  const [selectedId, setSelectedId] = useState(focus?.shot ?? null);
  const [focusKey, setFocusKey] = useState(focus?.key ?? null);
  if (focus && focus.key !== focusKey) {
    setFocusKey(focus.key);
    setPeriod(0);
    setDanger(focus.view === "danger");
    setExcludeEmpty(Boolean(focus.excludeEmpty));
    setSelectedId(focus.shot ?? null);
  }
  const shots = useMemo(() => (data?.shots || []).filter((shot) =>
    (!period || shot.period === period) &&
    (danger ? !excludeEmpty || shot.strength !== "EN" : shot.event !== "missed-shot")
  ), [data, period, danger, excludeEmpty]);
  const explanation = useMemo(() => data?.shots?.length ? explainMap(data.shots, { period, danger, excludeEmpty }, {
    teams: { away: game.awayTeam.abbrev, home: game.homeTeam.abbrev },
    live, currentPeriod: game.periodDescriptor?.number,
  }) : null, [data, period, danger, excludeEmpty, game.awayTeam.abbrev, game.homeTeam.abbrev, live, game.periodDescriptor?.number]);
  if (!data?.available || !data.shots?.length) {
    return <div className="gc-message" role="status" id={compact ? undefined : "shot-map"}>
      {!data ? "Loading shot locations…" : data.error ? "Shot map unavailable right now." : "No shot locations available yet."}
    </div>;
  }

  const selected = shots.find((shot) => shot.id === selectedId) || shots.find((shot) => shot.goal) || shots[0];
  const index = shots.indexOf(selected);
  const step = (n) => setSelectedId(shots[(index + n + shots.length) % shots.length].id);
  const last = Math.max(3, ...data.shots.map((s) => s.period));
  const selectGoal = (goal) => {
    if (period && period !== goal.period) setPeriod(goal.period);
    if (goal.strength === "EN") setExcludeEmpty(false);
    setSelectedId(goal.id);
  };
  function metric(side) {
    const attempts = shots.filter((shot) => shot.team === side);
    const xg = attempts.reduce((sum, shot) => sum + shot.xg, 0);
    return <span className="gc-team-tag">
      <i className={`gc-dot gc-${side}`} />{game[side + "Team"].abbrev}
      <b>{danger ? xg.toFixed(2) + " xG" : attempts.length}</b>
    </span>;
  }
  return (
    <div className={compact ? "gc-inline" : "gc-layout"} id={compact ? undefined : "shot-map"}>
      {!compact && <ScoringRail game={game} shots={data.shots} selected={selected} onSelect={selectGoal} />}
      <section className="gc-mapbox" aria-label="Shot locations">
        <div className="gc-toolbar">
          <div className="gc-tabs" role="group" aria-label="Map view">
            <button type="button" aria-pressed={!danger} onClick={() => setDanger(false)}>Shot map</button>
            <button type="button" aria-pressed={danger} onClick={() => setDanger(true)}>Danger map</button>
          </div>
          <div className="gc-periods" role="group" aria-label="Period">
            {Array.from({ length: last + 1 }, (_, n) => (
              <button key={n} type="button" aria-pressed={period === n} onClick={() => setPeriod(n)}>{periodLabel(n)}</button>
            ))}
          </div>
        </div>
        <div className="gc-metrics" aria-live="polite">
          {metric("away")}
          <span className="gc-sub">{danger ? `${shots.length} unblocked attempts` : "Shots on goal"}</span>
          {metric("home")}
        </div>
        <GameExplainer explanation={explanation} away={game.awayTeam.abbrev} home={game.homeTeam.abbrev}
          source={`From the NHL play-by-play and PuckPulse's expected-goals model${live ? ", refreshed every 30 seconds while the game is live" : ""}. Shots without a recorded location aren't on the map. Facts only, not betting advice.`} />
        <Rink shots={shots} selected={selected} danger={danger} onSelect={(shot) => setSelectedId(shot.id)} />
        <div className="gc-legend">
          {danger ? <>
            <span className="gc-scale">Low xG <span className="gc-ramp" /> High xG</span>
            <label className="gc-row"><input type="checkbox" checked={excludeEmpty}
              onChange={(e) => setExcludeEmpty(e.target.checked)} /> Exclude empty net</label>
          </> : <>
            <div className="gc-keys">
              <span className="gc-row"><i className="gc-saved" />Saved</span>
              <span className="gc-row"><i className="gc-scored" />Goal</span>
            </div>
            <span>← {game.awayTeam.abbrev} attacks · {game.homeTeam.abbrev} attacks →</span>
          </>}
        </div>
        {selected ? <ShotDetail shot={selected} game={game} index={index} count={shots.length} step={step} />
          : <div className="gc-message">No shots match these filters.</div>}
      </section>
    </div>
  );
}
