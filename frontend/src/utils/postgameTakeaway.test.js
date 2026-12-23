import { buildTakeaway } from "./postgameTakeaway.js";
import {
  closeGame, closeShotMap, closeWinProbability, lopsidedGame, lopsidedShotMap,
} from "../test/postgameFixtures.js";

const item = (takeaway, id) => takeaway.evidence.find((e) => e.id === id);
const texts = (evidence) => evidence.facts.map((f) => `${f.kind}: ${f.text}`);

describe("buildTakeaway — close game (MTL 4 at MIN 3, OT)", () => {
  const takeaway = buildTakeaway({ game: closeGame, shotMap: closeShotMap, winProbability: closeWinProbability });

  it("says the score ran against the chances and names the goalie who made the difference", () => {
    expect(takeaway.verdict).toBe("against");
    expect(takeaway.headline).toBe(
      "MTL beat MIN 4–3 in overtime even though MIN had the better chances (4.25–2.10 in expected goals), and J. Fowler made the difference in net.",
    );
    expect(takeaway.notes).toEqual([]);
  });

  it("traces every number in the headline to an evidence line", () => {
    expect(texts(item(takeaway, "shots"))).toEqual(["record: Shots on goal: MTL 20, MIN 45."]);
    expect(texts(item(takeaway, "xg"))).toEqual([
      "model: Expected goals, empty-net attempts left out: MTL 2.10, MIN 4.25.",
      "record: Goals on those attempts: MTL 4, MIN 3.",
    ]);
    expect(item(takeaway, "xg").reading).toBe("The score ran against the chances: MIN created more, and MTL won anyway.");
    expect(texts(item(takeaway, "danger"))).toEqual([
      "model: High-danger chances (0.20 xG or more): MTL 2, MIN 6.",
      "record: Goals from those chances: MTL 2, MIN 2.",
    ]);
    const goalies = item(takeaway, "goalies");
    expect(texts(goalies)).toEqual([
      "record: J. Fowler (MTL): 42 saves on 45 shots, .933.",
      "record: J. Wallstedt (MIN): 16 saves on 20 shots, .800.",
    ]);
    expect(goalies.reading).toBe(
      "J. Fowler stopped about 1.3 more goals than the chances faced would predict. J. Wallstedt allowed about 1.9 more goals than the chances faced would predict.",
    );
  });

  it("picks the deciding plays and links each to its Game Center view", () => {
    const turning = item(takeaway, "turning");
    expect(texts(turning)).toEqual([
      "record: Game-winning goal: D. Larkin (MTL), OT 00:36 to make it MTL 4–3 MIN.",
      "model: Biggest swing: A. Newhook's goal for MTL at 3rd 6:33 moved MTL's chance to win from 45% to 68%.",
    ]);
    expect(turning.link).toEqual({ label: "Show this goal on the shot map", search: "?view=shots&shot=1025", hash: "#shot-map" });
    expect(item(takeaway, "xg").link).toEqual({ label: "See the danger map", search: "?view=danger&en=off", hash: "#shot-map" });
    expect(item(takeaway, "goalies").link.hash).toBe("#player-stats");
  });

  it("gives the same answer for the same data", () => {
    expect(buildTakeaway({ game: closeGame, shotMap: closeShotMap, winProbability: closeWinProbability })).toEqual(takeaway);
  });
});

describe("buildTakeaway — lopsided game (OTT 5 at CHI 2)", () => {
  const takeaway = buildTakeaway({ game: lopsidedGame, shotMap: lopsidedShotMap, winProbability: { available: false } });

  it("says the score matched the chances, with even shots and the empty-net goal set apart", () => {
    expect(takeaway.verdict).toBe("matched");
    expect(takeaway.headline).toBe("OTT beat CHI 5–2, and the chances backed it: OTT led 3.41–1.95 in expected goals.");
    expect(texts(item(takeaway, "shots"))).toEqual(["record: Shots on goal: OTT 28, CHI 29."]);
    expect(texts(item(takeaway, "xg"))[1]).toBe("record: Goals on those attempts: OTT 4, CHI 2 (plus OTT 1 empty-net goal).");
  });

  it("omits goalie and swing readings it has no evidence for", () => {
    expect(item(takeaway, "goalies").reading).toBeNull();
    const turning = item(takeaway, "turning");
    expect(texts(turning)).toEqual(["record: Game-winning goal: M. Amadio (OTT), 2nd 18:15 to make it OTT 3–0 CHI."]);
    expect(turning.link.search).toBe("?view=shots&shot=2611509");
  });
});

