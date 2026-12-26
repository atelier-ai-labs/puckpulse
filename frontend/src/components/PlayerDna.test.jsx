import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { LinemateSplits, ShareCard } from "./PlayerDna.jsx";
import { IMPACT } from "../test/playerImpactFixture.js";

const row = IMPACT.players[0];
const half = { toi_seconds: 6000, games: 12, xg_share: 55.2 };

describe("PlayerDna (PP-031)", () => {
  afterEach(() => vi.restoreAllMocks());

  it("names teammate, exposure and exclusions for a matched split", () => {
    const split = { teammate_name: "Bo Strand", together: half, apart: { ...half, xg_share: 48.1, games: 9 }, exclusions: { missing_shifts: 2 } };
    render(<LinemateSplits row={{ ...row, linemate_splits: [split] }} />);
    expect(screen.getByText("Bo Strand")).toBeInTheDocument();
    expect(screen.getByText(/With Avery Lind:/)).toHaveTextContent("55.2% (100 min, 12 GP)");
    expect(screen.getByText(/Apart:/)).toBeInTheDocument();
    expect(screen.getByText(/2 games: missing shift charts/)).toBeInTheDocument();
  });

  it("hides the comparison when shifts are missing", () => {
    render(<LinemateSplits row={row} />);
    expect(screen.getByText(/doesn't have validated shift overlap/)).toBeInTheDocument();
    expect(screen.queryByText(/Apart:/)).not.toBeInTheDocument();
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
