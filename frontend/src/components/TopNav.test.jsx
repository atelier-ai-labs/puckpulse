import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, it, expect } from "vitest";
import TopNav from "./TopNav.jsx";
import TabBar from "./TabBar.jsx";

function renderAt(path, Nav) {
  return render(<MemoryRouter initialEntries={[path]}><Nav search="" onSearchChange={() => {}} /></MemoryRouter>);
}

const labels = (nav) => within(nav).getAllByRole("link").map((a) => a.textContent);

describe("TopNav and TabBar (PP-018)", () => {
  it("show the same sections on desktop and phone, with no Bets or Pick'em tab", () => {
    for (const Nav of [TopNav, TabBar]) {
      const { unmount } = renderAt("/", Nav);
      expect(labels(screen.getByRole("navigation", { name: "Sections" }))).toEqual(
        ["Scores", "Standings", "Playoffs", "Players", "News", "Explore"]
      );
      unmount();
    }
  });

  it("marks Explore as the current section on betting research pages", () => {
    for (const path of ["/bets", "/my-bets", "/report-card", "/pickem", "/explore"]) {
      const { unmount } = renderAt(path, TabBar);
      expect(screen.getByRole("link", { current: "page" })).toHaveTextContent("Explore");
      unmount();
    }
  });
});
