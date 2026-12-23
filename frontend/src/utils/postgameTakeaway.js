// PP-020: one concise answer to "what decided this game, and did the score
// reflect the chances?" for a finished game, with the evidence behind it.
// Deterministic, and built only from data Game Center already shows:
//   - the box score (GET /games/{id}/boxscore): score, shots on goal, goalies,
//     scoring summary;
//   - the shot map (GET /games/{id}/shot-map): NHL play-by-play shot rows with
//     PuckPulse xG;
//   - the win-probability curve (GET /games/{id}/win-probability).
// Every evidence line is tagged as NHL record (counted from the official
// feed) or PuckPulse model (an estimate), and every interpretation is kept
// apart as a "reading". A claim whose data is missing or incomplete is left
// out rather than guessed. No model call, no odds and no betting advice.

// Over a full game, an expected-goals gap (empty-net attempts left out)
// smaller than this is treated as even chances.
export const EVEN_XG = 0.5;
// An unblocked attempt at or above this xG counts as a high-danger chance.
// The same line as HIGH_DANGER_XG in backend/ingest_xg.py.
export const HIGH_DANGER_XG = 0.2;
// A goalie's goals saved above (or below) expected is named only past this.
export const GOALIE_STANDOUT = 1.0;
// A shots-on-goal lead smaller than this isn't named in the headline.
export const SHOT_GAP = 3;

const FINAL_STATES = new Set(["FINAL", "OFF"]);
const SIDES = ["away", "home"];
const other = (side) => (side === "home" ? "away" : "home");
const xg = (value) => value.toFixed(2);
const pct = (p) => `${Math.round(p * 100)}%`;
const savePct = (saves, against) => (saves / against).toFixed(3).replace(/^0/, "");
const isCount = (value) => Number.isInteger(value) && value >= 0;
const nameOf = (value) => (typeof value === "string" ? value : value?.default) || "";
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

export function periodLabel(number) {
  if (number <= 3) return ["1st", "2nd", "3rd"][number - 1];
  return number === 4 ? "OT" : `${number - 3}OT`;
}

// "07:13" in period 2 -> 1633 game seconds, as backend/win_probability.py
// counts them (20-minute periods; the first overtime starts at 3600 in both
// the regular season and the playoffs).
function gameSecond(period, time) {
  const match = /^(\d+):(\d{2})$/.exec(time || "");
  if (!match || !period) return null;
  return (period - 1) * 1200 + Number(match[1]) * 60 + Number(match[2]);
}

function clockLabel(second) {
  const period = Math.floor(second / 1200) + 1;
  const into = second - (period - 1) * 1200;
  return `${periodLabel(period)} ${Math.floor(into / 60)}:${String(into % 60).padStart(2, "0")}`;
}

// Shots on goal from the box score's team stats, else its per-period counts.
function shotsOnGoal(game) {
  const sog = (game.teamGameStats || []).find((stat) => stat.category === "sog");
  if (sog && isCount(sog.awayValue) && isCount(sog.homeValue)) return { away: sog.awayValue, home: sog.homeValue };
  const periods = game.shotsByPeriod || [];
  if (!periods.length || !periods.every((p) => isCount(p.away) && isCount(p.home))) return null;
  return {
    away: periods.reduce((sum, p) => sum + p.away, 0),
    home: periods.reduce((sum, p) => sum + p.home, 0),
  };
}

// Goals scored in play: a shootout win adds one to the winner's score.
function playGoals(game, winner, shootout) {
  return Object.fromEntries(SIDES.map((side) => [
    side, game[`${side}Team`].score - (shootout && side === winner ? 1 : 0),
  ]));
}