describe("buildTakeaway — unavailable or incomplete data", () => {
  it("falls back to the box score and says what it can't judge when the shot map is unavailable", () => {
    const takeaway = buildTakeaway({ game: closeGame, shotMap: { available: false }, winProbability: null });
    expect(takeaway.verdict).toBeNull();
    expect(takeaway.headline).toBe("MTL beat MIN 4–3 in overtime, despite being outshot 45–20.");
    expect(takeaway.evidence.map((e) => e.id)).toEqual(["shots", "goalies", "turning"]);
    expect(item(takeaway, "goalies").reading).toBeNull();
    // Without a located shot to show, the winning goal links to the scoring summary.
    expect(item(takeaway, "turning").link.hash).toBe("#scoring");
    expect(takeaway.notes).toEqual([
      "Shot locations and expected goals are unavailable for this game, so this takeaway doesn't judge whether the score reflected the chances.",
    ]);
  });

  it("keeps the xG numbers but drops every verdict when a goal has no shot location", () => {
    const shotMap = { ...closeShotMap, shots: closeShotMap.shots.filter((shot) => shot.id !== 1025) };
    const takeaway = buildTakeaway({ game: closeGame, shotMap, winProbability: null });
    expect(takeaway.verdict).toBeNull();
    expect(item(takeaway, "xg").reading).toBeNull();
    expect(item(takeaway, "goalies").reading).toBeNull();
    expect(takeaway.headline).toBe("MTL beat MIN 4–3 in overtime, despite being outshot 45–20.");
    expect(takeaway.notes[0]).toMatch(/^1 goal has no recorded shot location/);
    // The winning goal is no longer on the map, so its link falls back.
    expect(item(takeaway, "turning").link.hash).toBe("#scoring");
  });

  it("works from the score alone when everything else is missing", () => {
    const bare = { id: 1, gameState: "FINAL", awayTeam: { abbrev: "AAA", score: 2 }, homeTeam: { abbrev: "BBB", score: 1 } };
    const takeaway = buildTakeaway({ game: bare, shotMap: null, winProbability: null });
    expect(takeaway.headline).toBe("AAA beat BBB 2–1.");
    expect(takeaway.evidence).toEqual([]);
    expect(takeaway.notes).toHaveLength(3);
  });

  it("names a shootout without inventing a game-winning goal", () => {
    const game = { ...lopsidedGame, gameOutcome: { lastPeriodType: "SO" }, awayTeam: { ...lopsidedGame.awayTeam, score: 3 }, homeTeam: { ...lopsidedGame.homeTeam, score: 2 } };
    const takeaway = buildTakeaway({ game, shotMap: null, winProbability: null });
    expect(takeaway.headline).toBe("OTT beat CHI 3–2 in a shootout.");
    expect(texts(item(takeaway, "turning"))).toEqual(["record: Tied after overtime; OTT won the shootout."]);
  });

  it("returns nothing for a game that isn't final or has no winner", () => {
    expect(buildTakeaway({ game: { ...closeGame, gameState: "LIVE" } })).toBeNull();
    expect(buildTakeaway({ game: { ...closeGame, homeTeam: { ...closeGame.homeTeam, score: 4 } } })).toBeNull();
    expect(buildTakeaway({ game: { ...closeGame, awayTeam: { abbrev: "MTL" } } })).toBeNull();
    expect(buildTakeaway({})).toBeNull();
  });
});
