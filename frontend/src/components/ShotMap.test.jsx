import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import ShotMap from "./ShotMap.jsx";
import Scoreboard from "./Scoreboard.jsx";
import { dangerField } from "../utils/dangerMap.js";

const game = {
  id: 123, gameState: "OFF",
  awayTeam: { abbrev: "NJD", score: 1 }, homeTeam: { abbrev: "BUF", score: 1 },
  linescore: { byPeriod: [{ periodDescriptor: { number: 1 }, away: 1, home: 1 }] },
};
const shot = {
  id: 1, period: 1, time: "08:39", player: "Noesen", team: "away", event: "goal", goal: true,
  shot_type: "snap", strength: "EV", x: -71, y: 12, distance: 21.6, xg: 0.134,
};
const feed = { available: true, shots: [
  shot,
  { ...shot, id: 2, player: "Power", x: 77, team: "home", xg: 0.074 },
  { ...shot, id: 3, player: "Zucker", team: "home", x: 76, event: "missed-shot", goal: false, period: 2, xg: 0.33 },
  { ...shot, id: 4, player: "Cotter", strength: "EN", period: 3, xg: 0.86 },
  { ...shot, id: 5, player: "Hughes", period: 4, event: "shot-on-goal", goal: false, xg: 0.1 },
] };
const response = (body) => Promise.resolve({ ok: true, json: async () => body });
const view = () => within(screen.getByRole("region", { name: "Shot locations" }));

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(() => response(feed)));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("weights each position by xG, with no heat when empty", () => {
  const at = (x, y) => (170 - 4 * y) * 800 + 400 + 4 * x;
  const field = dangerField([shot, shot]);
  expect(field[at(-71, 12)]).toBeCloseTo(0.268);
  expect(field[at(-71, 12)]).toBeGreaterThan(field[at(-65, 12)]);
  expect(field[at(71, 12)]).toBe(0);
  expect(dangerField([]).some(Boolean)).toBe(false);
});

it("filters shots on goal vs unblocked chances, toggles empty nets, and locates selected goals", async () => {
  const user = userEvent.setup();
  render(<ShotMap game={game} />);
  await screen.findByText("Shot map");
  expect(view().getByText("1 / 4")).toBeInTheDocument();
  await user.click(view().getByText("Danger map"));
  expect(view().getByText("5 unblocked attempts")).toBeInTheDocument();
  expect(view().getByText("1.09 xG")).toBeInTheDocument();
  await user.click(view().getByLabelText("Exclude empty net"));
  expect(view().getByText("0.23 xG")).toBeInTheDocument();
  await user.click(view().getByText("2nd"));
  expect(view().getByText("Zucker")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: /Cotter/ }));
  expect(view().getByText("Cotter")).toBeInTheDocument();
  expect(view().getByLabelText("Exclude empty net")).not.toBeChecked();
  await user.click(view().getByText("OT"));
  expect(view().getByText("Hughes")).toBeInTheDocument();
  await user.click(view().getByText("Shot map"));
  await user.click(view().getByText("2nd"));
  expect(view().getByText(/No shots match/)).toBeInTheDocument();
  await user.click(view().getByText("All"));
  // The goal choice survives a round trip through other periods.
  expect(view().getByText("Cotter")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: /Noesen/ }));
  await user.click(view().getByLabelText("Previous shot"));
  expect(view().getByText("Hughes")).toBeInTheDocument();
  await user.click(view().getByLabelText("Next shot"));
  expect(view().getByText("Noesen")).toBeInTheDocument();
});

it("refreshes the selected live game, retaining the last good response on a transient failure", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  globalThis.fetch.mockImplementationOnce(() => response(feed)).mockRejectedValueOnce(new Error("offline"));
  const { unmount } = render(<ShotMap game={game} live />);
  await screen.findByText("Shot map");
  await act(() => vi.advanceTimersByTimeAsync(30000));
  expect(globalThis.fetch).toHaveBeenCalledTimes(2);
  expect(view().getByText("Noesen")).toBeInTheDocument();
  unmount();
  await act(() => vi.advanceTimersByTimeAsync(30000));
  expect(globalThis.fetch).toHaveBeenCalledTimes(2);
});

it("switches desktop games without leaking a prior map into an unavailable matchup", async () => {
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  const other = { ...game, id: 456, awayTeam: { abbrev: "ANA" }, homeTeam: { abbrev: "SJS" } };
  globalThis.fetch.mockImplementation((url) => {
    if (url.includes("/games/date/")) return response({ games: [game, other] });
    if (url.endsWith("/123/shot-map")) return response(feed);
    return response({ available: false });
  });
  render(<MemoryRouter><Scoreboard /></MemoryRouter>);
  await screen.findByText("Shot map");
  expect(globalThis.fetch).toHaveBeenCalledTimes(2);
  await userEvent.click(screen.getByRole("button", { name: /ANA at SJS/ }));
  expect(await screen.findByText(/No shot locations/)).toBeInTheDocument();
  expect(screen.queryByText("Noesen")).not.toBeInTheDocument();
  expect(screen.getByText(/Full game center/)).toBeInTheDocument();
});
