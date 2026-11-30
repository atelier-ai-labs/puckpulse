import { useState, useEffect, useRef } from "react";
import { cachedResponse, rememberResponse } from "../utils/responseCache.js";

// Shared fetch-and-status pattern used across pages: loading -> ready/error.
// - `transform` optionally reshapes the parsed response (e.g. defaulting a
//   non-array response to []) before it's stored.
// - `onSuccess` is an optional side effect run once data arrives (e.g.
//   seeding a derived default like the standings page's active division).
// - Pass a falsy `url` to skip fetching entirely (status stays "idle").
// - Stale-while-revalidate: if this URL was fetched earlier in the session,
//   its last response shows immediately (status "ready") while a fresh one
//   loads, so returning to a page doesn't flash empty. Once-a-day data also
//   survives across visits (see responseCache.js). If the refresh fails
//   while a cached copy is showing, the copy stays ("ready") rather than
//   being replaced by an error: last night's standings beat a dead page.
//
// Note: this effect only ever calls setState inside the async .then/.catch
// callbacks, never synchronously in the effect body -- that's what keeps it
// clean under the react-hooks/set-state-in-effect lint rule. Pages that
// need to refetch when their own identity changes (e.g. RosterPage
// navigating from one team to another) rely on a remount via a `key` prop
// rather than this hook resetting itself back to "loading" mid-lifecycle.
function deriveForUrl(url, initialData) {
  const cached = cachedResponse(url);
  if (cached !== undefined) return { url, data: cached, status: "ready" };
  return { url, data: initialData, status: url ? "loading" : "idle" };
}

export function useFetchWithStatus(url, { initialData = null, transform, onSuccess } = {}) {
  const [state, setState] = useState(() => deriveForUrl(url, initialData));

  // The latest initialData/transform/onSuccess, without making them effect
  // dependencies: callers pass fresh inline functions/arrays every render,
  // and refetching on each render would loop. Only a new url triggers a fetch.
  const callbacks = useRef({ initialData, transform, onSuccess });
  useEffect(() => {
    callbacks.current = { initialData, transform, onSuccess };
  });

  useEffect(() => {
    if (!url) return undefined;
    const controller = new AbortController();
    let cancelled = false;
    const { initialData: fallback, transform: mapRaw, onSuccess: notify } = callbacks.current;
    fetch(url, { signal: controller.signal })
      .then(async (res) => {
        if (res.ok) return { raw: await res.json() };
        // A 4xx that says why (e.g. the time machine's { detail }) is shown as the answer, but never saved:
        // a remembered error would stick for 48 hours. Anything else is a failure.
        if (res.status >= 400 && res.status < 500) {
          const body = await res.json().catch(() => null);
          if (body && typeof body === "object" && body.detail) return { refusal: body };
        }
        throw new Error(`HTTP ${res.status}`);
      })
      .then(({ raw, refusal }) => {
        if (cancelled) return;
        if (refusal) {
          setState({ url, data: refusal, status: "ready" });
          return;
        }
        const value = mapRaw ? mapRaw(raw) : raw;
        rememberResponse(url, value);
        setState({ url, data: value, status: "ready" });
        if (notify) notify(value);
      })
      .catch((err) => {
        if (cancelled || err?.name === "AbortError") return;
        const cached = cachedResponse(url);
        setState((prev) => ({
          url,
          data: cached !== undefined ? cached : prev.url === url ? prev.data : fallback,
          status: cached !== undefined ? "ready" : "error",
        }));
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [url]);

  const current = state.url === url ? state : deriveForUrl(url, initialData);
  return { data: current.data, status: current.status };
}
