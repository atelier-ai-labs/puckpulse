import { useEffect, useId, useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { API_BASE } from "../config.js";
import { buildTakeaway } from "../utils/postgameTakeaway.js";
import { Disclosure } from "./ui/system.jsx";

const KINDS = { record: "NHL record", model: "PuckPulse model" };

// One optional Game Center feed: the parsed body, or null once it fails.
// Undefined while it loads. setState only runs in the async callbacks.
function useFeed(url) {
  const [state, setState] = useState({ url: null, body: undefined });
  useEffect(() => {
    let cancelled = false;
    fetch(url)
      .then((response) => (response.ok ? response.json() : null))
      .catch(() => null)
      .then((body) => { if (!cancelled) setState({ url, body: body && typeof body === "object" ? body : null }); });
    return () => { cancelled = true; };
  }, [url]);
  return state.url === url ? state.body : undefined;
}

// Bring the linked view into sight once the router has applied the new URL.
function reveal(hash) {
  const target = () => document.getElementById(hash.slice(1));
  requestAnimationFrame(() => target()?.scrollIntoView?.({ behavior: "smooth", block: "start" }));
}

// PP-020: what decided a finished game, and whether the score reflected the
// chances. One sentence first; the evidence (each line tagged NHL record or
// PuckPulse model, readings kept apart) opens on demand, and each piece links
// to the Game Center view it comes from.
export default function PostgameTakeaway({ game }) {
  const location = useLocation();
  const id = useId();
  const shotMap = useFeed(`${API_BASE}/games/${game.id}/shot-map`);
  const winProbability = useFeed(`${API_BASE}/games/${game.id}/win-probability`);
  const loading = shotMap === undefined || winProbability === undefined;
  const takeaway = useMemo(
    () => (loading ? null : buildTakeaway({ game, shotMap, winProbability })),
    [loading, game, shotMap, winProbability],
  );

  if (loading) {
    return <p className="gc-takeaway gc-takeaway-loading" role="status">Loading the postgame takeaway…</p>;
  }
  if (!takeaway) return null;

  return (
    <section className="gc-takeaway" aria-labelledby={`${id}-title`}>
      <h2 className="gc-takeaway-title" id={`${id}-title`}>Postgame takeaway</h2>
      <p className="gc-takeaway-line">
        <span className="gc-tag gc-tag-reading">Our reading</span> {takeaway.headline}
      </p>
      <Disclosure summary="See the evidence">
        <ol className="gc-evidence">
          {takeaway.evidence.map((item) => (
            <li key={item.id} className="gc-evidence-item">
              <h3>{item.title}</h3>
              <ul className="gc-evidence-facts">
                {item.facts.map((fact) => (
                  <li key={fact.text}>
                    <span className={`gc-tag gc-tag-${fact.kind}`}>{KINDS[fact.kind]}</span> {fact.text}
                  </li>
                ))}
              </ul>
              {item.reading && (
                <p className="gc-evidence-reading"><span className="gc-tag gc-tag-reading">Our reading</span> {item.reading}</p>
              )}
              <Link className="gc-evidence-link" replace preventScrollReset state={location.state}
                to={{ search: item.link.search, hash: item.link.hash }}
                onClick={() => reveal(item.link.hash)}>
                {item.link.label} <span aria-hidden="true">›</span>
              </Link>
            </li>
          ))}
        </ol>
        {takeaway.notes.length > 0 && (
          <ul className="gc-takeaway-notes" aria-label="Missing data">
            {takeaway.notes.map((note) => <li key={note}>{note}</li>)}
          </ul>
        )}
        <p className="gc-takeaway-source">
          NHL record: counted from the NHL box score and play-by-play. PuckPulse model: estimated by PuckPulse&apos;s
          expected-goals and win-probability models. Our reading: our interpretation of those numbers. Facts only, not
          betting advice.
        </p>
      </Disclosure>
    </section>
  );
}