// xG, high-danger chances and goals per side from the shot-map rows, with
// empty-net attempts left out (no goalie to beat). `complete` is false when
// some goals scored in play have no recorded location, so these totals
// would undercount them.
function chanceTotals(rows, goals) {
  const totals = Object.fromEntries(SIDES.map((side) => {
    const mine = rows.filter((shot) => shot.team === side);
    const chances = mine.filter((shot) => shot.strength !== "EN");
    const danger = chances.filter((shot) => shot.xg >= HIGH_DANGER_XG);
    return [side, {
      xg: chances.reduce((sum, shot) => sum + shot.xg, 0),
      goals: chances.filter((shot) => shot.goal).length,
      emptyNetGoals: mine.filter((shot) => shot.goal && shot.strength === "EN").length,
      located: mine.filter((shot) => shot.goal).length,
      danger: danger.length,
      dangerGoals: danger.filter((shot) => shot.goal).length,
    }];
  }));
  const missing = SIDES.reduce((sum, side) => sum + Math.max(0, goals[side] - totals[side].located), 0);
  const extra = SIDES.some((side) => totals[side].located > goals[side]);
  return { ...totals, complete: missing === 0 && !extra, missing };
}

// The goalies who played (the backup is listed with 00:00 when he didn't).
function goaliesWhoPlayed(game, side) {
  const goalies = game.playerByGameStats?.[`${side}Team`]?.goalies;
  if (!Array.isArray(goalies)) return null;
  return goalies.filter((g) => g.toi && g.toi !== "00:00" && isCount(g.shotsAgainst) && isCount(g.saves));
}

// Each goal in the official scoring summary, in order, with its game second.
function scoringPlays(game, abbrevs) {
  return (game.summary?.scoring || []).flatMap((period) => {
    const number = period.periodDescriptor?.number;
    if (period.periodDescriptor?.periodType === "SO") return [];
    return (period.goals || []).map((goal) => {
      const abbrev = nameOf(goal.teamAbbrev);
      const side = abbrev === abbrevs.away ? "away" : abbrev === abbrevs.home ? "home" : null;
      return {
        id: goal.eventId, side, period: number, time: goal.timeInPeriod,
        second: gameSecond(number, goal.timeInPeriod), scorer: nameOf(goal.name),
        awayScore: goal.awayScore, homeScore: goal.homeScore, emptyNet: goal.goalModifier === "empty-net",
      };
    });
  });
}

const shotLink = (label, params) => ({ label, search: `?${new URLSearchParams(params)}`, hash: "#shot-map" });

