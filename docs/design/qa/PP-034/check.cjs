// PP-034 release rehearsal. Offline: every API call is answered by synthetic routes
// built from frontend/src/test fixtures, and every other off-origin request is aborted
// and listed. Nothing here deploys, writes outside this folder or reaches the NHL.
//
//   NODE_PATH=<dir containing playwright> node docs/design/qa/PP-034/check.cjs
//
// Env: PP_TARGET   candidate preview      (default http://127.0.0.1:4131)
//      PP_BASELINE baseline preview       (default http://127.0.0.1:4132, origin/dev cbb0219)
//      PP_API_PORT port both builds call  (default 8031, i.e. VITE_API_BASE=http://127.0.0.1:8031)
//      PP_TARGET_SHA / PP_BASELINE_SHA    labels written into the summary only
// Flags: --runs=N (perf repeats, default 3) --skip-baseline --only=walkthrough|traffic|perf
//        --widths=320,390,768,1440 (walkthrough widths)
//        --gate <schedule.json> [--fetched-at <ISO>] [--max-age-min=N] [--lead-min=N]
//              advisory check of a saved schedule file, no browser; exit 0 clear, 2 blocked, 3 unverified
//
// Output (beside this file): <width>-<view>.png viewport captures of the candidate and
// summary.json. Every check is recorded as pass, fail or skip with its reason; a check
// that never ran is never reported as passed. Exit code 1 when any check fails.
const assert = require("assert/strict");
const fs = require("fs");
const path = require("path");
const { pathToFileURL } = require("url");

const OUT = __dirname + path.sep;
const ROOT = path.resolve(__dirname, "../../../..");
const TARGET = (process.env.PP_TARGET || "http://127.0.0.1:4131").replace(/\/+$/, "");
const BASELINE = (process.env.PP_BASELINE || "http://127.0.0.1:4132").replace(/\/+$/, "");
const API_PORT = process.env.PP_API_PORT || "8031";
const TZ = "America/New_York";
// A bare "/" restores the fan's last tab (useLaunchRoute); an explicit query is honored as written.
const SCORES = "/?filter=all";
const HEIGHT = { 320: 568, 390: 844, 768: 1024, 1440: 900 };
const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split("=")[1];
const WIDTHS = arg("widths") ? arg("widths").split(",").map(Number).filter((w) => HEIGHT[w]) : [320, 390, 768, 1440];
const flag = (name) => process.argv.includes(`--${name}`);
const RUNS = Math.max(1, Number(arg("runs") || 3));
const ONLY = arg("only");
const SECTIONS = [ // frontend/src/components/navSections.js, in order
  ["myteam", "My Team", "/my-team"], ["scores", "Scores", "/"], ["standings", "Standings", "/standings"],
  ["players", "Players", "/players"], ["explore", "Explore", "/explore"],
];

// ── Advisory no-live-games gate ───────────────────────────────────────────────────────
// An aid for the owner's release decision, never a release approval. It applies only what
// the docs state: a missing or malformed schedule is never proof the league is idle
// (SCORES_SPEC), and a LIVE/CRIT game means games are live. Freshness and pre-game lead time
// have no documented limit, so they are checked only against limits the owner passes;
// without a freshness limit the result is "unverified", never "clear".
const LIVE = new Set(["LIVE", "CRIT"]);
function launchGate(schedule, fetchedAt, now = new Date(), { maxAgeMin = null, leadMin = null } = {}) {
  const advisory = true;
  const games = schedule?.games;
  if (!Array.isArray(games)) return { advisory, status: "blocked", reason: "schedule missing or malformed" };
  const live = games.filter((g) => LIVE.has(g.gameState));
  if (live.length) return { advisory, status: "blocked", reason: `${live.length} game(s) live: ${live.map((g) => g.id).join(", ")}` };
  const at = fetchedAt ? new Date(fetchedAt) : null;
  const age = at && !Number.isNaN(at.getTime()) ? (now - at) / 60000 : null;
  const upcoming = games.filter((g) => ["FUT", "PRE"].includes(g.gameState) && g.startTimeUTC)
    .map((g) => (new Date(g.startTimeUTC) - now) / 60000).sort((a, b) => a - b);
  const info = { games: games.length, ageMin: age == null ? null : +age.toFixed(1), nextStartMin: upcoming.length ? Math.round(upcoming[0]) : null, maxAgeMin, leadMin };
  if (leadMin != null && upcoming.length && upcoming[0] < leadMin) return { advisory, status: "blocked", reason: `a game starts within ${leadMin} min (or is overdue)`, ...info };
  if (maxAgeMin == null) return { advisory, status: "unverified", reason: "no live game listed, but freshness was not checked (owner sets --max-age-min)", ...info };
  if (age == null) return { advisory, status: "blocked", reason: "schedule fetch time unknown", ...info };
  if (age < 0 || age > maxAgeMin) return { advisory, status: "blocked", reason: `schedule is ${age.toFixed(1)} min old (owner limit ${maxAgeMin})`, ...info };
  return { advisory, status: "clear", reason: "no live game in a schedule within the owner's freshness limit", ...info };
}
function gateSelfTest() {
  // Limits here are test inputs, not recommendations.
  const now = new Date("2026-12-26T17:00:00Z");
  const fresh = "2026-12-26T16:55:00Z";
  const L = { maxAgeMin: 10, leadMin: 60 };
  const cases = [
    ["missing schedule", null, fresh, {}, "blocked"],
    ["200 without games array", {}, fresh, {}, "blocked"],
    ["live game", { games: [{ id: 1, gameState: "LIVE" }] }, fresh, {}, "blocked"],
    ["no limits given", { games: [] }, fresh, {}, "unverified"],
    ["older than owner limit", { games: [] }, "2026-12-26T16:30:00Z", L, "blocked"],
    ["unknown fetch time with limit", { games: [] }, null, L, "blocked"],
    ["start inside owner lead time", { games: [{ id: 2, gameState: "FUT", startTimeUTC: "2026-12-26T17:30:00Z" }] }, fresh, L, "blocked"],
    ["finals and a late start", { games: [{ id: 3, gameState: "OFF" }, { id: 4, gameState: "FUT", startTimeUTC: "2026-12-27T00:00:00Z" }] }, fresh, L, "clear"],
  ];
  return cases.map(([name, s, f, o, want]) => { const got = launchGate(s, f, now, o).status; return { name, want, got, ok: got === want }; });
}
if (flag("gate")) {
  const file = process.argv[process.argv.indexOf("--gate") + 1];
  const fetchedAt = flag("fetched-at") ? process.argv[process.argv.indexOf("--fetched-at") + 1] : null;
  const num = (k) => (arg(k) != null && Number.isFinite(Number(arg(k))) ? Number(arg(k)) : null);
  let schedule = null;
  try { schedule = JSON.parse(fs.readFileSync(file, "utf8")); } catch { /* blocked below */ }
  const result = launchGate(schedule, fetchedAt, new Date(), { maxAgeMin: num("max-age-min"), leadMin: num("lead-min") });
  console.log(JSON.stringify({ file, fetchedAt: fetchedAt || null, ...result, owner_approval_required: true }));
  process.exit({ clear: 0, blocked: 2, unverified: 3 }[result.status]);
}

