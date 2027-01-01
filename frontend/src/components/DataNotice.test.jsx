import { render, screen, waitFor } from "@testing-library/react";
import DataNotice from "./DataNotice.jsx";

const answer = (body, ok = true) => vi.fn(() => Promise.resolve({ ok, json: () => Promise.resolve(body) }));
afterEach(() => vi.unstubAllGlobals());

test("says how old the numbers are while the database is down", async () => {
  vi.stubGlobal("fetch", answer({ database: "down", since: "2026-12-31T00:18:00Z", data_from: "2026-12-30T12:00:00Z" }));
  render(<DataNotice />);
  expect(await screen.findByRole("status")).toHaveTextContent("Stats are from December 30.");
});

test("doesn't name a date it doesn't know", async () => {
  vi.stubGlobal("fetch", answer({ database: "down", since: "2026-12-31T00:18:00Z", data_from: null }));
  render(<DataNotice />);
  expect(await screen.findByRole("status")).toHaveTextContent("Some stats are missing right now.");
});

test.each([["all is well", { database: "ok" }, true], ["an older API doesn't have it", { detail: "Not Found" }, false]])(
  "stays out of the way when %s", async (_, body, ok) => {
    const fetch = answer(body, ok);
    vi.stubGlobal("fetch", fetch);
    const { container } = render(<DataNotice />);
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    await Promise.resolve();
    expect(container).toBeEmptyDOMElement();
  });
