import { useCallback, useMemo, useSyncExternalStore } from "react";
import { API_BASE } from "../config.js";
import { todayISO } from "../utils/dates.js";
import { cachedResponse, rememberResponse } from "../utils/responseCache.js";

// PP-026: the one schedule subscription. The app shell (desktop rail) and the
// Scores page both read a day's games through useSchedule(date), which keeps a
// single store, request and refresh timer per day however many components (or
// tab changes) are involved. Today refreshes every minute; other days don't
// change often enough to poll. If a refresh fails, the last verified games
// stay, with the time they were fetched ("stale"); "error" means none yet.
const REFRESH_MS = 60_000;
const FRESH_MS = 5_000; // a subscriber arriving this soon after a fetch reuses it

export const scheduleUrl = (date) => `${API_BASE}/games/date/${date || todayISO()}`;
const gamesIn = (response) => (Array.isArray(response?.games) ? response.games : undefined);

const stores = new Map(); // "today" or a date -> store

function createStore(date) {
  const seeded = gamesIn(cachedResponse(scheduleUrl(date)));
  const store = {
    snapshot: { games: seeded ?? [], status: seeded ? "ready" : "loading", updatedAt: null },
    listeners: new Set(),
    timer: null,
    loadedAt: 0,
    inFlight: false,
  };
  store.set = (patch) => {
    store.snapshot = { ...store.snapshot, ...patch };
    store.listeners.forEach((notify) => notify());
  };
  store.load = () => {
    if (store.inFlight) return;
    store.inFlight = true;
    // Re-read "today" on each refresh, so a page left open past midnight moves on.
    const url = scheduleUrl(date);
    fetch(url)
      .then((response) => {
        if (!response.ok) throw new Error("schedule unavailable");
        return response.json();
      })
      .then((data) => {
        // A 200 without a games array is not proof of an empty day: treat it as a failed fetch
        // (never cached), so the last verified games stay ("stale") or the day shows "error".
        const games = gamesIn(data);
        if (!games) throw new Error("malformed schedule");
        rememberResponse(url, data);
        store.loadedAt = Date.now();
        store.set({ games, status: "ready", updatedAt: store.loadedAt });
      })
      .catch(() => {
        const { games, updatedAt } = store.snapshot;
        store.set({ status: games.length || updatedAt ? "stale" : "error" });
      })
      .finally(() => { store.inFlight = false; });
  };
  return store;
}

function storeFor(key, date) {
  let store = stores.get(key);
  if (!store) { store = createStore(date); stores.set(key, store); }
  return store;
}

// { games, status: loading | ready | stale | error, updatedAt, retry }
// date: "YYYY-MM-DD", or null/undefined for today.
export function useSchedule(date = null) {
  const key = date || "today";
  const subscribe = useMemo(() => (notify) => {
    const store = storeFor(key, date);
    store.listeners.add(notify);
    if (store.listeners.size === 1) {
      if (Date.now() - store.loadedAt > FRESH_MS) store.load();
      if (!date) store.timer = window.setInterval(store.load, REFRESH_MS);
    }
    return () => {
      store.listeners.delete(notify);
      if (store.listeners.size === 0) {
        window.clearInterval(store.timer);
        if (stores.get(key) === store) stores.delete(key);
      }
    };
  }, [key, date]);
  const getSnapshot = () => storeFor(key, date).snapshot;
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const retry = useCallback(() => {
    const store = stores.get(key);
    if (store) store.load();
  }, [key]);
  return { ...snapshot, retry };
}
