import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import PickemPage from "./PickemPage.jsx";
import { resetPulseStores } from "../hooks/usePulse.js";
import { clearResponseCache } from "../utils/responseCache.js";
import { todayISO } from "../utils/dates.js";

const today = todayISO();
const later = new Date(Date.now() + 3 * 3600_000).toISOString();
const GAMES = { games: [
  { id: 1, gameType: 2, gameState: "FUT", gameDate: today, startTimeUTC: later, awayTeam: { abbrev: "PHI" }, homeTeam: { abbrev: "DET" } },
  { id: 2, gameType: 2, gameState: "LIVE", gameDate: today, startTimeUTC: later, awayTeam: { abbrev: "MTL" }, homeTeam: { abbrev: "WSH" } },
  { id: 3, gameType: 2, gameState: "FUT", gameDate: today, startTimeUTC: later, awayTeam: { abbrev: "BOS" }, homeTeam: { abbrev: "NYR" } },
  { id: 4, gameType: 2, gameState: "FUT", gameScheduleState: "PPD", gameDate: today, startTimeUTC: later, awayTeam: { abbrev: "EDM" }, homeTeam: { abbrev: "VAN" } },
] };
const BOARD = { players: [{ name: "Nate", correct: 7, graded: 10 }], puckpulse: { correct: 30, graded: 45 } };
// The model's stored pregame picks (game_predictions), as the server would reveal them. Game 3 has none.
const STORED = { 1: { pick: "DET", home_win_prob: 0.61 }, 3: null };
const PAIRED = {
  scope: "all-time", games: 40, you: 26, puckpulse: 24, pending: 1, unresolved: 1, unpaired: 2,
  nights: { won: 9, lost: 6, tied: 3, incomplete: 2 }, streak: { current: 2, best: 4 },
  last_night: { date: "2026-12-25", games: 4, you: 2, puckpulse: 2, pending: 0, unresolved: 0, outcome: "tied", streak: 2 },
  history: [
    { date: "2026-12-26", games: 0, you: 0, puckpulse: 0, pending: 1, unresolved: 0, outcome: "open", streak: null },
    { date: "2026-12-25", games: 4, you: 2, puckpulse: 2, pending: 0, unresolved: 0, outcome: "tied", streak: 2 },
    // An older night with a graded win and a game without a result: undecided, never "Won".
    { date: "2026-12-20", games: 1, you: 1, puckpulse: 0, pending: 0, unresolved: 1, outcome: "unresolved", streak: null },
  ],
};

// A small fake server: it keeps saved picks, so /pickem/me answers what was really saved.
function mockApi({ me, onPost, pickReply, extra } = {}) {
  const saved = { ...(me?.picks || {}) };
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (url, opts) => {
    const body = opts?.body ? JSON.parse(opts.body) : null;
    const reply = (status, json) => ({ ok: status < 300, status, json: async () => json });
    if (url.endsWith("/pickem/join")) return reply(200, { name: body.name, key: "pp_testkey_1234567890" });
    if (url.endsWith("/pickem/me")) {
      if (!me) return reply(401, { detail: "Unknown player key." });
      const reveals = Object.fromEntries(Object.keys(saved).map((id) => [id, Object.hasOwn(STORED, id) ? STORED[id] : null]));
      return reply(200, { ...me, picks: { ...saved }, puckpulse_picks: reveals });
    }
    if (url.endsWith("/pickem/rename")) return body.name === "Taken" ? reply(409, { detail: "That name is taken." }) : reply(200, { name: body.name.trim() });
    if (url.endsWith("/pickem/pick")) {
      onPost?.(body);
      if (pickReply) return pickReply(body, saved, reply);
      saved[String(body.game_id)] = body.team;
      return reply(200, { game_id: body.game_id, pick: body.team });
    }
    if (url.includes("/pickem/leaderboard")) return reply(200, BOARD);
    if (url.includes("/games/date/")) return reply(200, GAMES);
    return extra?.(url) || reply(404, {});
  });
}

const renderPage = () => render(<MemoryRouter><PickemPage /></MemoryRouter>);
const ME = { name: "Nate", record: { correct: 7, graded: 10, pending: 1 }, vs_puckpulse: { you: 7, puckpulse: 6, games: 10 }, date: today, picks: {}, paired: PAIRED };
const gameCard = (title) => screen.getByText(title).closest("li");

