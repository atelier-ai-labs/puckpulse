import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { PlayerHero } from "./PlayerHero.jsx";
import { PLAYER } from "../test/playerDnaFixture.js";
import { IMPACT } from "../test/playerImpactFixture.js";

const URL_ = "https://assets.nhle.com/mugs/nhl/20262027/PIT/1.png";
const withPhoto = { ...PLAYER, headshot_url: URL_ };

function show(props) {
  const { container } = render(
    <MemoryRouter>
      <PlayerHero row={IMPACT.players[0]} data={IMPACT} player={withPhoto} playerStatus="ready" onShowEvidence={() => {}} {...props} />
    </MemoryRouter>,
  );
  return { hero: screen.getByRole("article", { name: "Avery Lind" }), photo: () => container.querySelector(".dna-hero-photo") };
}

describe("PlayerHero (PP-031)", () => {
  it("shows who he is, his season totals and the 5-on-5 evidence", () => {
    const { hero, photo } = show();
    expect(photo()).toHaveAttribute("src", URL_);
    expect(hero).toHaveTextContent("Pittsburgh Penguins");
    expect(hero).toHaveTextContent("#41 / Right wing / PIT");
    expect(screen.getByRole("list", { name: "26-27 regular season, all situations" })).toHaveTextContent("32 GP6 G14 A20 PTS+0.42 WAR");
    expect(hero).toHaveTextContent("382 min · 32 GP · vs. NHL forwards");
    expect(hero).toHaveTextContent("As of Dec 21, 2026");
  });

  it("falls back to initials with no portrait, and when it won't load", () => {
    const { hero, photo } = show();
    fireEvent.error(photo());
    expect(photo()).toBeNull();
    expect(hero).toHaveTextContent("AL");
  });

  it("never waits for the profile: 5-on-5 numbers show while it loads", () => {
    const { hero } = show({ player: null, playerStatus: "loading" });
    expect(hero).toHaveTextContent("On-ice xG share 54.8%");
    expect(hero).toHaveTextContent("— PTS");
    expect(hero).not.toHaveTextContent("unavailable");
  });

  it("says the totals are unavailable when the profile fails or is for another season", () => {
    const { hero } = show({ player: null, playerStatus: "error" });
    expect(hero).toHaveTextContent("26-27 regular season, all situations: unavailable right now.");
    expect(hero).toHaveTextContent("AL");
    expect(hero).not.toHaveTextContent("PTS");
  });

  it("doesn't put this season's totals beside an older season's numbers", () => {
    const { hero } = show({ data: { ...IMPACT, season_id: 20252026 } });
    expect(hero).toHaveTextContent("25-26 regular season, all situations: unavailable");
    expect(hero).not.toHaveTextContent("PTS");
  });
});
