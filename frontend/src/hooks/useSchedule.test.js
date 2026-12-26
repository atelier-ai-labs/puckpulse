import { act, renderHook, waitFor } from "@testing-library/react";
import { scheduleUrl, useSchedule } from "./useSchedule.js";
import { cachedResponse, clearResponseCache } from "../utils/responseCache.js";

const respond = (body) => vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve(body) });
const game = { id: 1, gameState: "FUT", awayTeam: { abbrev: "BUF" }, homeTeam: { abbrev: "NJD" } };

beforeEach(() => clearResponseCache());

describe("useSchedule", () => {
  it.each([[{}], [{ games: null }], [{ games: "none" }], [null]])("never reads a 200 without a games array (%j) as an empty day", async (body) => {
    globalThis.fetch = respond(body);
    const { result } = renderHook(() => useSchedule("2026-11-02"));
    await waitFor(() => expect(result.current.status).toBe("error"));
    expect(result.current.games).toEqual([]);
    expect(cachedResponse(scheduleUrl("2026-11-02"))).toBeUndefined();
  });

  it("keeps the last verified games, as stale, when a refresh comes back malformed", async () => {
    globalThis.fetch = respond({ games: [game] });
    const { result } = renderHook(() => useSchedule("2026-11-03"));
    await waitFor(() => expect(result.current.status).toBe("ready"));
    const verifiedAt = result.current.updatedAt;

    globalThis.fetch = respond({});
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.status).toBe("stale"));
    expect(result.current.games).toEqual([game]);
    expect(result.current.updatedAt).toBe(verifiedAt);
    expect(cachedResponse(scheduleUrl("2026-11-03"))).toEqual({ games: [game] });
  });

  it("still treats a real empty games array as a ready day", async () => {
    globalThis.fetch = respond({ games: [] });
    const { result } = renderHook(() => useSchedule("2026-11-04"));
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current.games).toEqual([]);
  });
});