// ── Synthetic API ─────────────────────────────────────────────────────────────────────
const iso = (d) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d);
const today = iso(new Date());
const shift = (day, n) => { const [y, m, d] = day.split("-").map(Number); return iso(new Date(Date.UTC(y, m - 1, d + n, 12))); };
const TOMORROW = shift(today, 1), YESTERDAY = shift(today, -1);
const hoursFromNow = (h) => new Date(Date.now() + h * 3600_000).toISOString();
const PRE_ID = 2026020601, LIVE_ID = 2026020602, MISSING_ID = 2026029999;
const TEAMS = [
  ["NJD", "New Jersey Devils", "Devils", "Metropolitan", "Eastern"], ["PIT", "Pittsburgh Penguins", "Penguins", "Metropolitan", "Eastern"],
  ["BUF", "Buffalo Sabres", "Sabres", "Atlantic", "Eastern"], ["MTL", "Montréal Canadiens", "Canadiens", "Atlantic", "Eastern"],
  ["OTT", "Ottawa Senators", "Senators", "Atlantic", "Eastern"], ["CHI", "Chicago Blackhawks", "Blackhawks", "Central", "Western"],
  ["MIN", "Minnesota Wild", "Wild", "Central", "Western"], ["EDM", "Edmonton Oilers", "Oilers", "Pacific", "Western"],
];
const STANDINGS = TEAMS.map(([team_abbrev, team_name, common_name, division, conference], i) => ({
  team_abbrev, team_name, common_name, division, conference, season_id: 20262027, games_played: 36,
  wins: 22 - i, losses: 10 + i, ot_losses: 4, points: 48 - 2 * i, goal_differential: 12 - 3 * i,
  division_sequence: (i % 2) + 1, conference_sequence: i + 1, league_sequence: i + 1, wildcard_sequence: 0,
}));

async function loadFixtures() {
  const imp = (f) => import(pathToFileURL(path.join(ROOT, "frontend/src/test", f)).href);
  const [post, dna, impact] = await Promise.all([imp("postgameFixtures.js"), imp("playerDnaFixture.js"), imp("playerImpactFixture.js")]);
  const { closeGame, closeShotMap, closeWinProbability, lopsidedGame, lopsidedShotMap } = post;
  const REG = (number) => ({ number, periodType: "REG", maxRegulationPeriods: 3 });
  const final = { ...closeGame, gameDate: today };
  const live = {
    ...lopsidedGame, id: LIVE_ID, gameDate: today, gameState: "LIVE", periodDescriptor: REG(3),
    clock: { timeRemaining: "12:34", inIntermission: false, running: true },
    awayTeam: { ...lopsidedGame.awayTeam, score: 3 }, homeTeam: { ...lopsidedGame.homeTeam, score: 0 },
    linescore: { byPeriod: [...lopsidedGame.linescore.byPeriod.slice(0, 2), { periodDescriptor: REG(3), away: 0, home: 0 }], totals: { away: 3, home: 0 } },
    summary: { scoring: lopsidedGame.summary.scoring.slice(0, 2) }, gameOutcome: undefined,
  };
  const pre = {
    id: PRE_ID, gameType: 2, gameState: "FUT", gameScheduleState: "OK", gameDate: today, startTimeUTC: hoursFromNow(3),
    venue: { default: "Prudential Center" }, linescore: {}, shotsByPeriod: [], summary: {}, teamGameStats: [],
    awayTeam: { abbrev: "BUF", placeName: { default: "Buffalo" }, commonName: { default: "Sabres" } },
    homeTeam: { abbrev: "NJD", placeName: { default: "New Jersey" }, commonName: { default: "Devils" } },
  };
  const row = (g, extra) => ({
    id: g.id, gameType: 2, gameDate: today, gameState: g.gameState, gameScheduleState: "OK", tvBroadcasts: [],
    awayTeam: { abbrev: g.awayTeam.abbrev, score: g.awayTeam.score }, homeTeam: { abbrev: g.homeTeam.abbrev, score: g.homeTeam.score },
    periodDescriptor: g.periodDescriptor, clock: g.clock, gameOutcome: g.gameOutcome, ...extra,
  });
  const SLATE = [
    row(pre, { startTimeUTC: pre.startTimeUTC }),
    row(live, { startTimeUTC: hoursFromNow(-1.5) }),
    row(final, { startTimeUTC: hoursFromNow(-4), periodDescriptor: { number: 4, periodType: "OT" } }),
  ];
  const leaders = [
    { player_id: 1, first_name: "Avery", last_name: "Lind", team_abbrev: "PIT", position_code: "R", points: 20, goals: 6, assists: 14, games_played: 32, shots: 61, plus_minus: 3, pim: 8 },
    { player_id: 2, first_name: "Jordan", last_name: "Vale", team_abbrev: "NJD", position_code: "C", points: 18, goals: 9, assists: 9, games_played: 32, shots: 70, plus_minus: 1, pim: 4 },
  ];
  return {
    boxscore: { [PRE_ID]: pre, [LIVE_ID]: live, [final.id]: final },
    shotMap: { [LIVE_ID]: { ...lopsidedShotMap, game_id: LIVE_ID, shots: lopsidedShotMap.shots.filter((s) => s.period <= 2) }, [final.id]: closeShotMap },
    winProb: { [final.id]: closeWinProbability, [LIVE_ID]: { available: true, pregame: 0.45, playoff: false, points: [[0, 0.45], [2400, 0.18]], goals: [], swing: null } },
    SLATE, FINAL_ID: final.id, leaders, IMPACT: impact.IMPACT, DNA: dna.DNA, PLAYER: dna.PLAYER,
  };
}

