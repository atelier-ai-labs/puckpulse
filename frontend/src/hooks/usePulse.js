import { useCallback, useMemo, useSyncExternalStore } from "react";
import { track } from "../utils/analytics.js";
import { todayISO } from "../utils/dates.js";
import { fetchMe, makePick, onKeyChange, saveKey, savedKey } from "../utils/pickem.js";

const FRESH_MS = 15_000;
const stores = new Map();

function createStore(key, date) {
  const store = {
    snapshot: { status: "loading", me: null, error: null, saving: {}, failed: {} },
    listeners: new Set(),
    loadedAt: 0,
    inFlight: null,
    cleanupTimer: null,
    mutationRevision: 0,
    confirmedPicks: new Map(), // id -> { pick, revision }
  };
  store.set = (patch) => {
    store.snapshot = { ...store.snapshot, ...(typeof patch === "function" ? patch(store.snapshot) : patch) };
    store.listeners.forEach((notify) => notify());
  };
  store.load = () => {
    if (store.inFlight) return store.inFlight;
    const requestRevision = store.mutationRevision;
    store.inFlight = fetchMe(key, date)
      .then((me) => {
        store.loadedAt = Date.now();
        const overlay = {};
        // Preserve only saves confirmed after this GET began. Pending or
        // rejected POSTs never appear as saved through this overlay.
        for (const [pickId, change] of store.confirmedPicks) {
          if (change.revision > requestRevision) overlay[pickId] = change.pick;
        }
        const merged = overlay && me ? { ...me, picks: { ...(me.picks || {}), ...overlay } } : me;
        store.set({ status: "ready", me: merged, error: null });
        return merged;
      })
      .catch((err) => {
        if (err.status === 401) {
          if (savedKey() === key) {
            saveKey(null);
            store.set({ status: "unknown", me: null, error: null });
          }
          return null;
        }
        store.set((s) => ({ status: s.me ? "stale" : "error", error: "Couldn't load your picks." }));
        return null;
      })
      .finally(() => { store.inFlight = null; });
    return store.inFlight;
  };
  store.pick = async (gameId, team) => {
    const pickId = String(gameId);
    if (store.snapshot.saving[pickId]) return;
    store.set((s) => ({ saving: { ...s.saving, [pickId]: team }, failed: { ...s.failed, [pickId]: null } }));
    let failure = null;
    try {
      const saved = await makePick(key, gameId, team);
      const confirmed = saved.pick || team;
      store.mutationRevision += 1;
      store.confirmedPicks.set(pickId, { pick: confirmed, revision: store.mutationRevision });
      store.set((s) => (s.me ? { me: { ...s.me, picks: { ...s.me.picks, [pickId]: confirmed } } } : {}));
      track("pickem-pick");
    } catch (err) {
      failure = err.timeout || err.status === 0
        ? { kind: "unconfirmed", message: "We couldn't confirm this pick. Showing what's saved." }
        : { kind: err.status === 409 ? "locked" : "rejected", message: err.message };
    }
    if (store.inFlight) await store.inFlight;
    await store.load();
    store.set((s) => {
      const saving = { ...s.saving };
      delete saving[pickId];
      const confirmed = failure?.kind === "unconfirmed" && s.me?.picks?.[pickId] === team;
      return { saving, failed: { ...s.failed, [pickId]: confirmed ? null : failure } };
    });
  };
  return store;
}

function storeFor(key, date) {
  const id = key + "|" + date;
  let store = stores.get(id);
  if (!store) {
    store = createStore(key, date);
    stores.set(id, store);
  }
  if (store.cleanupTimer) {
    clearTimeout(store.cleanupTimer);
    store.cleanupTimer = null;
  }
  return store;
}

const EMPTY = { status: "none", me: null, error: null, saving: {}, failed: {} };
const subscribeKey = (notify) => onKeyChange(notify);

export function usePulse(date = null) {
  const key = useSyncExternalStore(subscribeKey, savedKey, savedKey);
  const day = date || todayISO();
  const subscribe = useMemo(() => (notify) => {
    if (!key) return () => {};
    const store = storeFor(key, day);
    store.listeners.add(notify);
    if (Date.now() - store.loadedAt > FRESH_MS) store.load();
    return () => {
      store.listeners.delete(notify);
      if (store.listeners.size === 0 && stores.get(key + "|" + day) === store) {
        store.cleanupTimer = setTimeout(() => {
          store.cleanupTimer = null;
          if (store.listeners.size === 0 && stores.get(key + "|" + day) === store) stores.delete(key + "|" + day);
        }, FRESH_MS);
      }
    };
  }, [key, day]);
  const getSnapshot = () => (key ? storeFor(key, day).snapshot : EMPTY);
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const pick = useCallback((gameId, team) => (key ? storeFor(key, day).pick(gameId, team) : undefined), [key, day]);
  const reload = useCallback(() => (key ? storeFor(key, day).load() : undefined), [key, day]);
  return { ...snapshot, key, pick, reload };
}

export function resetPulseStores() {
  for (const store of stores.values()) if (store.cleanupTimer) clearTimeout(store.cleanupTimer);
  stores.clear();
}
