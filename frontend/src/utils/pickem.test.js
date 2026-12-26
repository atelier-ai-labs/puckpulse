import { finalWinner, pickOpen, revealFor, shareText, slate, wl } from "./pickem.js";

const later = new Date(Date.now() + 3600_000).toISOString();
const game = (id, extra = {}) => ({ id, gameType: 2, gameState: "FUT", startTimeUTC: later, awayTeam: { abbrev: "PHI" }, homeTeam: { abbrev: "DET" }, ...extra });
const night = (outcome, you, puckpulse, streak) => ({ date: "2026-12-25", games: 3, you, puckpulse, outcome, streak });

describe("Beat the Pulse helpers", () => {
  it("writes truthful share text for wins, losses and ties, and none for an unfinished night", () => {
    const base = { games: 10, you: 6, puckpulse: 5 };
    expect(shareText({ ...base, last_night: night("won", 3, 1, 2) }, "SITE")).toBe(
      "I beat the Pulse on Dec 25. Me 3–0, PuckPulse 1–2 on the same 3 games. 2-night winning streak. All-time: me 6–4, PuckPulse 5–5. Beat the Pulse, free NHL pick'em: SITE",
    );
    expect(shareText({ ...base, last_night: night("lost", 1, 2, 0) })).toMatch(/^The Pulse beat me on Dec 25\. Me 1–2, PuckPulse 2–1/);
    expect(shareText({ ...base, last_night: night("lost", 1, 2, 0) })).not.toMatch(/streak/);
    expect(shareText({ ...base, last_night: night("open", 1, 1, null) })).toBeNull();
    expect(shareText({ ...base, last_night: null })).toBeNull();
  });

  it("keeps postponed and cancelled games out of the open slate", () => {
    const games = [game(1), game(2, { gameScheduleState: "PPD" }), game(3, { gameScheduleState: "CNCL" }), game(4, { gameState: "LIVE" })];
    const s = slate(games, { picks: { 1: "DET", 2: "PHI" } });
    expect(s.open.map((g) => g.id)).toEqual([1]);
    expect(s.off.map((g) => g.id)).toEqual([2, 3]);
    expect(s.picked).toBe(1);
    expect(pickOpen(game(5, { gameScheduleState: "PPD" }))).toBe(false);
  });

  it("tells an unknown model pick apart from a missing one", () => {
    expect(revealFor({ picks: { 1: "DET" } }, 1)).toBeUndefined(); // older API: unknown
    expect(revealFor({ puckpulse_picks: { 1: null } }, 1)).toBeNull(); // no stored pick
    expect(revealFor({ puckpulse_picks: { 1: { pick: "DET" } } }, 1)).toEqual({ pick: "DET" });
  });

  it("reads finals and paired records", () => {
    expect(finalWinner(game(1, { gameState: "OFF", awayTeam: { abbrev: "PHI", score: 2 }, homeTeam: { abbrev: "DET", score: 3 } }))).toBe("DET");
    expect(finalWinner(game(1, { gameState: "LIVE", awayTeam: { abbrev: "PHI", score: 2 }, homeTeam: { abbrev: "DET", score: 3 } }))).toBeNull();
    expect(wl(26, 40)).toBe("26–14 · 65%");
    expect(wl(0, 0)).toBe("—");
  });
});
