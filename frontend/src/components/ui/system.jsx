// PuckPulse visual system primitives (PP-018), styled by styles/system.css.
// Meant for Scores, Game Center, Tonight and analytics views; adopt them page
// by page rather than rewriting existing screens.
import { Link } from "react-router-dom";
import { STATES } from "./states.js";

// A short state label. The words carry the meaning; color only supports it.
// `children` can replace the default text ("Final/OT", "2nd · 12:04").
// Pass `live` for a changing score or clock so screen readers hear the update.
export function StateLabel({ state, children, live = false }) {
  const known = Object.hasOwn(STATES, state) ? state : "unavailable";
  return (
    <span className={`pp-state pp-state-${known}`} aria-live={live ? "polite" : undefined}>
      {children ?? STATES[known]}
    </span>
  );
}

// A card. With `to`, the whole card is one link (one clear action).
export function Card({ to, eyebrow, title, headingLevel = 3, children, className = "", ...rest }) {
  const Heading = `h${headingLevel}`;
  const body = (
    <>
      {eyebrow && <p className="pp-eyebrow">{eyebrow}</p>}
      {title && (
        <div className="pp-card-title">
          <Heading className="pp-heading">{title}</Heading>
          {to && <span className="pp-card-arrow" aria-hidden="true">›</span>}
        </div>
      )}
      {children}
    </>
  );
  const classes = `pp-card ${className}`.trim();
  return to ? (
    <Link to={to} className={classes} {...rest}>{body}</Link>
  ) : (
    <section className={classes} {...rest}>{body}</section>
  );
}

// Progressive disclosure: the answer stays visible, the evidence opens on demand.
// A native <details>, so it works with keyboard, touch and screen readers.
export function Disclosure({ summary, children, defaultOpen = false }) {
  return (
    <details className="pp-disclosure" open={defaultOpen}>
      <summary>{summary}</summary>
      <div className="pp-disclosure-body">{children}</div>
    </details>
  );
}

// Required wherever betting research is visible (DESIGN_SYSTEM.md).
export function ResponsibleGamblingNote() {
  return (
    <p className="pp-legal">
      Betting research is optional: PuckPulse doesn&apos;t make picks or promise an edge. For information and
      entertainment, not betting advice. 21+. If you bet, bet responsibly: gambling problem? Call{" "}
      <span className="nowrap">1-800-GAMBLER</span>.
    </p>
  );
}
