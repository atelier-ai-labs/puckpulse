// PP-027: Scores rows open Game Center directly at every width (no in-place preview panel),
// and each row keeps away on the left, home on the right.
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Scoreboard from "./Scoreboard.jsx";

const game = (id, state, away, home, aScore, hScore) => ({
  id, gameState: state, gameDate: "2026-12-15", startTimeUTC: "2026-12-16T00:00:00Z",
  awayTeam: { abbrev: away, score: aScore }, homeTeam: { abbrev: home, score: hScore },
});
const response = (body) => Promise.resolve({ ok: true, json: async () => body });
const Where = () => <p data-testid="where">{useLocation().pathname}</p>;

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  vi.stubGlobal("fetch", vi.fn((url) => response(url.includes("/games/date/")
    ? { games: [game(21, "FINAL", "BUF", "NJD", 2, 3), game(22, "FUT", "PIT", "COL")] }
    : { available: false })));
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("Scores rows (PP-027)", () => {
  it("has no in-place preview panel and opens Game Center on click", async () => {
    render(<MemoryRouter><Routes><Route path="*" element={<><Scoreboard /><Where /></>} /></Routes></MemoryRouter>);
    const row = await screen.findByRole("button", { name: /^PIT at COL/ });
    expect(document.querySelector(".gc-feature")).toBeNull();
    await userEvent.click(row);
    expect(screen.getByTestId("where")).toHaveTextContent("/games/22");
  });

  it("opens Game Center by keyboard", async () => {
    render(<MemoryRouter><Routes><Route path="*" element={<><Scoreboard /><Where /></>} /></Routes></MemoryRouter>);
    (await screen.findByRole("button", { name: /^BUF at NJD/ })).focus();
    await userEvent.keyboard("{Enter}");
    expect(screen.getByTestId("where")).toHaveTextContent("/games/21");
  });

  it("marks team sides explicitly: away BUF 2 left, home NJD 3 right", async () => {
    render(<MemoryRouter><Scoreboard /></MemoryRouter>);
    const row = await screen.findByRole("button", { name: /^BUF at NJD/ });
    const away = row.querySelector(".game-card-team-away");
    const home = row.querySelector(".game-card-team-home");
    expect(away).toHaveTextContent("BUF");
    expect(away.querySelector(".game-card-score")).toHaveTextContent("2");
    expect(home).toHaveTextContent("NJD");
    expect(home.querySelector(".game-card-score")).toHaveTextContent("3");
  });
});
