import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import MyTeamCard, { TeamPicker } from "../components/MyTeamCard.jsx";
import { useFollowedTeams } from "../hooks/useFavoriteTeam.js";

const UNDO_MS = 8000;

// PP-026: the My Team destination. It hosts the existing My team card (next
// game, last result, playoff odds, alerts) so the fifth tab has a real
// landing; the fuller favorite-team home (PP-022) builds on this route.
// With no favorite it offers the team chooser and a way on to Scores.
export default function MyTeamPage({ standings = [], playoffOddsByTeam = {} }) {
  const [following, { follow, restore }] = useFollowedTeams();
  const [undo, setUndo] = useState(null);
  useEffect(() => {
    if (!undo) return undefined;
    const timer = setTimeout(() => setUndo(null), UNDO_MS);
    return () => clearTimeout(timer);
  }, [undo]);
  const myTeams = following.map((abbrev) => standings.find((t) => t.team_abbrev === abbrev)).filter(Boolean);

  return (
    <main className="page my-team-page">
      <div className="page-header"><h1>My Team</h1></div>
      {myTeams.length > 0 ? (
        <MyTeamCard followed={myTeams} oddsByTeam={playoffOddsByTeam} teams={standings}
                    onUnfollow={(team, before) => setUndo({ team, before })} />
      ) : (
        <div className="my-team-prompt">
          {standings.length > 0 && <TeamPicker teams={standings} onPick={(abbrev) => abbrev && follow(abbrev)} />}
          <span>Pick a team to see its next game, latest result and playoff odds here. Following is optional.</span>
        </div>
      )}
      {undo && (
        <p className="my-team-undo" role="status">
          Stopped following {undo.team} ·{" "}
          <button type="button" className="link-button" onClick={() => { restore(undo.before); setUndo(null); }}>Undo</button>
        </p>
      )}
      <p className="page-subtitle"><Link className="accent-link" to="/">See all games on Scores →</Link></p>
    </main>
  );
}
