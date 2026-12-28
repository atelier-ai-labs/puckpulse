import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import PlayerImpactPage from "./PlayerImpactPage.jsx";
import { DNA, PLAYER } from "../test/playerDnaFixture.js";
import { IMPACT } from "../test/playerImpactFixture.js";

function serve(response) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async () => response);
}

function renderAt(search = "") {
  return render(
    <MemoryRouter initialEntries={[`/explore/player-impact${search}`]}>
      <Routes><Route path="/explore/player-impact" element={<PlayerImpactPage />} /></Routes>
    </MemoryRouter>,
  );
}

const ok = (body) => ({ ok: true, status: 200, json: async () => body });
const card = () => screen.getByRole("article");
const openPicker = () => userEvent.click(screen.getByText("Change player, team or position"));
const tableRow = (name) => screen.getByRole("button", { name }).closest("tr");

describe("PlayerImpactPage (PP-023)", () => {
  afterEach(() => vi.restoreAllMocks());

  describe("states", () => {
    it("shows a loading state until the numbers arrive", async () => {
      let resolve;
      vi.spyOn(globalThis, "fetch").mockImplementation(() => new Promise((r) => { resolve = r; }));
      renderAt();
      expect(screen.getByText("Loading")).toBeInTheDocument();
      expect(screen.getByRole("heading", { name: "Loading 5-on-5 numbers" })).toBeInTheDocument();
      resolve(ok(IMPACT));
      expect(await screen.findByRole("article")).toBeInTheDocument();
    });

    it("says the numbers are unavailable when the API fails", async () => {
      serve({ ok: false, status: 503, json: async () => ({}) });
      renderAt();
      expect(await screen.findByRole("heading", { name: "Player impact is unavailable right now" })).toBeInTheDocument();
      expect(screen.getByText("Unavailable")).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Players" })).toHaveAttribute("href", "/players");
    });

    it("shows an empty state when no 5-on-5 numbers are stored for the season", async () => {
      serve(ok({ ...IMPACT, players: [] }));
      renderAt();
      expect(await screen.findByRole("heading", { name: "No 5-on-5 numbers yet" })).toBeInTheDocument();
      expect(screen.getByText(/26-27 season yet/)).toBeInTheDocument();
      expect(screen.getByText("No data yet")).toBeInTheDocument();
      expect(screen.queryByRole("table")).not.toBeInTheDocument();
    });

    it("refuses to show another season's numbers for a requested season", async () => {
      const fetchSpy = serve(ok(IMPACT));
      renderAt("?season=20252026");
      expect(await screen.findByRole("heading", { name: "Those numbers are for a different season" })).toBeInTheDocument();
      expect(String(fetchSpy.mock.calls[0][0])).toMatch(/\/players\/impact\?season=20252026$/);
      expect(screen.queryByRole("article")).not.toBeInTheDocument();
    });

    it("says so when a linked player has no numbers (goalies, unknown ids)", async () => {
      serve(ok(IMPACT));
      renderAt("?player=999");
      expect(await screen.findByText(/That player has no 5-on-5 numbers/)).toBeInTheDocument();
      expect(screen.queryByRole("link", { name: "Avery Lind" })).not.toBeInTheDocument();
    });
  });

  describe("casual path", () => {
    it("leads with a plain answer for the best qualifying forward, then the two numbers with peer context", async () => {
      serve(ok(IMPACT));
      renderAt();
      const c = await screen.findByRole("article");
      expect(within(c).getByRole("link", { name: "Avery Lind" })).toHaveAttribute("href", "/players/1");
      expect(c).toHaveTextContent("PIT gets the better of the scoring chances when he's on the ice at 5-on-5.");
      expect(c).toHaveTextContent("On-ice xG share 54.8%");
      expect(c).toHaveTextContent("Individual xG per 60 0.55");
      expect(c).toHaveTextContent("79th percentile among 434 NHL forwards");
      expect(c).toHaveTextContent("3rd of 14 PIT forwards");
      expect(within(c).getByRole("img", { name: "79th percentile among qualifying NHL forwards" })).toBeInTheDocument();
      expect(c).toHaveTextContent("382 min · 32 GP");
      expect(c).not.toHaveTextContent(/\b(bet|bets|betting|odds|wager)\b/i);
    });

    it("keeps a small sample's values with a warning and no rank", async () => {
      serve(ok(IMPACT));
      renderAt("?player=5");
      const c = await screen.findByRole("article");
      expect(c).toHaveTextContent("Eli Varga");
      expect(c).toHaveTextContent("Small sample");
      expect(c).toHaveTextContent("Fewer than 130 5-on-5 minutes");
      expect(c).toHaveTextContent("On-ice xG share 70.0%");
      expect(c).not.toHaveTextContent("percentile among");
      expect(within(c).queryByRole("img")).not.toBeInTheDocument();
    });

    it("shows zero minutes as unavailable, not zero", async () => {
      serve(ok(IMPACT));
      renderAt("?player=6");
      const c = await screen.findByRole("article");
      expect(c).toHaveTextContent("He hasn't played 5-on-5 minutes this season.");
      expect(c).toHaveTextContent("Individual xG per 60 —");
      expect(c).toHaveTextContent("PuckPulse can't measure the chances");
    });
  });

  describe("Player DNA views (PP-031)", () => {
    const serveAll = () => vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      const path = String(url);
      return ok(path.includes("/players/impact") ? IMPACT : path.includes("/dna") ? DNA : PLAYER);
    });

    it("opens a linked player's splits, then his career without another request", async () => {
      const fetchSpy = serveAll();
      renderAt("?player=1&season=20262027");
      await screen.findByRole("button", { name: "Show all 7 teammates" });
      expect(await screen.findByRole("heading", { name: "With and without Avery Lind" })).toBeInTheDocument();
      expect(fetchSpy).toHaveBeenCalledTimes(3); // the impact list, his DNA and his profile
      const career = screen.getByRole("button", { name: "Career" });
      career.focus();
      await userEvent.keyboard("{Enter}");
      expect(await screen.findByRole("table", { name: "Career by season" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Career" })).toHaveAttribute("aria-pressed", "true");
      expect(fetchSpy).toHaveBeenCalledTimes(3);
    });

    it("puts the skater first, then the picker, the views and the share card", async () => {
      serveAll();
      const { container } = renderAt("?player=1");
      const c = await screen.findByRole("article");
      await waitFor(() => expect(c).toHaveTextContent("20 PTS"));
      const order = [...container.querySelectorAll(".dna-hero, .dna-picker, .dna-views, .dna-card")].map((e) => e.classList[0]);
      expect(order).toEqual(["dna-hero", "pp-disclosure", "pp-card", "dna-card"]);
      expect(container.querySelector(".dna-picker")).not.toHaveAttribute("open");
    });

    it("opens the picker when there's no skater to show, and keeps focus as filters empty and refill the page", async () => {
      serve(ok({ ...IMPACT, players: IMPACT.players.filter((p) => p.player_id !== 3) })); // no qualifying Boston forward
      const { container } = renderAt();
      await screen.findByRole("article");
      await openPicker();
      const team = screen.getByRole("combobox", { name: "Team" });
      await userEvent.selectOptions(team, "BOS");
      expect(screen.queryByRole("article")).not.toBeInTheDocument();
      expect(container.querySelector(".dna-picker")).toHaveAttribute("open");
      expect(screen.getByRole("combobox", { name: "Team" })).toBe(team);
      await userEvent.selectOptions(team, "");
      expect(card()).toHaveTextContent("Avery Lind");
      expect(container.querySelector(".dna-picker")).toHaveAttribute("open");
    });

    it("opens a view from the link", async () => {
      serveAll();
      renderAt("?player=1&view=shots");
      await screen.findByRole("img", { name: /shot locations/i });
      expect(await screen.findByRole("heading", { name: "Where he shoots" })).toBeInTheDocument();
    });
  });

  describe("advanced path", () => {
    it("reaches the same evidence row from the casual card", async () => {
      serve(ok(IMPACT));
      renderAt();
      await userEvent.click(await screen.findByRole("button", { name: "See the exact numbers" }));
      const row = tableRow("Avery Lind");
      expect(row).toHaveAttribute("aria-current", "true");
      await waitFor(() => expect(row).toHaveFocus());
      const cell = (label) => row.querySelector(`[data-label="${label}"]`).textContent;
      expect(cell("xGF")).toBe("15.123");
      expect(cell("xGA")).toBe("12.456");
      expect(cell("xG share")).toBe("54.84%");
      expect(cell("xG share NHL pct.")).toBe("79th");
      expect(cell("xG share team rank")).toBe("3rd of 14");
      expect(cell("ixG/60")).toBe("0.550");
      expect(cell("ixG/60 team rank")).toBe("12th of 14");
    });

    it("selects from the table into the casual card, and shows ties", async () => {
      serve(ok(IMPACT));
      renderAt();
      await screen.findByRole("article");
      await userEvent.click(screen.getByRole("button", { name: "Bo Strand" }));
      expect(card()).toHaveTextContent("Bo Strand");
      expect(card()).toHaveTextContent("T-5th of 14 PIT forwards");
      expect(tableRow("Bo Strand").querySelector('[data-label="xG share team rank"]')).toHaveTextContent("T-5th of 14");
    });

    it("displays the served values rather than recalculating them", async () => {
      // xGF and xGA say 50%; the served share says 61.2%. Only the server calculates, so 61.2% is shown on both paths.
      const odd = { ...IMPACT.players[0], xgf: 10, xga: 10, metrics: { ...IMPACT.players[0].metrics, xg_share: { ...IMPACT.players[0].metrics.xg_share, value: 61.2 } } };
      serve(ok({ ...IMPACT, players: [odd, ...IMPACT.players.slice(1)] }));
      renderAt();
      expect(await screen.findByRole("article")).toHaveTextContent("On-ice xG share 61.2%");
      expect(tableRow("Avery Lind").querySelector('[data-label="xG share"]')).toHaveTextContent("61.20%");
    });

    it("reveals a small-sample player's row when the casual card asks for the evidence", async () => {
      serve(ok(IMPACT));
      renderAt("?player=5");
      await screen.findByRole("article");
      expect(screen.queryByRole("button", { name: "Eli Varga" })).not.toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "See the exact numbers" }));
      expect(screen.getByRole("checkbox", { name: "Include small samples" })).toBeChecked();
      expect(tableRow("Eli Varga")).toHaveTextContent("small sample");
    });

    it("filters by position and team, and sorts", async () => {
      serve(ok(IMPACT));
      renderAt();
      await screen.findByRole("article");
      await openPicker();
      await userEvent.selectOptions(screen.getByRole("combobox", { name: "Team" }), "BOS");
      expect(screen.getAllByRole("row")).toHaveLength(2); // header + Cal Moreau
      expect(card()).toHaveTextContent("Cal Moreau");
      expect(card()).toHaveTextContent(/^.*Opponents get the better/);
      await userEvent.selectOptions(screen.getByRole("combobox", { name: "Team" }), "");
      await userEvent.selectOptions(screen.getByRole("combobox", { name: "Sort by" }), "ixg60");
      const names = screen.getAllByRole("row").slice(1).map((r) => within(r).getByRole("button").textContent);
      expect(names).toEqual(["Bo Strand", "Cal Moreau", "Avery Lind"]);
    });

    it("switches position with the keyboard", async () => {
      serve(ok(IMPACT));
      renderAt();
      await screen.findByRole("article");
      await openPicker();
      const defense = screen.getByRole("button", { name: "Defense" });
      defense.focus();
      await userEvent.keyboard("{Enter}");
      expect(defense).toHaveAttribute("aria-pressed", "true");
      expect(card()).toHaveTextContent("Dane Okafor");
      expect(card()).toHaveTextContent("66th percentile among 230 NHL defensemen");
    });

    it("documents definitions, sources and qualification rules on demand", async () => {
      serve(ok(IMPACT));
      renderAt();
      await screen.findByRole("article");
      const summary = screen.getByText(/What these numbers mean/);
      expect(summary.closest("details")).not.toHaveAttribute("open");
      await userEvent.click(summary);
      const details = summary.closest("details");
      for (const term of ["On-ice xG share (5-on-5)", "Individual xG per 60", "League positional percentile", "Team rank", "Who qualifies"]) {
        expect(within(details).getByText(term)).toBeInTheDocument();
      }
      expect(details).toHaveTextContent("at least 20 skaters in the group qualify");
      expect(details).toHaveTextContent("at least 3 teammates qualify");
      expect(details).toHaveTextContent("(130 minutes today)");
      expect(details).toHaveTextContent("3 of 5 forwards and 1 of 1 defensemen qualify");
      expect(details).toHaveTextContent("updated Dec 21, 2026");
      expect(details).toHaveTextContent("Regular season only");
    });
  });
});
