import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ShellRail from "./ShellRail.jsx";
import TabBar from "./TabBar.jsx";

const game = (id, away, home, state = "FUT") => ({
  id, gameState: state, gameDate: "2026-12-22", startTimeUTC: "2026-12-23T00:00:00Z",
  awayTeam: { abbrev: away, score: 1 }, homeTeam: { abbrev: home, score: 2 },
});

function renderAt(entry) {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <ShellRail />
      <TabBar />
    </MemoryRouter>
  );
}

describe("ShellRail (PP-026)", () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve({ games: [game(1, "BOS", "NYR", "LIVE"), game(2, "COL", "DAL")] }) })));
  });
  afterEach(() => vi.unstubAllGlobals());

  it("lists the day's games as links and marks the open game", async () => {
    renderAt({ pathname: "/games/2", state: { from: "/?date=2026-12-20" } });
    const rail = await screen.findByRole("complementary", { name: "Scoreboard" });
    await waitFor(() => expect(within(rail).getAllByRole("link", { name: /at/ })).toHaveLength(2));
    const selected = within(rail).getByRole("link", { name: /COL at DAL/ });
    expect(selected).toHaveAttribute("aria-current", "true");
    expect(within(rail).getByRole("link", { name: /BOS at NYR/ })).toHaveAttribute("href", "/games/1");
    expect(fetch.mock.calls[0][0]).toMatch(/games\/date\/2026-12-20$/); // the day the game was opened from
    expect(within(rail).getByRole("link", { name: /All games on Scores/ })).toHaveAttribute("href", "/?date=2026-12-20");
  });

  it("shows compact rows: scores beside the codes, period over clock, a stripe for followed teams", async () => {
    window.localStorage.setItem("nhl-dash:followed-teams", JSON.stringify(["DAL"]));
    fetch.mockImplementation(() => Promise.resolve({ ok: true, json: () => Promise.resolve({ games: [
      { ...game(1, "BOS", "NYR", "LIVE"), periodDescriptor: { number: 3, periodType: "REG" }, clock: { timeRemaining: "14:45" } },
      game(2, "COL", "DAL"),
    ] }) }));
    renderAt("/standings");
    const rail = await screen.findByRole("complementary", { name: "Scoreboard" });
    const live = await within(rail).findByRole("link", { name: "BOS at NYR, 3rd · 14:45, 1 to 2" });
    expect([...live.querySelectorAll(".rail-game-score")].map((s) => s.textContent)).toEqual(["1", "2"]);
    expect(live.querySelector(".status-top")).toHaveTextContent("3rd");
    expect(live.querySelector(".status-top .live-dot")).not.toBeNull();
    expect(live.querySelector(".status-bottom")).toHaveTextContent("14:45");
    const mine = within(rail).getAllByRole("link", { name: / at / })[0];
    expect(mine).toHaveAccessibleName(/^COL at DAL/); // followed first
    expect(mine).toHaveClass("rail-game-mine");
    expect(mine.style.getPropertyValue("--team-accent")).toMatch(/^#/);
  });

  it("renders nothing on Scores, where the page is the board", async () => {
    renderAt("/");
    expect(screen.queryByRole("complementary")).toBeNull();
  });

  it("makes one schedule request across tab changes' shared subscription", async () => {
    renderAt("/standings");
    await screen.findByRole("complementary", { name: "Scoreboard" });
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    for (const name of ["Players", "Explore", "My Team", "Standings"]) {
      await userEvent.click(within(screen.getByRole("navigation", { name: "Sections" })).getByRole("link", { name: new RegExp(name) }));
    }
    await screen.findByRole("complementary", { name: "Scoreboard" });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("sends Back to Scores for a direct game link, not to the first game", async () => {
    renderAt("/games/2");
    const rail = await screen.findByRole("complementary", { name: "Scoreboard" });
    await waitFor(() => expect(within(rail).getAllByRole("link", { name: /at/ })).toHaveLength(2));
    await userEvent.click(within(rail).getByRole("link", { name: /BOS at NYR/ }));
    expect(within(rail).getByRole("link", { name: /All games on Scores/ })).toHaveAttribute("href", "/");
  });

  it("keeps a retry when the schedule is unavailable", async () => {
    fetch.mockImplementation(() => Promise.resolve({ ok: false, status: 500, json: () => Promise.resolve({}) }));
    renderAt("/explore");
    expect(await screen.findByRole("button", { name: "Retry" })).toBeInTheDocument();
  });
});
