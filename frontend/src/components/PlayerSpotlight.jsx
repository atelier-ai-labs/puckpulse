import { pickSpotlight } from "../utils/playerSpotlight.js";
import { useState } from "react";
import { Link } from "react-router-dom";
import { API_BASE } from "../config.js";
import { useFetchWithStatus } from "../hooks/useFetchWithStatus.js";
import { formatPercentile, formatShare } from "../utils/playerImpact.js";
import { formatSeasonLabel } from "../utils/formatSeasonLabel.js";

export default function PlayerSpotlight({ team }) {
  const { data: impact } = useFetchWithStatus(`${API_BASE}/players/impact`);
  const { data: roster } = useFetchWithStatus(`${API_BASE}/teams/${team.team_abbrev}/roster`);
  const [failed, setFailed] = useState(null);
  const story = pickSpotlight(team, impact, roster);
  if (!story) return null;
  const { row, player, share, own, quiet } = story;
  const photo = player.headshot_url;
  const position = { L: "LW", R: "RW", C: "C" }[row.position_code] || "F";
  return (
    <Link to={`/players/${row.player_id}`} className="pp-card team-spotlight">
      <div className="spotlight-title">
        {photo && failed !== photo && <img src={photo} alt="" onError={() => setFailed(photo)} />}
        <div>
          <span className="pp-eyebrow">Player spotlight</span>
          <h2 className="pp-heading">{row.name} <small>{position}</small></h2>
        </div>
        <span className="spotlight-arrow" aria-hidden="true">›</span>
      </div>
      <p>
        {team.team_abbrev} gets <strong>{formatShare(share.value)}</strong> of expected goals with {player.last_name || row.name} on the ice.{" "}
        He ranks in the {quiet ? "bottom" : "top"} third of forwards for individual expected goals per hour.
      </p>
      <div className="spotlight-metrics">
        <div>On-ice xG share <strong>{formatPercentile(share.league_percentile)}</strong></div>
        <div>Individual xG/60 <strong>{formatPercentile(own)}</strong></div>
      </div>
      <small>{formatSeasonLabel(impact.season_id)} · 5-on-5 · Percentiles among NHL forwards</small>
    </Link>
  );
}
