// PP-016: the selected game's pregame surface on desktop Scores — hero, win
// bar, "What to watch" and its breakdown — and that live games keep their maps.
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Scoreboard from "./Scoreboard.jsx";

const upcoming = (id, away, home) => ({
  id, gameState: "FUT", gameDate: "2026-12-15", startTimeUTC: "2026-12-16T00:00:00Z",
  awayTeam: { abbrev: away, record: "10-8-2" }, homeTeam: { abbrev: home, record: "12-6-3" },
  tvBroadcasts: [{ market: "N", countryCode: "US", network: "TNT" }],
});
const form = (xg_pct) => ({ games: 10, xg_pct, goals_for: 30, goals_against: 25, xg_for: 28.4, xg_against: 23.1 });
const BOARDS = {
  11: { b2b: { away: true, home: false },
        travel: { away: { rest_days: 0, last_game: "2026-12-14", last_home: false, last_opponent: "VGK" },
                  home: { rest_days: 2, last_game: "2026-12-12", last_home: true, last_opponent: "DAL" } },
        reported_starters: { away: { name: "Karel Vejmelka", status: "confirmed" }, home: null },
        goalies: { home: [{ name: "Jeremy Swayman", prob: 0.74 }] },
        brief: "- BOS is a value bet tonight." },
  12: { travel: { away: { rest_days: 1 }, home: { rest_days: 1 } }, form: { away: form(0.45), home: form(0.56) } },
};
const INPUTS = { model: { home_edge: 0, scale: 1 }, games: [],
                 teams: { BOS: { rating: 0.4 }, UTA: { rating: 0 }, PIT: { rating: 0 }, COL: { rating: 0 } } };
const response = (body) => Promise.resolve({ ok: true, json: async () => body });

function serve(games, { boards = BOARDS, inputs = INPUTS, shots } = {}) {
  vi.stubGlobal("fetch", vi.fn((url) => {
    if (url.includes("/games/date/")) return response({ games });
    if (url.includes("/season-sim")) return response(inputs);
    if (url.includes("/tonight")) return response({ games: boards });
    if (url.includes("/shot-map")) return response(shots);
    return response({ available: false });  // no projected lineup
  }));
}
const feature = () => document.querySelector(".gc-feature");

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("Scores pregame surface (PP-016)", () => {
  it("shows only the selected upcoming game's hero, win bar, insight and evidence", async () => {
    serve([upcoming(11, "UTA", "BOS"), upcoming(12, "PIT", "COL")]);
    render(<MemoryRouter><Scoreboard /></MemoryRouter>);

    expect(await screen.findByLabelText("PuckPulse win chance: UTA 40%, BOS 60%")).toBeInTheDocument();
    expect(await screen.findByText(/UTA plays its second game in two nights/)).toBeInTheDocument();
    expect(within(feature()).queryByText(/value bet/)).not.toBeInTheDocument();  // the betting brief stays out

    await userEvent.click(screen.getByRole("button", { name: /^PIT at COL/ }));
    const panel = within(feature());
    expect(feature().querySelector(".gc-marquee")).toHaveTextContent(/PIT.*COL/);
    expect(panel.getByLabelText("PuckPulse win chance: PIT 50%, COL 50%")).toBeInTheDocument();
    expect(await panel.findByText(/COL has created 56% of the scoring chances over its last 10 games; PIT 45%/)).toBeInTheDocument();
    expect(panel.queryByText(/UTA plays/)).not.toBeInTheDocument();
    expect(panel.queryByLabelText(/UTA 40%/)).not.toBeInTheDocument();
    expect(panel.getAllByRole("heading", { name: "What to watch" })).toHaveLength(1);
  });

  it("opens and closes the breakdown by keyboard and by tap, with window and starter status", async () => {
    serve([upcoming(11, "UTA", "BOS")]);
    render(<MemoryRouter><Scoreboard /></MemoryRouter>);
    const toggle = await screen.findByRole("button", { name: "See the breakdown" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");

    toggle.focus();
    await userEvent.keyboard("{Enter}");
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    const breakdown = document.getElementById(toggle.getAttribute("aria-controls"));
    expect(breakdown).toHaveTextContent("UTA 2nd night of a back-to-back");
    expect(breakdown).toHaveTextContent("BOS 2 days of rest");
    expect(breakdown).toHaveTextContent("Days since each team's last game.");
    expect(breakdown).toHaveTextContent("Vejmelka · Confirmed");
    expect(breakdown).toHaveTextContent("Swayman · Projected");
    expect(breakdown).toHaveTextContent(/not betting advice/);

    await userEvent.keyboard(" ");
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(toggle).toHaveTextContent("See the breakdown");
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    await userEvent.click(screen.getByRole("button", { name: "Hide the breakdown" }));
    expect(screen.queryByText("Days since each team's last game.")).not.toBeInTheDocument();
  });

  it("keeps the matchup, time and preview link without an empty panel or false zeroes when evidence is missing", async () => {
    serve([upcoming(13, "SJS", "ANA")], { boards: {}, inputs: { model: null, teams: {}, games: [] } });
    render(<MemoryRouter><Scoreboard /></MemoryRouter>);
    expect(await screen.findByRole("button", { name: /Game preview/ })).toBeInTheDocument();
    const panel = feature();
    expect(panel.querySelector(".gc-marquee")).toHaveTextContent(/SJS.*VS.*ANA/);
    expect(panel.querySelector(".gc-final").textContent).toMatch(/\d{1,2}:\d{2}/);  // start time
    // Let the /tonight and /season-sim requests settle, then check nothing empty or zeroed appeared.
    await vi.waitFor(() => expect(globalThis.fetch).toHaveBeenCalledWith(expect.stringContaining("/tonight?date="), expect.anything()));
    await new Promise((r) => setTimeout(r, 0));
    expect(panel.querySelector(".watch")).toBeNull();
    expect(panel.querySelector(".pregame-bar")).toBeNull();
    expect(panel.querySelector(".preview-lines")).toBeNull();
    expect(panel).not.toHaveTextContent(/0%|What to watch/);
  });

  it("still shows the live game's shot and danger views", async () => {
    const live = { ...upcoming(14, "NJD", "BUF"), gameState: "LIVE", periodDescriptor: { number: 2, periodType: "REG" },
                   clock: { timeRemaining: "10:00" }, awayTeam: { abbrev: "NJD", score: 1 }, homeTeam: { abbrev: "BUF", score: 0 } };
    const shot = { id: 1, period: 1, time: "08:39", player: "Noesen", team: "away", event: "goal", goal: true,
                   shot_type: "snap", strength: "EV", x: -71, y: 12, distance: 21.6, xg: 0.134 };
    serve([live, upcoming(11, "UTA", "BOS")], { shots: { available: true, shots: [shot] } });
    render(<MemoryRouter><Scoreboard /></MemoryRouter>);
    expect(await screen.findByRole("button", { name: "Shot map" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Danger map" })).toBeInTheDocument();
    expect(within(feature()).queryByText("What to watch")).not.toBeInTheDocument();
    expect(globalThis.fetch.mock.calls.some(([url]) => url.includes("/win-probability"))).toBe(false);
  });
});