// mode: slate | offday | down | stale (the slate until state.broken is set, then every schedule call fails)
function makeApi(F, mode = "slate") {
  const log = [], gaps = new Set(), state = { broken: false };
  const json = (route, body, status = 200) => route.fulfill({ status, json: body });
  const handle = (route, u) => {
    const p = u.pathname;
    log.push(p + (u.search || ""));
    const day = /^\/games\/date\/(\d{4}-\d{2}-\d{2})$/.exec(p)?.[1];
    if (day) {
      if (mode === "down") return json(route, { detail: "QA fixture: schedule down" }, 503);
      if (mode === "stale" && state.broken) return json(route, { detail: "QA fixture: refresh failed" }, 503);
      if (mode === "offday") return json(route, { games: day === TOMORROW ? [F.SLATE[0]].map((g) => ({ ...g, gameDate: TOMORROW, startTimeUTC: hoursFromNow(27) }))
        : day === YESTERDAY ? [F.SLATE[2]].map((g) => ({ ...g, gameDate: YESTERDAY })) : [] });
      return json(route, { games: day === today ? F.SLATE : [] });
    }
    if (/^\/games\/calendar\/\d{4}-\d{2}$/.test(p)) {
      const days = mode === "offday" ? [[YESTERDAY, 1], [TOMORROW, 1]] : [[today, 3]];
      return json(route, { season_start: "2026-10-07", season_end: "2027-06-20", days: days.map(([date, games]) => ({ date, games })) });
    }
    const game = /^\/games\/(\d+)\/(boxscore|shot-map|win-probability)$/.exec(p);
    if (game) {
      const [, id, kind] = game;
      const body = { boxscore: F.boxscore, "shot-map": F.shotMap, "win-probability": F.winProb }[kind][id];
      return body ? json(route, body) : json(route, { detail: "Game not found" }, 404);
    }
    if (p === "/standings/latest") return json(route, STANDINGS);
    if (p === "/playoff-odds") return json(route, []);
    if (p === "/players/leaders") return json(route, F.leaders);
    if (p === "/players/impact") return json(route, F.IMPACT);
    if (p === "/players/1") return json(route, F.PLAYER);
    if (p === "/players/1/dna") return json(route, F.DNA);
    if (p === "/pickem/leaderboard") return json(route, { players: [], puckpulse: { correct: 0, graded: 0 } });
    if (p === "/teams/NJD/schedule") {
      const upcoming = mode === "slate" ? [{ id: PRE_ID, opponent: "BUF", home: true, opponent_logo: null, date: today, start_time_utc: F.SLATE[0].startTimeUTC, state: "FUT" }] : [];
      return json(route, { team: "NJD", live: null, recent: [], plays_today: mode === "slate", upcoming });
    }
    gaps.add(p); // not part of the fixture: the UI's own unavailable state is what renders
    return json(route, { detail: "QA fixture: not served" }, 503);
  };
  return { log, gaps, state, handle };
}

// ── Browser helpers ───────────────────────────────────────────────────────────────────
const checks = [], captures = [], external = new Set();
const skip = (msg) => Object.assign(new Error(msg), { skip: true });
async function check(meta, id, fn) {
  try {
    const detail = await fn();
    checks.push({ ...meta, check: id, status: "pass", ...(detail ? { detail } : {}) });
  } catch (e) {
    checks.push({ ...meta, check: id, status: e.skip ? "skip" : "fail", detail: String(e.message).split("\n")[0].slice(0, 300) });
  }
}

