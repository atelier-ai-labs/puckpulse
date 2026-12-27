import { API_BASE } from "../config.js";
import { useFetchWithStatus } from "../hooks/useFetchWithStatus.js";
import { shortDateLabel } from "../utils/dates.js";
import LineupGrid from "./LineupGrid.jsx";
import { rosterIndex } from "../utils/rosterIndex.js";

// One team's forward lines and defense pairs from its last game (GET
// /teams/{team}/lines, worked out from NHL shift charts, ranked by time together). The fallback before
// NHL.com posts tonight's projected lineup, and the lines on team pages.
// `showTeam` puts the team's abbreviation in front of the game it's from.
function TeamLines({ abbrev, showTeam = true, roster }) {
  const { data, status } = useFetchWithStatus(`${API_BASE}/teams/${abbrev}/lines`);
  // Headshots and numbers; the lines still show (names only) without it.
  const { data: fetchedRoster } = useFetchWithStatus(roster ? null : `${API_BASE}/teams/${abbrev}/roster`);
  if (status === "error") return <p className="preview-note">Couldn&apos;t load {abbrev}&apos;s lines.</p>;
  if (!data) return <p className="preview-note">Loading…</p>;
  if (!data.game || (!data.lines?.length && !data.pairs?.length)) return <p className="preview-note">No {abbrev} lines yet this season.</p>;
  const { date, opponent, home } = data.game;
  const index = rosterIndex(roster ?? fetchedRoster);
  const linkState = roster ? { from: "roster", teamAbbrev: abbrev, view: "lines" } : undefined;
  // Alphabetize within each unit, including older responses sorted by roster role.
  const lines = (groups) => (groups ?? []).map((g) => ({
    minutes: g.minutes,
    players: g.players.map((name, i) => ({ name, player: index.byId(g.player_ids?.[i]), linkState }))
      .sort((a, b) => a.name.localeCompare(b.name, "en")),
  }));
  return (
    <div className="preview-lines-team">
      <h3>
        {showTeam && <>{abbrev} </>}
        <span className="muted">{showTeam ? "· " : ""}Last game: {shortDateLabel(date)} {home ? "vs" : "@"} {opponent}</span>
      </h3>
      <p className="preview-note">Even-strength minutes together · Names listed alphabetically within each group.</p>
      <LineupGrid combinations team={abbrev} forwards={lines(data.lines)} defense={lines(data.pairs)} />
    </div>
  );
}

export default TeamLines;
