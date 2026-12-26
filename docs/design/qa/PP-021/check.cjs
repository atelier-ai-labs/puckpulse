// PP-021 off-day browser check. Run from the repo root against a production
// preview on 127.0.0.1:4131 built with VITE_API_BASE=http://127.0.0.1:8031:
//   NODE_PATH=<dir containing playwright> node docs/design/qa/PP-021/check.cjs
// The API is fully intercepted with synthetic fixtures (existing contracts only:
// /games/date/{date}, /games/calendar/{YYYY-MM}, /standings/latest). Every other
// origin is aborted and listed; nothing reaches the network. 390px runs with
// touch, 1440px with the keyboard. Captures are written next to this file.
// Fixture games and scores are illustrative, not real NHL results.
const { chromium } = require("playwright");
const assert = require("assert/strict");
const path = require("path");

const out = path.join(__dirname, path.sep);
const base = process.env.PP_BASE || "http://127.0.0.1:4131";
const API_PORT = "8031";
const TZ = "America/New_York";

const iso = (d) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d);
const today = iso(new Date());
const CLOCK = new Date(`${today}T15:00:00Z`); // the page's fixed "now": mid-morning Eastern on `today`
const shift = (day, n) => { const [y, m, d] = day.split("-").map(Number); return iso(new Date(Date.UTC(y, m - 1, d + n, 12))); };
const NEXT = shift(today, 1);         // next puck drop
const LAST = shift(today, -2);        // latest final
const SELECTED = shift(today, -1);    // an off day picked from the date bar
const BUSY = shift(today, 2);         // later starts, followed team idle
const INCOMPLETE = shift(today, 3);   // calendar lists games, scoreboard answers empty
const BROKEN = shift(today, 5);       // the scoreboard fails
const MALFORMED = shift(today, 6);    // the scoreboard answers 200 without a games array
const PAST = shift(today, -20);       // an older off day while browsing back
const PAST_NEXT = shift(today, -19);  // its next game day: all played or postponed
const PAST_PREV = shift(today, -21);
const OFFSEASON = "2027-07-15";       // after the final
const CAL_DOWN = "2027-02-10";        // that month's calendar fails

const start = (day, hhmm) => new Date(`${day}T${hhmm}:00-05:00`).toISOString();
const game = (id, day, away, home, hhmm, extra = {}) => ({
  id, gameType: 2, gameDate: day, gameState: "FUT", gameScheduleState: "OK", startTimeUTC: start(day, hhmm),
  awayTeam: { abbrev: away }, homeTeam: { abbrev: home }, tvBroadcasts: [], ...extra,
});
const final = (id, day, away, as, home, hs, extra = {}) => game(id, day, away, home, "19:00", {
  gameState: "OFF", awayTeam: { abbrev: away, score: as }, homeTeam: { abbrev: home, score: hs },
  periodDescriptor: { number: 3, periodType: "REG" }, gameOutcome: { lastPeriodType: "REG" }, ...extra,
});
const DAYS = {
  [today]: [],
  [SELECTED]: [],
  [NEXT]: [game(301, NEXT, "BOS", "TOR", "19:30"), game(300, NEXT, "BUF", "NJD", "19:00"), game(302, NEXT, "EDM", "VAN", "22:00")],
  [LAST]: [final(200, LAST, "NYR", 2, "PHI", 3), final(201, LAST, "BUF", 1, "NJD", 3, { threeMinRecap: "/video/buf-at-njd-recap-qa" })],
  [BUSY]: [game(400, BUSY, "COL", "DAL", "20:00"), game(401, BUSY, "SEA", "LAK", "22:30")],
  [INCOMPLETE]: [],
  [CAL_DOWN]: [],
  [PAST]: [],
  [PAST_NEXT]: [final(600, PAST_NEXT, "MIN", 1, "WPG", 2), final(601, PAST_NEXT, "CAR", 4, "FLA", 3), game(602, PAST_NEXT, "CHI", "STL", "20:00", { gameScheduleState: "PPD" })],
  [PAST_PREV]: [final(610, PAST_PREV, "NSH", 2, "DAL", 1)],
  "2027-06-20": [final(500, "2027-06-20", "EDM", 2, "FLA", 4)],
};
const STANDINGS = [
  ["PIT", "Pittsburgh Penguins", "Metropolitan"], ["BUF", "Buffalo Sabres", "Atlantic"], ["TOR", "Toronto Maple Leafs", "Atlantic"],
].map(([team_abbrev, team_name, division], i) => ({
  team_abbrev, team_name, division, conference: "Eastern", wins: 10 + i, losses: 8, ot_losses: 2, points: 22 + 2 * i,
  games_played: 20, division_sequence: i + 1, season_id: 20262027,
}));

