import { API_BASE } from "../config.js";
import { useFetchWithStatus } from "../hooks/useFetchWithStatus.js";
import { shortDateLabel } from "../utils/dates.js";
import LineupGrid from "./LineupGrid.jsx";
import { rosterIndex } from "../utils/rosterIndex.js";

// Shift charts identify the unit and its minutes. Only an exact match to
// that game's projected unit supplies the left-to-right skating positions.
function orderUnits(groups, projection, index, size, linkState) {
  const units = (projection ?? []).filter((names) => names.length === size)
    .map((names) => names.map((name) => index.byFullName(name)?.player_id));
  return (groups ?? []).map((g) => {
    const members = g.players.map((name, i) => ({
      name, player: index.byId(g.player_ids?.[i]), linkState,
    }));
    const byId = new Map(members.map((p) => [p.player?.player_id, p]));
    const matches = units.filter((ids) => members.length === size && new Set(ids).size === size &&
      ids.every((id) => id != null && byId.has(id)));
    const ordered = matches.length === 1;
    return {
      minutes: g.minutes,
      ordered,
      players: ordered ? matches[0].map((id) => byId.get(id)) : members.sort((a, b) => a.name.localeCompare(b.name, "en")),
    };
  });
}

function TeamLines({ abbrev, showTeam = true, roster }) {
  const { data, status } = useFetchWithStatus(`${API_BASE}/teams/${abbrev}/lines`);
  // Headshots and numbers; the lines still show (names only) without it.
  const { data: fetchedRoster } = useFetchWithStatus(roster ? null : `${API_BASE}/teams/${abbrev}/roster`);
  const gameId = data?.game?.id;
  const { data: lineup } = useFetchWithStatus(gameId ? `${API_BASE}/games/${gameId}/lineup` : null);
  if (status === "error") return <p className="preview-note">Couldn&apos;t load {abbrev}&apos;s lines.</p>;
  if (!data) return <p className="preview-note">Loading…</p>;
  if (!data.game || (!data.lines?.length && !data.pairs?.length)) return <p className="preview-note">No {abbrev} lines yet this season.</p>;
  const { date, opponent, home } = data.game;
  const index = rosterIndex(roster ?? fetchedRoster);
  const linkState = roster ? { from: "roster", teamAbbrev: abbrev, view: "lines" } : undefined;
  const side = home ? "home" : "away";
  const projection = lineup?.available && lineup[side]?.abbrev === abbrev ? lineup[side] : null;
  const forwards = orderUnits(data.lines, projection?.forwards, index, 3, linkState);
  const defense = orderUnits(data.pairs, projection?.defense, index, 2, linkState);
  const units = [...forwards, ...defense];
  const matched = units.some((unit) => unit.ordered);
  return (
    <div className="preview-lines-team">
      <h3>
        {showTeam && <>{abbrev} </>}
        <span className="muted">{showTeam ? "· " : ""}Last game: {shortDateLabel(date)} {home ? "vs" : "@"} {opponent}</span>
      </h3>
      <p className="preview-note">
        Even-strength minutes together · {matched ? "Positions from NHL.com’s projected lineup." : "Positions unavailable."}
        {matched && units.some((unit) => !unit.ordered) && " Unmatched groups are listed without positions."}
      </p>
      <LineupGrid combinations team={abbrev} forwards={forwards} defense={defense} />
    </div>
  );
}

export default TeamLines;
