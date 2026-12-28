import { render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { useLaunchRoute } from "./useLaunchRoute.js";

// PP-022 / NAVIGATION.md: a neutral launch opens My Team with a favorite and
// Scores otherwise; explicit URLs, history state and the fan's tab choice win.
function Probe() {
  useLaunchRoute();
  const { pathname, search } = useLocation();
  return <span data-testid="where">{pathname + search}</span>;
}

const launch = (entry) => render(<MemoryRouter initialEntries={[entry]}><Probe /></MemoryRouter>);
const where = () => screen.getByTestId("where").textContent;
const follow = (teams) => window.localStorage.setItem("nhl-dash:followed-teams", JSON.stringify(teams));

describe("useLaunchRoute", () => {
  afterEach(() => window.localStorage.clear());

  it("opens Scores on a neutral launch without a favorite", () => {
    launch("/");
    expect(where()).toBe("/");
  });

  it("opens My Team on a neutral launch with a favorite (one or several)", () => {
    follow(["PIT", "BOS"]);
    launch("/");
    expect(where()).toBe("/my-team");
  });

  it.each(["/games/2026020419", "/teams/BOS", "/?date=2026-12-20", "/standings", "/players/8478402"])(
    "honors the explicit deep link %s even with a favorite",
    (entry) => {
      follow(["PIT"]);
      launch(entry);
      expect(where()).toBe(entry);
    },
  );

  it("honors a launch carrying history state (Back to Scores)", () => {
    follow(["PIT"]);
    render(<MemoryRouter initialEntries={[{ pathname: "/", state: { from: "game" } }]}><Probe /></MemoryRouter>);
    expect(where()).toBe("/");
  });

  it("keeps the fan's own tab choice over the favorite", () => {
    follow(["PIT"]);
    window.localStorage.setItem("nhl-dash:last-tab", "scores");
    launch("/");
    expect(where()).toBe("/");
  });
});
