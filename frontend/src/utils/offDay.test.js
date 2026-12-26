import { featuredFinal, featuredNext, followedNext, upcomingGames, lastGameDay, listedGames, nextGameDay, seasonPhase } from "./offDay.js";

const cal = (days, season_start = "2026-10-07", season_end = "2027-06-20") => ({
  season_start, season_end, days: days.map(([date, games]) => ({ date, games })),
});
const g = (id, away, home, extra = {}) => ({
  id, gameState: "FUT", startTimeUTC: `2026-12-27T${String(17 + id).padStart(2, "0")}:00:00Z`,
  awayTeam: { abbrev: away }, homeTeam: { abbrev: home }, ...extra,
});

// A fixed clock, injected: these games start 18:00-23:00Z the same day.
const NOW = Date.parse("2026-12-27T12:00:00Z");

describe("offDay helpers", () => {
  it("finds the next and last listed game days across months", () => {
    const dec = cal([["2026-12-23", 13], ["2026-12-27", 9]]);
    const jan = cal([["2027-01-02", 4]]);
    expect(nextGameDay("2026-12-25", [dec])).toBe("2026-12-27");
    expect(nextGameDay("2026-12-28", [dec, jan])).toBe("2027-01-02");
    expect(lastGameDay("2026-12-25", [dec])).toBe("2026-12-23");
    expect(lastGameDay("2026-12-20", [dec])).toBeNull();
    expect(nextGameDay("2026-12-25", [null, { days: "bad" }])).toBeNull();
  });

  it("reads the calendar's count for the day and the season bounds", () => {
    const dec = cal([["2026-12-25", 2]]);
    expect(listedGames("2026-12-25", dec)).toBe(2);
    expect(listedGames("2026-12-24", dec)).toBe(0);
    expect(seasonPhase("2026-09-01", dec)).toBe("before");
    expect(seasonPhase("2027-07-01", dec)).toBe("after");
    expect(seasonPhase("2026-12-25", dec)).toBe("in");
    expect(seasonPhase("2026-12-25", { days: [] })).toBe("unknown");
  });

  it("features the earliest playable start, never a later favorite", () => {
    const games = [g(3, "PIT", "WSH"), g(1, "BUF", "NJD"), g(2, "BOS", "TOR")];
    expect(featuredNext(games, NOW).id).toBe(1);
    expect(followedNext(games, ["WSH"], NOW).id).toBe(3);
    expect(followedNext(games, ["SEA"], NOW)).toBeNull();
    expect(featuredNext([], NOW)).toBeNull();
  });

  it("never offers a final, live, postponed, cancelled, suspended or untimed game as next", () => {
    const done = [
      g(1, "BUF", "NJD", { gameState: "OFF" }),
      g(2, "BOS", "TOR", { gameState: "LIVE" }),
      g(3, "PIT", "WSH", { gameScheduleState: "PPD" }),
      g(4, "EDM", "VAN", { gameScheduleState: "CNCL" }),
      g(5, "CHI", "STL", { gameScheduleState: "SUSP" }),
      g(6, "UTA", "SEA", { startTimeUTC: null }),
    ];
    expect(upcomingGames(done, NOW)).toEqual([]);
    expect(featuredNext(done, NOW)).toBeNull();
  });

  it("needs an explicit FUT/PRE state and a start still ahead of now", () => {
    const stale = g(1, "BUF", "NJD", { startTimeUTC: "2026-12-27T11:00:00Z" }); // FUT, but already past
    const unknown = g(2, "BOS", "TOR", { gameState: "TBD" });                     // phase() reads it as upcoming
    const missing = g(3, "PIT", "WSH", { gameState: undefined });
    const pre = g(4, "MIN", "WPG", { gameState: "PRE" });                        // future PRE counts
    expect(upcomingGames([stale, unknown, missing], NOW)).toEqual([]);
    expect(featuredNext([stale, unknown, missing, pre], NOW).id).toBe(4);
    expect(featuredNext([pre], Date.parse(pre.startTimeUTC))).toBeNull(); // starting now is not "next"
    expect(followedNext([stale, pre], ["BUF"], NOW)).toBeNull();
  });

  it("features only decided finals with scores", () => {
    const games = [
      g(1, "BUF", "NJD", { gameState: "OFF", awayTeam: { abbrev: "BUF", score: 1 }, homeTeam: { abbrev: "NJD", score: 3 } }),
      g(2, "BOS", "TOR", { gameState: "OFF", awayTeam: { abbrev: "BOS", score: 2 }, homeTeam: { abbrev: "TOR", score: 4 } }),
      g(3, "PIT", "WSH", { gameScheduleState: "PPD" }),
    ];
    expect(featuredFinal(games).id).toBe(2);
    expect(featuredFinal(games, ["BUF"]).id).toBe(1);
    expect(featuredFinal(games, ["PIT"]).id).toBe(2);
    expect(featuredFinal([games[2]])).toBeNull();
  });
});
