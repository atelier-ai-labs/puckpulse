// PuckPulse's pregame win chance as one bar (PP-016). `chance` is the
// scoreboard's prediction (pregameChance from the season-sim inputs), not the
// live/final /games/{id}/win-probability route. Nothing renders until a
// prediction exists, so the bar never shows a false 0%.
export default function PregameWinBar({ away, home, chance }) {
  if (chance?.home == null || Number.isNaN(chance.home)) return null;
  const homePct = Math.round(chance.home * 100);
  const awayPct = 100 - homePct;
  return (
    <figure className="pregame-bar" aria-label={`PuckPulse win chance: ${away} ${awayPct}%, ${home} ${homePct}%`}>
      <figcaption className="pregame-bar-title">PuckPulse win chance</figcaption>
      <div className="pregame-bar-labels" aria-hidden="true">
        <span><strong>{away}</strong> {awayPct}%</span>
        <span>{homePct}% <strong>{home}</strong></span>
      </div>
      <div className="pregame-bar-track" aria-hidden="true">
        <span className="pregame-bar-away" style={{ width: `${awayPct}%` }} />
        <span className="pregame-bar-home" style={{ width: `${homePct}%` }} />
      </div>
      <p className="pregame-bar-note">From PuckPulse&apos;s team ratings, before puck drop. A chance, not a pick.</p>
    </figure>
  );
}
