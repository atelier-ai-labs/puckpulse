import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import RosterPanel from "./RosterPanel.jsx";

vi.mock("./TeamNews.jsx", () => ({ default: () => null }));
vi.mock("./SeasonSimulator.jsx", () => ({ default: () => null }));

describe("RosterPanel", () => {
  it("shows each skater's average time on ice", () => {
    const roster = [
      { player_id: 1, first_name: "Sidney", last_name: "Crosby", position_code: "C", sweater_number: 87, games_played: 6, points: 2, avg_toi_seconds: 1190 },
      { player_id: 2, first_name: "Kris", last_name: "Letang", position_code: "D", sweater_number: 58, games_played: 6, points: 3, avg_toi_seconds: null },
    ];
    render(<MemoryRouter><RosterPanel team={null} roster={roster} onSelectPlayer={() => {}} onBack={() => {}} /></MemoryRouter>);

    expect(within(screen.getByRole("table", { name: "Forwards" })).getByText("19:50")).toBeInTheDocument();
    expect(within(screen.getByRole("table", { name: "Defense" })).getAllByText("—").length).toBeGreaterThan(0);
  });

  it("compares numeric ice time in both directions and keeps missing values last", async () => {
    const roster = [null, 590, 1020].map((avg_toi_seconds, i) => ({
      player_id: i + 1, first_name: "Player", last_name: String(i), position_code: "R", avg_toi_seconds,
    }));
    render(<MemoryRouter><RosterPanel team={null} roster={roster} onSelectPlayer={vi.fn()} /></MemoryRouter>);
    const times = () => screen.getAllByRole("link").map((link) => link.textContent);
    const toi = screen.getByRole("button", { name: "TOI" });
    await userEvent.click(toi);
    expect(times()).toEqual(["Player 2", "Player 1", "Player 0"]);
    await userEvent.click(toi);
    expect(times()).toEqual(["Player 1", "Player 2", "Player 0"]);
  });

  it("links players by ID and filters by position", async () => {
    const onSelectPlayer = vi.fn();
    const roster = [
      { player_id: 8478402, first_name: "Jörgen", last_name: "Åkesson", position_code: "C" },
      { player_id: 2, first_name: "Kris", last_name: "Letang", position_code: "D" },
      { player_id: 3, first_name: "Tristan", last_name: "Jarry", position_code: "G" },
    ];
    render(<MemoryRouter><RosterPanel team={null} roster={roster} onSelectPlayer={onSelectPlayer} onBack={() => {}} /></MemoryRouter>);
    const link = screen.getByRole("link", { name: "Jörgen Åkesson" });
    expect(link).toHaveAttribute("href", "/players/8478402");
    await userEvent.click(link);
    expect(onSelectPlayer).toHaveBeenCalledWith(8478402);

    await userEvent.click(screen.getByRole("button", { name: "Goalies" }));
    expect(screen.queryByRole("table", { name: "Forwards" })).not.toBeInTheDocument();
    expect(screen.getByRole("table", { name: "Goalies" })).toBeInTheDocument();
  });

  it("shows the team's lines from its last game, fetched only when opened", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      json: async () => ({
        team: "PIT", game: { id: 1, date: "2026-10-13", opponent: "CHI", home: false },
        lines: [{ players: ["Malkin", "Novak", "Chinakhov"], player_ids: [1, 2, 3], minutes: 9.4 }],
        pairs: [{ players: ["Karlsson", "Girard"], player_ids: [4, 5], minutes: 12.1 }],
      }),
    });
    render(<MemoryRouter><RosterPanel team={{ team_abbrev: "PIT" }} roster={[]} onSelectPlayer={() => {}} onBack={() => {}} /></MemoryRouter>);
    expect(fetchMock).not.toHaveBeenCalledWith(expect.stringContaining("/lines"), expect.anything());

    await userEvent.click(screen.getByRole("button", { name: "Lines" }));
    expect(screen.queryByRole("group", { name: "Position filter" })).not.toBeInTheDocument();

    expect(await screen.findByText("Last game: Oct 13 @ CHI")).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "PIT forward lines" })).toHaveTextContent(/1.*Chinakhov.*Malkin.*Novak/);
    expect(screen.getByRole("list", { name: "PIT defense pairs" })).toHaveTextContent(/1.*Girard.*Karlsson/);
    expect(screen.queryByText(/^(LW|C|RW|LD|RD)$/)).not.toBeInTheDocument();
    expect(screen.getByText("12.1 min")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining("/PIT/lines"), expect.anything());
    expect(fetchMock).not.toHaveBeenCalledWith(expect.stringContaining("/roster"), expect.anything());
    await userEvent.click(screen.getByRole("button", { name: "Roster" }));
    expect(screen.queryByRole("list", { name: "PIT forward lines" })).not.toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Position filter" })).toBeInTheDocument();
    vi.restoreAllMocks();
  });
});
