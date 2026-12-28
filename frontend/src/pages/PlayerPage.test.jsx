import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Routes, Route, useLocation } from "react-router-dom";
import PlayerPage from "./PlayerPage.jsx";
import usePageTitle from "../hooks/usePageTitle.js";

const player = {
  player_id: 8477492,
  first_name: "Nathan",
  last_name: "MacKinnon",
  position_code: "C",
  team_abbrev: "COL",
  season_stats: [],
  advanced_stats: null,
};

function renderAt(path, { state } = {}) {
  globalThis.fetch = vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve(player) });

  const initialEntries = [{ pathname: path, state }];

  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <Routes>
        <Route path="/players/:playerId" element={<PlayerPage />} />
        <Route path="/players" element={<div>Leaderboard page</div>} />
        <Route path="/teams/:teamAbbrev" element={<div>Roster page</div>} />
        <Route path="/" element={<div>Standings page</div>} />
      </Routes>
    </MemoryRouter>
  );
}

function OriginalRoster() {
  return <p>{useLocation().search}</p>;
}

describe("PlayerPage", () => {
  it("returns to the filtered original roster even when the player changed teams", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => player });
    render(
      <MemoryRouter initialEntries={[
        "/teams/PIT?position=F",
        { pathname: "/players/8477492", state: { from: "roster", teamAbbrev: "PIT" } },
      ]}>
        <Routes>
          <Route path="/players/:playerId" element={<PlayerPage />} />
          <Route path="/teams/PIT" element={<OriginalRoster />} />
        </Routes>
      </MemoryRouter>
    );
    await userEvent.click(await screen.findByRole("button", { name: /back to pit roster/i }));
    expect(screen.getByText("?position=F")).toBeInTheDocument();
  });

  it("shows a loading state, then the player once the fetch resolves", async () => {
    renderAt("/players/8477492");

    expect(screen.getByText("Loading player…")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText(/mackinnon/i)).toBeInTheDocument());
  });

  it("shows an error state when the fetch fails", async () => {
    globalThis.fetch = vi.fn().mockRejectedValue(new Error("network down"));

    render(
      <MemoryRouter initialEntries={["/players/8477492"]}>
        <Routes>
          <Route path="/players/:playerId" element={<PlayerPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText("Couldn't load player details.")).toBeInTheDocument());
  });

  it("deep link with no navigation state goes back to his team's roster, and names the player in the tab", async () => {
    renderAt("/players/8477492"); // no state -- e.g. a bookmarked/shared URL
    await waitFor(() => screen.getByText(/mackinnon/i));

    expect(document.title).toMatch(/^Nathan MacKinnon \(COL\) stats \| PuckPulse$/);
    expect(screen.getByRole("button", { name: /back to col roster/i })).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /back to col roster/i }));

    expect(screen.getByText("Roster page")).toBeInTheDocument();
  });

  it("navigating in from the leaderboard shows 'Back to Players' and returns there", async () => {
    renderAt("/players/8477492", { state: { from: "leaderboard" } });
    await waitFor(() => screen.getByText(/mackinnon/i));

    expect(screen.getByRole("button", { name: /back to players/i })).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /back to players/i }));

    expect(screen.getByText("Leaderboard page")).toBeInTheDocument();
  });
});

describe("PlayerPage for search engines", () => {
  function WithRouteHook() {
    usePageTitle();
    return <PlayerPage />;
  }

  function show(path) {
    return render(
      <MemoryRouter initialEntries={[path]}>
        <Routes><Route path="/players/:playerId" element={<WithRouteHook />} /></Routes>
      </MemoryRouter>
    );
  }

  it("describes the player from his own data, and keeps it when he's shown again from the cache", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve(player) });
    const first = show("/players/8477492");
    await waitFor(() => expect(document.title).toBe("Nathan MacKinnon (COL) stats | PuckPulse"));
    const description = () => document.head.querySelector('meta[name="description"]').getAttribute("content");
    expect(description()).toMatch(/^Nathan MacKinnon, center\. /);
    first.unmount();

    // Second visit: the cached copy shows at once. The route hook used to overwrite the title afterwards.
    globalThis.fetch = vi.fn(() => new Promise(() => {}));
    show("/players/8477492");
    expect(document.title).toBe("Nathan MacKinnon (COL) stats | PuckPulse");
    expect(description()).toMatch(/^Nathan MacKinnon/);
  });
});
