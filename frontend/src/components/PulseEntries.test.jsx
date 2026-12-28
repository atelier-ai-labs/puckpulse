import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import MyTeamPulse from "./MyTeamPulse.jsx";
import PickemCard from "./PickemCard.jsx";
import ExplorePage from "../pages/ExplorePage.jsx";
import { resetPulseStores } from "../hooks/usePulse.js";
import { clearResponseCache } from "../utils/responseCache.js";
import { todayISO } from "../utils/dates.js";

const today = todayISO();
const later = new Date(Date.now() + 3 * 3600_000).toISOString();
const NJD = { id: 11, gameType: 2, gameState: "FUT", gameDate: today, startTimeUTC: later, awayTeam: { abbrev: "BUF" }, homeTeam: { abbrev: "NJD" } };
const OTHER = { id: 12, gameType: 2, gameState: "FUT", gameDate: today, startTimeUTC: later, awayTeam: { abbrev: "COL" }, homeTeam: { abbrev: "DAL" } };
const BOARD = { players: [], puckpulse: { correct: 0, graded: 0 } };

function mockApi() {
  const picks = {};
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (url, opts) => {
    const reply = (status, json) => ({ ok: status < 300, status, json: async () => json });
    const body = opts?.body ? JSON.parse(opts.body) : null;
    if (url.includes("/games/date/")) return reply(200, { games: [NJD, OTHER] });
    if (url.endsWith("/pickem/leaderboard")) return reply(200, BOARD);
    if (url.endsWith("/pickem/pick")) { picks[body.game_id] = body.team; return reply(200, { game_id: body.game_id, pick: body.team }); }
    if (url.endsWith("/pickem/me")) {
      return reply(200, {
        name: "Nate", record: { correct: 0, graded: 0, pending: 0 }, vs_puckpulse: { you: 0, puckpulse: 0, games: 0 },
        date: today, picks: { ...picks },
        puckpulse_picks: Object.fromEntries(Object.keys(picks).map((id) => [id, { pick: "BUF", home_win_prob: 0.45 }])),
        paired: { games: 0, you: 0, puckpulse: 0, pending: 0, unresolved: 0, unpaired: 0, nights: { won: 0, lost: 0, tied: 0 },
          streak: { current: 0, best: 0 }, last_night: null, history: [] },
      });
    }
    return reply(503, { detail: "unavailable" });
  });
}

describe("Beat the Pulse across My Team, Scores and Explore", () => {
  beforeEach(() => { localStorage.clear(); clearResponseCache(); resetPulseStores(); });
  afterEach(() => vi.restoreAllMocks());

  it("shows one saved pick everywhere, from one shared load", async () => {
    localStorage.setItem("puckpulse:pickem-key", "pp_saved");
    const fetch = mockApi();
    render(
      <MemoryRouter>
        <MyTeamPulse gameId={11} />
        <PickemCard />
        <ExplorePage />
      </MemoryRouter>,
    );
    const myTeam = (await screen.findByRole("heading", { name: "Beat the Pulse" })).closest("section");
    expect(await screen.findByText("0 of 2 picked")).toBeInTheDocument(); // Scores card
    expect(screen.getByText("0 of 2 picked tonight")).toBeInTheDocument(); // Explore row
    const loads = () => fetch.mock.calls.filter(([url]) => url.endsWith("/pickem/me")).length;
    expect(loads()).toBe(1);

    await userEvent.click(within(myTeam).getByRole("button", { name: "NJD" }));

    expect(await within(myTeam).findByText("You picked NJD · PuckPulse picked BUF (55%)")).toBeInTheDocument();
    expect(screen.getByText("1 of 2 picked")).toBeInTheDocument();
    expect(screen.getByText("1 of 2 picked tonight")).toBeInTheDocument();
    expect(within(myTeam).getByRole("link", { name: /1 of 2 picked · full slate/ })).toHaveAttribute("href", "/pickem");
    expect(loads()).toBe(2); // one re-read after the confirmed save, shared by all three
  });

  it("invites a fan without a name to play, with no pick'em request", async () => {
    const fetch = mockApi();
    render(<MemoryRouter><MyTeamPulse gameId={11} /></MemoryRouter>);
    expect(await screen.findByRole("link", { name: /Pick BUF or NJD before puck drop/ })).toHaveAttribute("href", "/pickem");
    expect(fetch.mock.calls.some(([url]) => url.includes("/pickem/"))).toBe(false);
  });
});