async function newContext(browser, base, width, api, { favorite = true, clock = false } = {}) {
  const touch = width < 1440;
  const ctx = await browser.newContext({
    viewport: { width, height: HEIGHT[width] }, hasTouch: touch, isMobile: width <= 390,
    serviceWorkers: "block", reducedMotion: "reduce", timezoneId: TZ, locale: "en-US",
  });
  await ctx.addInitScript((fav) => {
    if (fav && !localStorage.getItem("nhl-dash:followed-teams")) {
      localStorage.setItem("nhl-dash:followed-teams", JSON.stringify(["NJD"]));
      localStorage.setItem("nhl-dash:favorite-team", "NJD");
    }
    // Keep a bare "/" on Scores (useLaunchRoute honors the fan's last tab over the favorite).
    if (!localStorage.getItem("nhl-dash:last-tab")) localStorage.setItem("nhl-dash:last-tab", "scores");
  }, favorite);
  const origin = new URL(base);
  await ctx.route("**/*", (r) => {
    const u = new URL(r.request().url());
    if (u.hostname === origin.hostname && u.port === origin.port) return r.continue();
    if (u.hostname !== "127.0.0.1" || u.port !== API_PORT) { external.add(u.origin); return r.abort(); }
    return api.handle(r, u);
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(7000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  if (clock) await page.clock.install({ time: new Date() });
  return { ctx, page, errors, touch };
}

const nav = (p) => p.locator('nav[aria-label="Sections"]:visible');
async function activate(p, el, keyboard) {
  await el.waitFor({ state: "visible" });
  if (!keyboard) { await el.scrollIntoViewIfNeeded(); await el.tap(); return; }
  await el.focus();
  await p.keyboard.press("Shift+Tab"); await p.keyboard.press("Tab");
  if (!(await el.evaluate((e) => document.activeElement === e && e.matches(":focus-visible")))) throw new Error("no visible keyboard focus on target");
  await p.keyboard.press("Enter");
}
async function snap(p, width, view) {
  await p.evaluate(() => document.fonts.ready);
  await p.waitForTimeout(200);
  // Evidence never shows a credential: withhold the capture if key-like text is on screen.
  const leak = await p.evaluate(() => /pp_[A-Za-z0-9_]{12,}/.test(document.body.innerText + [...document.querySelectorAll("input,textarea")].map((e) => e.value).join(" ")));
  if (leak) throw new Error("key-like text visible; capture withheld");
  const file = `${width}-${view}.png`;
  await p.screenshot({ path: OUT + file, animations: "disabled" });
  captures.push(file);
  const { sw, iw } = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth }));
  if (sw > iw) throw new Error(`${file}: page is ${sw}px wide in a ${iw}px viewport`);
  return file;
}
const pathOf = (p) => new URL(p.url()).pathname;
async function clearsTabBar(p) {
  await p.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await p.waitForTimeout(200);
  return p.evaluate(() => {
    const bar = document.querySelector(".tabbar")?.getBoundingClientRect();
    if (!bar || !bar.height) return "no tab bar";
    // .app-content holds every route's content (App.jsx), with or without a <main> landmark.
    const els = [...document.querySelectorAll(".app-content :is(a, button, select, input, summary)")]
      .filter((e) => e.offsetParent && e.getBoundingClientRect().height > 0);
    const last = els.at(-1)?.getBoundingClientRect();
    if (!last) return "no actionable element in main";
    if (last.bottom > bar.top + 1) throw new Error(`last control bottom ${Math.round(last.bottom)} under tab bar top ${Math.round(bar.top)}`);
    return `last control ends ${Math.round(bar.top - last.bottom)}px above the bar`;
  });
}

