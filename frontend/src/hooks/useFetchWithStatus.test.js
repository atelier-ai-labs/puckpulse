import { renderHook, waitFor } from "@testing-library/react";
import { useFetchWithStatus } from "./useFetchWithStatus.js";
import { cachedResponse, rememberResponse } from "../utils/responseCache.js";

function mockFetchOnce(body, { ok = true, status = 200 } = {}) {
  globalThis.fetch = vi.fn().mockResolvedValue({
    ok,
    status,
    json: () => Promise.resolve(body),
  });
}

function mockFetchRejecting() {
  globalThis.fetch = vi.fn().mockRejectedValue(new Error("network down"));
}

describe("useFetchWithStatus", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("starts idle when no url is given, and never calls fetch", () => {
    globalThis.fetch = vi.fn();

    const { result } = renderHook(() => useFetchWithStatus(null, { initialData: [] }));

    expect(result.current.status).toBe("idle");
    expect(result.current.data).toEqual([]);
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it("goes loading -> ready and stores the parsed response", async () => {
    mockFetchOnce([{ id: 1 }]);

    const { result } = renderHook(() => useFetchWithStatus("http://api.test/things"));

    expect(result.current.status).toBe("loading");

    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current.data).toEqual([{ id: 1 }]);
  });

  it("goes loading -> error when fetch rejects, and leaves data untouched", async () => {
    mockFetchRejecting();

    const { result } = renderHook(() => useFetchWithStatus("http://api.test/things", { initialData: [] }));

    await waitFor(() => expect(result.current.status).toBe("error"));
    expect(result.current.data).toEqual([]);
  });

  it("treats non-ok HTTP responses as errors and never poisons the cache", async () => {
    const url = "http://api.test/standings/latest";
    const jsonSpy = vi.fn(() => Promise.resolve({ detail: "Database unreachable" }));
    globalThis.fetch = vi.fn().mockResolvedValue({ ok: false, status: 503, json: jsonSpy });

    const { result } = renderHook(() => useFetchWithStatus(url, { initialData: [] }));

    await waitFor(() => expect(result.current.status).toBe("error"));
    expect(result.current.data).toEqual([]);
    expect(jsonSpy).not.toHaveBeenCalled();
    expect(cachedResponse(url)).toBeUndefined();
    expect(window.localStorage.getItem(`puckpulse:response:v1:${url}`)).toBeNull();
  });

  it("shows a 4xx's reason (like the time machine's { detail }) without saving it", async () => {
    const url = "http://api.test/players/8471214/time-machine";
    mockFetchOnce({ detail: "Goalies can't take the time machine." }, { ok: false, status: 400 });

    const { result } = renderHook(() => useFetchWithStatus(url));

    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current.data).toEqual({ detail: "Goalies can't take the time machine." });
    expect(cachedResponse(url)).toBeUndefined();
  });

  it("keeps showing a saved copy when an HTTP error response arrives", async () => {
    const url = "http://api.test/standings/latest";
    rememberResponse(url, [{ team_abbrev: "PIT" }]);
    mockFetchOnce({ detail: "Service unavailable" }, { ok: false, status: 503 });

    const { result } = renderHook(() => useFetchWithStatus(url, { initialData: [] }));

    expect(result.current).toEqual({ data: [{ team_abbrev: "PIT" }], status: "ready" });
    await waitFor(() => expect(globalThis.fetch).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 0));
    expect(result.current.status).toBe("ready");
    expect(result.current.data).toEqual([{ team_abbrev: "PIT" }]);
    expect(cachedResponse(url)).toEqual([{ team_abbrev: "PIT" }]);
  });

  it("keeps showing a saved copy when the refresh fails (API asleep or down)", async () => {
    rememberResponse("http://api.test/standings/latest", [{ team_abbrev: "PIT" }]);
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("cold start timeout"));

    const { result } = renderHook(() => useFetchWithStatus("http://api.test/standings/latest", { initialData: [] }));

    expect(result.current).toEqual({ data: [{ team_abbrev: "PIT" }], status: "ready" });
    await waitFor(() => expect(globalThis.fetch).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 0));
    expect(result.current.status).toBe("ready");
  });

  it("runs transform on the raw response before storing it", async () => {
    // Mirrors real usage: several pages default a non-array API response to [].
    mockFetchOnce(null);

    const { result } = renderHook(() =>
      useFetchWithStatus("http://api.test/things", {
        initialData: [],
        transform: (raw) => (Array.isArray(raw) ? raw : []),
      })
    );

    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current.data).toEqual([]);
  });

  it("calls onSuccess with the (already-transformed) value once data arrives", async () => {
    mockFetchOnce([{ division: "Atlantic" }, { division: "Metropolitan" }]);
    const onSuccess = vi.fn();

    const { result } = renderHook(() =>
      useFetchWithStatus("http://api.test/standings", { initialData: [], onSuccess })
    );

    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(onSuccess).toHaveBeenCalledTimes(1);
    expect(onSuccess).toHaveBeenCalledWith([{ division: "Atlantic" }, { division: "Metropolitan" }]);
  });

  it("re-fetches when the url changes, resetting status and aborting the previous request", async () => {
    mockFetchOnce({ team: "PIT" });
    const { result, rerender } = renderHook(({ url }) => useFetchWithStatus(url, { initialData: null }), {
      initialProps: { url: "http://api.test/standings/PIT" },
    });

    await waitFor(() => expect(result.current.status).toBe("ready"));
    const firstSignal = globalThis.fetch.mock.calls[0][1].signal;
    expect(firstSignal.aborted).toBe(false);

    mockFetchOnce({ team: "BOS" });
    rerender({ url: "http://api.test/standings/BOS" });

    expect(firstSignal.aborted).toBe(true);
    expect(result.current.status).toBe("loading");
    expect(result.current.data).toBeNull();
    expect(globalThis.fetch).toHaveBeenCalledWith("http://api.test/standings/BOS", expect.objectContaining({ signal: expect.any(AbortSignal) }));
    await waitFor(() => expect(result.current.data).toEqual({ team: "BOS" }));
    expect(result.current.status).toBe("ready");
  });

  it("derives cached data immediately when url changes to a cached url, and goes idle on null", async () => {
    rememberResponse("http://api.test/cached", { cached: true });
    mockFetchOnce({ fresh: true });

    const { result, rerender } = renderHook(({ url }) => useFetchWithStatus(url, { initialData: null }), {
      initialProps: { url: "http://api.test/first" },
    });
    await waitFor(() => expect(result.current.status).toBe("ready"));

    mockFetchOnce({ cached: false });
    rerender({ url: "http://api.test/cached" });
    expect(result.current).toEqual({ data: { cached: true }, status: "ready" });

    rerender({ url: null });
    expect(result.current).toEqual({ data: null, status: "idle" });
  });

  it("ignores stale responses and aborts in-flight fetch on unmount", async () => {
    let resolveFirst;
    let resolveSecond;
    const signals = [];
    globalThis.fetch = vi.fn((url, opts) => {
      signals.push(opts.signal);
      return new Promise((resolve) => {
        if (url.endsWith("/first")) resolveFirst = resolve;
        else resolveSecond = resolve;
      });
    });

    const { result, rerender, unmount } = renderHook(({ url }) => useFetchWithStatus(url), {
      initialProps: { url: "http://api.test/first" },
    });

    rerender({ url: "http://api.test/second" });
    expect(signals[0].aborted).toBe(true);
    expect(signals[1].aborted).toBe(false);

    // Second resolves first, then stale first resolves late without overwriting
    resolveSecond({ ok: true, status: 200, json: async () => ({ which: "second" }) });
    await waitFor(() => expect(result.current.data).toEqual({ which: "second" }));

    resolveFirst({ ok: true, status: 200, json: async () => ({ which: "first" }) });
    await new Promise((r) => setTimeout(r, 0));
    expect(result.current.data).toEqual({ which: "second" });
    expect(cachedResponse("http://api.test/first")).toBeUndefined();

    // Also aborts active request on unmount
    rerender({ url: "http://api.test/third" });
    expect(signals[2].aborted).toBe(false);
    unmount();
    expect(signals[2].aborted).toBe(true);
  });

  it("shows the last response instantly on a return visit, then refreshes it", async () => {
    mockFetchOnce({ score: "1-0" });
    const first = renderHook(() => useFetchWithStatus("http://api.test/game"));
    await waitFor(() => expect(first.result.current.status).toBe("ready"));
    first.unmount();

    mockFetchOnce({ score: "2-0" });
    const second = renderHook(() => useFetchWithStatus("http://api.test/game"));

    // No loading flash: the cached copy is there on the first render...
    expect(second.result.current).toEqual({ data: { score: "1-0" }, status: "ready" });
    // ...and the fresh copy replaces it when it arrives.
    await waitFor(() => expect(second.result.current.data).toEqual({ score: "2-0" }));
  });
});
