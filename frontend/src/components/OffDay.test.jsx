import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import ScoresPage from "../pages/ScoresPage.jsx";
import { clearResponseCache } from "../utils/responseCache.js";
import { shiftDate, todayISO } from "../utils/dates.js";

// PP-021: Scores on a day without games, through the real page and routes.
// A fixed clock (Date only; timers stay real), so "still to start" never depends on when tests run.
vi.useFakeTimers({ toFake: ["Date"] });
vi.setSystemTime(new Date(2026, 11, 26, 10, 0)); // local 10:00, Dec 26 2026
afterAll(() => vi.useRealTimers());
const today = todayISO();
const next = shiftDate(today, 1);
const last = shiftDate(today, -2);

const team = (abbrev, score) => ({ abbrev, ...(score != null ? { score } : {}) });
const upcoming = (id, away, home, hour) => ({
  id, gameState: "FUT", startTimeUTC: `${next}T${hour}:00:00Z`, awayTeam: team(away), homeTeam: team(home),
});
const final = (id, away, as, home, hs, extra = {}) => ({
  id, gameState: "OFF", startTimeUTC: `${last}T23:00:00Z`, awayTeam: team(away, as), homeTeam: team(home, hs),
  gameOutcome: { lastPeriodType: "REG" }, ...extra,
});
const standings = [
  { team_abbrev: "PIT", team_name: "Pittsburgh Penguins", division: "Metropolitan", wins: 2, losses: 2, ot_losses: 0, points: 4 },
  { team_abbrev: "BUF", team_name: "Buffalo Sabres", division: "Atlantic", wins: 3, losses: 1, ot_losses: 0, points: 6 },
];

function Probe() {
  const location = useLocation();
  return <div data-testid="location">{`${location.pathname}${location.search}`}</div>;
}

// routes: { [date]: games[] | "error" }, calendar: response | "error"
function mockApi({ days = {}, calendar }) {
  globalThis.fetch = vi.fn().mockImplementation((url) => {
    const u = String(url);
    const ok = (body) => Promise.resolve({ ok: true, json: () => Promise.resolve(body) });
    const fail = () => Promise.resolve({ ok: false, status: 503, json: () => Promise.resolve({}) });
    if (u.includes("/games/calendar/")) return calendar === "error" ? fail() : ok(calendar);
    const day = /\/games\/date\/(\d{4}-\d{2}-\d{2})$/.exec(u)?.[1];
    if (day) return days[day] === "error" ? fail() : ok({ games: days[day] || [] });
    if (u.includes("/schedule")) return ok({ live: null, recent: [], upcoming: [] });
    return ok({});
  });
}
const calendarWith = (entries, bounds = {}) => ({
  season_start: "2026-10-07", season_end: "2027-06-20", ...bounds,
  days: entries.map(([date, games]) => ({ date, games })),
});
const urls = () => globalThis.fetch.mock.calls.map(([u]) => String(u));

function renderAt(path, props = {}) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/" element={<><ScoresPage {...props} /><Probe /></>} />
        <Route path="/games/:gameId" element={<Probe />} />
        <Route path="/my-team" element={<Probe />} />
        <Route path="/explore" element={<Probe />} />
      </Routes>
    </MemoryRouter>
  );
}

beforeEach(() => clearResponseCache());
afterEach(() => window.localStorage.clear());