function calendar(month) {
  if (month === CAL_DOWN.slice(0, 7)) return null;
  const listed = [[PAST_PREV, 1], [PAST_NEXT, 3], [LAST, 2], [NEXT, 3], [BUSY, 2], [INCOMPLETE, 5]].filter(([d]) => d.startsWith(month));
  if (month >= "2027-06") {
    return { season_start: "2026-10-07", season_end: "2027-06-20", days: month === "2027-06" ? [{ date: "2027-06-20", games: 1 }] : [] };
  }
  return { season_start: "2026-10-07", season_end: "2027-06-20", days: listed.map(([date, games]) => ({ date, games })) };
}

function handle(route, u, log) {
  log.push(u.pathname);
  const day = /^\/games\/date\/(\d{4}-\d{2}-\d{2})$/.exec(u.pathname)?.[1];
  if (day) {
    if (day === BROKEN) return route.fulfill({ status: 503, json: { detail: "QA fixture: schedule down" } });
    if (day === MALFORMED) return route.fulfill({ json: {} });
    return route.fulfill({ json: { games: DAYS[day] || [] } });
  }
  const month = /^\/games\/calendar\/(\d{4}-\d{2})$/.exec(u.pathname)?.[1];
  if (month) {
    const body = calendar(month);
    return body ? route.fulfill({ json: body }) : route.fulfill({ status: 503, json: { detail: "QA fixture: calendar down" } });
  }
  if (u.pathname === "/standings/latest") return route.fulfill({ json: STANDINGS });
  return route.fulfill({ status: 503, json: { detail: "QA fixture: unavailable" } });
}

