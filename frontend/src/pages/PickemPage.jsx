import { teamLogo } from "../utils/teamLogo.js";
import { useState } from "react";
import { Link } from "react-router-dom";
import { API_BASE } from "../config.js";
import PulseGame from "../components/PulseGame.jsx";
import { PulseHistory, PulseResultCard, PulseSeason } from "../components/PulseSeason.jsx";
import { StateLabel } from "../components/ui/system.jsx";
import { useFetchWithStatus } from "../hooks/useFetchWithStatus.js";
import { usePulse } from "../hooks/usePulse.js";
import { useSchedule } from "../hooks/useSchedule.js";
import { track } from "../utils/analytics.js";
import { fetchMe, joinPickem, offSchedule, renamePickem, pickOpen, record, saveKey, slate } from "../utils/pickem.js";

const startTime = (iso) => new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

function JoinForm({ onJoined }) {
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const join = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { key } = await joinPickem(name);
      track("pickem-join");
      onJoined(key);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const restore = async (e) => {
    e.preventDefault();
    setError(null);
    try {
      await fetchMe(code.trim());
      onJoined(code.trim());
    } catch (err) {
      setError(err.status === 401 ? "That code didn't match a player." : err.message);
    }
  };

  return (
    <section className="pickem-card">
      <form className="pickem-join" onSubmit={join}>
        <label htmlFor="pickem-name">Pick a display name to play</label>
        <div className="pickem-join-row">
          <input id="pickem-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={20}
                 placeholder="e.g. Penguins4Life" autoComplete="nickname" />
          <button type="submit" disabled={busy || name.trim().length < 3}>Join</button>
        </div>
        <p className="pickem-hint">Shown on the public leaderboard. No sign-up, no email.</p>
      </form>
      <details className="pickem-restore">
        <summary>Played on another device?</summary>
        <form className="pickem-join-row" onSubmit={restore}>
          <input id="pickem-code" aria-label="Recovery code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="pp_…" />
          <button type="submit" disabled={code.trim().length < 10}>Use code</button>
        </form>
      </details>
      {error && <p className="pickem-error" role="alert">{error}</p>}
    </section>
  );
}

