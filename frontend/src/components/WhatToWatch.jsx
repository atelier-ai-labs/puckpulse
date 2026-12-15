import { useId, useState } from "react";

// PP-016's fan-facing insight block: one plain-language line, then "See the
// breakdown" for the numbers behind it, their time window and each starter's
// projected/confirmed status. `insight` comes from utils/whatToWatch.js; when
// it is null (no evidence) nothing renders, so there is never an empty panel.
// Separate from the betting-oriented pregame brief on purpose.
export default function WhatToWatch({ insight }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  if (!insight) return null;
  const bodyId = `${id}-breakdown`;
  return (
    <section className="watch" aria-labelledby={`${id}-title`}>
      <h3 className="watch-title" id={`${id}-title`}>What to watch</h3>
      <p className="watch-line">{insight.text}</p>
      <button type="button" className="watch-toggle" aria-expanded={open} aria-controls={bodyId}
        onClick={() => setOpen((o) => !o)}>
        {open ? "Hide the breakdown" : "See the breakdown"}
      </button>
      {open && (
        <div className="watch-breakdown" id={bodyId}>
          {insight.evidence.map((fact) => (
            <div className="watch-fact" key={fact.label}>
              <h4>{fact.label}</h4>
              <ul>
                {fact.rows.map((row) => (
                  <li key={row.team}>
                    <span className="watch-team">{row.team}</span> {row.value}
                    {row.note && <span className="watch-note"> · {row.note}</span>}
                  </li>
                ))}
              </ul>
              <p className="watch-window">{fact.window}</p>
            </div>
          ))}
          <p className="watch-source">
            From PuckPulse&apos;s Tonight data: rest from the schedule, form from each team&apos;s expected goals, starters
            from beat reporters, NHL.com or PuckPulse&apos;s projection. Facts only, not betting advice.
          </p>
        </div>
      )}
    </section>
  );
}
