import { useRef, useState } from "react";
import { Disclosure, StateLabel } from "./ui/system.jsx";
import { cardModel, canvasToBlob, drawCard, exclusionText, validSplits } from "../utils/playerDna.js";
import { formatMinutes, formatShare } from "../utils/playerImpact.js";

// PP-031: matched linemate splits. Only shown when the data names the teammate, exposure and exclusions.
export function LinemateSplits({ row }) {
  const splits = validSplits(row);
  if (!splits.length) {
    return (
      <section className="pp-card dna-panel" aria-labelledby="dna-splits">
        <h3 id="dna-splits" className="pp-eyebrow">Linemate splits</h3>
        <p><StateLabel state="unavailable">Unavailable</StateLabel>{" "}
          PuckPulse doesn&apos;t have validated shift overlap for {row.name} yet, so no with-and-without comparison is shown.</p>
      </section>
    );
  }
  return (
    <section className="pp-card dna-panel" aria-labelledby="dna-splits">
      <h3 id="dna-splits" className="pp-eyebrow">Linemate splits</h3>
      <ul className="dna-splits">
        {splits.map((s) => (
          <li key={s.teammate_id ?? s.teammate_name}>
            <p><strong>{s.teammate_name}</strong>&apos;s on-ice xG share, 5-on-5, in matched games</p>
            <p className="pp-num">
              With {row.name}: <strong>{formatShare(s.together.xg_share)}</strong> ({formatMinutes(s.together.toi_seconds)} min, {s.together.games} GP)
              {" · "}Apart: <strong>{formatShare(s.apart.xg_share)}</strong> ({formatMinutes(s.apart.toi_seconds)} min, {s.apart.games} GP)
            </p>
            <p className="pp-muted">Excluded: {exclusionText(s.exclusions)}. A difference here doesn&apos;t show cause.</p>
          </li>
        ))}
      </ul>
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
    <section className="pp-card dna-panel" aria-labelledby="dna-card">
      <h3 id="dna-card" className="pp-eyebrow">Share card</h3>
      <figure className="dna-card" aria-label="Share card preview">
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
      <Disclosure summary="Shot locations, career and data limits">
        <p className="pp-muted">
          Shot locations and a season-by-season xG career aren&apos;t shown for players yet: PuckPulse stores event
          coordinates per game (Game Center shot map) and per-season box-score history on each player page, but no
          validated per-player season xG or shot-location feed in this exploration. Nothing here is estimated from other sources.
        </p>
      </Disclosure>
    </section>
  );
}
