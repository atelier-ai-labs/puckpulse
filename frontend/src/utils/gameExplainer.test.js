import { explainMap, explainWinProbability, mapTotals, MIN_ATTEMPTS } from "./gameExplainer.js";
import { replayShotMap } from "../test/replayShotMap.js";

const teams = { away: "NJD", home: "BUF" };
const explain = (filters, context = {}) => explainMap(replayShotMap.shots, filters, { teams, ...context });

describe("explainMap on the replay fixture", () => {
  it("gives the same explanation for the same data", () => {
    const first = explain({ period: 0 });
    const copy = structuredClone(replayShotMap.shots);
    expect(explainMap(copy, { period: 0 }, { teams })).toEqual(first);
    expect(explain({ period: 0 })).toEqual(first);
  });

  it("names the shots-versus-chance-quality contrast for the whole game", () => {
    expect(explain({}).text).toBe(
      "Over the game, NJD had more shots on goal (20–14), but BUF had the more dangerous chances: 2.44 expected goals to 1.66.",
    );
  });

  it("follows the selected period", () => {
    expect(explain({ period: 1 }).text).toBe(
      "In the 1st, NJD had more shots on goal (9–5), but BUF had the more dangerous chances: 0.95 expected goals to 0.42.",
    );
    expect(explain({ period: 2 }).text).toBe(
      "In the 2nd, NJD led in shots on goal (7–3) and in chance quality (1.00 expected goals to 0.19).",
    );
    expect(explain({ period: 2 }).filters).toBe("2nd period only · All shots on goal");
  });

  it("leads with chance quality on the danger map and follows the empty-net filter", () => {
    expect(explain({ danger: true }).text).toBe(
      "Over the game, BUF had the more dangerous chances (2.44 expected goals to 1.66), even though NJD had more shots on goal (20–14).",
    );
    expect(explain({ danger: true }).guide).toMatch(/weighted by its expected goals/);
    const noEmptyNet = explain({ danger: true, excludeEmpty: true });
    expect(noEmptyNet.text).toBe(
      "Over the game, chance quality was close: NJD 1.66 expected goals, BUF 1.54 with empty-net attempts left out.",
    );
    expect(noEmptyNet.filters).toBe("All periods · Empty-net attempts excluded");
    expect(noEmptyNet.facts.find((f) => f.label === "Expected goals (xG)")).toEqual(
      { label: "Expected goals (xG)", away: "1.66", home: "1.54" },
    );
    // The shot map doesn't filter empty nets, so neither does its explanation.
    expect(explain({ excludeEmpty: true })).toEqual(explain({}));
  });

  it("speaks in the present while live and marks the current period", () => {
    const live = { live: true, currentPeriod: 2 };
    expect(explain({}, live).text).toMatch(/^So far, NJD has more shots on goal \(20–14\), but BUF has had/);
    expect(explain({ period: 2 }, live).text).toMatch(/^In the 2nd so far, NJD leads/);
    expect(explain({ period: 1 }, live).text).toMatch(/^In the 1st, NJD has more/);
  });

  it("says it's too early when there are too few attempts", () => {
    const few = replayShotMap.shots.slice(0, MIN_ATTEMPTS - 1);
    expect(explainMap(few, {}, { teams, live: true }).text).toBe(
      "So far, there are only 5 unblocked attempts: too few to say who had the better chances.",
    );
  });

  it("counts shots on goal, attempts, xG and goals for each side", () => {
    const totals = mapTotals(replayShotMap.shots, { period: 3, danger: true });
    expect(totals.home).toMatchObject({ shots: 6, attempts: 6, goals: 1 });
    expect(totals.home.xg).toBeCloseTo(1.3);
    expect(totals.away).toMatchObject({ shots: 4, attempts: 4, goals: 0 });
  });
});

describe("explainWinProbability", () => {
  const curve = {
    available: true, pregame: 0.6,
    points: [[0, 0.6], [1500, 0.4], [2400, 0.35]],
    swing: { second: 1500, team: "away", scorer: "N. Hischier" },
  };

  it("describes a live curve without advice", () => {
    const result = explainWinProbability(curve, { away: "NJD", home: "BUF" });
    expect(result.text).toBe(
      "Before puck drop, PuckPulse's model gave BUF a 60% chance to win. The model now gives NJD 65%. The biggest swing was N. Hischier's goal for NJD.",
    );
    expect(result.text).not.toMatch(/bet|odds|pick/i);
    expect(result.guide).toMatch(/above 50% favors BUF, below favors NJD/);
  });

  it("names the winner once final, and nothing when unavailable", () => {
    expect(explainWinProbability(curve, { away: "NJD", home: "BUF", final: true, winner: "BUF" }).text)
      .toMatch(/BUF won, as favored\./);
    expect(explainWinProbability(curve, { away: "NJD", home: "BUF", final: true, winner: "NJD" }).text)
      .toMatch(/NJD won\. The biggest/);
    expect(explainWinProbability({ available: false }, { away: "NJD", home: "BUF" })).toBeNull();
  });
});
