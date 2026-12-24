import { Link, useLocation } from "react-router-dom";

// A link into Game Center (PP-028). It records the page it was clicked on, so the
// game's Back link returns there and names the right tab, from any board or team page.
export default function GameLink({ gameId, state, ...rest }) {
  const location = useLocation();
  const from = `${location.pathname}${location.search}`;
  return <Link to={`/games/${gameId}`} state={{ from, ...state }} {...rest} />;
}
