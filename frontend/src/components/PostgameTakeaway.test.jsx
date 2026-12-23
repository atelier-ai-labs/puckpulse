// PP-020: the postgame takeaway on a finished game's Game Center, traced to
// the metrics and plays it shows, linked to the views they come from, and
// safe when its data is missing.
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import GamePage from "../pages/GamePage.jsx";
import {
  closeGame, closeShotMap, closeWinProbability, lopsidedGame, lopsidedShotMap,
} from "../test/postgameFixtures.js";

function renderFinal(game, { shotMap, winProbability, entry } = {}) {
  vi.stubGlobal("fetch", vi.fn((url) => {
    if (url.includes("/shot-map")) return shotMap === "fail" ? Promise.reject(new Error("down")) : Promise.resolve({ ok: true, json: async () => shotMap });
    if (url.includes("/win-probability")) return Promise.resolve({ ok: true, json: async () => winProbability ?? { available: false } });
    if (url.includes("/boxscore")) return Promise.resolve({ ok: true, json: async () => game });
    return Promise.resolve({ ok: false, json: async () => ({}) });
  }));
  return render(
    <MemoryRouter initialEntries={[entry || `/games/${game.id}`]}>
      <Routes><Route path="/games/:gameId" element={<GamePage />} /></Routes>
    </MemoryRouter>,
  );
}

const takeaway = async () => within(await screen.findByRole("region", { name: "Postgame takeaway" }));
const map = () => within(screen.getByRole("region", { name: "Shot locations" }));

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("shows one takeaway with the evidence behind it on a close game", async () => {
  const user = userEvent.setup();
  renderFinal(closeGame, { shotMap: closeShotMap, winProbability: closeWinProbability });
  const card = await takeaway();
  expect(card.getByText(/^MTL beat MIN 4–3 in overtime even though MIN had the better chances/)).toBeInTheDocument();

  const summary = card.getByText("See the evidence");
  expect(summary.tagName).toBe("SUMMARY");
  await user.click(summary);
  expect(summary.closest("details")).toHaveAttribute("open");
  for (const title of ["Shots", "Danger", "Expected goals (xG)", "Goalies", "Turning points"]) {
    expect(card.getByRole("heading", { name: title, level: 3 })).toBeInTheDocument();
  }
  // Facts and readings carry their own labels.
  const lines = card.getAllByRole("listitem").map((li) => li.textContent);
  expect(lines).toContain("PuckPulse model Expected goals, empty-net attempts left out: MTL 2.10, MIN 4.25.");
  expect(lines).toContain("NHL record Shots on goal: MTL 20, MIN 45.");
  expect(card.getByText(/J\. Fowler stopped about 1\.3 more goals/, { selector: "p" })).toHaveTextContent(/^Our reading J\. Fowler/);
  expect(card.getByText(/not betting advice/)).toBeInTheDocument();
});

it("matches the numbers the shot map shows and opens the linked view and play", async () => {
  const user = userEvent.setup();
  renderFinal(closeGame, { shotMap: closeShotMap, winProbability: closeWinProbability });
  const card = await takeaway();
  await screen.findByText("Danger map");
  await user.click(card.getByText("See the evidence"));

  // The danger-map link opens the danger map with empty-net attempts left out,
  // where the per-team xG is the same as the evidence line.
  const xgItem = within(card.getByRole("heading", { name: "Expected goals (xG)" }).closest("li"));
  await user.click(xgItem.getByRole("link", { name: /See the danger map/ }));
  expect(map().getByRole("button", { name: "Danger map" })).toHaveAttribute("aria-pressed", "true");
  expect(map().getByLabelText("Exclude empty net")).toBeChecked();
  expect(map().getByText("2.10 xG")).toBeInTheDocument();
  expect(map().getByText("4.25 xG")).toBeInTheDocument();

  // The game-winning goal link selects that goal on the shot map.
  const turning = within(card.getByRole("heading", { name: "Turning points" }).closest("li"));
  expect(turning.getByText(/Game-winning goal: D\. Larkin \(MTL\), OT 00:36/)).toBeInTheDocument();
  await user.click(turning.getByRole("link", { name: /Show this goal on the shot map/ }));
  expect(map().getByRole("button", { name: "Shot map" })).toHaveAttribute("aria-pressed", "true");
  expect(map().getByText("Dylan Larkin")).toBeInTheDocument();
  expect(map().getByText(/Goal · OT · 00:36/)).toBeInTheDocument();
});

