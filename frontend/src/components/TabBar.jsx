import { tabDestination } from "../utils/selectedDate.js";
import { Link, useLocation } from "react-router-dom";
import { SECTIONS, sectionFor } from "./navSections.js";
import { rememberTab } from "../hooks/useLaunchRoute.js";

const ICONS = {
  // Shield
  myteam: (
    <>
      <path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.500-7-10V6l7-3z" />
      <path d="M12 8v6M9 11h6" />
    </>
  ),
  // Puck
  scores: (
    <>
      <ellipse cx="12" cy="10" rx="8" ry="3.5" />
      <path d="M4 10v4c0 1.9 3.6 3.5 8 3.5s8-1.6 8-3.5v-4" />
    </>
  ),
  // Compass
  explore: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M15.5 8.5l-2 5-5 2 2-5 5-2z" />
    </>
  ),
  // Ranked list
  standings: (
    <>
      <path d="M9 6h11M9 12h11M9 18h11" />
      <path d="M4 6h1M4 12h1M4 18h1" />
    </>
  ),
  // Trophy
  playoffs: (
    <>
      <path d="M8 4h8v5a4 4 0 0 1-8 0V4z" />
      <path d="M8 6H5v1.5A3 3 0 0 0 8 10.5M16 6h3v1.5a3 3 0 0 1-3 3" />
      <path d="M12 13v4M8.5 20h7M10 17h4" />
    </>
  ),
  // Newspaper
  news: (
    <>
      <path d="M5 5h11v14H6a1 1 0 0 1-1-1V5z" />
      <path d="M16 9h3v9a1 1 0 0 1-1 1h-2" />
      <path d="M8 9h5M8 12h5M8 15h3" />
    </>
  ),
  // Person
  players: (
    <>
      <circle cx="12" cy="8" r="3.5" />
      <path d="M5 20c.8-3.7 3.6-5.5 7-5.5s6.2 1.8 7 5.5" />
    </>
  ),
};

export function SectionIcon({ name }) {
  return <svg viewBox="0 0 24 24" aria-hidden="true">{ICONS[name]}</svg>;
}

// Bottom navigation on phones, within thumb reach like a native app.
// Hidden on wider screens, where TopNav shows the same sections.
function TabBar() {
  const location = useLocation();
  const { pathname } = location;
  const active = sectionFor(pathname);

  return (
    <nav className="tabbar" aria-label="Sections">
      {SECTIONS.map((section) => (
        <Link
          key={section.key}
          to={tabDestination(section, location)}
          className={section.key === active ? "tabbar-item tabbar-item-active" : "tabbar-item"}
          aria-current={section.key === active ? "page" : undefined}
          onClick={() => rememberTab(section.key)}
        >
          <SectionIcon name={section.key} />
          <span>{section.label}</span>
        </Link>
      ))}
    </nav>
  );
}

export default TabBar;
