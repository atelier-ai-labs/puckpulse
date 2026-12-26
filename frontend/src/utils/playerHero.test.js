import { TEAMS } from "../seo/site.js";
import { clubIdentity, fitName, initials, nameParts, seasonTotals } from "./playerHero.js";
import { TEAM_COLORS, contrast, teamColors } from "./teamColors.js";
import { PLAYER } from "../test/playerDnaFixture.js";
import { IMPACT } from "../test/playerImpactFixture.js";

const row = IMPACT.players[0];

describe("player hero (PP-031)", () => {
  it("has a color for every club, readable as text on the hero and on the portrait panel", () => {
    expect(Object.keys(TEAM_COLORS).sort()).toEqual(Object.keys(TEAMS).sort());
    for (const club of [...Object.keys(TEAMS), "XXX"]) {
      const c = teamColors(club);
      expect(contrast(c.accent, "#142336"), club).toBeGreaterThanOrEqual(4.5);
      expect(contrast(c.accent, "#0b1b2b"), club).toBeGreaterThanOrEqual(4.5);
      expect(contrast(c.onPanel, c.panel), club).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("splits names, makes initials and shrinks a long name", () => {
    expect(nameParts("James van Riemsdyk")).toEqual(["James", "van Riemsdyk"]);
    expect(nameParts("Madonna")).toEqual(["", "Madonna"]);
    expect(initials("Avery Lind")).toBe("AL");
    expect(fitName("Lind", 12.2)).toBe(12.2);
    expect(fitName("Richardson-Montgomery", 12.2)).toBeLessThan(6);
  });

  it("drops the portrait and number when he's with another club, or it's another player", () => {
    const player = { ...PLAYER, headshot_url: "https://assets.nhle.com/mugs/x.png" };
    expect(clubIdentity(player, row)).toMatchObject({ portrait: player.headshot_url, number: 41 });
    expect(clubIdentity({ ...player, team_abbrev: "CHI" }, row)).toEqual({});
    expect(clubIdentity({ ...player, player_id: 2 }, row)).toEqual({});
    expect(clubIdentity(null, row)).toEqual({});
  });

  it("gives season totals only for the season on screen, and WAR only when it matches too", () => {
    expect(seasonTotals(PLAYER, row, 20262027)).toEqual({ games: 32, goals: 6, assists: 14, points: 20, war: 0.42 });
    expect(seasonTotals(PLAYER, row, 20252026)).toBeNull();
    expect(seasonTotals({ ...PLAYER, advanced_stats: null }, row, 20262027).war).toBeNull();
    expect(seasonTotals({ ...PLAYER, player_id: 2 }, row, 20262027)).toBeNull();
  });
});