describe("PickemPage", () => {
  beforeEach(() => { localStorage.clear(); clearResponseCache(); resetPulseStores(); });
  afterEach(() => vi.restoreAllMocks());

  it("shows visitors the open games first and counts postponed games separately", async () => {
    mockApi({ me: ME });
    renderPage();
    expect(await screen.findByText("2 of 3 open for picks")).toBeInTheDocument();
    const games = screen.getAllByRole("listitem");
    expect(games[0]).toHaveTextContent("PHI at DET");
    expect(games[1]).toHaveTextContent("BOS at NYR");
    expect(games[2]).toHaveTextContent("Locked");
    expect(games[3]).toHaveTextContent("Postponed");
  });

  it("joins with a name and remembers the key", async () => {
    mockApi({ me: ME });
    renderPage();
    await userEvent.type(screen.getByLabelText(/display name/i), "Nate");
    await userEvent.click(screen.getByRole("button", { name: "Join" }));
    expect(await screen.findByText(/1 pending/)).toHaveTextContent("7-3 (70%) · 1 pending");
    expect(localStorage.getItem("puckpulse:pickem-key")).toBe("pp_testkey_1234567890");
  });

  it("reveals the stored model pick only after the server confirms the save; started games are locked", async () => {
    localStorage.setItem("puckpulse:pickem-key", "pp_saved");
    const posted = [];
    let release;
    const fetch = mockApi({
      me: ME, onPost: (b) => posted.push(b),
      pickReply: (b, saved, reply) => new Promise((resolve) => { release = () => { saved[String(b.game_id)] = b.team; resolve(reply(200, { game_id: b.game_id, pick: b.team })); }; }),
    });
    renderPage();
    const det = await screen.findByRole("button", { name: "DET" });
    const game = gameCard("PHI at DET");
    expect(within(game).getByText(/reveal PuckPulse's pregame choice/)).toBeInTheDocument();

    await userEvent.click(det);
    // Sent, not yet confirmed: not shown as picked and the model stays hidden.
    expect(posted).toEqual([{ key: "pp_saved", game_id: 1, team: "DET" }]);
    expect(det).toHaveAttribute("aria-pressed", "false");
    expect(within(game).getByText(/Saving your DET pick/)).toBeInTheDocument();
    expect(within(game).queryByText(/PuckPulse picked/)).not.toBeInTheDocument();

    release();
    expect(await within(game).findByText(/PuckPulse picked DET \(61%\)/)).toHaveTextContent("You picked DET · PuckPulse picked DET (61%)");
    expect(det).toHaveAttribute("aria-pressed", "true");

    const live = screen.getByRole("button", { name: "WSH" });
    expect(live).toBeDisabled();
    expect(within(gameCard("MTL at WSH")).getByText("Locked · no pick")).toBeInTheDocument();
    // The model's pick comes from the stored prediction, never the live season simulation.
    expect(fetch.mock.calls.some(([url]) => url.includes("/season-sim"))).toBe(false);
  });

  it("changes a pick before the lock", async () => {
    localStorage.setItem("puckpulse:pickem-key", "pp_saved");
    const posted = [];
    mockApi({ me: { ...ME, picks: { 1: "PHI" } }, onPost: (b) => posted.push(b) });
    renderPage();
    expect(await screen.findByRole("button", { name: "PHI", pressed: true })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "DET" }));
    expect(await screen.findByRole("button", { name: "DET", pressed: true })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "PHI" })).toHaveAttribute("aria-pressed", "false");
    expect(posted.at(-1)).toEqual({ key: "pp_saved", game_id: 1, team: "DET" });
  });

  it("says plainly when there's no stored model pick for a game", async () => {
    localStorage.setItem("puckpulse:pickem-key", "pp_saved");
    mockApi({ me: ME });
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "NYR" }));
    expect(await within(gameCard("BOS at NYR")).findByText(/No stored PuckPulse pick for this game/)).toBeInTheDocument();
    expect(within(gameCard("BOS at NYR")).queryByText(/PuckPulse picked/)).not.toBeInTheDocument();
  });

  it("rejects a late pick without showing it as saved", async () => {
    localStorage.setItem("puckpulse:pickem-key", "pp_saved");
    mockApi({ me: ME, pickReply: (b, saved, reply) => reply(409, { detail: "This game has started; picks are locked." }) });
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "DET" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("This game has started; picks are locked. No pick was saved.");
    expect(screen.getByRole("button", { name: "DET" })).toHaveAttribute("aria-pressed", "false");
    expect(within(gameCard("PHI at DET")).queryByText(/PuckPulse picked/)).not.toBeInTheDocument();
  });

  it("never treats a timed-out pick as accepted", async () => {
    localStorage.setItem("puckpulse:pickem-key", "pp_saved");
    mockApi({ me: ME, pickReply: () => Promise.reject(Object.assign(new Error("aborted"), { name: "AbortError" })) });
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "DET" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("We couldn't confirm this pick. Showing what's saved. No pick was saved.");
    expect(screen.getByRole("button", { name: "DET" })).toHaveAttribute("aria-pressed", "false");
  });

  it("keeps postponed games apart and unpickable", async () => {
    localStorage.setItem("puckpulse:pickem-key", "pp_saved");
    mockApi({ me: ME });
    renderPage();
    expect(await screen.findByText("Not counted tonight")).toBeInTheDocument();
    const ppd = gameCard("EDM at VAN");
    expect(within(ppd).getByText(/Postponed · not scored/)).toBeInTheDocument();
    expect(within(ppd).getByRole("button", { name: "VAN" })).toBeDisabled();
    expect(await screen.findByText("0 of 2 open games picked")).toBeInTheDocument();
  });

  it("shows the all-time paired record and a truthful, user-opened result card without the recovery code", async () => {
    localStorage.setItem("puckpulse:pickem-key", "pp_saved");
    mockApi({ me: ME });
    renderPage();
    const season = (await screen.findByRole("heading", { name: "All-time head-to-head" })).closest("section");
    expect(screen.queryByText(/season/i)).not.toBeInTheDocument(); // the figures are all-time, never called a season
    expect(within(season).getByText("Same 40 games, all time")).toBeInTheDocument();
    expect(within(season).getByText(/1 game with no result yet \(2 nights left undecided\)/)).toBeInTheDocument();
    const undecided = screen.getByText("Dec 20").closest("li");
    expect(within(undecided).getByText("Undecided")).toBeInTheDocument();
    expect(within(undecided).queryByText("Won")).not.toBeInTheDocument();
    expect(within(undecided).getByText(/1 no result yet/)).toBeInTheDocument();
    expect(within(season).getByText("26–14 · 65%")).toBeInTheDocument();
    expect(within(season).getByText("24–16 · 60%")).toBeInTheDocument();
    expect(within(season).getByText(/2 picks without a stored PuckPulse pick, not counted/)).toBeInTheDocument();
    expect(screen.getByText("In progress")).toBeInTheDocument(); // an unfinished night is never shown as won

    expect(screen.queryByText(/I tied the Pulse/)).not.toBeInTheDocument(); // nothing until asked for
    await userEvent.click(screen.getByRole("button", { name: /Result card · Dec 25/ }));
    const text = screen.getByText(/I tied the Pulse on Dec 25/);
    expect(text).toHaveTextContent("Me 2–2, PuckPulse 2–2 on the same 4 games. 2-night winning streak. All-time: me 26–14, PuckPulse 24–16.");
    expect(text.textContent).not.toContain("pp_saved");
    const writeText = vi.fn().mockResolvedValue();
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    fireEvent.click(screen.getByRole("button", { name: "Share result" })); // (userEvent would swap in its own clipboard)
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    expect(writeText.mock.calls[0][0]).not.toContain("pp_saved");
  });

  it("edits the display name, and says when a name is taken", async () => {
    localStorage.setItem("puckpulse:pickem-key", "pp_saved");
    const fetch = mockApi({ me: ME });
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Edit name" }));
    const input = screen.getByRole("textbox", { name: "Display name" });
    await userEvent.clear(input);
    await userEvent.type(input, "Taken");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("That name is taken.");

    await userEvent.clear(input);
    await userEvent.type(input, "Nate M");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Nate M")).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Display name" })).not.toBeInTheDocument();
    const renames = fetch.mock.calls.filter(([url]) => url.endsWith("/pickem/rename")).map(([, o]) => JSON.parse(o.body));
    expect(renames.at(-1)).toEqual({ key: "pp_saved", name: "Nate M" });
  });

  it("shows the leaderboard with PuckPulse as the benchmark", async () => {
    mockApi();
    renderPage();
    const board = await screen.findByRole("table");
    expect(within(board).getByText("Nate")).toBeInTheDocument();
    expect(screen.getByText(/PuckPulse, on every game/)).toHaveTextContent("30-15 (67%)");
  });
});