(async () => {
  const browser = await chromium.launch();
  try {
    for (const width of [390, 1440]) {
      const touch = width === 390;
      const external = new Set();
      const errors = [];
      let api = [];

      // A fresh context per scenario: no saved favorite leaks into a neutral launch.
      const open = async (route, { favorite = null } = {}) => {
        const ctx = await browser.newContext({ viewport: { width, height: touch ? 844 : 900 }, hasTouch: touch, isMobile: touch, serviceWorkers: "block", reducedMotion: "reduce", timezoneId: TZ });
        if (favorite) await ctx.addInitScript((t) => localStorage.setItem("nhl-dash:followed-teams", JSON.stringify([t])), favorite);
        api = [];
        await ctx.route("**/*", (r) => {
          const u = new URL(r.request().url());
          if (u.hostname === "127.0.0.1" && u.port === new URL(base).port) return r.continue();
          if (u.hostname !== "127.0.0.1" || u.port !== API_PORT) { external.add(u.origin); return r.abort(); }
          return handle(r, u, api);
        });
        const p = await ctx.newPage();
        p.setDefaultTimeout(6000);
        p.on("pageerror", (e) => errors.push(e.message));
        // A fixed page clock (Date only; timers run normally, so polling is unchanged), so every
        // fixture start is cleanly before or after "now" whenever the check runs.
        await p.clock.setFixedTime(CLOCK);
        await p.goto(base + route);
        return { ctx, p };
      };
      const activate = async (p, el) => {
        await el.waitFor();
        if (touch) { await el.scrollIntoViewIfNeeded(); await el.tap(); return; }
        await el.focus();
        await p.keyboard.press("Shift+Tab"); await p.keyboard.press("Tab");
        assert(await el.evaluate((e) => document.activeElement === e && e.matches(":focus-visible")), "visible focus");
        await p.keyboard.press("Enter");
      };
      const snap = async (p, name) => {
        await p.evaluate(() => document.fonts.ready);
        await p.waitForTimeout(150);
        assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `no sideways scroll in ${name}`);
        await p.screenshot({ path: `${out}${width}-${name}.png`, fullPage: true, animations: "disabled" });
      };
      const panel = (p, name) => p.getByRole("region", { name });

      let current;
      try {
        // 1. Today, a league-wide off day: next puck drop, latest final, follow, analytics, Beat the Pulse.
        current = await open("/");
        let { p } = current;
        const off = panel(p, "No games scheduled today.");
        await off.waitFor();
        assert.equal(await p.getByText("No games scheduled today.").count(), 1, "the no-games line appears once");
        await off.getByText("First up: BUF at NJD · 3 games").waitFor();
        await off.getByText("BUF 1, NJD 3").waitFor();
        await p.getByText(`times in ${TZ.replace(/_/g, " ")}`).waitFor();
        assert.match(await off.locator(".off-day-value").first().innerText(), /^Tomorrow 7:00\s?PM$/);
        const recap = off.getByRole("link", { name: "Watch the BUF at NJD recap on NHL.com" });
        assert.equal(await recap.getAttribute("href"), "https://www.nhl.com/video/buf-at-njd-recap-qa");
        assert.equal(await recap.getAttribute("target"), "_blank");
        for (const [name, href] of [["Tomorrow's games", `/?date=${NEXT}`], ["All 2 results", `/?date=${LAST}`], ["Playoff race", "/standings"], ["Player analytics", "/explore"], ["Beat the Pulse", "/pickem"]]) {
          assert.equal(await off.getByRole("link", { name, exact: true }).getAttribute("href"), href, name);
        }
        // Bounded lookups: at most this month and one neighbor each way, three schedule days, nothing repeated.
        await p.waitForTimeout(1500);
        const calls = api.filter((a) => a.startsWith("/games/"));
        const months = calls.filter((a) => a.startsWith("/games/calendar/")).length;
        assert(months >= 1 && months <= 3, `calendar requests: ${months}`);
        assert.deepEqual([...new Set(calls.filter((a) => a.startsWith("/games/date/")))].sort(), [LAST, today, NEXT].map((d) => `/games/date/${d}`).sort());
        assert.equal(calls.length, new Set(calls).size, "no repeated request");
        await snap(p, "off-day");

        // Follow: one prompt on the page (the existing picker under the panel); following adds My Team.
        assert.equal(await p.getByRole("combobox", { name: /follow a team/i }).count(), 1);
        assert.equal(await p.getByText(/follow a team/i).count(), 1, "one follow prompt");
        assert.equal(await off.getByRole("combobox").count(), 0);
        const picker = p.getByRole("combobox", { name: /follow a team/i });
        if (touch) {
          await picker.scrollIntoViewIfNeeded(); await picker.tap();
        } else {
          await picker.focus(); await p.keyboard.press("Shift+Tab"); await p.keyboard.press("Tab");
          assert(await picker.evaluate((e) => document.activeElement === e && e.matches(":focus-visible")), "picker visible focus");
        }
        await picker.selectOption("PIT");
        await off.getByRole("link", { name: "My Team" }).waitFor();
        await off.getByText("Following Pittsburgh Penguins").waitFor();
        await snap(p, "off-day-following");

        // Next game into Game Center, Back to Scores.
        await activate(p, off.getByRole("link", { name: "Open BUF at NJD in Game Center" }));
        await p.waitForURL(/\/games\/300$/);
        await p.goBack();
        await p.waitForURL((u) => u.pathname === "/" && !u.search);
        // Latest final into Game Center.
        await activate(p, panel(p, "No games scheduled today.").getByRole("link", { name: "Open BUF at NJD final in Game Center" }));
        await p.waitForURL(/\/games\/201$/);
        await p.goBack();
        // The next day's slate, through Scores' own date route.
        await activate(p, panel(p, "No games scheduled today.").getByRole("link", { name: "Tomorrow's games" }));
        await p.waitForURL((u) => u.search === `?date=${NEXT}`);
        await p.getByRole("button", { name: /^BUF at NJD/ }).waitFor();
        assert.equal(await p.getByRole("button", { name: "Tomorrow, open calendar" }).count(), 1, "date bar follows");
        await p.goBack();
        await activate(p, panel(p, "No games scheduled today.").getByRole("link", { name: "Beat the Pulse" }));
        await p.waitForURL(/\/pickem$/);
        await current.ctx.close();

        // 2. An off day chosen from the date bar is named as that day, not today.
        current = await open("/");
        p = current.p;
        await activate(p, p.getByRole("button", { name: "Previous day" }));
        await p.waitForURL((u) => u.search === `?date=${SELECTED}`);
        await panel(p, "No games on this day.").getByText("BUF 1, NJD 3").waitFor();
        assert.equal(await p.getByText("No games on this day.").count(), 1, "the no-games line appears once");
        assert.equal(await panel(p, "No games on this day.").getByRole("link", { name: /^Beat the Pulse/ }).count(), 0, "today's picks only on today");
        await snap(p, "selected-date");
        await current.ctx.close();

        // 2b. A followed team playing later never replaces the earliest puck drop.
        current = await open(`/?date=${SELECTED}`, { favorite: "TOR" });
        p = current.p;
        const fav = panel(p, "No games on this day.");
        await fav.getByText("First up: BUF at NJD · 3 games").waitFor();
        await fav.getByText(/^Your team: BOS at TOR · Tomorrow 7:30\s?PM$/).waitFor();
        assert.match(await fav.locator(".off-day-value").first().innerText(), /^Tomorrow 7:00\s?PM$/);
        await activate(p, fav.getByRole("link", { name: "Open BOS at TOR in Game Center" }));
        await p.waitForURL(/\/games\/301$/);
        await p.goBack();
        await p.waitForURL((u) => u.search === `?date=${SELECTED}`);
        await snap(p, "favorite-later");
        await current.ctx.close();

        // 2c. Browsing back: the next game day was already played (plus a postponement). No preview, just results.
        current = await open(`/?date=${PAST}`);
        p = current.p;
        const old = panel(p, "No games on this day.");
        await old.getByRole("heading", { name: "Next game day" }).waitFor();
        assert.equal(await old.getByRole("heading", { name: "Next puck drop" }).count(), 0);
        await old.getByText("2 results", { exact: true }).waitFor();
        assert.equal(await old.getByText(/First up/).count(), 0);
        assert.equal(await old.getByRole("link", { name: /^Open (MIN|CAR|CHI) at/ }).count(), 0, "no preview of played or postponed games");
        const results = old.getByRole("link", { name: /'s results$/ });
        assert.equal(await results.getAttribute("href"), `/?date=${PAST_NEXT}`);
        await snap(p, "past-day");
        await activate(p, results);
        await p.waitForURL((u) => u.search === `?date=${PAST_NEXT}`);
        await p.getByRole("button", { name: /^MIN at WPG/ }).waitFor();
        await current.ctx.close();

        // 3. Offseason: named, last game of the season, no invented next date.
        current = await open(`/?date=${OFFSEASON}`);
        p = current.p;
        const between = panel(p, "No games on this day.");
        await between.getByText("The NHL is between seasons.").waitFor();
        await between.getByText("Offseason", { exact: true }).waitFor();
        await between.getByText("Next season's schedule isn't posted yet.").waitFor();
        await between.getByText("EDM 2, FLA 4").waitFor();
        await snap(p, "offseason");
        await current.ctx.close();

        // 4. Incomplete: the calendar expects games, the board is empty. Never called an off day.
        current = await open(`/?date=${INCOMPLETE}`);
        p = current.p;
        await p.getByText(/lists 5 games on this day, but the scoreboard came back empty/).waitFor();
        assert.equal(await p.getByRole("region", { name: /^No games/ }).count(), 0);
        await snap(p, "incomplete");
        await current.ctx.close();

        // 5. Schedule error: the existing retry, no off-day claim and no lookups.
        current = await open(`/?date=${BROKEN}`);
        p = current.p;
        await p.getByText(/Scores are unavailable right now/).waitFor();
        await p.waitForTimeout(500);
        assert.equal(await p.locator(".off-day").count(), 0);
        assert(!api.some((a) => a.startsWith("/games/calendar/")), "no calendar lookup on an error");
        await snap(p, "error");
        await current.ctx.close();

        // 5b. A 200 without a games array is unavailable, never an off day.
        current = await open(`/?date=${MALFORMED}`);
        p = current.p;
        await p.getByText(/Scores are unavailable right now/).waitFor();
        await p.waitForTimeout(500);
        assert.equal(await p.locator(".off-day").count(), 0);
        assert.equal(await p.getByText("No games on this day.").count(), 0);
        assert(!api.some((a) => a.startsWith("/games/calendar/")), "no off-day lookup on a malformed answer");
        await current.ctx.close();

        // 6. Calendar unavailable: the empty day stays honest, with a retry.
        current = await open(`/?date=${CAL_DOWN}`);
        p = current.p;
        await p.getByText(/Couldn't check the schedule around this day/).waitFor();
        const before = api.filter((a) => a.startsWith("/games/calendar/")).length;
        await activate(p, p.locator(".off-day").getByRole("button", { name: "Retry" }));
        await p.waitForTimeout(500);
        assert.equal(api.filter((a) => a.startsWith("/games/calendar/")).length, before + 1, "one request per retry");
        await snap(p, "unavailable");
        await current.ctx.close();

        // 7. Later starts with an idle followed team: the league slate stays, no off-day panel.
        current = await open(`/?date=${BUSY}`, { favorite: "PIT" });
        p = current.p;
        await p.getByRole("button", { name: /^COL at DAL/ }).waitFor();
        await p.getByRole("button", { name: /^SEA at LAK/ }).waitFor();
        assert.equal(await p.locator(".off-day").count(), 0);
        assert.equal(await p.getByText("No games on this day.").count(), 0);
        assert(!api.some((a) => a.startsWith("/games/calendar/")), "no off-day lookup on a game day");
        await snap(p, "busy-idle-favorite");

        if (touch) {
          // The last row clears the phone tab bar.
          await p.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
          await p.waitForTimeout(150);
          const last = await p.locator("main > *").last().boundingBox();
          const bar = await p.locator(".tabbar").boundingBox();
          assert(last.y + last.height <= bar.y + 1, "last section clears the tab bar");
        }
        await current.ctx.close();
        current = null;

        assert.deepEqual(errors, [], "page errors");
        console.log(`${width}: ok; external origins aborted: ${[...external].join(", ") || "none"}`);
      } catch (e) {
        if (current) console.error(width, current.p.url(), (await current.p.locator("main").innerText().catch(() => "")).slice(0, 800), errors, api.slice(-12));
        throw e;
      } finally {
        if (current) await current.ctx.close();
      }
    }
  } finally {
    await browser.close();
  }
})().catch((e) => { console.error(e.message); process.exitCode = 1; });
