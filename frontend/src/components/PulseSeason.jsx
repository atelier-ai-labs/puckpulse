import { useState } from "react";
import { track } from "../utils/analytics.js";
import { shortDateLabel } from "../utils/dates.js";
import { outcomeText, shareText, wl } from "../utils/pickem.js";

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const OUTCOME_LABEL = { won: "Won", lost: "Lost", tied: "Tied", open: "In progress", unresolved: "Undecided", idle: "Not scored" };

// The all-time head-to-head on the same games (paired: a saved pick and a
// stored pregame model pick, both settled). These totals cover every saved
// pick, not one season. paired: /pickem/me "paired".
export function PulseSeason({ paired }) {
  if (!paired) return null;
  const { games, you, puckpulse, nights, streak } = paired;
  const notes = [
    paired.pending ? `${plural(paired.pending, "game")} still to finish` : null,
    paired.unresolved ? `${plural(paired.unresolved, "game")} with no result yet (${nights.incomplete ? plural(nights.incomplete, "night") : "nights"} left undecided)` : null,
    paired.unpaired ? `${plural(paired.unpaired, "pick")} without a stored PuckPulse pick, not counted` : null,
  ].filter(Boolean);
  return (
    <section className="pp-section pulse-season" aria-labelledby="pulse-season">
      <div className="pulse-section-head">
        <h2 id="pulse-season" className="pp-heading">All-time head-to-head</h2>
        <span className="pp-muted">{games ? `Same ${plural(games, "game")}, all time` : "No shared results yet"}</span>
      </div>
      <dl className="pulse-season-grid pp-num">
        <div><dt>You</dt><dd>{wl(you, games)}</dd></div>
        <div><dt>PuckPulse</dt><dd>{wl(puckpulse, games)}</dd></div>
        <div><dt>Nights</dt><dd>{nights.won}–{nights.lost}{nights.tied ? `–${nights.tied}` : ""} <small>W–L{nights.tied ? "–T" : ""}</small></dd></div>
        <div><dt>Winning streak</dt><dd>{plural(streak.current, "night")}{streak.best > streak.current ? <small> best {streak.best}</small> : null}</dd></div>
      </dl>
      {notes.length > 0 && <p className="pp-muted pulse-notes">{notes.join(" · ")}</p>}
      <p className="pp-muted pulse-notes">
        A night counts once every shared game has a result: more right picks than PuckPulse wins it. A game without a
        result keeps its night undecided. Ties, undecided nights and nights off leave the streak alone; a loss resets it.
      </p>
    </section>
  );
}

export function PulseHistory({ history }) {
  if (!history?.length) return null;
  return (
    <section className="pp-section" aria-labelledby="pulse-history">
      <h2 id="pulse-history" className="pp-heading">Recent nights</h2>
      <ul className="pulse-history">
        {history.map((n) => (
          <li key={n.date} className={`pulse-night pulse-night-${n.outcome}`}>
            <span className="pulse-night-date">{shortDateLabel(n.date)}</span>
            <span className="pp-num">
              {n.games ? <>You {n.you}–{n.games - n.you} · Pulse {n.puckpulse}–{n.games - n.puckpulse}</> : "No shared results"}
              {n.pending ? <small> · {n.pending} to finish</small> : null}
              {n.unresolved ? <small> · {n.unresolved} no result yet</small> : null}
            </span>
            <span className="pulse-night-outcome">{OUTCOME_LABEL[n.outcome] || n.outcome}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

// A result card the fan opens and shares themselves. Nothing posts on its own.
export function PulseResultCard({ paired }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(null);
  const night = paired?.last_night;
  const text = shareText(paired);
  if (!night || !text) return null;
  const n = night.games;
  const headline = night.outcome === "won" ? "I beat the Pulse!" : night.outcome === "tied" ? "Dead even with the Pulse" : "The Pulse got me";

  const share = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: "Beat the Pulse", text });
        track("pickem-share", { how: "sheet" });
        return;
      } catch (err) {
        if (err?.name === "AbortError") return; // they closed the sheet: nothing was shared
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      setCopied("Copied. Paste it wherever you like.");
      track("pickem-share", { how: "copy" });
    } catch {
      setCopied("Copy the text below.");
    }
  };

  return (
    <section className="pulse-result" aria-labelledby="pulse-result-toggle">
      <button type="button" id="pulse-result-toggle" className="link-button pulse-result-toggle" aria-expanded={open}
              aria-controls="pulse-result-card" onClick={() => { setOpen((o) => !o); setCopied(null); }}>
        {open ? "Hide result card" : `Result card · ${shortDateLabel(night.date)}`} <span aria-hidden="true">{open ? "↑" : "↓"}</span>
      </button>
      {open && (
        <div id="pulse-result-card">
          {/* The visual card repeats the text below, which screen readers get instead. */}
          <figure className={`pulse-card pulse-card-${night.outcome}`} aria-hidden="true">
            <span className="pulse-card-brand">PuckPulse</span>
            <span className="pulse-card-eyebrow">Beat the Pulse · {shortDateLabel(night.date)}</span>
            <strong className="pulse-card-headline">{headline}</strong>
            <span className="pulse-card-score pp-num">Me {night.you}–{n - night.you} · Pulse {night.puckpulse}–{n - night.puckpulse}</span>
            <span className="pulse-card-detail">
              {night.streak > 0 ? `${plural(night.streak, "night")} in a row` : `Night ${outcomeText(night.outcome)}`}
              {paired.games ? ` · All-time ${paired.you}–${paired.games - paired.you} vs ${paired.puckpulse}–${paired.games - paired.puckpulse}` : ""}
            </span>
          </figure>
          <p className="pulse-card-text">{text}</p>
          <div className="pulse-card-actions">
            <button type="button" className="pulse-share" onClick={share}>Share result</button>
            {copied && <span className="pp-muted" role="status">{copied}</span>}
          </div>
        </div>
      )}
    </section>
  );
}
