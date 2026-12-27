import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import TeamLines from "./TeamLines.jsx";
import { clearResponseCache } from "../utils/responseCache.js";

const roster = [
  { player_id: 1, first_name: "Sidney", last_name: "Crosby", position_code: "C" },
  { player_id: 2, first_name: "Tommy", last_name: "Novak", position_code: "C" },
  { player_id: 3, first_name: "Bryan", last_name: "Rust", position_code: "R" },
];

function renderLines(forwards) {
  const data = {
    "/teams/PIT/lines": {
      game: { id: 42, date: "2026-12-22", home: true, opponent: "BUF" },
      lines: [{ players: ["Crosby", "Novak", "Rust"], player_ids: [1, 2, 3], minutes: 10.8 }], pairs: [],
    },
    "/games/42/lineup": { available: true, home: { abbrev: "PIT", forwards } },
  };
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => ({
    ok: true, json: async () => data[new URL(url, "http://localhost").pathname],
  }));
  render(<MemoryRouter><TeamLines abbrev="PIT" roster={roster} /></MemoryRouter>);
}

afterEach(() => { vi.restoreAllMocks(); clearResponseCache(); });

it("orders two listed centers by the same game's projection while preserving minutes and IDs", async () => {
  renderLines([["Tommy Novak", "Sidney Crosby", "Bryan Rust"]]);
  await screen.findByText("LW");
  const unit = within(screen.getByRole("list", { name: "PIT forward lines" }));
  expect(unit.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual(["/players/2", "/players/1", "/players/3"]);
  expect(unit.getByText("10.8 min")).toBeInTheDocument();
});

it("keeps observed players together when the projection names another winger", async () => {
  renderLines([["Tommy Novak", "Sidney Crosby", "Another Rust"]]);
  await screen.findByText("Rust");
  expect(screen.queryByText("LW")).not.toBeInTheDocument();
  expect(screen.queryByText("Another Rust")).not.toBeInTheDocument();
});
