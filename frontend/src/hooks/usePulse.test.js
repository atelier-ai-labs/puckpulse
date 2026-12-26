import { act, renderHook, waitFor } from "@testing-library/react";
import { resetPulseStores, usePulse } from "./usePulse.js";

const day = "2026-12-26";
const me = (picks = {}) => ({ name: "Nate", date: day, picks, puckpulse_picks: {}, paired: null });
const reply = (status, body) => ({ ok: status < 300, status, json: async () => body });
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
};

describe("usePulse shared store concurrency", () => {
  beforeEach(() => {
    localStorage.clear();
    resetPulseStores();
    vi.restoreAllMocks();
  });

  it("does not let an old 401 erase a key recovered while it was in flight", async () => {
    localStorage.setItem("puckpulse:pickem-key", "old-key");
    const pending = deferred();
    vi.spyOn(globalThis, "fetch").mockImplementation((url) => (
      url.endsWith("/pickem/me") ? pending.promise.then(() => reply(401, {})) : Promise.resolve(reply(404, {}))
    ));
    const { result } = renderHook(() => usePulse(day));
    await waitFor(() => expect(result.current.status).toBe("loading"));
    localStorage.setItem("puckpulse:pickem-key", "new-key");
    pending.resolve();
    await waitFor(() => expect(localStorage.getItem("puckpulse:pickem-key")).toBe("new-key"));
  });

  it("keeps a confirmed pick when a pre-save GET resolves with stale data", async () => {
    localStorage.setItem("puckpulse:pickem-key", "saved-key");
    const initial = deferred();
    const fresh = deferred();
    let reads = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation((url) => {
      if (url.endsWith("/pickem/me")) {
        reads += 1;
        return (reads === 1 ? initial.promise : fresh.promise).then(() => reply(200, reads === 1 ? me() : me({ 7: "PIT" })));
      }
      if (url.endsWith("/pickem/pick")) return Promise.resolve(reply(200, { game_id: 7, pick: "PIT" }));
      return Promise.resolve(reply(404, {}));
    });
    const { result } = renderHook(() => usePulse(day));
    await waitFor(() => expect(reads).toBe(1));
    let save;
    await act(async () => { save = result.current.pick(7, "PIT"); });
    await act(async () => { initial.resolve(); await Promise.resolve(); });
    await waitFor(() => expect(result.current.me?.picks?.["7"]).toBe("PIT"));
    await act(async () => { fresh.resolve(); await Promise.resolve(); });
    await save;
    expect(result.current.me.picks["7"]).toBe("PIT");
  });

  it("keeps independent saves visible when two games are saved together", async () => {
    localStorage.setItem("puckpulse:pickem-key", "saved-key");
    const serverPicks = {};
    const posts = new Map();
    vi.spyOn(globalThis, "fetch").mockImplementation((url, options) => {
      const body = options?.body ? JSON.parse(options.body) : null;
      if (url.endsWith("/pickem/me")) return Promise.resolve(reply(200, me(serverPicks)));
      if (url.endsWith("/pickem/pick")) {
        return new Promise((resolve) => posts.set(String(body.game_id), () => {
          serverPicks[String(body.game_id)] = body.team;
          resolve(reply(200, { game_id: body.game_id, pick: body.team }));
        }));
      }
      return Promise.resolve(reply(404, {}));
    });
    const { result } = renderHook(() => usePulse(day));
    await waitFor(() => expect(result.current.status).toBe("ready"));
    let first, second;
    await act(async () => {
      first = result.current.pick(1, "PIT");
      second = result.current.pick(2, "BOS");
    });
    await act(async () => { posts.get("1")(); posts.get("2")(); await Promise.resolve(); });
    await Promise.all([first, second]);
    expect(result.current.me.picks).toMatchObject({ "1": "PIT", "2": "BOS" });
  });
});
