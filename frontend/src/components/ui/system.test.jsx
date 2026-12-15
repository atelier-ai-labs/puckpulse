import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, it, expect } from "vitest";
import { Card, StateLabel, ResponsibleGamblingNote } from "./system.jsx";
import { STATES } from "./states.js";
import { stateKey } from "../gameStatus.js";

describe("visual system primitives", () => {
  it("labels every design-system state in words", () => {
    for (const [state, text] of Object.entries(STATES)) {
      const { unmount } = render(<StateLabel state={state} />);
      expect(screen.getByText(text)).toHaveClass("pp-state", `pp-state-${state}`);
      unmount();
    }
    expect(Object.values(STATES).map((s) => s.toUpperCase())).toEqual(
      ["UPCOMING", "LIVE", "INTERMISSION", "FINAL", "NO GAMES", "LOADING", "ERROR", "UNAVAILABLE"]
    );
  });

  it("falls back to Unavailable for an unknown state, and takes custom text", () => {
    render(<><StateLabel state="postponed" /><StateLabel state="final">Final/OT</StateLabel><StateLabel state="live" live>2nd · 12:04</StateLabel></>);
    expect(screen.getByText("Unavailable")).toHaveClass("pp-state-unavailable");
    expect(screen.getByText("Final/OT")).toHaveClass("pp-state-final");
    expect(screen.getByText("2nd · 12:04")).toHaveAttribute("aria-live", "polite");
  });

  it("maps a game to its state", () => {
    expect(stateKey({ gameState: "FUT" })).toBe("upcoming");
    expect(stateKey({ gameState: "LIVE", clock: { inIntermission: false } })).toBe("live");
    expect(stateKey({ gameState: "LIVE", clock: { inIntermission: true } })).toBe("intermission");
    expect(stateKey({ gameState: "OFF" })).toBe("final");
  });

  it("renders a card as one link, or as a section with a heading", () => {
    render(
      <MemoryRouter>
        <Card to="/standings" title="Standings" eyebrow="Reference"><p>Every team</p></Card>
        <Card title="Shots" headingLevel={2}><p>Map</p></Card>
      </MemoryRouter>
    );
    expect(screen.getByRole("link", { name: /Standings/ })).toHaveAttribute("href", "/standings");
    expect(screen.getByRole("heading", { level: 2, name: "Shots" }).closest("section")).toHaveClass("pp-card");
  });

  it("carries the responsible-gambling copy", () => {
    render(<ResponsibleGamblingNote />);
    expect(screen.getByText(/21\+/)).toHaveTextContent("1-800-GAMBLER");
  });
});
