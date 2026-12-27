import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import MyTeamPage from "./MyTeamPage.jsx";
import * as push from "../utils/push.js";
import { clearResponseCache } from "../utils/responseCache.js";

// PP-022 fixtures: first visit, one favorite, multiple favorites, unfollow and
// an unavailable schedule. Network responses are local; shapes follow
// GET /teams/{abbrev}/schedule (backend/nhl_games.py summarize_team_schedule),
// GET /playoff-line and GET /news?team=.
vi.mock("../utils/push.js", () => ({
  pushSupport: vi.fn(() => "ready"),
  currentSubscription: vi.fn(async () => null),
  enableAlerts: vi.fn(async () => "granted"),
  disableAlerts: vi.fn(async () => {}),
  updateAlertTeams: vi.fn(async () => {}),
  alertPrefs: vi.fn(() => ({ starts: true, goals: true, goals_against: true, finals: true, value: false, breaking_news: false, muted: [] })),
  setAlertPrefs: vi.fn(),
}));

const row = (abbrev, name, extra) => ({
  team_abbrev: abbrev, team_name: name, division: "Metropolitan", logo_url: null,
  wins: 20, losses: 10, ot_losses: 4, points: 44, division_sequence: 2, streak_code: "W", streak_count: 3, ...extra,
});
const STANDINGS = [row("PIT", "Pittsburgh Penguins"), row("BOS", "Boston Bruins", { division: "Atlantic", wins: 18 }), row("FLA", "Florida Panthers")];

const game = (id, opponent, extra) => ({
  id, opponent, home: true, opponent_logo: null, date: "2026-12-20", start_time_utc: "2026-12-20T00:00:00Z", state: "FUT", ...extra,
});
const final = (id, opponent, us, them, result, extra) =>
  game(id, opponent, { state: "OFF", team_score: us, opponent_score: them, result, last_period_type: "REG", ...extra });
const schedule = (team, extra) => ({
  team,
  live: null,
  recent: [final(13, "WSH", 4, 2, "W", { home: false, date: "2026-12-21" }), final(12, "MTL", 2, 3, "L"), final(11, "PHI", 5, 1, "W")],
  upcoming: [game(21, "CBJ", { home: false }), game(22, "NYR"), game(23, "NJD"), game(24, "TOR")],
  plays_today: false,
  ...extra,
});

const FOLLOW_KEY = "nhl-dash:followed-teams";
const followed = () => JSON.parse(window.localStorage.getItem(FOLLOW_KEY));

// fetch by route; `schedules[abbrev]` is a body, or a number for an error status.
function mockApi(schedules = {}, playoffLine = null, slate = []) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    if (url.includes("/games/date/")) return { ok: true, json: async () => ({ games: slate }) };
    if (playoffLine && url.endsWith("/playoff-line")) return { ok: true, json: async () => playoffLine };
    const team = /\/teams\/([A-Z]{3})\/schedule$/.exec(url)?.[1];
    if (team) {
      const body = schedules[team] ?? schedule(team);
      return typeof body === "number" ? { ok: false, status: body } : { ok: true, json: async () => body };
    }
    if (url.includes("/news")) return { ok: true, json: async () => ({ headlines: [] }) };
    return { ok: false, status: 404 }; // no playoff line: the insight falls back to recent form
  });
}

function Where() {
  return <span data-testid="where">{useLocation().pathname}</span>;
}

function renderPage(props = {}) {
  return render(
    <MemoryRouter initialEntries={["/my-team"]}>
      <Routes>
        <Route path="/my-team" element={<MyTeamPage standings={STANDINGS} playoffOddsByTeam={{ PIT: 0.62 }} {...props} />} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>
  );
}

