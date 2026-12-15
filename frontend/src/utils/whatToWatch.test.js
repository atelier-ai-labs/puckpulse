import { describe, it, expect } from "vitest";
import { MAX_WORDS, starterStatus, whatToWatch, wordCount } from "./whatToWatch.js";

const TEAMS = { away: "PIT", home: "COL" };
const form = (xg_pct, games = 10) => ({ games, xg_pct, goals_for: 30, goals_against: 25, xg_for: 28.4, xg_against: 23.1,
                                        scoring_vs_xg: 1.6, allowing_vs_xg: 1.9 });
const travel = (rest_days, extra = {}) => ({ rest_days, last_game: "2026-11-24", last_home: false, last_opponent: "UTA",
                                             miles: 371, road_trip_game: 2, ...extra });

describe("whatToWatch", () => {
  it("leads with rest when one team is on a back-to-back and the other is rested", () => {
    const board = { b2b: { away: true, home: false }, travel: { away: travel(0), home: travel(2, { last_home: true, last_opponent: "DAL" }) },
                    form: { away: form(0.5), home: form(0.51) } };
    const insight = whatToWatch(board, TEAMS);
    expect(insight.text).toBe("PIT plays its second game in two nights, while COL has had 2 days of rest. Watch the legs late.");
    expect(wordCount(insight.text)).toBeLessThanOrEqual(MAX_WORDS);
    const [rest] = insight.evidence;
    expect(rest.label).toBe("Rest");
    expect(rest.window).toMatch(/Days since each team's last game/);
    expect(rest.rows.map((r) => `${r.team} ${r.value}`)).toEqual(["PIT 2nd night of a back-to-back", "COL 2 days of rest"]);
    expect(rest.rows[1].note).toMatch(/vs DAL/);
  });

  it("falls back to a clear gap in recent chances, with its window", () => {
    const board = { travel: { away: travel(1), home: travel(1) }, form: { away: form(0.46), home: form(0.55) } };
    const insight = whatToWatch(board, TEAMS);
    expect(insight.text).toBe("COL has created 55% of the expected goals over its last 10 games; PIT 46%. Can PIT close that gap?");
    expect(wordCount(insight.text)).toBeLessThanOrEqual(MAX_WORDS);
    expect(insight.evidence[0].window).toBe("Each team's last 10 games (all situations, within the past 60 days).");
    expect(insight.evidence[0].rows[0].value).toBe("46% of expected goals · goals 30–25");
  });

  it("states each team's actual sample size when recent-form windows differ", () => {
    const board = { travel: { away: travel(1), home: travel(1) }, form: { away: form(0.46, 8), home: form(0.55, 12) } };
    const insight = whatToWatch(board, TEAMS);
    expect(insight.text).toBe("COL created 55% of expected goals in its last 12 games; PIT 46% in 8. Can PIT close the gap?");
    expect(insight.text).toContain("12 games");
    expect(insight.text).toContain("in 8");
    expect(wordCount(insight.text)).toBeLessThanOrEqual(MAX_WORDS);
  });

  it("uses the goalie matchup when that's the only strong fact, and labels projected vs confirmed", () => {
    const board = {
      form: { away: form(0.5), home: form(0.52) },
      reported_starters: { away: { name: "Tristan Jarry", status: "confirmed" }, home: null },
      goalies: { home: [{ name: "Mackenzie Blackwood", prob: 0.81 }] },
    };
    const insight = whatToWatch(board, TEAMS);
    expect(insight.text).toBe("In net: Jarry for PIT against Blackwood for COL (not all confirmed yet).");
    const net = insight.evidence.find((f) => f.label === "In net");
    expect(net.rows).toEqual([
      { team: "PIT", value: "Jarry · Confirmed", note: "beat reporters via RotoWire" },
      { team: "COL", value: "Blackwood · Projected", note: "PuckPulse projection, 81% to start" },
    ]);
  });

  it("adds known starters to any breakdown, never as confirmed unless reported so", () => {
    const board = { b2b: { away: true }, travel: { home: travel(3) }, nhl_starters: { away: "Arturs Silovs", home: null },
                    reported_starters: { home: { name: "Scott Wedgewood", status: "expected" } } };
    const net = whatToWatch(board, TEAMS).evidence.find((f) => f.label === "In net");
    expect(net.rows.map((r) => r.value)).toEqual(["Silovs · Projected", "Wedgewood · Projected"]);
    expect(starterStatus(board, "home").source).toMatch(/expected/);
  });

  it("hides the insight when no fact is strong enough, rather than inventing one", () => {
    expect(whatToWatch(null, TEAMS)).toBeNull();
    expect(whatToWatch({}, TEAMS)).toBeNull();
    // Close form, both rested, no starters known.
    expect(whatToWatch({ travel: { away: travel(1), home: travel(2) }, form: { away: form(0.5), home: form(0.52) } }, TEAMS)).toBeNull();
    // Too few games, or no expected goals yet, isn't form.
    expect(whatToWatch({ form: { away: form(0.3, 2), home: form(0.7, 2) } }, TEAMS)).toBeNull();
    expect(whatToWatch({ form: { away: form(null), home: form(0.7) } }, TEAMS)).toBeNull();
    // A back-to-back with the other team's rest unknown says nothing about rest.
    expect(whatToWatch({ b2b: { away: true }, travel: { away: travel(0), home: null } }, TEAMS)).toBeNull();
  });

  it("never mentions odds or picks", () => {
    const board = { b2b: { away: true }, travel: { away: travel(0), home: travel(2) },
                    odds_move: { open: { home_prob: 0.58, home_line: -140, away_line: 120 } } };
    const insight = whatToWatch(board, TEAMS);
    expect(JSON.stringify(insight)).not.toMatch(/odds|bet|pick|line|\+120|−140/i);
  });
});
