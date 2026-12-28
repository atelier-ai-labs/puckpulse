import { useEffect, useRef } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { SECTIONS } from "../components/navSections.js";
import { useFavoriteTeam } from "./useFavoriteTeam.js";

// PP-026 neutral launch (docs/design/NAVIGATION.md): open My Team when the fan
// has a favorite and Scores otherwise. It only applies to the first screen of
// a visit, and only when that screen is the bare "/" (a path with a query, a
// game, a team or any other explicit URL is honored as written). The fan's own
// tab choice, remembered here, wins over the favorite: someone who picked
// Scores last time is never moved off it just because they follow a team.
const KEY = "nhl-dash:last-tab";

export function rememberTab(key) {
  try { window.localStorage.setItem(KEY, key); } catch { /* storage blocked */ }
}

function savedTab() {
  try {
    const key = window.localStorage.getItem(KEY);
    return SECTIONS.find((s) => s.key === key) || null;
  } catch {
    return null;
  }
}

export function useLaunchRoute() {
  const navigate = useNavigate();
  const { pathname, search, hash, state } = useLocation();
  const [favorite] = useFavoriteTeam();
  const launch = useRef({ pathname, search, hash, state });
  useEffect(() => {
    const first = launch.current;
    if (first.pathname !== "/" || first.search || first.hash || first.state) return;
    const saved = savedTab();
    const target = saved ? saved.to : favorite ? "/my-team" : "/";
    if (target !== "/") navigate(target, { replace: true });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- launch only
}
