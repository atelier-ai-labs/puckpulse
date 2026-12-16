// PP-019: the "What you're seeing" line beside the shot and danger maps, on
// the replay fixture and in the live, final, unavailable-map and no-game states.
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import ShotMap from "./ShotMap.jsx";
import Scoreboard from "./Scoreboard.jsx";
import { replayGame, replayShotMap } from "../test/replayShotMap.js";

const response = (body, ok = true) => Promise.resolve({ ok, json: async () => body });
const map = () => within(screen.getByRole("region", { name: "Shot locations" }));
const explainer = () => within(map().getByRole("region", { name: "What you're seeing" }));
const line = () => explainer().getByText(/^(Over the game|So far|In the)/).textContent;

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(() => response(replayShotMap)));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("replays the same explanation for the same data and follows the period and map", async () => {
  const user = userEvent.setup();
  const { unmount } = render(<ShotMap game={replayGame} />);
  await screen.findByText("Shot map");
  const whole = line();
  expect(whole).toBe(
    "Over the game, NJD had more shots on goal (20–14), but BUF had the more dangerous chances: 2.44 expected goals to 1.66.",
  );
  unmount();
  render(<ShotMap game={replayGame} />);
  await screen.findByText("Shot map");
  expect(line()).toBe(whole);

  await user.click(map().getByRole("button", { name: "2nd" }));
  expect(line()).toBe("In the 2nd, NJD led in shots on goal (7–3) and in chance quality (1.00 expected goals to 0.19).");
  // The map still answers the same filters: 10 shots on goal in the 2nd, Hischier's goal selected.
  expect(map().getByText("7 / 10")).toBeInTheDocument();

  await user.click(map().getByRole("button", { name: "All" }));
  await user.click(map().getByRole("button", { name: "Danger map" }));
  expect(line()).toBe(
    "Over the game, BUF had the more dangerous chances (2.44 expected goals to 1.66), even though NJD had more shots on goal (20–14).",
  );
  expect(explainer().getByText(/Hotter colors mean more dangerous chances/)).toBeInTheDocument();

  await user.click(map().getByLabelText("Exclude empty net"));
  expect(line()).toBe("Over the game, chance quality was close: NJD 1.66 expected goals, BUF 1.54 with empty-net attempts left out.");
  expect(explainer().getByText("All periods · Empty-net attempts excluded")).toBeInTheDocument();

  // Back to the same filters, back to the same words.
  await user.click(map().getByRole("button", { name: "Shot map" }));
  expect(line()).toBe(whole);
});

// A native <details>/<summary>: browsers open it with Enter, Space or a tap.
// jsdom only implements the click, so that's what this checks.
it("keeps the numbers and definitions one step away", async () => {
  const user = userEvent.setup();
  render(<ShotMap game={replayGame} />);
  await screen.findByText("Shot map");
  const summary = explainer().getByText("Numbers and definitions");
  expect(summary.tagName).toBe("SUMMARY");
  await user.click(summary);
  expect(summary.closest("details")).toHaveAttribute("open");
  const table = explainer().getByRole("table");
  expect(within(table).getByRole("row", { name: /Shots on goal 20 14/ })).toBeInTheDocument();
  expect(within(table).getByRole("row", { name: /Expected goals \(xG\) 1.66 2.44/ })).toBeInTheDocument();
  expect(explainer().getByText("Expected goals (xG)", { selector: "dt" })).toBeInTheDocument();
  expect(explainer().getByText(/not betting advice/)).toBeInTheDocument();
});

it("explains a live game in the present and still steps through shots", async () => {
  const user = userEvent.setup();
  const live = { ...replayGame, gameState: "LIVE", periodDescriptor: { number: 2 } };
  render(<ShotMap game={live} live />);
  await screen.findByText("Shot map");
  expect(line()).toMatch(/^So far, NJD has more shots on goal \(20–14\), but BUF has had the more dangerous chances/);
  await user.click(map().getByRole("button", { name: "2nd" }));
  expect(line()).toMatch(/^In the 2nd so far, NJD leads in shots on goal/);
  expect(explainer().getByText(/refreshed every 30 seconds/)).toBeInTheDocument();
  await user.click(map().getByLabelText("Next shot"));
  expect(map().getByText("8 / 10")).toBeInTheDocument();
});

it("shows no explanation and no map controls when the map is unavailable", async () => {
  globalThis.fetch.mockImplementation(() => response({ available: false, reason: "malformed_feed" }));
  const { unmount } = render(<ShotMap game={replayGame} />);
  expect(await screen.findByRole("status")).toHaveTextContent("No shot locations available yet.");
  expect(screen.queryByText("What you're seeing")).not.toBeInTheDocument();
  expect(screen.queryAllByRole("button")).toHaveLength(0);
  unmount();

  globalThis.fetch.mockImplementation(() => response({}, false));
  render(<ShotMap game={replayGame} />);
  expect(await screen.findByText("Shot map unavailable right now.")).toBeInTheDocument();
  expect(screen.queryByText("What you're seeing")).not.toBeInTheDocument();
});

it("explains the selected final game on the desktop scoreboard, and nothing on a no-game day", async () => {
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  globalThis.fetch.mockImplementation((url) => response(url.includes("/games/date/") ? { games: [replayGame] } : replayShotMap));
  const { unmount } = render(<MemoryRouter><Scoreboard /></MemoryRouter>);
  await screen.findByText("Shot map");
  expect(line()).toMatch(/^Over the game, NJD had more shots on goal/);
  expect(screen.getByRole("button", { name: /Full game center/ })).toBeEnabled();
  unmount();

  globalThis.fetch.mockImplementation(() => response({ games: [] }));
  render(<MemoryRouter><Scoreboard /></MemoryRouter>);
  expect(await screen.findByText("No games scheduled today.")).toBeInTheDocument();
  expect(screen.queryByText("What you're seeing")).not.toBeInTheDocument();
  expect(screen.queryByRole("region", { name: "Shot locations" })).not.toBeInTheDocument();
});