it("keeps the return path after following an evidence link", async () => {
  const user = userEvent.setup();
  vi.stubGlobal("fetch", vi.fn((url) => {
    if (url.includes("/shot-map")) return Promise.resolve({ ok: true, json: async () => closeShotMap });
    if (url.includes("/win-probability")) return Promise.resolve({ ok: true, json: async () => closeWinProbability });
    if (url.includes("/boxscore")) return Promise.resolve({ ok: true, json: async () => closeGame });
    return Promise.resolve({ ok: false, json: async () => ({}) });
  }));
  render(
    <MemoryRouter initialEntries={[{ pathname: `/games/${closeGame.id}`, state: { from: "/team/MIN" } }]}>
      <Routes><Route path="/games/:gameId" element={<GamePage />} /></Routes>
    </MemoryRouter>,
  );
  const card = await takeaway();
  await screen.findByText("Danger map");
  const back = () => screen.getAllByRole("link").find((a) => a.classList.contains("back-link"));
  expect(back()).toHaveAttribute("href", "/team/MIN");
  await user.click(card.getByText("See the evidence"));
  const xgItem = within(card.getByRole("heading", { name: "Expected goals (xG)" }).closest("li"));
  await user.click(xgItem.getByRole("link", { name: /See the danger map/ }));
  expect(map().getByRole("button", { name: "Danger map" })).toHaveAttribute("aria-pressed", "true");
  expect(back()).toHaveAttribute("href", "/team/MIN");
});

it("opens the requested view from a shared link", async () => {
  renderFinal(lopsidedGame, { shotMap: lopsidedShotMap, entry: `/games/${lopsidedGame.id}?view=danger&en=off#shot-map` });
  await takeaway();
  await screen.findByText("Danger map");
  expect(map().getByRole("button", { name: "Danger map" })).toHaveAttribute("aria-pressed", "true");
  expect(map().getByText("3.41 xG")).toBeInTheDocument();
});

it("reads a lopsided game as matching the chances", async () => {
  renderFinal(lopsidedGame, { shotMap: lopsidedShotMap });
  const card = await takeaway();
  expect(card.getByText(/^OTT beat CHI 5–2, and the chances backed it: OTT led 3\.41–1\.95 in expected goals\.$/)).toBeInTheDocument();
  // No win-probability curve: no swing claim, and no broken link to it.
  expect(card.queryByText(/Biggest swing/)).not.toBeInTheDocument();
  expect(card.queryByRole("link", { name: /win probability/i })).not.toBeInTheDocument();
});

it("degrades to the box score when the shot map fails, and says what's missing", async () => {
  renderFinal(closeGame, { shotMap: "fail" });
  const card = await takeaway();
  expect(card.getByText(/^MTL beat MIN 4–3 in overtime, despite being outshot 45–20\.$/)).toBeInTheDocument();
  expect(card.queryByRole("heading", { name: "Expected goals (xG)" })).not.toBeInTheDocument();
  expect(card.getByText(/Shot locations and expected goals are unavailable/)).toBeInTheDocument();
  expect(card.getByRole("link", { name: /See the scoring summary/ })).toHaveAttribute("href", expect.stringContaining("#scoring"));
  expect(await screen.findByText("Shot map unavailable right now.")).toBeInTheDocument();
});

it("shows a loading state, then nothing false, for games without a winner yet", async () => {
  renderFinal({ ...closeGame, gameState: "LIVE", periodDescriptor: { number: 3, periodType: "REG" }, clock: { timeRemaining: "05:00" } },
    { shotMap: closeShotMap });
  await screen.findByText("Box score");
  await act(() => Promise.resolve());
  expect(screen.queryByRole("region", { name: "Postgame takeaway" })).not.toBeInTheDocument();
  expect(screen.queryByText("Loading the postgame takeaway…")).not.toBeInTheDocument();
});