// The player's name, with an Edit to change it (same rules as joining; picks and record stay).
function NameEditor({ name, playerKey, onRenamed }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(name);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  if (!editing) {
    return (
      <div className="pickem-name">
        <strong>{name}</strong>
        <button type="button" className="link-button pickem-edit" onClick={() => { setValue(name); setError(null); setEditing(true); }}>
          Edit name
        </button>
      </div>
    );
  }

  const save = async (e) => {
    e.preventDefault();
    if (value.trim() === name) return setEditing(false);
    setBusy(true);
    setError(null);
    try {
      const renamed = await renamePickem(playerKey, value);
      track("pickem-rename");
      onRenamed(renamed.name);
      setEditing(false);
    } catch (err) {
      setError(err.status === 429 ? "Too many name changes. Try again in an hour." : err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="pickem-rename" onSubmit={save}>
      <div className="pickem-join-row">
        <input aria-label="Display name" value={value} onChange={(e) => setValue(e.target.value)} maxLength={20} autoFocus
               autoComplete="nickname" />
        <button type="submit" disabled={busy || value.trim().length < 3}>Save</button>
        <button type="button" className="link-button" onClick={() => setEditing(false)}>Cancel</button>
      </div>
      {error && <p className="pickem-error" role="alert">{error}</p>}
    </form>
  );
}

function Leaderboard({ me }) {
  const { data, status } = useFetchWithStatus(`${API_BASE}/pickem/leaderboard`);
  if (status === "error") return <p className="pickem-hint">Couldn&apos;t load the leaderboard.</p>;
  if (!data) return <p className="pickem-hint">Loading…</p>;
  return (
    <section className="pickem-card">
      <h2>Leaderboard</h2>
      <p className="pickem-benchmark">
        PuckPulse, on every game: <strong>{record(data.puckpulse.correct, data.puckpulse.graded)}</strong>
      </p>
      {data.players.length === 0 ? (
        <p className="pickem-hint">No graded picks yet. Results post minutes after each final.</p>
      ) : (
        <table className="pickem-board">
          <thead><tr><th scope="col">#</th><th scope="col">Player</th><th scope="col">Right</th><th scope="col">Record</th></tr></thead>
          <tbody>
            {data.players.map((p, i) => (
              <tr key={p.name} className={p.name === me ? "row-selected" : undefined}>
                <td>{i + 1}</td><td>{p.name}</td><td>{p.correct}</td><td>{record(p.correct, p.graded)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

// Tonight's games for Beat the Pulse, from the shared schedule. Postponed and
// cancelled games sit apart; without a player, a read-only preview.
function Tonight({ pulse }) {
  const { games, status, retry } = useSchedule(null);
  const { onSchedule, off, open, picked } = slate(games, pulse.me);
  const joined = Boolean(pulse.key);
  const preview = joined ? onSchedule : [...open, ...onSchedule.filter(game => !open.includes(game))];
  let body;
  if (status === "loading") body = <p className="pp-muted"><StateLabel state="loading" /> Loading tonight&apos;s games…</p>;
  else if (status === "error") {
    body = (
      <p className="pp-muted">
        <StateLabel state="unavailable" /> Tonight&apos;s games aren&apos;t available. Nothing was changed.{" "}
        <button type="button" className="link-button" onClick={retry}>Retry</button>
      </p>
    );
  } else if (onSchedule.length === 0 && off.length === 0) {
    body = <p className="pp-muted">No games today. <Link className="accent-link" to="/">See the schedule.</Link></p>;
  } else {
    body = (
      <>
        {onSchedule.length > 0 && (
          <ul className="pulse-games">
            {preview.map((g) => (joined ? <PulseGame key={g.id} game={g} pulse={pulse} /> : <PreviewGame key={g.id} game={g} />))}
          </ul>
        )}
        {off.length > 0 && (
          <>
            <h3 className="pp-eyebrow pulse-off-title">Not counted tonight</h3>
            <ul className="pulse-games">
              {off.map((g) => (joined ? <PulseGame key={g.id} game={g} pulse={pulse} /> : <PreviewGame key={g.id} game={g} />))}
            </ul>
          </>
        )}
      </>
    );
  }
  return (
    <section className="pp-section" aria-labelledby="pulse-tonight">
      <div className="pulse-section-head">
        <h2 id="pulse-tonight" className="pp-heading">Tonight</h2>
        {!joined && status === "ready" && onSchedule.length > 0 && (
          <span className="pp-muted pp-num">{open.length ? open.length + " of " + onSchedule.length + " open for picks" : "All picks locked"}</span>
        )}
        {joined && open.length > 0 && <span className="pp-muted pp-num">{picked} of {open.length} open games picked</span>}
        {status === "stale" && <span className="pp-muted">Showing the last saved scores</span>}
      </div>
      {body}
    </section>
  );
}

function PreviewGame({ game }) {
  const open = pickOpen(game);
  const off = offSchedule(game);
  const when = off ? `${off[0].toUpperCase()}${off.slice(1)}` : open ? `Locks ${startTime(game.startTimeUTC)}` : "Locked";
  return (
    <li className="pulse-game pulse-game-preview">
      <div className="pulse-game-head">
        <span className="pulse-game-title">
          {game.awayTeam.logo && <img src={teamLogo(game.awayTeam.logo)} alt="" width="30" height="30" />}
          {game.awayTeam.abbrev} <span className="pp-muted">at</span>{" "}
          {game.homeTeam.logo && <img src={teamLogo(game.homeTeam.logo)} alt="" width="30" height="30" />}
          {game.homeTeam.abbrev}
        </span>
        <span className="pulse-game-when pp-num">{when}</span>
      </div>
    </li>
  );
}

function PickemPage() {
  const pulse = usePulse();
  const { key, me } = pulse;
  const [name, setName] = useState(null); // a rename, until /pickem/me catches up

  return (
    <main className="page pickem-page">
      <div className="page-header"><h1>Beat the Pulse</h1></div>
      <p className="page-subtitle">
        Pick a winner to reveal the model&apos;s pick. Each correct pick earns a point. Picks lock at puck drop.
      </p>
      {!key && <JoinForm onJoined={(k) => saveKey(k)} />}
      <Tonight pulse={pulse} />
      {key && pulse.status === "error" && (
        <p className="pickem-error" role="alert">
          {pulse.error} <button type="button" className="link-button" onClick={pulse.reload}>Retry</button>
        </p>
      )}
      {key && me && (
        <>
          <PulseSeason paired={me.paired} />
          <PulseResultCard paired={me.paired} />
          <PulseHistory history={me.paired?.history} />
          <section className="pickem-card pickem-me">
            <NameEditor name={name || me.name} playerKey={key} onRenamed={setName} />
            <p>{record(me.record.correct, me.record.graded)}{me.record.pending > 0 && ` · ${me.record.pending} pending`}</p>
            <p className="pickem-hint">Every graded pick, including games without a stored PuckPulse pick. This is your leaderboard score.</p>
          </section>
          <details className="pickem-card pickem-restore">
            <summary>Play on another device</summary>
            <p className="pickem-hint">Your recovery code. Keep it private: anyone with it can make picks as you.</p>
            <code className="pickem-code">{key}</code>
          </details>
        </>
      )}
      <Leaderboard key={name || me?.name} me={name || me?.name} />
    </main>
  );
}

export default PickemPage;
