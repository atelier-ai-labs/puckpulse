import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, it, expect } from "vitest";
import ExplorePage from "./ExplorePage.jsx";

function renderPage() {
  render(<MemoryRouter><ExplorePage /></MemoryRouter>);
}

describe("ExplorePage", () => {
  it("links to betting research: Bets, My bets and Report card", () => {
    renderPage();
    expect(screen.getByRole("link", { name: /^Bets\b/ })).toHaveAttribute("href", "/bets");
    expect(screen.getByRole("link", { name: /^My bets\b/ })).toHaveAttribute("href", "/my-bets");
    expect(screen.getByRole("link", { name: /^Report card\b/ })).toHaveAttribute("href", "/report-card");
  });

  it("keeps the responsible-gambling note with the betting research", () => {
    renderPage();
    const betting = screen.getByRole("region", { name: "Betting research" });
    expect(betting).toHaveTextContent("21+");
    expect(betting).toHaveTextContent("1-800-GAMBLER");
  });

  it("lists the other tools with a purpose each, and puts betting last", () => {
    renderPage();
    const headings = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(headings).toEqual(["Follow the league", "Play and compare", "How the model is doing", "Betting research"]);
    expect(screen.getByRole("link", { name: /^Pick'em\b/ })).toHaveTextContent(/Pick tonight's winners/);
    expect(screen.getByRole("link", { name: /^Track record\b/ })).toHaveAttribute("href", "/track-record");
  });

  it("opens the betting details on demand", async () => {
    renderPage();
    const summary = screen.getByText("What does PuckPulse's betting research include?");
    const details = summary.closest("details");
    expect(details).not.toHaveAttribute("open");
    await userEvent.click(summary);
    expect(details).toHaveAttribute("open");
  });
});
