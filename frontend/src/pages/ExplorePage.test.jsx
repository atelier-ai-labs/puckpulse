import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { describe, it, expect, vi, afterEach } from "vitest";
import ExplorePage from "./ExplorePage.jsx";
import { ROUTE_MAP } from "../components/navSections.js";
import { featuredComparison, initials } from "../utils/featuredComparison.js";

const skater = (id, last, seasonId = 20252026, extra = {}) => ({
  player_id: id, first_name: "X", last_name: last, position_code: "C", headshot_url: null,
  season_stats: [{ id: 1, player_id: id, season_id: seasonId, games_played: 30, points: 40, updated_at: "2026-12-20T00:00:00Z" }],
  ...extra,
});
const CROSBY = skater(8471675, "Crosby");
const OVECHKIN = skater(8471214, "Ovechkin", 20252026, { position_code: "L" });

const ROWS = [
  ["Player DNA", "/explore/player-impact"], ["Compare players", "/compare"], ["Time machine", "/time-machine"],
  ["Playoff race", "/playoffs"], ["News", "/news"], ["Beat the Pulse", "/pickem"], ["Draft lottery", "/draft-lottery"],
  ["Track record", "/track-record"], ["Bets", "/bets"], ["My Bets", "/my-bets"], ["Report Card", "/report-card"],
];

function mockPlayers(players) {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    const id = String(url).match(/\/players\/(\d+)$/)?.[1];
    const body = players[id];
    if (body instanceof Error) throw body;
    return body ? { ok: true, status: 200, json: async () => body } : { ok: false, status: 404, json: async () => ({ detail: "Player not found" }) };
  });
}

function Destination() {
  const location = useLocation();
  const navigate = useNavigate();
  return (
    <main>
      <h1>Destination {location.pathname}{location.search}</h1>
      <p data-testid="state">{JSON.stringify(location.state)}</p>
      <button type="button" onClick={() => navigate(-1)}>Go back</button>
    </main>
  );
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={["/explore"]}>
      <Routes>
        <Route path="/explore" element={<ExplorePage />} />
        <Route path="*" element={<Destination />} />
      </Routes>
    </MemoryRouter>,
  );
}

const rowLink = (label) => screen.getByRole("link", { name: new RegExp(`^${label}\\b`) });

afterEach(() => {
  vi.restoreAllMocks();
  sessionStorage.clear();
});

describe("ExplorePage featured comparison", () => {
  it("shows a same-season head-to-head that opens the real comparison", async () => {
    mockPlayers({ 8471675: CROSBY, 8471214: OVECHKIN });
    renderPage();
    const feature = await screen.findByRole("link", { name: /Crosby\s*vs\. Ovechkin/ });
    expect(feature).toHaveTextContent("Head to head · 2025–26");
    expect(feature).toHaveTextContent("Crosby 40 points in 30 GP");
    expect(feature).toHaveAttribute("href", "/compare?a=8471675&b=8471214");
    await userEvent.click(feature);
    expect(screen.getByRole("heading", { name: "Destination /compare?a=8471675&b=8471214" })).toBeInTheDocument();
    expect(JSON.parse(screen.getByTestId("state").textContent)).toMatchObject({ returnTo: { pathname: "/explore" } });
  });

  it("keeps readable initials when a headshot is absent or fails, outside the link name", async () => {
    mockPlayers({
      8471675: { ...CROSBY, first_name: "Sidney", headshot_url: "https://img.test/crosby.png" },
      8471214: { ...OVECHKIN, first_name: "Alex", headshot_url: null },
    });
    const { container } = renderPage();
    const feature = await screen.findByRole("link", { name: /Crosby\s*vs\. Ovechkin/ });
    const avatars = [...container.querySelectorAll(".explore-avatar")];
    expect(avatars.map((a) => a.querySelector(".explore-avatar-initials").textContent)).toEqual(["SC", "AO"]);
    expect(avatars[1].querySelector("img")).toBeNull();
    const img = avatars[0].querySelector("img");
    expect(img).toHaveAttribute("src", "https://img.test/crosby.png");
    fireEvent.error(img);
    expect(avatars[0].querySelector("img")).toBeNull();
    expect(avatars[0]).toHaveTextContent("SC");
    expect(feature.getAttribute("aria-label")).toBeNull();
    expect(feature).not.toHaveAccessibleName(/\bSC\b|\bAO\b/);
  });

  it("omits the feature when a profile is missing and keeps every tool reachable", async () => {
    mockPlayers({ 8471675: CROSBY });
    renderPage();
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByText(/Head to head/)).not.toBeInTheDocument());
    for (const [label, to] of ROWS) expect(rowLink(label)).toHaveAttribute("href", to);
  });

  it("omits the feature when the request fails", async () => {
    mockPlayers({ 8471675: CROSBY, 8471214: new Error("offline") });
    renderPage();
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    expect(screen.queryByText(/Head to head/)).not.toBeInTheDocument();
    expect(rowLink("Compare players")).toBeInTheDocument();
  });

  it("only pairs profiles of the same kind with the same latest played season", () => {
    expect(featuredComparison(CROSBY, OVECHKIN)).toMatchObject({ season: 20252026, stat: "points" });
    expect(featuredComparison(CROSBY, skater(8471214, "Ovechkin", 20242025))).toBeNull();
    expect(featuredComparison(CROSBY, { ...OVECHKIN, position_code: "G" })).toBeNull();
    expect(featuredComparison(CROSBY, { ...OVECHKIN, season_stats: [] })).toBeNull();
    expect(featuredComparison(CROSBY, { detail: "Player not found" })).toBeNull();
    expect(initials({ first_name: "Élie", last_name: " o'Reilly" })).toBe("ÉO");
    expect(initials({ last_name: "Crosby" })).toBe("C");
  });
});

describe("ExplorePage tools", () => {
  it("groups the destinations per the spec, each row a single link to a registered route", () => {
    mockPlayers({});
    renderPage();
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent))
      .toEqual(["Player tools", "Around the NHL", "Betting research"]);
    for (const [label, to] of ROWS) {
      expect(rowLink(label)).toHaveAttribute("href", to);
      expect(ROUTE_MAP, to).toHaveProperty([to]);
    }
    expect(screen.getAllByRole("link")).toHaveLength(ROWS.length);
    expect(screen.getByRole("link", { name: "Beat the Pulse" })).toHaveAccessibleDescription("Pick'em · You vs. the model");
    expect(screen.queryByRole("link", { name: /post kit/i })).not.toBeInTheDocument();
  });

  it("keeps Bets, My Bets and Report Card together with the responsible-gambling note", () => {
    mockPlayers({});
    renderPage();
    const betting = screen.getByRole("region", { name: "Betting research" });
    expect(within(betting).getAllByRole("link").map((l) => l.getAttribute("href"))).toEqual(["/bets", "/my-bets", "/report-card"]);
    expect(betting).toHaveTextContent("21+");
    expect(betting).toHaveTextContent("1-800-GAMBLER");
  });

  it("returns to the same list position after Back", async () => {
    mockPlayers({ 8471675: CROSBY, 8471214: OVECHKIN });
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    vi.spyOn(window, "scrollY", "get").mockReturnValue(640);
    renderPage();
    await screen.findByText(/Head to head/);
    await userEvent.click(rowLink("Draft lottery"));
    expect(screen.getByRole("heading", { name: "Destination /draft-lottery" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Go back" }));
    expect(rowLink("Draft lottery")).toBeInTheDocument();
    await waitFor(() => expect(scrollTo).toHaveBeenCalledWith(0, 640));
  });
});
