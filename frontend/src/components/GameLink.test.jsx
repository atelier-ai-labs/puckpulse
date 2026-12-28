import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Routes, Route, useLocation } from "react-router-dom";
import GameLink from "./GameLink.jsx";

function Landing() {
  const { pathname, state } = useLocation();
  return <p>{pathname} from {state?.from}</p>;
}

describe("GameLink", () => {
  it("opens the game and remembers the page it was clicked on", async () => {
    render(
      <MemoryRouter initialEntries={["/my-team?x=1"]}>
        <Routes>
          <Route path="/my-team" element={<GameLink gameId={42}>Open</GameLink>} />
          <Route path="/games/:id" element={<Landing />} />
        </Routes>
      </MemoryRouter>
    );
    await userEvent.click(screen.getByRole("link", { name: "Open" }));
    expect(screen.getByText("/games/42 from /my-team?x=1")).toBeInTheDocument();
  });
});
