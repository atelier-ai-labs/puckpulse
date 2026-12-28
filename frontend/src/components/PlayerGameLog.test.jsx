import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import PlayerGameLog from "./PlayerGameLog.jsx";
import { clearResponseCache } from "../utils/responseCache.js";

const SKATER = { player_id: 8477492, position_code: "C", team_abbrev: "COL" };
const GOALIE = { player_id: 8478048, position_code: "G", team_abbrev: "NYR" };

function renderLog(player, body, { ok = true } = {}) {
  globalThis.fetch = vi.fn().mockResolvedValue({ ok, json: async () => body });
  render(<MemoryRouter><PlayerGameLog player={player} seasonId={20242025} /></MemoryRouter>);
  return globalThis.fetch;
}

const skaterGame = (i, extra = {}) => ({ game_id: 100 + i, game_date: `2024-12-${10 + i}`, team_abbrev: "COL",
  opponent_abbrev: "DAL", home: true, goals: 1, assists: 1, points: 2, plus_minus: 1, shots: 3, toi: "20:00", ...extra });

describe("PlayerGameLog", () => {
  beforeEach(() => clearResponseCache());

  it("asks for the season the profile shows and links each game", async () => {
    const fetch = renderLog(SKATER, { games: [skaterGame(1)] });
    expect(await screen.findByRole("link", { name: /Open game 2024-12-11/ })).toHaveAttribute("href", "/games/101");
    expect(String(fetch.mock.calls[0][0])).toContain("/players/8477492/game-log?season=20242025");
  });

  it("states the real sample when fewer than five games were played", async () => {
    renderLog(SKATER, { games: [skaterGame(1), skaterGame(2), skaterGame(3)] });
    expect(await screen.findByText(/only 3 games played/)).toBeInTheDocument();
    expect(screen.getByText(/3 G · 3 A · 6 PTS · 9 SOG/)).toBeInTheDocument();
  });

  it("uses goalie metrics, not skater metrics, for a goalie", async () => {
    renderLog(GOALIE, { games: [{ game_id: 1, game_date: "2024-10-09", team_abbrev: "NYR", opponent_abbrev: "WSH", home: false,
      shots_against: 14, goals_against: 1, save_pctg: 0.928571, toi: "28:20" }] });
    expect(await screen.findByText(/1 GA on 14 shots · .929 SV%/)).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "SV%" })).toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "PTS" })).toBeNull();
  });

  it("switches the form window", async () => {
    renderLog(SKATER, { games: Array.from({ length: 10 }, (_, i) => skaterGame(i + 1)) });
    await screen.findByText(/5 games/);
    await userEvent.click(screen.getByRole("button", { name: "Last 10" }));
    expect(screen.getByText(/10 G · 10 A/)).toBeInTheDocument();
  });

  it("says so when the log is missing or fails", async () => {
    renderLog(SKATER, { games: [] });
    expect(await screen.findByText(/No game log for 24-25/)).toBeInTheDocument();
  });

  it("keeps the page usable when the log errors", async () => {
    renderLog(SKATER, {}, { ok: false });
    expect(await screen.findByText(/game log is unavailable/)).toBeInTheDocument();
  });
});