// buildTakeaway({game, shotMap, winProbability}) ->
//   {headline, verdict, evidence: [{id, title, facts: [{kind, text}], reading, link}], notes: [string]}
// or null when the game isn't final or has no winner yet. `shotMap` and
// `winProbability` are the raw API responses, or null when unavailable.
export function buildTakeaway({ game, shotMap, winProbability } = {}) {
  if (!game || !FINAL_STATES.has(game.gameState)) return null;
  const away = game.awayTeam;
  const home = game.homeTeam;
  if (!away?.abbrev || !home?.abbrev || !isCount(away.score) || !isCount(home.score) || away.score === home.score) return null;

  const abbrevs = { away: away.abbrev, home: home.abbrev };
  const winner = away.score > home.score ? "away" : "home";
  const loser = other(winner);
  const W = abbrevs[winner];
  const L = abbrevs[loser];
  const lastPeriod = game.gameOutcome?.lastPeriodType || game.periodDescriptor?.periodType;
  const shootout = lastPeriod === "SO";
  const decided = shootout ? " in a shootout" : lastPeriod === "OT" ? " in overtime" : "";
  const result = `${W} beat ${L} ${game[`${winner}Team`].score}–${game[`${loser}Team`].score}${decided}`;
  const goals = playGoals(game, winner, shootout);

  const evidence = [];
  const notes = [];

  // Shots on goal: NHL record.
  const sog = shotsOnGoal(game);
  if (sog) {
    evidence.push({
      id: "shots", title: "Shots",
      facts: [{ kind: "record", text: `Shots on goal: ${away.abbrev} ${sog.away}, ${home.abbrev} ${sog.home}.` }],
      reading: null,
      link: shotLink("See the shot map", { view: "shots" }),
    });
  } else {
    notes.push("Shots on goal aren't in the box score yet.");
  }

  // Danger and xG: PuckPulse model over the NHL shot locations.
  const rows = shotMap?.available && Array.isArray(shotMap.shots) ? shotMap.shots : null;
  const chances = rows?.length ? chanceTotals(rows, goals) : null;
  let verdict = null;
  if (chances) {
    evidence.push({
      id: "danger", title: "Danger",
      facts: [
        { kind: "model", text: `High-danger chances (${xg(HIGH_DANGER_XG)} xG or more): ${away.abbrev} ${chances.away.danger}, ${home.abbrev} ${chances.home.danger}.` },
        { kind: "record", text: `Goals from those chances: ${away.abbrev} ${chances.away.dangerGoals}, ${home.abbrev} ${chances.home.dangerGoals}.` },
      ],
      reading: null,
      link: shotLink("See the danger map", { view: "danger", en: "off" }),
    });

    const gap = chances[winner].xg - chances[loser].xg;
    if (chances.complete) verdict = gap >= EVEN_XG ? "matched" : gap <= -EVEN_XG ? "against" : "even";
    const emptyNet = SIDES.filter((side) => chances[side].emptyNetGoals)
      .map((side) => `${abbrevs[side]} ${plural(chances[side].emptyNetGoals, "empty-net goal")}`);
    const readings = {
      matched: `The score reflected the chances: ${W} created more than ${L}.`,
      against: `The score ran against the chances: ${L} created more, and ${W} won anyway.`,
      even: `The chances were close, so finishing and goaltending decided it.`,
    };
    evidence.push({
      id: "xg", title: "Expected goals (xG)",
      facts: [
        { kind: "model", text: `Expected goals, empty-net attempts left out: ${away.abbrev} ${xg(chances.away.xg)}, ${home.abbrev} ${xg(chances.home.xg)}.` },
        { kind: "record", text: `Goals on those attempts: ${away.abbrev} ${chances.away.goals}, ${home.abbrev} ${chances.home.goals}${emptyNet.length ? ` (plus ${emptyNet.join(" and ")})` : ""}.` },
      ],
      reading: verdict ? readings[verdict] : null,
      link: shotLink("See the danger map", { view: "danger", en: "off" }),
    });
    if (!chances.complete) {
      notes.push(chances.missing
        ? `${plural(chances.missing, "goal")} ${chances.missing === 1 ? "has" : "have"} no recorded shot location, so expected goals leave ${chances.missing === 1 ? "it" : "them"} out and this takeaway doesn't judge whether the score reflected the chances.`
        : "The shot locations don't match the final score yet, so this takeaway doesn't judge whether the score reflected the chances.");
    }
  } else {
    notes.push("Shot locations and expected goals are unavailable for this game, so this takeaway doesn't judge whether the score reflected the chances.");
  }

  // Goalies: saves are NHL record; goals saved above expected needs one
  // goalie per side for the whole game and complete shot locations.
  const goalieFacts = [];
  const goalieReadings = [];
  const standout = {};  // side -> {name, saved} for a goalie past GOALIE_STANDOUT
  for (const side of SIDES) {
    const played = goaliesWhoPlayed(game, side);
    if (!played?.length) continue;
    for (const g of played) {
      const line = g.shotsAgainst ? `, ${savePct(g.saves, g.shotsAgainst)}` : "";
      goalieFacts.push({ kind: "record", text: `${nameOf(g.name)} (${abbrevs[side]}): ${g.saves} saves on ${plural(g.shotsAgainst, "shot")}${line}.` });
    }
    if (played.length === 1 && chances?.complete) {
      const faced = chances[other(side)];
      const saved = faced.xg - faced.goals;
      if (Math.abs(saved) >= GOALIE_STANDOUT) {
        const name = nameOf(played[0].name);
        goalieReadings.push(saved > 0
          ? `${name} stopped about ${saved.toFixed(1)} more goals than the chances faced would predict.`
          : `${name} allowed about ${(-saved).toFixed(1)} more goals than the chances faced would predict.`);
        standout[side] = { name, saved };
      }
    }
  }
  // The winner's goalie, when they clearly outperformed the chances faced.
  const winnerKeeper = standout[winner]?.saved > 0 ? standout[winner].name : null;
  if (goalieFacts.length) {
    evidence.push({
      id: "goalies", title: "Goalies", facts: goalieFacts,
      reading: goalieReadings.join(" ") || null,
      link: { label: "See player stats", search: "", hash: "#player-stats" },
    });
  } else {
    notes.push("Goalie stats aren't in the box score yet.");
  }

  // Turning points: the game-winning goal (NHL record) and the biggest
  // win-probability swing (PuckPulse model), each linked to its play.
  const plays = scoringPlays(game, abbrevs);
  const located = new Set((rows || []).map((shot) => String(shot.id)));
  const playLink = (play) => (play?.id != null && located.has(String(play.id))
    ? shotLink("Show this goal on the shot map", { view: "shots", shot: String(play.id) })
    : { label: "See the scoring summary", search: "", hash: "#scoring" });
  const turning = { facts: [], reading: null, link: null };
  if (shootout) {
    turning.facts.push({ kind: "record", text: `Tied after overtime; ${W} won the shootout.` });
  } else {
    // Only when the summary lists every goal the winner scored in play.
    const theirs = plays.filter((play) => play.side === winner);
    const deciding = theirs.length === goals[winner] ? theirs[goals[loser]] : null;
    if (deciding?.scorer && deciding.time && deciding.period) {
      const at = deciding.awayScore != null ? ` to make it ${away.abbrev} ${deciding.awayScore}–${deciding.homeScore} ${home.abbrev}` : "";
      turning.facts.push({ kind: "record", text: `Game-winning goal: ${deciding.scorer} (${W}), ${periodLabel(deciding.period)} ${deciding.time}${at}.` });
      turning.link = playLink(deciding);
    }
  }
  const swing = winProbability?.available && winProbability.swing;
  if (swing && typeof swing.before === "number" && typeof swing.after === "number" && typeof swing.second === "number") {
    const side = swing.team === "home" ? "home" : "away";
    const mine = (p) => (side === "home" ? p : 1 - p);
    const play = plays.find((g) => g.second === swing.second && g.side === side);
    const who = swing.scorer || play?.scorer;
    turning.facts.push({
      kind: "model",
      text: `Biggest swing: ${who ? `${who}'s goal` : "a goal"} for ${abbrevs[side]} at ${clockLabel(swing.second)} moved ${abbrevs[side]}'s chance to win from ${pct(mine(swing.before))} to ${pct(mine(swing.after))}.`,
    });
    if (side === loser) turning.reading = `${L}'s biggest moment didn't hold.`;
    if (!turning.link) turning.link = { label: "See win probability", search: "", hash: "#win-probability" };
  }
  if (turning.facts.length) {
    evidence.push({ id: "turning", title: "Turning points", ...turning, link: turning.link || { label: "See the scoring summary", search: "", hash: "#scoring" } });
  }

  // The headline: one sentence, our reading of the evidence above.
  const xgPair = (side) => `${xg(chances[side].xg)}–${xg(chances[other(side)].xg)} in expected goals`;
  let headline;
  if (verdict === "matched") {
    headline = `${result}, and the chances backed it: ${W} led ${xgPair(winner)}.`;
  } else if (verdict === "against") {
    const keeper = winnerKeeper ? `, and ${winnerKeeper} made the difference in net` : "";
    headline = `${result} even though ${L} had the better chances (${xgPair(loser)})${keeper}.`;
  } else if (verdict === "even") {
    const keeper = winnerKeeper ? `; ${winnerKeeper} stood out in net` : "";
    headline = `${result} in a game of even chances (${W} ${xg(chances[winner].xg)}, ${L} ${xg(chances[loser].xg)} in expected goals)${keeper}.`;
  } else if (sog && Math.abs(sog[winner] - sog[loser]) >= SHOT_GAP) {
    const outshot = sog[winner] > sog[loser] ? `outshooting ${L} ${sog[winner]}–${sog[loser]}` : `despite being outshot ${sog[loser]}–${sog[winner]}`;
    headline = `${result}, ${outshot}.`;
  } else {
    headline = `${result}.`;
  }

  return { headline, verdict, evidence, notes };
}
