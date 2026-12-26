import { describe, it, expect } from "vitest";
import { IMPACT } from "../test/playerImpactFixture.js";
import {
  band, filterRows, formatPercentile, formatShare, formatTeamRank, formatValue, insight, rankNote, sortRows,
} from "./playerImpact.js";

const row = (id) => IMPACT.players.find((p) => p.player_id === id);

describe("player impact wording and formatting (PP-023)", () => {
  it("answers in plain language with both clauses when the evidence supports them", () => {
    expect(insight(row(1))).toBe(
      "PIT gets the better of the scoring chances when he's on the ice at 5-on-5. His own shots generate less expected offense per 60 than most players at his position.",
    );
    expect(insight(row(2))).toMatch(/creates more chances with his own shots than most NHL forwards/);
    expect(insight(row(3))).toMatch(/^Opponents get the better/);
    expect(insight(row(3))).toMatch(/typical amount of chances for one of the NHL's forwards/);
  });

  it("drops the peer clause for an unranked small sample and says when chances can't be measured", () => {
    expect(insight(row(5))).toBe("PIT gets the better of the scoring chances when he's on the ice at 5-on-5.");
    expect(insight(row(6))).toBe("PuckPulse can't measure the chances with him on the ice yet.");
  });

  it("explains a missing rank: zero minutes, small sample, too few peers", () => {
    expect(rankNote(row(6), row(6).metrics.ixg60, IMPACT.rules)).toMatch(/No 5-on-5 minutes/);
    expect(rankNote(row(5), row(5).metrics.xg_share, IMPACT.rules)).toMatch(/under 130 5-on-5 minutes/);
    const fewPeers = { ...row(1).metrics.xg_share, league_percentile: null, team_rank: null };
    expect(rankNote(row(1), fewPeers, IMPACT.rules)).toMatch(/Too few qualifying peers/);
    expect(rankNote(row(1), row(1).metrics.xg_share, IMPACT.rules)).toBeNull();
  });

  it("rounds only for display, more precisely in the exact view", () => {
    expect(formatValue("xg_share", 54.83516)).toBe("54.8%");
    expect(formatValue("xg_share", 54.83516, true)).toBe("54.84%");
    expect(formatValue("ixg60", 0.549738)).toBe("0.55");
    expect(formatValue("ixg60", 0.549738, true)).toBe("0.550");
    expect(formatShare(null)).toBe("—");
  });

  it("shows ties as shared ranks and percentiles as ordinals", () => {
    expect(formatTeamRank(row(2).metrics.xg_share)).toBe("T-5th of 14");
    expect(formatTeamRank(row(1).metrics.xg_share)).toBe("3rd of 14");
    expect(formatTeamRank(row(5).metrics.xg_share)).toBe("—");
    expect(formatPercentile(79.3)).toBe("79th");
    expect(formatPercentile(null)).toBe("—");
  });

  it("bands percentiles at 67 and 33", () => {
    expect([band(67), band(66.9), band(33), band(33.1), band(null)]).toEqual(["high", "mid", "low", "mid", null]);
  });

  it("filters by position, team and qualification, and sorts best first with missing values last", () => {
    expect(filterRows(IMPACT.players, { group: "F" }).map((p) => p.player_id)).toEqual([1, 2, 3]);
    expect(filterRows(IMPACT.players, { group: "F", team: "PIT", qualifiedOnly: false }).map((p) => p.player_id)).toEqual([1, 2, 5]);
    expect(filterRows(IMPACT.players, { group: "D" }).map((p) => p.player_id)).toEqual([4]);
    const all = filterRows(IMPACT.players, { group: "F", qualifiedOnly: false });
    expect(sortRows(all, "xg_share").map((p) => p.player_id)).toEqual([5, 1, 2, 3, 6]);
    expect(sortRows(all, "ixg60").map((p) => p.player_id)).toEqual([2, 5, 3, 1, 6]);
    expect(sortRows(all, "name").map((p) => p.name)[0]).toBe("Avery Lind");
  });
});
