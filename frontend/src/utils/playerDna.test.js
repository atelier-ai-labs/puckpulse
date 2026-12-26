import { CARD_HEIGHT, CARD_WIDTH, cardModel, drawCard, exclusionText, validSplits } from "./playerDna.js";
import { IMPACT } from "../test/playerImpactFixture.js";

const [lind, , , , small] = IMPACT.players;

const half = { toi_seconds: 6000, games: 12, xg_share: 55.2 };
const split = { teammate_name: "Bo Strand", together: half, apart: { ...half, xg_share: 48.1 }, exclusions: { missing_shifts: 2, traded: 0 } };

describe("playerDna (PP-031)", () => {
  it("builds the card text with season, as-of date, sample and peer context but no URL", () => {
    const m = cardModel(lind, IMPACT);
    expect(m.season).toBe("26-27 regular season · 5-on-5");
    expect(m.asOf).toBe("As of Dec 21, 2026");
    expect(m.sample).toBe("382 min 5-on-5 · 32 GP");
    expect(m.stats[0]).toMatchObject({ value: "54.8%", peers: "79th pct. of 434 NHL forwards · 3rd of 14 PIT" });
    expect(JSON.stringify(m)).not.toMatch(/https?:|www\.|\.com/);
    expect(m.filename).toBe("puckpulse-avery-lind-20262027.png");
  });

  it("flags a small sample instead of ranking it", () => {
    const m = cardModel(small, IMPACT);
    expect(m.sample).toMatch(/small sample, not ranked/);
    expect(m.stats[0].peers).toMatch(/^Not ranked/);
  });

  it("says the as-of date is unavailable when the data has none", () => {
    expect(cardModel(lind, { ...IMPACT, as_of: null }).asOf).toBe("As-of date unavailable");
  });

  it("draws exactly 1080 x 1350", () => {
    const calls = [];
    const ctx = new Proxy({ measureText: (t) => ({ width: t.length * 20 }) }, {
      get: (t, k) => t[k] ?? ((...a) => calls.push([k, ...a])),
      set: (t, k, v) => { t[k] = v; return true; },
    });
    const canvas = { getContext: () => ctx };
    drawCard(canvas, cardModel(lind, IMPACT));
    expect([canvas.width, canvas.height]).toEqual([CARD_WIDTH, CARD_HEIGHT]);
    expect(CARD_WIDTH / CARD_HEIGHT).toBe(0.8);
    expect(calls.some((c) => c[0] === "fillText" && c[1] === "Avery Lind")).toBe(true);
    expect(calls.some((c) => c[0] === "fillText" && c[1] === "PuckPulse")).toBe(true);
  });

  it("wraps a long name and keeps the takeaway above the footer note", () => {
    const calls = [];
    const ctx = new Proxy({ measureText: (t) => ({ width: t.length * 20 }) }, {
      get: (t, k) => t[k] ?? ((...a) => calls.push([k, ...a])),
      set: (t, k, v) => { t[k] = v; return true; },
    });
    const m = { ...cardModel(small, IMPACT), name: "Alexandrovich Montgomery-Featherstonehaugh", takeaway: "word ".repeat(120) };
    drawCard({ getContext: () => ctx }, m);
    const texts = calls.filter((c) => c[0] === "fillText");
    const takeaway = texts.filter((c) => c[1].startsWith("word"));
    expect(takeaway.length).toBeGreaterThan(0);
    expect(Math.max(...takeaway.map((c) => c[3]))).toBeLessThanOrEqual(CARD_HEIGHT - 230);
    expect(texts.some((c) => c[1].includes("Featherstonehaugh"))).toBe(true);
  });

  describe("linemate splits", () => {
    it("keeps a split that names the teammate, exposure and exclusions", () => {
      expect(validSplits({ linemate_splits: [split] })).toHaveLength(1);
    });
    it("drops splits missing a teammate, either half's exposure, or exclusions", () => {
      const bad = [
        { ...split, teammate_name: "" },
        { ...split, apart: null },
        { ...split, together: { ...half, toi_seconds: 0 } },
        { ...split, apart: { ...half, xg_share: null } },
        { ...split, exclusions: undefined },
      ];
      expect(validSplits({ linemate_splits: bad })).toEqual([]);
      expect(validSplits({})).toEqual([]);
    });
    it("lists exclusions in words", () => {
      expect(exclusionText({ missing_shifts: 2, traded: 1, manpower: 0 })).toBe("2 games: missing shift charts; 1 game: games for another club");
      expect(exclusionText({ missing_shifts: 0 })).toBe("none");
    });
  });
});
