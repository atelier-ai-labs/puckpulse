import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Routes, Route, useLocation } from "react-router-dom";
import ScoresPage from "./ScoresPage.jsx";
import TopNav from "../components/TopNav.jsx";
import TabBar from "../components/TabBar.jsx";
import { shiftDate, todayISO } from "../utils/dates.js";

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location">{`${location.pathname}${location.search}`}</div>;
}

function renderAt(path, props = {}, navigation = null) {
  globalThis.fetch = vi.fn().mockImplementation((url) =>
    Promise.resolve({
      ok: true,
      json: () => Promise.resolve(url.includes("/schedule") ? { live: null, recent: [], upcoming: [] } : { games: [] }),
    })
  );
  return render(
    <MemoryRouter initialEntries={[path]}>
      {navigation}
      <Routes>
        <Route path="/" element={<><ScoresPage {...props} /><LocationProbe /></>} />
        <Route path="/explore" element={<LocationProbe />} />
      </Routes>
    </MemoryRouter>
  );
}

// The latest scoreboard request (headlines and other cards fetch too).
const fetchedUrl = () => globalThis.fetch.mock.calls.map(([url]) => String(url)).filter((u) => u.includes("/games/date/")).at(-1);

describe("ScoresPage", () => {
  it.each([["desktop", TopNav], ["phone", TabBar]])("keeps the day across %s tab changes and clears it on Today", async (_, Nav) => {
    renderAt("/", {}, <Nav />);
    const tab = (name) => screen.getByRole("link", { name });
    await userEvent.click(screen.getByRole("button", { name: "Previous day" }));
    const day = "/?date=" + shiftDate(todayISO(), -1);
    expect(tab("Scores")).toHaveAttribute("href", day);
    await userEvent.click(tab("Explore"));
    await userEvent.click(tab("Scores"));
    expect(screen.getByTestId("location").textContent).toBe(day);
    await userEvent.click(within(screen.getByRole("group", { name: "Quick days" })).getByRole("button", { name: "Today" }));
    await userEvent.click(tab("Explore"));
    expect(tab("Scores")).toHaveAttribute("href", "/");
  });

  it("applies the Live filter from the URL on a non-today date and keeps it in the URL", async () => {
    const day = shiftDate(todayISO(), -1);
    globalThis.fetch = vi.fn().mockImplementation((url) =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve(String(url).includes("/games/date/")
          ? { games: [
              { id: 1, gameState: "LIVE", startTimeUTC: "2026-01-01T00:00:00Z", awayTeam: { abbrev: "AAA", score: 1 }, homeTeam: { abbrev: "BBB", score: 2 } },
              { id: 2, gameState: "FINAL", startTimeUTC: "2026-01-01T00:00:00Z", awayTeam: { abbrev: "CCC", score: 1 }, homeTeam: { abbrev: "DDD", score: 2 } },
            ] }
          : { live: null, recent: [], upcoming: [] }),
      })
    );
    render(
      <MemoryRouter initialEntries={["/?date=" + day + "&filter=live"]}>
        <Routes><Route path="/" element={<><ScoresPage /><LocationProbe /></>} /></Routes>
      </MemoryRouter>
    );
    await waitFor(() => expect(fetchedUrl()).toMatch(new RegExp(`/games/date/${day}$`)));
    const live = await screen.findByRole("button", { name: /^Live/ });
    expect(live).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("button", { name: /^CCC at DDD/ })).toBeNull();
    expect(screen.getByTestId("location").textContent).toContain("filter=live");
  });

  it("shows today's games by default", async () => {
    renderAt("/");

    const strip = within(screen.getByRole("group", { name: "Quick days" }));
    expect(strip.getByRole("button", { name: "Yesterday" })).toHaveAttribute("aria-pressed", "false");
    expect(strip.getByRole("button", { name: "Today" })).toHaveAttribute("aria-pressed", "true");
    expect(strip.getByRole("button", { name: "Tomorrow" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Around the NHL" })).toBeInTheDocument();
    await waitFor(() => expect(fetchedUrl()).toMatch(new RegExp(`/games/date/${todayISO()}$`)));
    expect(screen.getAllByRole("button", { name: "Today" })).toHaveLength(1);
  });

  it("steps to the previous day and loads that day's games", async () => {
    renderAt("/");

    await userEvent.click(screen.getByRole("button", { name: "Previous day" }));

    const yesterday = shiftDate(todayISO(), -1);
    expect(screen.getByTestId("location")).toHaveTextContent(`/?date=${yesterday}`);
    expect(screen.getByRole("button", { name: "Yesterday, open calendar" })).toBeInTheDocument();
    expect(within(screen.getByRole("group", { name: "Quick days" })).getByRole("button", { name: "Yesterday" })).toHaveAttribute("aria-pressed", "true");
    await waitFor(() => expect(fetchedUrl()).toMatch(new RegExp(`/games/date/${yesterday}$`)));
    expect(await screen.findByText("No games on this day.")).toBeInTheDocument();
  });

  it("reads the day from the URL and jumps back to today", async () => {
    renderAt("/?date=2026-10-06");

    await waitFor(() => expect(fetchedUrl()).toMatch(/\/games\/date\/2026-10-06$/));
    await userEvent.click(within(screen.getByRole("group", { name: "Quick days" })).getByRole("button", { name: "Today" }));

    expect(screen.getByTestId("location")).toHaveTextContent(/^\/$/);
  });

  it("falls back to today for an invalid date in the URL", async () => {
    renderAt("/?date=not-a-date");

    await waitFor(() => expect(fetchedUrl()).toMatch(new RegExp(`/games/date/${todayISO()}$`)));
  });

  describe("my team", () => {
    const standings = [
      { team_abbrev: "PIT", team_name: "Pittsburgh Penguins", division: "Metropolitan", wins: 2, losses: 2, ot_losses: 0, points: 4, division_sequence: 5 },
      { team_abbrev: "BOS", team_name: "Boston Bruins", division: "Atlantic", wins: 3, losses: 1, ot_losses: 0, points: 6, division_sequence: 4 },
    ];
    afterEach(() => window.localStorage.clear());

    it("invites you to pick a team, then pins its card", async () => {
      renderAt("/", { standings, playoffOddsByTeam: { PIT: 0.57 } });

      await userEvent.selectOptions(screen.getByRole("combobox", { name: /follow a team/i }), "PIT");

      expect(screen.getByRole("region", { name: "My team: Pittsburgh Penguins" })).toBeInTheDocument();
      expect(screen.getByText("57%")).toBeInTheDocument();
      expect(screen.queryByRole("combobox", { name: /follow a team/i })).not.toBeInTheDocument();
    });

    it("shows the remembered team straight away", () => {
      window.localStorage.setItem("nhl-dash:favorite-team", "BOS");

      renderAt("/", { standings });

      expect(screen.getByRole("region", { name: "My team: Boston Bruins" })).toBeInTheDocument();
    });
  });

  it("an unfollow from the card can be undone, even the last team, main team first again", async () => {
    const row = (team_abbrev, team_name) => ({
      team_abbrev, team_name, division: "Metropolitan", logo_url: null, wins: 2, losses: 2, ot_losses: 0, points: 4,
      division_sequence: 5, streak_code: "L", streak_count: 2,
    });
    window.localStorage.setItem("nhl-dash:followed-teams", JSON.stringify(["PIT", "BOS"]));
    renderAt("/", { standings: [row("PIT", "Pittsburgh Penguins"), row("BOS", "Boston Bruins")] });

    await userEvent.click(screen.getByRole("button", { name: "Edit" }));
    await userEvent.click(screen.getByRole("button", { name: "Stop following PIT" }));
    expect(JSON.parse(window.localStorage.getItem("nhl-dash:followed-teams"))).toEqual(["BOS"]);
    expect(screen.getByRole("status")).toHaveTextContent("Stopped following PIT · Undo");

    await userEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(JSON.parse(window.localStorage.getItem("nhl-dash:followed-teams"))).toEqual(["PIT", "BOS"]);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();

    window.localStorage.setItem("nhl-dash:followed-teams", JSON.stringify(["PIT"]));
    window.dispatchEvent(new Event("storage"));
    await userEvent.click(await screen.findByRole("button", { name: "Edit" }));
    await userEvent.click(screen.getByRole("button", { name: "Stop following PIT" }));
    expect(screen.queryByRole("region", { name: /My team/ })).not.toBeInTheDocument(); // the card is gone...
    await userEvent.click(screen.getByRole("button", { name: "Undo" })); // ...but the undo isn't
    expect(JSON.parse(window.localStorage.getItem("nhl-dash:followed-teams"))).toEqual(["PIT"]);
    window.localStorage.clear();
  });
});