describe("Scores off day (PP-021)", () => {
  const slate = {
    [next]: [upcoming(11, "BOS", "TOR", "23"), upcoming(10, "BUF", "NJD", "22")],
    [last]: [final(1, "NYR", 2, "PHI", 3), final(2, "BUF", 1, "NJD", 3, { threeMinRecap: "/video/buf-at-njd-recap-1" })],
  };
  const busyCalendar = calendarWith([[last, 2], [next, 2]]);

  it("shows the next puck drop, the latest final and between-game paths, all linked", async () => {
    mockApi({ days: slate, calendar: busyCalendar });
    renderAt("/", { standings });

    // The board's no-games line appears once, as the panel's heading.
    const panel = await screen.findByRole("region", { name: "No games scheduled today." });
    expect(screen.getAllByText("No games scheduled today.")).toHaveLength(1);
    expect(await within(panel).findByText(/First up: BUF at NJD · 2 games/)).toBeInTheDocument();
    expect(within(panel).getByRole("link", { name: "Open BUF at NJD in Game Center" })).toHaveAttribute("href", "/games/10");
    expect(within(panel).getByRole("link", { name: "Tomorrow's games" })).toHaveAttribute("href", `/?date=${next}`);

    expect(await within(panel).findByText("BUF 1, NJD 3")).toBeInTheDocument();
    expect(within(panel).getByRole("link", { name: "Watch the BUF at NJD recap on NHL.com" }))
      .toHaveAttribute("href", "https://www.nhl.com/video/buf-at-njd-recap-1");
    expect(within(panel).getByRole("link", { name: "All 2 results" })).toHaveAttribute("href", `/?date=${last}`);
    expect(within(panel).getByRole("link", { name: "Player analytics" })).toHaveAttribute("href", "/explore");
    expect(within(panel).getByRole("link", { name: /^Beat the Pulse/ })).toHaveAttribute("href", "/pickem");

    // One follow prompt on the page (the existing picker under the board); following links My Team.
    expect(screen.getAllByRole("combobox", { name: /follow a team/i })).toHaveLength(1);
    expect(screen.getAllByText(/follow a team/i)).toHaveLength(1);
    expect(within(panel).queryByRole("combobox")).toBeNull();
    await userEvent.selectOptions(screen.getByRole("combobox", { name: /follow a team/i }), "PIT");
    expect(JSON.parse(window.localStorage.getItem("nhl-dash:followed-teams"))).toEqual(["PIT"]);
    expect(await within(panel).findByRole("link", { name: "My Team" })).toHaveAttribute("href", "/my-team");

    // Bounded: one calendar month and two days besides today; no polling of them.
    expect(urls().filter((u) => u.includes("/games/calendar/"))).toHaveLength(1);
    const days = urls().map((u) => /\/games\/date\/(.+)$/.exec(u)?.[1]).filter(Boolean);
    expect([...new Set(days)].sort()).toEqual([last, today, next]);
  });

  it("opens the final in Game Center with Back to the same day, by keyboard", async () => {
    mockApi({ days: slate, calendar: busyCalendar });
    renderAt(`/?date=${shiftDate(today, -1)}`);
    const link = await screen.findByRole("link", { name: "Open BUF at NJD final in Game Center" });
    link.focus();
    await userEvent.keyboard("{Enter}");
    expect(screen.getByTestId("location")).toHaveTextContent("/games/2");
  });

  it("names a selected past or future date without calling it today", async () => {
    mockApi({ days: slate, calendar: busyCalendar });
    renderAt(`/?date=${shiftDate(today, -1)}`);
    expect(await screen.findByRole("region", { name: "No games on this day." })).toBeInTheDocument();
    // The quick link back to the next day's slate keeps the Scores route and date navigation.
    await userEvent.click(await screen.findByRole("link", { name: "Tomorrow's games" }));
    expect(screen.getByTestId("location")).toHaveTextContent(`/?date=${next}`);
  });

  it("keeps the earliest start as the next puck drop and lists a later followed game apart", async () => {
    window.localStorage.setItem("nhl-dash:followed-teams", JSON.stringify(["TOR"]));
    mockApi({ days: slate, calendar: busyCalendar });
    renderAt("/", { standings: [...standings, { team_abbrev: "TOR", team_name: "Toronto Maple Leafs", division: "Atlantic" }] });
    expect(await screen.findByText(/First up: BUF at NJD · 2 games/)).toBeInTheDocument();
    expect(screen.getByText(/Your team: BOS at TOR · Tomorrow/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open BOS at TOR in Game Center" })).toHaveAttribute("href", "/games/11");
    expect(screen.getByText("Following Toronto Maple Leafs")).toBeInTheDocument();
  });

  it("calls the offseason by name and points to the opener", async () => {
    // The opener is ahead of the fixed clock (a future season), so it previews.
    mockApi({ days: { "2027-10-06": [{ ...upcoming(5, "CHI", "FLA", "23"), startTimeUTC: "2027-10-06T23:00:00Z" }] },
      calendar: calendarWith([], { season_start: "2027-10-06", season_end: "2028-06-18" }) });
    renderAt("/?date=2027-08-01");
    const panel = await screen.findByRole("region", { name: "No games on this day." });
    expect(within(panel).getByText("Offseason")).toBeInTheDocument();
    expect(within(panel).getByRole("heading", { name: "Season opener" })).toBeInTheDocument();
    expect(await within(panel).findByRole("link", { name: "Open CHI at FLA in Game Center" })).toHaveAttribute("href", "/games/5");
  });

  it("after the final, says next season's schedule isn't posted and shows the last game", async () => {
    mockApi({ days: { "2026-06-20": [final(9, "EDM", 2, "FLA", 4)] }, calendar: calendarWith([], { season_start: "2025-10-07", season_end: "2026-06-20" }) });
    renderAt("/?date=2026-07-15");
    const panel = await screen.findByRole("region", { name: "No games on this day." });
    expect(await within(panel).findByText("Next season's schedule isn't posted yet.")).toBeInTheDocument();
    expect(within(panel).getByRole("heading", { name: "Last game of the season" })).toBeInTheDocument();
    expect(await within(panel).findByText("EDM 2, FLA 4")).toBeInTheDocument();
  });

  it("never calls an empty answer an off day when the calendar expects games", async () => {
    mockApi({ days: slate, calendar: calendarWith([[today, 8], [next, 2]]) });
    renderAt("/");
    expect(await screen.findByText(/lists 8 games on this day, but the scoreboard came back empty/)).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: /^No games/ })).toBeNull();
  });

  it("shows unavailable, with retry, when the calendar can't be read", async () => {
    mockApi({ days: slate, calendar: "error" });
    renderAt("/");
    expect(await screen.findByText(/Couldn't check the schedule around this day/)).toBeInTheDocument();
    const before = urls().filter((u) => u.includes("/games/calendar/")).length;
    mockApi({ days: slate, calendar: busyCalendar });
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText(/First up: BUF at NJD/)).toBeInTheDocument();
    expect(before).toBe(1);
  });

  it("keeps the next date but says when its start times are missing", async () => {
    mockApi({ days: { ...slate, [next]: "error" }, calendar: busyCalendar });
    renderAt("/");
    expect(await screen.findByText("Start times are unavailable right now.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Tomorrow's games" })).toBeInTheDocument();
  });

  it("browsing a past empty day never previews played, live or postponed games as the next puck drop", async () => {
    const past = shiftDate(today, -10);
    const after = shiftDate(today, -9);
    const before = shiftDate(today, -11);
    const played = [
      { ...final(30, "MIN", 1, "WPG", 2), startTimeUTC: `${after}T23:00:00Z` },
      { ...final(31, "CAR", 4, "FLA", 3), startTimeUTC: `${after}T23:30:00Z` },
      { ...upcoming(32, "CHI", "STL", "20"), startTimeUTC: `${after}T20:00:00Z`, gameScheduleState: "PPD" },
      { id: 33, gameState: "LIVE", startTimeUTC: `${after}T19:00:00Z`, awayTeam: team("ANA", 1), homeTeam: team("SJS", 0) },
    ];
    mockApi({ days: { [after]: played.slice(0, 3), [before]: [final(40, "NSH", 2, "DAL", 1)] },
      calendar: calendarWith([[before, 1], [after, 3]]) });
    const view = renderAt(`/?date=${past}`);
    const panel = await screen.findByRole("region", { name: "No games on this day." });
    expect(await within(panel).findByRole("heading", { name: "Next game day" })).toBeInTheDocument();
    expect(within(panel).queryByRole("heading", { name: "Next puck drop" })).toBeNull();
    expect(within(panel).getByText("2 results")).toBeInTheDocument();
    expect(within(panel).queryByRole("link", { name: /^Open (MIN|CAR|CHI) at/ })).toBeNull();
    expect(within(panel).queryByText(/First up/)).toBeNull();
    expect(within(panel).getByRole("link", { name: /'s results$/ })).toHaveAttribute("href", `/?date=${after}`);

    // A live game on that day isn't a puck drop either.
    view.unmount();
    clearResponseCache();
    mockApi({ days: { [after]: [played[3]], [before]: [] }, calendar: calendarWith([[before, 1], [after, 1]]) });
    renderAt(`/?date=${past}`);
    expect(await screen.findByText("Games are under way.")).toBeInTheDocument();
  });

  it.each([
    ["a stale FUT game (start already past)", { gameState: "FUT", startTimeUTC: new Date(Date.now() - 3_600_000).toISOString() }],
    ["an unknown game state", { gameState: "TBD" }],
  ])("never previews %s as the next puck drop", async (_, extra) => {
    mockApi({ days: { ...slate, [next]: [{ ...upcoming(60, "CHI", "STL", "22"), ...extra }] }, calendar: busyCalendar });
    renderAt("/");
    expect(await screen.findByRole("heading", { name: "Next game day" })).toBeInTheDocument();
    expect(screen.getByText("No games still to start.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Open CHI at STL in Game Center" })).toBeNull();
    expect(screen.queryByText(/First up/)).toBeNull();
  });

  it("previews a future PRE game as the next puck drop", async () => {
    mockApi({ days: { ...slate, [next]: [{ ...upcoming(61, "CHI", "STL", "22"), gameState: "PRE" }] }, calendar: busyCalendar });
    renderAt("/");
    expect(await screen.findByText("First up: CHI at STL")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open CHI at STL in Game Center" })).toHaveAttribute("href", "/games/61");
  });

  it("a postponed-only next day shows the day link, not a preview", async () => {
    mockApi({ days: { ...slate, [next]: [{ ...upcoming(50, "CHI", "STL", "22"), gameScheduleState: "PPD" }, { ...upcoming(51, "UTA", "SEA", "23"), gameScheduleState: "CNCL" }] },
      calendar: busyCalendar });
    renderAt("/");
    expect(await screen.findByText("No games still to start.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Open (CHI|UTA) at/ })).toBeNull();
    expect(screen.getByRole("link", { name: "Tomorrow's games" })).toHaveAttribute("href", `/?date=${next}`);
  });

  it("treats a malformed next-day answer as unavailable, never as no games", async () => {
    mockApi({ days: slate, calendar: busyCalendar });
    const real = globalThis.fetch;
    globalThis.fetch = vi.fn((url) => (String(url).endsWith(`/games/date/${next}`)
      ? Promise.resolve({ ok: true, json: () => Promise.resolve({}) }) : real(url)));
    renderAt("/");
    expect(await screen.findByText("Start times are unavailable right now.")).toBeInTheDocument();
    expect(screen.queryByText(/First up/)).toBeNull();
  });

  it("does not show the off day while loading or when the schedule fails", async () => {
    mockApi({ days: { [today]: "error" }, calendar: busyCalendar });
    renderAt("/");
    expect(await screen.findByText(/Scores are unavailable right now/)).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: /^No games/ })).toBeNull();
    expect(urls().some((u) => u.includes("/games/calendar/"))).toBe(false);
  });

  it("later starts and a busy night with an idle favorite keep the league slate", async () => {
    window.localStorage.setItem("nhl-dash:followed-teams", JSON.stringify(["PIT"]));
    const later = [
      { ...upcoming(20, "BOS", "TOR", "23"), startTimeUTC: `${today}T23:59:00Z` },
      { ...upcoming(21, "EDM", "VAN", "23"), startTimeUTC: `${today}T23:59:00Z` },
    ];
    mockApi({ days: { [today]: later }, calendar: busyCalendar });
    renderAt("/", { standings });
    expect(await screen.findByRole("button", { name: /^BOS at TOR/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^EDM at VAN/ })).toBeInTheDocument();
    expect(screen.queryByText("No games scheduled today.")).toBeNull();
    expect(screen.queryByRole("region", { name: /^No games/ })).toBeNull();
    expect(urls().some((u) => u.includes("/games/calendar/"))).toBe(false);
  });
});
