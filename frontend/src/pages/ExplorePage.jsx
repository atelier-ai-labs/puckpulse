import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigationType } from "react-router-dom";
import { API_BASE } from "../config.js";
import { EXPLORE_GROUPS } from "../components/navSections.js";
import { ResponsibleGamblingNote } from "../components/ui/system.jsx";
import { useFetchWithStatus } from "../hooks/useFetchWithStatus.js";
import { usePulse } from "../hooks/usePulse.js";
import { useSchedule } from "../hooks/useSchedule.js";
import { slate } from "../utils/pickem.js";
import { FEATURED_PAIR, featuredComparison, seasonLabel } from "../utils/featuredComparison.js";

const SCROLL_KEY = "pp-explore-scroll";

// Initials always sit underneath; the headshot covers them once it loads and
// is dropped if it fails, so the disk is never blank. Decorative (the link
// already names both players).
function Avatar({ side }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className="explore-avatar">
      <span className="explore-avatar-initials">{side.initials}</span>
      {side.headshot && !failed && <img src={side.headshot} alt="" decoding="async" onError={() => setFailed(true)} />}
    </span>
  );
}

function FeaturedComparison({ pair }) {
  const { a, b, season, stat } = pair;
  const stats = [a, b].every(p => p.value != null);
  const line = p => p.value + " " + stat + " in " + p.games + " GP";
  return (
    <Link
      className="explore-feature"
      to={`/compare?a=${a.id}&b=${b.id}`}
      state={{ returnTo: { pathname: "/explore", state: null }, backLabel: "Back to Explore" }}
    >
      <span className="pp-eyebrow">Head to head · {seasonLabel(season)}</span>
      <span className="explore-accessible">
        {a.name} vs. {b.name}. {stats && a.name + " " + line(a) + ". " + b.name + " " + line(b) + "."}
      </span>
      <span className="explore-duel" aria-hidden="true">
        {[a, b].map((player, index) => (
          <span className="explore-side" key={player.id}>
            <Avatar key={player.headshot} side={player} />
            <span className="explore-feature-title">{player.name}</span>
            {stats && (
              <span className="explore-feature-stats pp-num">{line(player)}</span>
            )}
            {index === 0 && <span className="explore-vs">VS</span>}
          </span>
        ))}
      </span>
      <span className="explore-feature-cta">Compare stats <span aria-hidden="true">→</span></span>
    </Link>
  );
}

const ICONS = {
  dna: <path d="M7 3c0 6 10 6 10 12v6M17 3c0 6-10 6-10 12v6M8 7h8M8 17h8" />,
  compare: <path d="M4 5h6v14H4zM14 5h6v14h-6zM12 3v18" />,
  history: <path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2" />,
  trophy: <path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H4a3 3 0 0 0 4 4M16 6h4a3 3 0 0 1-4 4M12 13v4M8 20h8" />,
  news: <path d="M5 4h12v16H7a2 2 0 0 1-2-2zM17 8h2v10a2 2 0 0 1-2 2M8 8h6M8 12h6M8 16h4" />,
  pick: <path d="M3 13l4 4 8-9M15 17h6M3 6h6" />,
  lottery: <path d="M4 4h16v16H4zM9 9h.01M15 15h.01M15 9h.01M9 15h.01" />,
  target: <path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 12h.01" />,
  odds: <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />,
  ticket: <path d="M3 7h18v3a2 2 0 0 0 0 4v3H3v-3a2 2 0 0 0 0-4zM14 7v10" />,
  grade: <path d="M4 4h16v16H4zM8 15l2.5-6 2.5 6M9 13h3M16 9v4M14 11h4" />,
};

// Beat the Pulse progress on its Explore row, from the same saved picks as
// Scores and My Team. Nothing (and no request) before the fan has joined.
function PulseRowStatus() {
  const pulse = usePulse();
  if (!pulse.key) return null;
  return <PulseRowProgress pulse={pulse} />;
}

function PulseRowProgress({ pulse }) {
  const { games } = useSchedule(null);
  const { open, picked } = slate(games, pulse.me);
  const streak = pulse.me?.paired?.streak?.current || 0;
  const parts = [
    pulse.me && open.length > 0 ? `${picked} of ${open.length} picked tonight` : null,
    streak > 0 ? `${streak}-night streak` : null,
  ].filter(Boolean);
  if (parts.length === 0) return null;
  return <span className="explore-row-status pp-num">{parts.join(" · ")}</span>;
}

// Restores the list position after Back. Saved on every exit (a row, the
// feature, a tab); restored once the feature has settled, so its arrival
// can't push the list away from where the fan left it.
function useListPosition(settled) {
  const { key } = useLocation();
  const navigationType = useNavigationType();
  const done = useRef(false);
  useLayoutEffect(() => () => {
    try { sessionStorage.setItem(SCROLL_KEY, JSON.stringify({ key, y: window.scrollY })); } catch { /* storage off */ }
  }, [key]);
  useEffect(() => {
    if (done.current || !settled) return;
    done.current = true;
    if (navigationType !== "POP") return;
    let saved = null;
    try { saved = JSON.parse(sessionStorage.getItem(SCROLL_KEY)); } catch { /* storage off */ }
    if (saved?.key === key && saved.y > 0) requestAnimationFrame(() => window.scrollTo(0, saved.y));
  }, [settled, key, navigationType]);
}

function ExploreLink({ item }) {
  return (
    <Link className="explore-row" to={item.to} aria-describedby={`explore-hint-${item.icon}`}>
      <svg className="explore-row-icon" viewBox="0 0 24 24" aria-hidden="true">{ICONS[item.icon]}</svg>
      <span className="explore-row-text">
        <span className="explore-row-label">{item.label}</span>
        <span className="explore-row-hint" id={`explore-hint-${item.icon}`} aria-hidden="true">{item.hint}</span>
        {item.to === "/pickem" && <PulseRowStatus />}
      </span>
      <span className="explore-row-arrow" aria-hidden="true">›</span>
    </Link>
  );
}

const pulseLink = EXPLORE_GROUPS.flatMap(group => group.items).find(item => item.to === "/pickem");

// Explore (PP-032): a featured comparison, then every secondary destination
// as one compact single-tap row. Betting research comes last, next to the
// responsible-gambling note.
export default function ExplorePage() {
  const a = useFetchWithStatus(`${API_BASE}/players/${FEATURED_PAIR.a}`);
  const b = useFetchWithStatus(`${API_BASE}/players/${FEATURED_PAIR.b}`);
  const pair = a.status === "ready" && b.status === "ready" ? featuredComparison(a.data, b.data) : null;
  useListPosition(a.status !== "loading" && b.status !== "loading");

  return (
    <main className="page explore-page">
      <div className="page-header"><h1>Explore</h1></div>
      {pair && <FeaturedComparison pair={pair} />}

      <div className="explore-pulse"><ExploreLink item={pulseLink} /></div>
      {EXPLORE_GROUPS.map((group) => (
        <section key={group.key} className="explore-group" aria-labelledby={`explore-${group.key}`}>
          <h2 id={`explore-${group.key}`} className="explore-group-title">{group.title}</h2>
          <ul className="explore-list">
            {group.items.filter(item => item !== pulseLink).map((item) => (
              <li key={item.to}>
                <ExploreLink item={item} />
              </li>
            ))}
          </ul>
          {group.betting && <ResponsibleGamblingNote />}
        </section>
      ))}
    </main>
  );
}
