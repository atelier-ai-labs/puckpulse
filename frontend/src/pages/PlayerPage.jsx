import { useEffect } from "react";
import { useNavigate, useLocation, useParams } from "react-router-dom";
import { API_BASE } from "../config.js";
import { useFetchWithStatus } from "../hooks/useFetchWithStatus.js";
import PlayerPanel from "../components/PlayerPanel.jsx";
import { playerDescription, setPageMeta } from "../seo/meta.js";

function PlayerPage() {
  const { playerId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();

  const { data: playerDetail, status: playerStatus } = useFetchWithStatus(
    `${API_BASE}/players/${playerId}`
  );

  // Prefer the explicit "where did you come from" state passed at navigation
  // time; a direct deep link (no state) falls back to the player's own team
  // roster, which is always a sensible destination and doesn't depend on
  // browser history existing at all.
  const cameFromLeaderboard = location.state?.from === "leaderboard";
  const rosterTeam = location.state?.from === "roster" && location.state.teamAbbrev;
  const team = playerDetail?.team_abbrev;
  const backTeam = rosterTeam || team;
  const backLabel = cameFromLeaderboard ? "Back to Players" : backTeam ? `Back to ${backTeam} ${rosterTeam && location.state.view === "lines" ? "lines" : "roster"}` : "Back to Players";
  const handleBack = () => {
    // A traded player's current club can differ from the roster we opened.
    if (rosterTeam) navigate(-1);
    else if (cameFromLeaderboard) navigate("/players", { state: { restore: true } }); // keep the search and sort
    else navigate(team ? `/teams/${team}` : "/players");
  };

  // Once loaded, the page names the player ("Connor McDavid (EDM) stats | PuckPulse") and describes them from
  // their own numbers. With only the site-wide description, Google read every player page as a copy of one
  // other player's page and indexed none of them (Search Console, Nov 2026).
  const name = playerDetail ? `${playerDetail.first_name} ${playerDetail.last_name}` : null;
  useEffect(() => {
    if (!name) return;
    const title = `${name}${team ? ` (${team})` : ""} stats | PuckPulse`;
    document.title = title;
    setPageMeta({ title, description: playerDescription(playerDetail) });
  }, [name, team, playerDetail]);

  return (
    <>
      {playerStatus === "loading" && <div className="status-line">Loading player…</div>}
      {playerStatus === "error" && (
        <div className="status-line status-error">Couldn't load player details.</div>
      )}
      {playerStatus === "ready" && (
        <PlayerPanel player={playerDetail} onBack={handleBack} backLabel={backLabel}
                     compareState={{ returnTo: { pathname: location.pathname, state: location.state ?? null }, backLabel: `Back to ${playerDetail.last_name}` }} />
      )}
    </>
  );
}

export default PlayerPage;
