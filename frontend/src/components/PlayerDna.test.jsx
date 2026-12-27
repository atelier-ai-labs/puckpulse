import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { LinemateSplits, PlayerDna, PlayerShots, ShareCard } from "./PlayerDna.jsx";
import { IMPACT } from "../test/playerImpactFixture.js";
import { DNA, PLAYER } from "../test/playerDnaFixture.js";

const row = IMPACT.players[0];
const { linemates, shots } = DNA;

describe("PlayerDna (PP-031)", () => {
  afterEach(() => vi.restoreAllMocks());

  describe("linemate splits", () => {
    it("names teammate, club, both exposures and exclusions", () => {
      render(<LinemateSplits row={row} linemates={linemates} />);
      const first = screen.getByRole("heading", { name: /Bo Strand/ }).closest("li");
      expect(first).toHaveTextContent("Forward · PIT · 28 matched games");
      expect(first).toHaveTextContent("+17.1 pct pts");
      expect(within(first).getByText(/With Avery Lind:/)).toHaveTextContent("60.5% (250 min, 28 GP, 355 attempts)");
      expect(within(first).getByText(/Apart:/)).toHaveTextContent("43.4% (160 min, 28 GP, 214 attempts)");
      expect(first).toHaveTextContent("1 game: no shift chart; 1 game: incomplete shift chart; 2 games: the teammate played without him in the lineup.");
    });

    it("states the sample rule, what fell short and which games were left out", () => {
      render(<LinemateSplits row={row} linemates={linemates} />);
      expect(screen.getByText(/at least 35 unblocked attempts/)).toHaveTextContent("4 other teammates fell short");
      expect(screen.getByText(/five skaters and a goalie on each side/)).toHaveTextContent("2 of 32 games (1 missing, 1 incomplete)");
      expect(screen.getByText(/five skaters and a goalie on each side/)).toHaveTextContent("through Dec 20, 2026");
    });

    it("shows six teammates, then the rest on request", async () => {
      render(<LinemateSplits row={row} linemates={linemates} />);
      expect(screen.queryByText(/Kit Marlow/)).not.toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "Show all 7 teammates" }));
      expect(screen.getByText(/Kit Marlow/)).toBeInTheDocument();
    });

    it.each([
      ["not_stored", /doesn't have validated shift overlap/],
      ["small_sample", /No teammate has 35 unblocked attempts/],
      ["no_usable_shifts", /None of his games has a complete NHL shift chart/],
    ])("hides the comparison and says why: %s", (reason, text) => {
      render(<LinemateSplits row={row} linemates={{ ...linemates, available: false, reason, splits: [] }} />);
      expect(screen.getByRole("status")).toHaveTextContent(text);
      expect(screen.queryByText(/Apart:/)).not.toBeInTheDocument();
    });
  });

  describe("shot map", () => {
    it("shows his own 5-on-5 attempts with a list that matches the map", () => {
      const { container } = render(<PlayerShots row={row} shots={shots} />);
      expect(screen.getByText(/His own shots at 5-on-5/).closest("p")).toHaveTextContent("11 unblocked attempts, 2 goals, 1.11 xG, through Dec 20, 2026.");
      expect(container.querySelectorAll("svg g[transform]")).toHaveLength(9); // ten located, one from his own half
      expect(within(screen.getByRole("table", { name: "Every mapped attempt", hidden: true })).getAllByRole("row", { hidden: true })).toHaveLength(11);
      expect(screen.getByText(/1 attempt had no usable location/)).toBeInTheDocument();
      expect(screen.getByText(/1 attempt from his own half is listed below/)).toBeInTheDocument();
    });

    it("includes shotless games and excludes earlier goals from the last five", async () => {
      const games = [{ game_id: 99, game_date: "2026-12-21" }, ...shots.shots].reverse();
      vi.spyOn(globalThis, "fetch").mockResolvedValue({ ok: true, status: 200, json: async () => ({ season_id: row.season_id, games }) });
      const user = userEvent.setup();
      const { container } = render(<PlayerShots row={row} shots={shots} />);
      await user.click(screen.getByRole("button", { name: "Last 5" }));
      expect(await screen.findByText(/4 unblocked attempts, 1 goal, 0.50 xG/)).toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: "Goals only" }));
      expect(container.querySelectorAll(".shot-target")).toHaveLength(1);
      await user.click(container.querySelector(".shot-target"));
      expect(container.querySelector(".shot-detail")).toHaveTextContent(/Goal · vs WSH · Dec 20, 2026 · P2 · 10:00 · wrist · 21.0%/);
      await user.click(screen.getByRole("button", { name: "Last 10" }));
      expect(container.querySelectorAll(".shot-target")).toHaveLength(2);
      expect(container.querySelector(".shot-detail")).not.toHaveTextContent("WSH");
    });

    it("loads the chosen comparison only on demand and applies goals to both sides", async () => {
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue({ ok: true, status: 200, json: async () => ({ ...DNA, player_id: 2 }) });
      const user = userEvent.setup();
      const { container } = render(<PlayerShots row={row} shots={shots} players={IMPACT.players} />);
      await user.click(screen.getByText("+ Compare"));
      await user.type(screen.getByRole("searchbox"), "strand");
      expect(fetchSpy).not.toHaveBeenCalled();
      await user.click(screen.getByText("Bo Strand · PIT"));
      expect(await screen.findByRole("img", { name: /Bo Strand/ })).toBeInTheDocument();
      expect(String(fetchSpy.mock.calls[0][0])).toMatch(/players\/2\/dna\?season=20262027$/);
      await user.click(screen.getByText("Goals only"));
      expect(container.querySelectorAll(".shot-target")).toHaveLength(4);
      await user.click(screen.getByText("Remove"));
      expect(screen.getAllByRole("img")).toHaveLength(1);
    });

    it("says when games are still missing instead of passing a partial map off as the season", () => {
      render(<PlayerShots row={row} shots={{ ...shots, games_with_shots: 23 }} />);
      expect(screen.getByText(/covers 10 of the 23 games/)).toHaveTextContent("these totals are partial");
    });

    it("says why there is no map", () => {
      render(<PlayerShots row={row} shots={{ available: false, reason: "no_attempts", shots: [] }} />);
      expect(screen.getByRole("status")).toHaveTextContent("no unblocked 5-on-5 attempts");
      expect(screen.queryByRole("img")).not.toBeInTheDocument();
    });
  });

  describe("views", () => {
    const serve = (dna = DNA) => vi.spyOn(globalThis, "fetch").mockImplementation(async () => ({ ok: true, status: 200, json: async () => dna }));
    const show = (view, props) => render(
      <PlayerDna row={row} seasonId={IMPACT.season_id} view={view} onView={() => {}} player={PLAYER} playerStatus="ready" {...props} />,
    );

    it("makes one request for linemates and shots, for this player and season", async () => {
      const fetchSpy = serve();
      show("shots");
      expect(await screen.findByRole("img", { name: /Avery Lind's shot locations/ })).toBeInTheDocument();
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(String(fetchSpy.mock.calls[0][0])).toMatch(/\/players\/1\/dna\?season=20262027$/);
    });

    it.each([[{ ...DNA, player_id: 2 }], [{ ...DNA, season_id: 20252026 }]])("never shows another player's or season's response", async (wrong) => {
      serve(wrong);
      show("linemates");
      expect(await screen.findByText(/doesn't have validated shift overlap/)).toBeInTheDocument();
      expect(screen.queryByText(/Bo Strand/)).not.toBeInTheDocument();
    });

    it("lists regular seasons from the player API, with both clubs after a trade", async () => {
      serve();
      show("career");
      const table = within(await screen.findByRole("table", { name: "Career by season" }));
      expect(table.getAllByRole("row")).toHaveLength(1 + 3); // the playoff line isn't mixed in
      expect(table.getByText("25-26").closest("tr")).toHaveTextContent("CHI / PIT71132740");
    });

    it("keeps the model's estimate apart, and only for the season on screen", async () => {
      serve();
      const { unmount } = show("impact");
      expect(await screen.findByText("+0.42 WAR")).toBeInTheDocument();
      expect(screen.getByText("Finishing").nextSibling).toHaveTextContent("−0.6");
      expect(screen.getByText(/A model estimate, not an observed result/)).toBeInTheDocument();
      unmount();
      show("impact", { seasonId: 20252026 });
      expect(await screen.findByText(/no wins above replacement/)).toBeInTheDocument();
    });

    it.each(["impact", "career"])("reports a failed profile request in %s", async (view) => {
      serve();
      show(view, { player: null, playerStatus: "error" });
      expect(await screen.findByText(/couldn't load this right now/)).toBeInTheDocument();
    });

    it("reports a failed request", async () => {
      vi.spyOn(globalThis, "fetch").mockResolvedValue({ ok: false, status: 503, json: async () => ({}) });
      show("shots");
      expect(await screen.findByText(/couldn't load this right now/)).toBeInTheDocument();
      expect(screen.queryByText(/hasn't stored/)).not.toBeInTheDocument(); // an outage isn't missing data
    });
  });

  it("exports only when asked, at 1080 x 1350, and posts nothing", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const ctx = new Proxy({ measureText: (t) => ({ width: t.length * 20 }) }, { get: (t, k) => t[k] ?? (() => {}), set: (t, k, v) => { t[k] = v; return true; } });
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx);
    let size;
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(function toBlob(cb) {
      size = [this.width, this.height];
      cb(new Blob(["x"], { type: "image/png" }));
    });
    URL.createObjectURL = vi.fn(() => "blob:x");
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    render(<ShareCard row={row} data={IMPACT} />);
    expect(getContext).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: /Save card as image/ }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Nothing was posted"));
    expect(size).toEqual([1080, 1350]);
    expect(click).toHaveBeenCalledTimes(1);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("reports a failed export", async () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    render(<ShareCard row={row} data={IMPACT} />);
    await userEvent.click(screen.getByRole("button", { name: /Save card as image/ }));
    expect(await screen.findByText(/couldn't be created/)).toBeInTheDocument();
  });
});
