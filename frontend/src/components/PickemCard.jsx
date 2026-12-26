import { Link } from "react-router-dom";
import { API_BASE } from "../config.js";
import { useFetchWithStatus } from "../hooks/useFetchWithStatus.js";
import { usePulse } from "../hooks/usePulse.js";
import { useSchedule } from "../hooks/useSchedule.js";
import { shortDateLabel } from "../utils/dates.js";
import { ordinal } from "../utils/ordinal.js";
import { outcomeText, record, slate } from "../utils/pickem.js";

// The Scores page's way into Beat the Pulse: tonight's progress (or
// PuckPulse's record, before you join), your head-to-head streak and the top
// of the leaderboard. Reads the same saved picks as My Team, Explore and the
// Pick'em page (usePulse). Sits below the date bar; hidden on days without games.
export default function PickemCard() {
  // The shared schedule subscription: no extra request for today's games.
  const { games: scheduleGames } = useSchedule(null);
  const { data: board } = useFetchWithStatus(`${API_BASE}/pickem/leaderboard`);
  const pulse = usePulse();
  const me = pulse.me;

  const { eligible, open: games, picked } = slate(scheduleGames, me);
  if (eligible.length === 0 || (!me && games.length === 0)) return null;
  const open = games;
  const players = board?.players || [];
  const rank = me ? players.findIndex((p) => p.name === me.name) : -1;
  const pp = board?.puckpulse;
  const paired = me?.paired;
  const last = paired?.last_night;

  const rankText = rank >= 0 ? `${ordinal(rank + 1)} of ${players.length}` : null;
  let headline, detail, cta;
  if (!me) {
    headline = "Beat the Pulse";
    detail = <>Pick {games.length === 1 ? "the 1 game" : `${games.length} games`} still to start{pp?.graded ? <> · <span className="nowrap">PuckPulse is {pp.correct}-{pp.graded - pp.correct}</span></> : null}</>;
    cta = "Play";
  } else if (open.length > 0) {
    headline = picked === games.length ? "You're all set tonight" : `${picked} of ${games.length} picked`;
    detail = rankText ? <>You&apos;re {rankText} on the leaderboard</> : <>Results post minutes after each final</>;
    cta = picked >= games.length ? "Leaderboard" : picked > 0 ? "Finish picks" : "Make picks";
  } else {
    headline = record(me.record.correct, me.record.graded);
    detail = rankText ? <>You&apos;re {rankText} on the leaderboard</> : <>Tonight&apos;s picks are locked</>;
    cta = "Leaderboard";
  }
  const leaders = players.slice(0, 3);
  const pulseLine = last ? (
    <span className="pickem-promo-pulse pp-num">
      {shortDateLabel(last.date)}: you {outcomeText(last.outcome)} {last.you}–{last.puckpulse} vs the Pulse
      {paired.streak.current > 0 ? ` · ${paired.streak.current}-night streak` : ""}
    </span>
  ) : null;

  return (
    <Link className="pickem-promo pickem-promo-compact" to="/pickem">
      <span className="pickem-promo-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1.5" /></svg>
      </span>
      <span className="pickem-promo-body">
        <span className="pickem-promo-eyebrow">Pick&apos;em</span>
        <strong className="pickem-promo-headline">{headline}</strong>
        <span className="pickem-promo-detail">{detail}</span>
        {pulseLine}
        {me && open.length > 0 && (
          <span className="pickem-promo-progress" role="progressbar" aria-label="Tonight's picks"
                aria-valuemin={0} aria-valuemax={games.length} aria-valuenow={picked}>
            <span style={{ width: `${(100 * picked) / games.length}%` }} />
          </span>
        )}
        {leaders.length > 0 && (
          <span className="pickem-promo-leaders" aria-label="Leaderboard top three">
            {leaders.map((p, i) => (
              <span key={p.name} className="pickem-promo-leader">
                <span className={`pickem-medal pickem-medal-${i + 1}`}>{i + 1}</span>{p.name} <b>{p.correct}</b>
              </span>
            ))}
          </span>
        )}
      </span>
      <span className="pickem-promo-cta">{cta} ›</span>
    </Link>
  );
}
