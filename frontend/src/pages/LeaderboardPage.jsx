import { useState } from "react";
import { useLocation, useNavigate, useNavigationType } from "react-router-dom";
import { API_BASE } from "../config.js";
import { useFetchWithStatus } from "../hooks/useFetchWithStatus.js";
import LeaderboardPanel from "../components/LeaderboardPanel.jsx";

// PP-026: the Players filters survive opening a game from the rail and coming
// Back (a POP navigation); opening Players from a tab starts fresh.
let savedView = null;
const rememberView = (view) => { savedView = view; };

function LeaderboardPage({ seasonId }) {
  const navigate = useNavigate();
  const navigationType = useNavigationType();
  const location = useLocation();
  // The in-app "← Players" link on a game page passes state.gameId (a PUSH).
  const [initialView] = useState(() =>
    navigationType === "POP" || location.state?.gameId || location.state?.restore ? savedView : null
  );

  const { data: leaders, status: leadersStatus } = useFetchWithStatus(
    // Slim view: only the fields LeaderboardPanel renders (~0.5 MB vs 1.18 MB).
    `${API_BASE}/players/leaders?view=table`,
    { initialData: [], transform: (data) => (Array.isArray(data) ? data : []) }
  );

  const handleSelectPlayer = (playerId) => {
    navigate(`/players/${playerId}`, { state: { from: "leaderboard" } });
  };

  return (
    <main>
      {leadersStatus === "loading" && <div className="status-line">Loading players…</div>}
      {leadersStatus === "error" && (
        <div className="status-line status-error">Couldn't load player stats.</div>
      )}
      {leadersStatus === "ready" && (
        <LeaderboardPanel seasonId={seasonId} players={leaders} onSelectPlayer={handleSelectPlayer} initialView={initialView} onViewChange={rememberView} />
      )}
    </main>
  );
}

export default LeaderboardPage;