describe("MyTeamPage (PP-022)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    push.currentSubscription.mockResolvedValue(null); // alerts off unless a test turns them on
  });
  afterEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it("first visit: an optional chooser and a skip path to Scores, with no team requests", async () => {
    const fetchMock = mockApi();
    renderPage();

    expect(screen.getByRole("heading", { level: 1, name: "My Team" })).toBeInTheDocument();
    expect(screen.getByText(/saved in\s+this browser only: no account/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /continue to scores/i })).toHaveAttribute("href", "/");
    expect(screen.getByRole("link", { name: /see all games on scores/i })).toHaveAttribute("href", "/");
    expect(fetchMock).not.toHaveBeenCalled();

    await userEvent.selectOptions(screen.getByRole("combobox", { name: /follow a team/i }), "BOS");
    expect(followed()).toEqual(["BOS"]);
    expect(await screen.findByRole("heading", { level: 1, name: "Boston Bruins" })).toBeInTheDocument();
    expect(push.enableAlerts).not.toHaveBeenCalled(); // following never opts in to alerts
  });

  it("one favorite: identity to the roster, next game, latest result, one insight and each fixture to its own game", async () => {
    window.localStorage.setItem(FOLLOW_KEY, JSON.stringify(["PIT"]));
    mockApi();
    renderPage();

    const identity = screen.getByRole("link", { name: /pittsburgh penguins: roster and team page/i });
    expect(identity).toHaveAttribute("href", "/teams/PIT");
    expect(within(identity).getByRole("heading", { level: 1, name: "Pittsburgh Penguins" })).toBeInTheDocument();
    expect(screen.getByText("20-10-4 · 44 PTS · 2nd Metropolitan · W3 streak")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /playoff odds 62%/i })).toHaveAttribute("href", "/playoffs");
    expect(screen.queryByRole("group", { name: /show one of your teams/i })).not.toBeInTheDocument();

    expect(await screen.findByRole("link", { name: /next game.*@ CBJ.*open preview/i })).toHaveAttribute("href", "/games/21");
    expect(screen.getByRole("link", { name: /latest result · Dec 21.*Won.*4–2.*@ WSH.*review the game/i })).toHaveAttribute("href", "/games/13");
    expect(screen.getByRole("heading", { name: /recent form/i })).toBeInTheDocument();
    expect(screen.getByText(/PIT won 2 of its last 3, scoring/)).toBeInTheDocument();

    const upNext = within(screen.getByRole("region", { name: "Up next" })).getAllByRole("link");
    expect(upNext.map((a) => a.getAttribute("href"))).toEqual(["/games/22", "/games/23", "/games/24"]); // three, after the lead game
    expect(screen.getByRole("link", { name: /full PIT roster/i })).toHaveAttribute("href", "/teams/PIT");
    expect(screen.getByRole("link", { name: /see all games on scores/i })).toHaveAttribute("href", "/");
  });

  it("leads the insight with the playoff race when the daily line covers the team", async () => {
    window.localStorage.setItem(FOLLOW_KEY, JSON.stringify(["PIT"]));
    const today = new Date().toISOString().slice(0, 10);
    mockApi({}, {
      as_of_date: today, games_remaining: 900, season_games: 82, source: "sim",
      cutline: { Eastern: { p25: 92, p50: 95, p75: 98 } },
      teams: { PIT: { conference: "Eastern", gp: 34, pts: 44, otl: 4, point_pctg: 0.647, games_left: 48 } },
    });
    renderPage();

    expect(await screen.findByRole("heading", { name: /insight · playoff race/i })).toBeInTheDocument();
    expect(screen.getByText(/^Need\s~95\spts/)).toBeInTheDocument();
    expect(screen.getByText(/PuckPulse daily season simulation, as of/)).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /recent form/i })).not.toBeInTheDocument(); // one insight only
  });

  it("uses only the matching scoreboard clock when another game leads the slate", async () => {
    window.localStorage.setItem(FOLLOW_KEY, JSON.stringify(["PIT"]));
    const live = game(30, "CAR", { state: "LIVE", team_score: 2, opponent_score: 1 });
    const matchup = { gameState: "LIVE", awayTeam: { abbrev: "CAR", score: 1 }, homeTeam: { abbrev: "PIT", score: 2 } };
    mockApi({ PIT: schedule("PIT", { live }) }, null, [
      { ...matchup, id: 29, clock: { timeRemaining: "01:23" } },
      { ...matchup, id: 30, clock: { timeRemaining: "08:42" } },
    ]);
    renderPage();
    const clock = await screen.findByText(/08:42/);
    expect(clock.closest("a")).toHaveAttribute("href", "/games/30");
    expect(screen.queryByText(/01:23/)).toBeNull();
  });

  it("shows a live game first, linked to its Game Center", async () => {
    window.localStorage.setItem(FOLLOW_KEY, JSON.stringify(["PIT"]));
    mockApi({ PIT: schedule("PIT", { live: game(30, "CAR", { state: "LIVE", team_score: 2, opponent_score: 1 }) }) });
    renderPage();

    const live = await screen.findByRole("link", { name: /live.*vs CAR.*2–1.*open game center/i });
    expect(live).toHaveAttribute("href", "/games/30");
    expect(screen.queryByText("Next game")).not.toBeInTheDocument();
    expect(screen.queryByText(/latest result/i)).not.toBeInTheDocument();
    const form = screen.getByRole("region", { name: "Recent form" });
    expect(within(form).getAllByRole("link")[0]).toHaveAttribute("href", "/games/13");
    // The whole upcoming list is "up next" while the team is live.
    expect(within(screen.getByRole("region", { name: "Up next" })).getAllByRole("link")).toHaveLength(3);
  });

  it("idle team with nothing scheduled and no results: says so and hides the empty sections", async () => {
    window.localStorage.setItem(FOLLOW_KEY, JSON.stringify(["PIT"]));
    mockApi({ PIT: schedule("PIT", { recent: [], upcoming: [] }) });
    renderPage();

    expect(await screen.findByText("No upcoming game is on the schedule yet.")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Up next" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /insight/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/latest result/i)).not.toBeInTheDocument();
  });

  it("multiple favorites: switching shows another team without changing who is followed or alert consent", async () => {
    window.localStorage.setItem(FOLLOW_KEY, JSON.stringify(["PIT", "BOS", "FLA"]));
    push.currentSubscription.mockResolvedValue({ endpoint: "https://push.example/sub" }); // alerts already on
    const fetchMock = mockApi();
    renderPage();
    expect(await screen.findByRole("button", { name: /alerts on/i })).toHaveAttribute("aria-pressed", "true");
    const alertCalls = push.updateAlertTeams.mock.calls.length;

    const switcher = screen.getByRole("group", { name: /show one of your teams/i });
    const buttons = within(switcher).getAllByRole("button");
    expect(buttons.map((b) => b.textContent)).toEqual(["PIT, Pittsburgh Penguins", "BOS, Boston Bruins", "FLA, Florida Panthers"]);
    expect(buttons[0]).toHaveAttribute("aria-pressed", "true");

    await userEvent.click(buttons[1]);
    expect(screen.getByRole("heading", { level: 1, name: "Boston Bruins" })).toBeInTheDocument();
    expect(screen.getByText("Following")).toBeInTheDocument();
    expect(within(switcher).getByRole("button", { name: /BOS/ })).toHaveAttribute("aria-pressed", "true");
    expect(await screen.findByRole("link", { name: /next game/i })).toHaveAttribute("href", "/games/21");
    expect(fetchMock).toHaveBeenCalledWith(expect.stringMatching(/\/teams\/BOS\/schedule$/));

    expect(followed()).toEqual(["PIT", "BOS", "FLA"]);
    expect(screen.getByRole("button", { name: /alerts on/i })).toHaveAttribute("aria-pressed", "true");
    expect(push.enableAlerts).not.toHaveBeenCalled();
    expect(push.disableAlerts).not.toHaveBeenCalled();
    expect(push.setAlertPrefs).not.toHaveBeenCalled();
    expect(push.updateAlertTeams.mock.calls.length).toBe(alertCalls); // same followed teams: nothing re-saved

    // Making BOS the main team reorders the list; consent stays as it was.
    await userEvent.click(screen.getByRole("button", { name: "Make BOS my main team" }));
    expect(followed()).toEqual(["BOS", "PIT", "FLA"]);
    expect(screen.getByText("★ My team")).toBeInTheDocument();
    expect(push.enableAlerts).not.toHaveBeenCalled();
    expect(push.disableAlerts).not.toHaveBeenCalled();
  });

  it("multiple favorites with alerts off: switching never turns them on", async () => {
    window.localStorage.setItem(FOLLOW_KEY, JSON.stringify(["PIT", "BOS"]));
    mockApi();
    renderPage();
    await userEvent.click(screen.getByRole("button", { name: /BOS/ }));
    await userEvent.click(screen.getByRole("button", { name: /PIT/ }));
    expect(screen.getByRole("button", { name: /goal alerts/i })).toHaveAttribute("aria-pressed", "false");
    expect(push.enableAlerts).not.toHaveBeenCalled();
    expect(push.updateAlertTeams).not.toHaveBeenCalled();
  });

  it("unfollow is reversible: undo puts the team back, and unfollowing the last team returns to the chooser", async () => {
    window.localStorage.setItem(FOLLOW_KEY, JSON.stringify(["PIT", "BOS"]));
    mockApi();
    renderPage();

    await userEvent.click(screen.getByRole("button", { name: /BOS/ }));
    await userEvent.click(screen.getByRole("button", { name: "Stop following BOS" }));
    expect(followed()).toEqual(["PIT"]);
    expect(screen.getByRole("heading", { level: 1, name: "Pittsburgh Penguins" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Stopped following BOS");

    await userEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(followed()).toEqual(["PIT", "BOS"]);
    expect(screen.getByRole("heading", { level: 1, name: "Boston Bruins" })).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Stop following BOS" }));
    await userEvent.click(screen.getByRole("button", { name: "Stop following PIT" }));
    expect(followed()).toEqual([]);
    expect(screen.getByRole("heading", { level: 1, name: "My Team" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /continue to scores/i })).toBeInTheDocument();
    expect(push.disableAlerts).not.toHaveBeenCalled();
  });

  it("unavailable schedule: explains the missing feed and retries without losing the favorite", async () => {
    window.localStorage.setItem(FOLLOW_KEY, JSON.stringify(["PIT"]));
    const fetchMock = mockApi({ PIT: 503 });
    renderPage();

    expect(await screen.findByRole("heading", { name: "Schedule unavailable" })).toBeInTheDocument();
    expect(screen.getByText(/You're still following them; nothing was changed/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /pittsburgh penguins: roster/i })).toHaveAttribute("href", "/teams/PIT");
    expect(screen.getByRole("link", { name: /see all games on scores/i })).toHaveAttribute("href", "/");
    expect(followed()).toEqual(["PIT"]);

    fetchMock.mockImplementation(async (url) =>
      url.endsWith("/teams/PIT/schedule") ? { ok: true, json: async () => schedule("PIT") } : { ok: false, status: 404 });
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("link", { name: /next game/i })).toHaveAttribute("href", "/games/21");
    expect(screen.queryByRole("heading", { name: "Schedule unavailable" })).not.toBeInTheDocument();
    expect(followed()).toEqual(["PIT"]);
  });

  it("switching to a favorite whose schedule fails never shows the previous team's games", async () => {
    clearResponseCache(); // no cached FLA copy: the failure must show the unavailable state
    window.localStorage.setItem(FOLLOW_KEY, JSON.stringify(["PIT", "FLA"]));
    mockApi({ PIT: schedule("PIT", { upcoming: [game(41, "OTT", { home: false })] }), FLA: 503 });
    renderPage();
    expect(await screen.findByRole("link", { name: /next game.*@ OTT/i })).toHaveAttribute("href", "/games/41");

    await userEvent.click(screen.getByRole("button", { name: /FLA/ }));
    expect(screen.getByRole("heading", { level: 1, name: "Florida Panthers" })).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "Schedule unavailable" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /OTT/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /next game/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/latest result/i)).not.toBeInTheDocument();
    expect(followed()).toEqual(["PIT", "FLA"]);
  });

  it("keeps a followed team on screen while the standings are unavailable", async () => {
    window.localStorage.setItem(FOLLOW_KEY, JSON.stringify(["PIT"]));
    mockApi();
    renderPage({ standings: [] });

    expect(screen.getByRole("heading", { level: 1, name: "PIT" })).toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: /follow a team/i })).not.toBeInTheDocument();
    expect(await screen.findByRole("link", { name: /next game/i })).toHaveAttribute("href", "/games/21");
  });

  it("a fixture opens its own game", async () => {
    window.localStorage.setItem(FOLLOW_KEY, JSON.stringify(["PIT"]));
    mockApi();
    renderPage();
    const [first] = within(await screen.findByRole("region", { name: "Up next" })).getAllByRole("link");
    await userEvent.click(first);
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent("/games/22"));
  });
});