// ── Candidate walkthrough at 320, 390, 768 and 1440 ───────────────────────────────────
async function walkthrough(browser, F) {
  const perWidth = {};
  for (const width of WIDTHS) {
    const api = makeApi(F, "slate");
    const { ctx, page: p, errors, touch } = await newContext(browser, TARGET, width, api);
    const kb = !touch; // 320/390/768 tap; 1440 uses the keyboard
    const meta = (view) => ({ width, view, input: kb ? "keyboard" : "touch" });
    const row = (label) => p.getByRole("button", { name: new RegExp(`^${label},`) });
    const backLink = (label) => p.getByRole("link", { name: `← ${label}`, exact: true });
    const ready = {
      myteam: () => p.locator('a[aria-label="New Jersey Devils: roster and team page"]').first().waitFor(),
      scores: () => row("BUF at NJD").waitFor(),
      standings: () => p.locator('a[aria-label="Open New Jersey Devils roster"]:visible, button[aria-label="Open New Jersey Devils team page"]:visible').first().waitFor(),
      players: () => p.locator('a.team-link[href="/players/1"]:visible, button[aria-label="Open Avery Lind profile"]:visible').first().waitFor(),
      explore: () => p.locator("main a.explore-row").first().waitFor(),
    };
    try {
      await check(meta("launch"), "bare-root-with-last-tab-scores", async () => {
        await p.goto(TARGET + "/"); await ready.scores();
        assert.equal(pathOf(p), "/", "explicit / stays on Scores");
        return "3 games listed";
      });

      // 1. Five destinations through the visible nav (tab bar <=640, header above).
      for (const [key, label, to] of SECTIONS) {
        await check(meta(`tab-${key}`), "nav-to-destination", async () => {
          await activate(p, nav(p).getByRole("link", { name: label, exact: true }), kb);
          await p.waitForURL((u) => u.pathname === to);
          await ready[key]();
          // The URL changes before the route commits, so wait for the marker, then require exactly one.
          await nav(p).locator('[aria-current="page"]').filter({ hasText: label }).waitFor().catch(() => {});
          const current = await nav(p).locator('[aria-current="page"]').allInnerTexts();
          assert.deepEqual(current.map((t) => t.trim()), [label], `active marker ${JSON.stringify(current)}`);
          return `${to}, aria-current=${label}`;
        });
        await check(meta(`tab-${key}`), "one-main-landmark", async () => {
          const n = await p.locator("main").count();
          assert.equal(n, 1, `${n} <main> landmarks`);
          return "1 <main>";
        });
        await check(meta(`tab-${key}`), "capture-no-overflow", () => snap(p, width, `tab-${key}`));
        if (width <= 640) {
          await check(meta(`tab-${key}`), "last-control-clears-tab-bar", () => clearsTabBar(p));
          await p.evaluate(() => window.scrollTo(0, 0));
        }
      }
      if (width <= 640) {
        await check(meta("tabbar"), "touch-targets-44px", async () => {
          const boxes = await nav(p).getByRole("link").evaluateAll((els) => els.map((e) => [e.innerText.trim(), e.offsetWidth, e.offsetHeight]));
          const small = boxes.filter(([, w, h]) => w < 44 || h < 44);
          assert.equal(boxes.length, 5, "five tab bar items");
          assert.deepEqual(small, [], `small targets ${JSON.stringify(small)}`);
          return boxes.map(([n, w, h]) => `${n} ${w}x${h}`).join(", ");
        });
      }

      // 2. Keyboard order through the nav at every width (an external keyboard on a phone too).
      await check(meta("nav"), "keyboard-order-and-focus", async () => {
        await p.goto(TARGET + "/explore"); await ready.explore();
        const first = nav(p).getByRole("link").first();
        await first.focus(); await p.keyboard.press("Shift+Tab"); await p.keyboard.press("Tab");
        const seen = [];
        for (let i = 0; i < 5; i++) {
          const f = await p.evaluate(() => ({ t: document.activeElement?.innerText?.trim(), v: document.activeElement?.matches(":focus-visible") }));
          if (!f.v) throw new Error(`no focus-visible on ${f.t}`);
          seen.push(f.t);
          if (i < 4) await p.keyboard.press("Tab");
        }
        assert.deepEqual(seen, SECTIONS.map((s) => s[1]));
        return seen.join(" → ");
      });

      // 3. Scores controls: Live filter and the date bar.
      await check(meta("scores"), "live-filter-and-date-bar", async () => {
        await p.goto(TARGET + SCORES); await ready.scores();
        await activate(p, p.getByRole("button", { name: /^Live \(1\)$/ }), kb);
        await p.waitForFunction(() => document.querySelectorAll(".scoreboard-game").length === 1);
        await activate(p, p.getByRole("button", { name: "All", exact: true }), kb);
        await row("MTL at MIN").waitFor();
        await activate(p, p.getByRole("button", { name: "Next day" }), kb);
        await p.waitForURL((u) => u.searchParams.get("date") === TOMORROW);
        return `Live (1) → 1 row, All → 3 rows, Next day → ?date=${TOMORROW}`;
      });

      // 4. Game Center pregame / live / final from Scores, Back to the same row.
      await p.goto(TARGET + SCORES); await ready.scores().catch(() => {}); // each check below reports its own failure
      const states = [["pregame", "BUF at NJD", PRE_ID], ["live", "OTT at CHI", LIVE_ID], ["final", "MTL at MIN", F.FINAL_ID]];
      for (const [state, label, id] of states) {
        await check(meta(`gc-${state}`), "open-from-scores", async () => {
          if (pathOf(p) !== "/") { await p.goto(TARGET + SCORES); await ready.scores(); }
          await activate(p, row(label), kb);
          await p.waitForURL((u) => u.pathname === `/games/${id}`);
          if (state === "pregame") {
            await p.locator(".game-hero").waitFor();
            assert.equal(await p.locator(".gc").count(), 0, "no in-game layout before puck drop");
          } else {
            await p.locator(".gc").waitFor();
            await p.getByRole("button", { name: "Danger map" }).waitFor();
          }
          if (state === "live") await p.locator("main").getByText(/12:34/).first().waitFor();
          if (state === "final") await p.locator("main").getByText(/final/i).first().waitFor();
          return `/games/${id}`;
        });
        await check(meta(`gc-${state}`), "capture-no-overflow", () => snap(p, width, `gc-${state}`));
        if (state === "final") {
          await check(meta("gc-final"), "danger-map-toggle", async () => {
            const danger = p.getByRole("button", { name: "Danger map" });
            await activate(p, danger, kb);
            assert.equal(await danger.getAttribute("aria-pressed"), "true");
            await activate(p, p.getByRole("button", { name: "Shot map", exact: true }), kb);
            return "Danger map ↔ Shot map";
          });
        }
        await check(meta(`gc-${state}`), "back-to-scores-keeps-selection", async () => {
          if (pathOf(p) !== `/games/${id}`) throw skip("game page did not open");
          await activate(p, backLink("Scores"), kb);
          await p.waitForURL((u) => u.pathname === "/");
          await p.waitForFunction((l) => [...document.querySelectorAll(".scoreboard-game")]
            .some((b) => b.getAttribute("aria-label").startsWith(l) && b.getAttribute("aria-current") === "true"), label);
          return `${label} marked current after Back`;
        });
      }
      await check(meta("gc-history-back"), "browser-back-restores-scroll", async () => {
        await p.goto(TARGET + SCORES); await ready.scores();
        await p.evaluate(() => window.scrollTo(0, 200));
        const before = await p.evaluate(() => Math.round(scrollY));
        if (before === 0) throw skip("Scores is not scrollable at this size");
        await activate(p, row("MTL at MIN"), kb);
        await p.waitForURL(/\/games\//);
        await p.goBack(); await p.waitForURL((u) => u.pathname === "/"); await ready.scores();
        await p.waitForTimeout(300);
        const after = await p.evaluate(() => Math.round(scrollY));
        assert(Math.abs(after - before) <= 4, `scroll ${before} → ${after}`);
        return `scrollY ${before} → ${after}`;
      });
      await check(meta("gc-missing"), "unknown-game-alert", async () => {
        await p.goto(TARGET + `/games/${MISSING_ID}`);
        await p.getByRole("alert").waitFor();
        await backLink("Scores").waitFor();
        assert.equal(await p.locator(".gc, .shot-map svg").count(), 0, "no rink for a missing game");
        return "alert + Back, no rink";
      });
      await check(meta("gc-missing"), "capture-no-overflow", () => snap(p, width, "gc-missing"));

      // 5. My Team → Game Center → Back names My Team.
      await check(meta("myteam"), "game-link-and-back", async () => {
        await p.goto(TARGET + "/my-team"); await ready.myteam();
        await activate(p, p.locator(`main a[href="/games/${PRE_ID}"]:visible`).first(), kb);
        await p.waitForURL((u) => u.pathname === `/games/${PRE_ID}`);
        await activate(p, backLink("My Team"), kb);
        await p.waitForURL((u) => u.pathname === "/my-team");
        return "/my-team → /games/" + PRE_ID + " → ← My Team";
      });

      // 6. Desktop rail: pick another game from a non-Scores tab, Back returns there.
      if (width >= 1280) {
        await check(meta("rail"), "rail-game-and-back", async () => {
          await p.goto(TARGET + "/explore"); await ready.explore();
          const rail = p.getByRole("complementary", { name: "Scoreboard" });
          await activate(p, rail.getByRole("link", { name: /^OTT at CHI,/ }), kb);
          await p.waitForURL((u) => u.pathname === `/games/${LIVE_ID}`);
          await activate(p, backLink("Explore"), kb);
          await p.waitForURL((u) => u.pathname === "/explore");
          return "Explore rail → live game → ← Explore";
        });
      } else {
        await check(meta("rail"), "rail-hidden", async () => {
          assert.equal(await p.locator(".shell-rail:visible").count(), 0);
          return "no rail below 1280px";
        });
      }

      // 7. Standings scope and team page.
      await check(meta("standings"), "scope-and-team-back", async () => {
        await p.goto(TARGET + "/standings"); await ready.standings();
        const league = p.getByRole("button", { name: "League", exact: true });
        await activate(p, league, kb);
        assert.equal(await league.getAttribute("aria-pressed"), "true");
        await activate(p, p.locator('a[aria-label="Open New Jersey Devils roster"]:visible, button[aria-label="Open New Jersey Devils team page"]:visible').first(), kb);
        await p.waitForURL((u) => u.pathname === "/teams/NJD");
        await p.goBack(); await p.waitForURL((u) => u.pathname === "/standings");
        return "League pressed, /teams/NJD, Back → /standings";
      });

      // 8. Players → profile → Player DNA → Back.
      await check(meta("players-dna"), "profile-to-dna-and-back", async () => {
        await p.goto(TARGET + "/players"); await ready.players();
        await activate(p, p.locator('a.team-link[href="/players/1"]:visible, button[aria-label="Open Avery Lind profile"]:visible').first(), kb);
        await p.waitForURL((u) => u.pathname === "/players/1");
        await activate(p, p.getByRole("link", { name: /Open Player DNA/ }), kb);
        await p.waitForURL((u) => u.pathname === "/explore/player-impact" && u.searchParams.get("player") === "1");
        await p.locator(".dna-panel").first().getByText(/Avery Lind/i).first().waitFor();
        return "/players → /players/1 → /explore/player-impact?player=1";
      });
      await check(meta("players-dna"), "capture-no-overflow", () => snap(p, width, "players-dna"));
      await check(meta("players-dna"), "back-to-profile", async () => {
        if (!pathOf(p).startsWith("/explore/player-impact")) throw skip("DNA did not open");
        await p.goBack(); await p.waitForURL((u) => u.pathname === "/players/1");
        return "/players/1";
      });

      // 9. Every Explore link resolves to its own route (no fallback to "/"); width-independent.
      if (width === 1440) {
        await check(meta("explore"), "feature-links-route", async () => {
          await p.goto(TARGET + "/explore"); await ready.explore();
          const hrefs = await p.locator("main a.explore-row").evaluateAll((as) => as.map((a) => a.getAttribute("href")));
          const bad = [];
          for (const href of hrefs) {
            const before = errors.length;
            await p.goto(TARGET + href); await p.waitForTimeout(400);
            if (pathOf(p) !== href.split("?")[0] || errors.length > before) bad.push(`${href} → ${pathOf(p)}${errors.length > before ? " (page error)" : ""}`);
          }
          assert.deepEqual(bad, []);
          return `${hrefs.length} links: ${hrefs.join(" ")}`;
        });
      }
      await check(meta("page"), "no-page-errors", async () => { assert.deepEqual(errors, []); return "none"; });
      perWidth[width] = { apiRequests: api.log.length, unfixtured: [...api.gaps].sort() };
    } finally {
      await ctx.close();
    }

    // 10. No-game, missing schedule and stale schedule, each in a fresh context.
    for (const mode of ["offday", "down", "stale"]) {
      const view = { offday: "gc-nogame", down: "schedule-missing", stale: "schedule-stale" }[mode];
      const api2 = makeApi(F, mode);
      const c = await newContext(browser, TARGET, width, api2, { favorite: false, clock: mode === "stale" });
      const p2 = c.page;
      try {
        await check({ width, view, input: kb ? "keyboard" : "touch" }, "state-shown-truthfully", async () => {
          await p2.goto(TARGET + "/");
          if (mode === "offday") {
            await p2.getByRole("region", { name: "No games scheduled today." }).waitFor();
            await p2.getByRole("link", { name: /Game Center/ }).first().waitFor();
            return "off-day panel with a next/last game link";
          }
          if (mode === "down") {
            await p2.getByRole("alert").filter({ hasText: "Scores are unavailable right now" }).waitFor();
          } else {
            await p2.getByRole("button", { name: /^BUF at NJD,/ }).waitFor();
            api2.state.broken = true; // the next minute's refresh fails
            await p2.clock.fastForward(61_000);
            await p2.getByRole("status").filter({ hasText: "Showing the last scores we had" }).first().waitFor();
            assert.equal(await p2.locator(".scoreboard-game").count(), 3, "last verified games stay");
          }
          assert.equal(await p2.getByText(/No games (scheduled|on this day)/).count(), 0, "a failed schedule is never shown as an idle league");
          return mode === "down" ? "alert + Retry, no 'No games' claim" : "last verified 3 games + timestamped status, no 'No games' claim";
        });
        await check({ width, view, input: kb ? "keyboard" : "touch" }, "capture-no-overflow", () => snap(p2, width, view));
      } finally {
        await c.ctx.close();
      }
    }
  }
  return perWidth;
}

// ── Refresh traffic: alternate Explore and Scores twice, then two 60 s ticks ──────────
async function traffic(browser, F, base) {
  const out = {};
  for (const width of [390, 1440]) {
    const api = makeApi(F, "slate");
    const { ctx, page: p } = await newContext(browser, base, width, api, { clock: true });
    const sched = () => api.log.filter((l) => l === `/games/date/${today}`).length;
    const pick = () => api.log.filter((l) => l.startsWith("/pickem")).length;
    const snapshot = () => ({ schedule: sched(), pickem: pick(), api: api.log.length });
    try {
      await p.goto(base + "/"); await p.waitForLoadState("networkidle").catch(() => {});
      const initial = snapshot();
      let via = "nav";
      for (const label of ["Explore", "Scores", "Explore", "Scores"]) {
        const link = nav(p).getByRole("link", { name: label, exact: true });
        if (await link.count()) await link.first().click(); else { via = "url"; await p.goto(base + (label === "Scores" ? SCORES : "/explore")); }
        await p.waitForTimeout(1500);
      }
      const alternated = snapshot();
      await p.clock.fastForward(61_000); await p.waitForTimeout(800);
      const tick1 = snapshot();
      await p.clock.fastForward(61_000); await p.waitForTimeout(800);
      const tick2 = snapshot();
      const byPath = {};
      api.log.forEach((l) => { byPath[l] = (byPath[l] || 0) + 1; });
      out[width] = { via, initial, alternated, tick1, tick2, byPath };
    } catch (e) {
      out[width] = { error: e.message.split("\n")[0] };
    } finally {
      await ctx.close();
    }
  }
  return out;
}

// ── Cold-load performance and bytes ───────────────────────────────────────────────────
const median = (xs) => { const v = xs.filter((x) => x != null).sort((a, b) => a - b); return v.length ? v[Math.floor((v.length - 1) / 2)] : null; };
async function perf(browser, F, base) {
  const views = [["myteam", "/my-team"], ["scores", "/"], ["standings", "/standings"], ["players", "/players"], ["explore", "/explore"],
    ["gc-live", `/games/${LIVE_ID}`], ["gc-final", `/games/${F.FINAL_ID}`]];
  const out = {};
  for (const width of [390, 1440]) {
    for (const [view, route] of views) {
      const runs = [];
      for (let i = 0; i < RUNS; i++) {
        const api = makeApi(F, "slate");
        const { ctx, page: p } = await newContext(browser, base, width, api);
        const sizes = [];
        p.on("requestfinished", (req) => {
          const u = new URL(req.url());
          if (u.origin !== base) return;
          sizes.push((async () => {
            const res = await req.response();
            const body = res ? await res.body().catch(() => Buffer.alloc(0)) : Buffer.alloc(0);
            const s = await req.sizes().catch(() => ({ responseBodySize: body.length }));
            const kind = /\.m?js(\?|$)/.test(u.pathname) ? "js" : /\.css(\?|$)/.test(u.pathname) ? "css" : req.resourceType();
            return { kind, transfer: s.responseBodySize, decoded: body.length };
          })());
        });
        try {
          const t0 = Date.now();
          await p.goto(base + route, { waitUntil: "load" });
          const settled = await p.waitForLoadState("networkidle", { timeout: 15000 }).then(() => Date.now() - t0 - 500, () => null);
          const t = await p.evaluate(() => {
            const n = performance.getEntriesByType("navigation")[0];
            const fcp = performance.getEntriesByName("first-contentful-paint")[0];
            return { dcl: Math.round(n.domContentLoadedEventEnd), load: Math.round(n.loadEventEnd), fcp: fcp ? Math.round(fcp.startTime) : null };
          });
          const rs = await Promise.all(sizes);
          const sum = (k, f) => rs.filter((r) => r.kind === k).reduce((a, r) => a + r[f], 0);
          runs.push({ ...t, settled, staticRequests: rs.length, apiRequests: api.log.length,
            jsFiles: rs.filter((r) => r.kind === "js").length, jsBytes: sum("js", "decoded"), jsTransfer: sum("js", "transfer"),
            cssFiles: rs.filter((r) => r.kind === "css").length, cssBytes: sum("css", "decoded"), cssTransfer: sum("css", "transfer"),
            apiPaths: [...new Set(api.log)].sort() });
        } catch (e) {
          runs.push({ error: e.message.split("\n")[0] });
        } finally {
          await ctx.close();
        }
      }
      const ok = runs.filter((r) => !r.error);
      const m = (k) => median(ok.map((r) => r[k]));
      out[`${width}-${view}`] = ok.length ? {
        runs: ok.length, errors: runs.filter((r) => r.error).map((r) => r.error),
        dcl: m("dcl"), load: m("load"), fcp: m("fcp"), settled: m("settled"),
        staticRequests: m("staticRequests"), apiRequests: m("apiRequests"),
        jsFiles: m("jsFiles"), jsBytes: m("jsBytes"), jsTransfer: m("jsTransfer"),
        cssFiles: m("cssFiles"), cssBytes: m("cssBytes"), cssTransfer: m("cssTransfer"), apiPaths: ok[0].apiPaths,
      } : { runs: 0, errors: runs.map((r) => r.error) };
    }
  }
  return out;
}

function compare(target, baseline) {
  const rows = [], flags = [];
  for (const key of Object.keys(target || {})) {
    const t = target[key], b = baseline?.[key];
    if (!t?.runs || !b?.runs) { rows.push({ key, note: "missing run" }); continue; }
    const d = (k) => ({ baseline: b[k], target: t[k], delta: t[k] != null && b[k] != null ? t[k] - b[k] : null });
    const r = { key, apiRequests: d("apiRequests"), staticRequests: d("staticRequests"), jsBytes: d("jsBytes"), cssBytes: d("cssBytes"), dcl: d("dcl"), load: d("load"), settled: d("settled") };
    rows.push(r);
    if (r.jsBytes.delta > 0.1 * b.jsBytes) flags.push(`${key}: JS +${Math.round(r.jsBytes.delta / 1024)} KiB (>10%)`);
    if (r.cssBytes.delta > 0.1 * b.cssBytes) flags.push(`${key}: CSS +${Math.round(r.cssBytes.delta / 1024)} KiB (>10%)`);
    if (r.apiRequests.delta > 0) flags.push(`${key}: ${r.apiRequests.delta} more API request(s) on cold load`);
    if (r.load.delta > Math.max(250, 0.25 * b.load)) flags.push(`${key}: load event +${r.load.delta} ms (>25%, local only)`);
  }
  return { rows, flags };
}
function compareTraffic(t, b) {
  const flags = [];
  for (const w of Object.keys(t || {})) {
    if (t[w].error || b?.[w]?.error || !b?.[w]) { flags.push(`${w}: traffic run incomplete`); continue; }
    for (const k of ["schedule", "pickem", "api"]) {
      if (t[w].tick2[k] > b[w].tick2[k]) flags.push(`${w}: ${k} requests ${b[w].tick2[k]} → ${t[w].tick2[k]} over the same sequence`);
    }
  }
  return flags;
}

// ── Main ──────────────────────────────────────────────────────────────────────────────
(async () => {
  const { chromium } = require("playwright");
  const F = await loadFixtures();
  const started = new Date().toISOString();
  const browser = await chromium.launch();
  const summary = {
    order: "PP-034", generatedAt: started, today, timezone: TZ,
    target: { url: TARGET, sha: process.env.PP_TARGET_SHA || null },
    baseline: { url: BASELINE, sha: process.env.PP_BASELINE_SHA || "cbb0219 (origin/dev)" },
    browser: `chromium ${browser.version()}`, runs: RUNS,
    release: { decision: "owner", approved: false, note: "This rehearsal never approves release. The owner decides after reviewing it." },
    launchGate: { advisory: true, rule: "Advisory only. Blocks on a missing/malformed schedule or any LIVE/CRIT game. Freshness and lead time are checked only against owner-supplied limits; without a freshness limit the result is 'unverified'.", selfTest: gateSelfTest() },
  };
  try {
    if (!ONLY || ONLY === "walkthrough") summary.walkthrough = await walkthrough(browser, F);
    if (!ONLY || ONLY === "traffic") {
      summary.traffic = { target: await traffic(browser, F, TARGET), baseline: flag("skip-baseline") ? null : await traffic(browser, F, BASELINE) };
      summary.traffic.flags = summary.traffic.baseline ? compareTraffic(summary.traffic.target, summary.traffic.baseline) : ["baseline skipped"];
    }
    if (!ONLY || ONLY === "perf") {
      summary.perf = { target: await perf(browser, F, TARGET), baseline: flag("skip-baseline") ? null : await perf(browser, F, BASELINE) };
      summary.perf.comparison = summary.perf.baseline ? compare(summary.perf.target, summary.perf.baseline) : { rows: [], flags: ["baseline skipped"] };
    }
  } finally {
    await browser.close();
  }
  const count = (s) => checks.filter((c) => c.status === s).length;
  Object.assign(summary, {
    finishedAt: new Date().toISOString(),
    totals: { pass: count("pass"), fail: count("fail"), skip: count("skip"), gateSelfTestFailures: summary.launchGate.selfTest.filter((c) => !c.ok).length },
    checks, captures: [...new Set(captures)].sort(), externalOriginsAborted: [...external].sort(),
    limitations: [
      "Synthetic fixtures only (frontend/src/test plus inline shapes); endpoints listed under walkthrough[width].unfixtured answered 503, so those panels show their unavailable state.",
      "Chromium only, headless, emulated touch; no Safari/WebKit, physical device, screen reader or real network latency.",
      "Timings are local loopback medians of a cold context with service workers blocked; PWA precache and CDN/compression behavior are not measured.",
      "Refresh traffic uses Playwright's fake clock (fastForward 61 s); it shows request counts, not real-time behavior over a full game.",
      "The baseline gets metrics only, no UI assertions, because its screens predate PP-021/031/032/033.",
      "The launch gate is evaluated on synthetic inputs here; it never fetched a live schedule.",
    ],
  });
  fs.writeFileSync(OUT + "summary.json", JSON.stringify(summary, null, 2) + "\n");

  for (const c of checks.filter((x) => x.status !== "pass")) console.log(`${c.status.toUpperCase()} ${c.width} ${c.view} ${c.check}: ${c.detail}`);
  if (summary.perf?.comparison) for (const r of summary.perf.comparison.rows) {
    if (!r.jsBytes) { console.log(`${r.key}: ${r.note}`); continue; }
    const f = (x) => `${x.baseline}→${x.target}`;
    console.log(`${r.key.padEnd(16)} api ${f(r.apiRequests)}  static ${f(r.staticRequests)}  js ${f(r.jsBytes)}B  css ${f(r.cssBytes)}B  load ${f(r.load)}ms`);
  }
  for (const fl of [...(summary.traffic?.flags || []), ...(summary.perf?.comparison?.flags || [])]) console.log(`REVIEW ${fl}`);
  console.log(`checks: ${summary.totals.pass} pass, ${summary.totals.fail} fail, ${summary.totals.skip} skip; gate self-test failures: ${summary.totals.gateSelfTestFailures}; aborted origins: ${summary.externalOriginsAborted.join(", ") || "none"}`);
  if (summary.totals.fail || summary.totals.gateSelfTestFailures) process.exitCode = 1;
})().catch((e) => { console.error(e.stack || e.message); process.exitCode = 1; });
