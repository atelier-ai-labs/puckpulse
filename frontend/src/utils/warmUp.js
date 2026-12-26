import { INTELLIGENCE_BASE } from "../config.js";

// The AI service scales to zero when idle, and waking it takes ~15-25s.
// Pages ping it once a person shows up —
// their first tap, scroll, key press or mouse move — and again when the Ask
// button is hovered, pressed, or opened, so it's awake by the time a
// question is asked. At most once per WARM_EVERY_MS: it stays up for a few
// minutes after a request, at Azure's idle rate.
//
// 2026-12-20: pinging on every page load meant crawlers walking the player
// pages (bursts of 40-130 loads every ~2 hours) woke it ~200 times in 3 days.
// Bots don't scroll or tap, and the ones that say they're bots are skipped.
//
// 2026-12-26: only the AI service. Pinging the API's /health too woke the
// database for 5 minutes each time (Neon's free plan counts them), for people
// who mostly never ask. The API itself is always on.
const WARM_EVERY_MS = 4 * 60 * 1000;
const BOT_AGENT = /bot|crawl|spider|slurp|headless|lighthouse|inspectiontool|preview|facebookexternalhit|embedly|python-requests|curl|wget/i;
const PERSON_EVENTS = ["pointerdown", "pointermove", "keydown", "scroll", "touchstart", "wheel"];
let lastWarm = -Infinity;

export function isBot(nav = globalThis.navigator) {
  if (!nav) return false;
  return nav.webdriver === true || BOT_AGENT.test(nav.userAgent || "");
}

export function warmUpChat(now = Date.now(), fetchImpl = globalThis.fetch, nav = globalThis.navigator) {
  if (isBot(nav)) return false;
  if (now - lastWarm < WARM_EVERY_MS) return false;
  lastWarm = now;
  fetchImpl(`${INTELLIGENCE_BASE}/health`, { cache: "no-store" }).catch(() => {});
  return true;
}

// Warm up on the page's first sign of a person. Returns a cleanup function.
export function warmOnFirstInteraction(target = globalThis.window, warm = () => warmUpChat()) {
  if (!target?.addEventListener) return () => {};
  const options = { passive: true, capture: true };
  const stop = () => PERSON_EVENTS.forEach((type) => target.removeEventListener(type, onPerson, options));
  function onPerson() {
    stop();
    warm();
  }
  PERSON_EVENTS.forEach((type) => target.addEventListener(type, onPerson, options));
  return stop;
}

export function resetWarmUp() {
  lastWarm = -Infinity;
}
