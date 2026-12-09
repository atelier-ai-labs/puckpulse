import { beforeEach, describe, expect, it } from "vitest";
import { playerDescription, resetPageMeta, setPageMeta } from "./meta.js";

const thomas = {
  first_name: "Robert", last_name: "Thomas", position_code: "C", team_name: "St. Louis Blues",
  season_stats: [
    { season_id: 20252026, games_played: 82, goals: 20, assists: 61, points: 81 },
    { season_id: 20262027, games_played: 30, goals: 6, assists: 26, points: 32 },
  ],
  war: { war: 0.48, rank: 67, of: 534, group: "forwards" },
};

const content = (sel) => document.head.querySelector(sel).getAttribute("content");

describe("playerDescription", () => {
  it("describes a skater from this season's numbers and his WAR rank", () => {
    expect(playerDescription(thomas)).toBe(
      "Robert Thomas, St. Louis Blues center: 6 G, 26 A, 32 PTS in 30 games this season, WAR +0.48 " +
      "(67th of 534 forwards). Advanced stats and career totals on PuckPulse.");
  });

  it("describes a goalie by record, save percentage and GAA", () => {
    const g = { first_name: "Jake", last_name: "Oettinger", position_code: "G", team_name: "Dallas Stars",
      season_stats: [{ season_id: 20262027, games_played: 21, wins: 13, losses: 6, ot_losses: 2,
        save_pctg: 0.9134, goals_against_avg: 2.31 }] };
    expect(playerDescription(g)).toBe(
      "Jake Oettinger, Dallas Stars goalie: 13-6-2, .913 save %, 2.31 GAA in 21 games this season. " +
      "Advanced stats and career totals on PuckPulse.");
  });

  it("says only what it has for a player with no games this season", () => {
    expect(playerDescription({ first_name: "A", last_name: "B", position_code: "D", season_stats: [] }))
      .toBe("A B, defenseman. Advanced stats and career totals on PuckPulse.");
  });

  it("gives two players two different descriptions", () => {
    const other = { ...thomas, first_name: "Cameron", last_name: "Crotty", position_code: "D" };
    expect(playerDescription(other)).not.toBe(playerDescription(thomas));
  });
});

describe("page meta", () => {
  beforeEach(() => {
    document.head.innerHTML =
      '<meta name="description" content="Live NHL scores."><meta property="og:title" content="PuckPulse">' +
      '<meta property="og:url" content="https://puckpulse.io/">';
  });

  it("sets this page's text and puts the site-wide text back on the next page", () => {
    resetPageMeta("https://puckpulse.io/players/1");
    setPageMeta({ title: "Robert Thomas (STL) stats | PuckPulse", description: "Robert Thomas, center." });
    expect(content('meta[name="description"]')).toBe("Robert Thomas, center.");
    expect(content('meta[property="og:title"]')).toBe("Robert Thomas (STL) stats | PuckPulse");
    expect(content('meta[name="twitter:description"]')).toBe("Robert Thomas, center.");
    resetPageMeta("https://puckpulse.io/standings");
    expect(content('meta[name="description"]')).toBe("Live NHL scores.");
    expect(content('meta[property="og:title"]')).toBe("PuckPulse");
    expect(content('meta[property="og:url"]')).toBe("https://puckpulse.io/standings");
  });
});
