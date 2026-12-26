// PP-033 Beat the Pulse browser check. Run from the repo root against a
// production preview on 127.0.0.1:4131 built with VITE_API_BASE=http://127.0.0.1:8031:
//   node docs/design/qa/PP-033/check.cjs
// The API is a small synthetic pick'em server inside browser routes (it keeps
// saved picks, so /pickem/me answers what was really saved). Every other
// off-origin request is aborted and listed. 390px runs with touch, 1440px
// with the keyboard. Captures are written next to this file. Recovery codes
// never appear in a capture: the "Play on another device" panel stays closed.
// The paired records here are fixture values that test the UI; the scoring
// itself is covered by backend/tests/test_pickem.py.
const { chromium } = require("playwright");
const assert = require("assert/strict");
const path = require("path");

const out = path.join(__dirname, path.sep);
const base = process.env.PP_BASE || "http://127.0.0.1:4131";
const API_PORT = "8031";
const TZ = "America/New_York";
const today = new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
const later = (h) => new Date(Date.now() + h * 3600_000).toISOString();
const earlier = new Date(Date.now() - 4 * 3600_000).toISOString();

const RECOVERY = "pp_qa_recovery_code_0123456789abcdef"; // an existing player, restored on a "new device"
const NEW_KEY = "pp_qa_new_player_key_abcdefghijklmn";

const g = (id, away, home, extra = {}) => ({
  id, gameType: 2, gameState: "FUT", gameScheduleState: "OK", gameDate: today, startTimeUTC: later(3),
  awayTeam: { abbrev: away }, homeTeam: { abbrev: home }, ...extra,
});
const GAMES = [
  g(101, "BUF", "NJD"),                       // My Team's game; stored model pick NJD 62%
  g(102, "COL", "DAL", { startTimeUTC: later(4) }), // no stored model pick
  g(103, "EDM", "VAN", { startTimeUTC: later(5) }), // the scoreboard says open; the server says locked
  g(104, "TOR", "BOS", { startTimeUTC: later(3.5) }), // the save never answers (timeout)
  g(105, "NYR", "MTL", { gameState: "OFF", startTimeUTC: earlier, awayTeam: { abbrev: "NYR", score: 1 }, homeTeam: { abbrev: "MTL", score: 3 }, periodDescriptor: { number: 3, periodType: "REG" }, gameOutcome: { lastPeriodType: "REG" } }),
  g(106, "SEA", "LAK", { gameScheduleState: "PPD" }), // postponed
];
const STORED = { 101: { pick: "NJD", home_win_prob: 0.62 }, 102: null, 103: { pick: "EDM", home_win_prob: 0.41 }, 104: { pick: "BOS", home_win_prob: 0.57 }, 105: { pick: "MTL", home_win_prob: 0.55 } };

const night = (date, games, you, puckpulse, outcome, streak, extra = {}) => ({ date, games, you, puckpulse, pending: 0, unresolved: 0, outcome, streak, ...extra });
const EMPTY_PAIRED = { scope: "all-time", games: 0, you: 0, puckpulse: 0, pending: 0, unresolved: 0, unpaired: 0, nights: { won: 0, lost: 0, tied: 0, incomplete: 0 }, streak: { current: 0, best: 0 }, last_night: null, history: [] };
// All-time totals (every saved pick, not one season). A tied night before a
// correction; afterwards the same night is a loss and the streak resets. Dec 20
// has a graded win plus a game with no result: it stays undecided, never won.
const veteranPaired = (corrected) => {
  const last = corrected ? night("2026-12-25", 4, 1, 2, "lost", 0) : night("2026-12-25", 4, 2, 2, "tied", 2);
  return {
    scope: "all-time", games: 40, you: corrected ? 25 : 26, puckpulse: 24, pending: 1, unresolved: 1, unpaired: 2,
    nights: corrected ? { won: 9, lost: 7, tied: 2, incomplete: 2 } : { won: 9, lost: 6, tied: 3, incomplete: 2 },
    streak: { current: corrected ? 0 : 2, best: 4 }, last_night: last,
    history: [night(today, 1, 1, 1, "open", null, { pending: 1 }), last, night("2026-12-24", 3, 3, 1, "won", 2),
      night("2026-12-23", 2, 1, 1, "tied", 1), night("2026-12-20", 1, 1, 0, "unresolved", null, { unresolved: 1 })],
  };
};

function makeServer() {
  const players = {
    [RECOVERY]: { name: "Rink Rat", picks: { 105: "MTL" }, veteran: true },
  };
  const state = { corrected: false, pickPosts: [] };
  const me = (key) => {
    const p = players[key];
    const reveals = Object.fromEntries(Object.keys(p.picks).map((id) => [id, Object.hasOwn(STORED, id) ? STORED[id] : null]));
    return {
      name: p.name, record: p.veteran ? { correct: 31, graded: 48, pending: 1 } : { correct: 0, graded: 0, pending: Object.keys(p.picks).length },
      vs_puckpulse: { you: 0, puckpulse: 0, games: 0 }, date: today, picks: { ...p.picks }, puckpulse_picks: reveals,
      paired: p.veteran ? veteranPaired(state.corrected) : EMPTY_PAIRED,
    };
  };
  const handle = (route, u) => {
    const req = route.request();
    const body = req.method() === "POST" ? req.postDataJSON() : null;
    if (u.pathname.startsWith("/games/date/")) return route.fulfill({ json: { games: GAMES } });
    if (u.pathname === "/pickem/leaderboard") return route.fulfill({ json: { players: [{ name: "Rink Rat", correct: 31, graded: 48 }], puckpulse: { correct: 30, graded: 48 } } });
    if (u.pathname === "/pickem/join") { players[NEW_KEY] = { name: body.name, picks: {} }; return route.fulfill({ json: { name: body.name, key: NEW_KEY } }); }
    if (u.pathname === "/pickem/me") {
      if (!players[body.key]) return route.fulfill({ status: 401, json: { detail: "Unknown player key." } });
      return route.fulfill({ json: me(body.key) });
    }
    if (u.pathname === "/pickem/pick") {
      state.pickPosts.push(body);
      const p = players[body.key];
      if (!p) return route.fulfill({ status: 401, json: { detail: "Unknown player key." } });
      if (body.game_id === 103) return route.fulfill({ status: 409, json: { detail: "This game has started; picks are locked." } });
      if (body.game_id === 104) return route.abort("timedout"); // never confirmed, never saved
      const save = () => { p.picks[body.game_id] = body.team; route.fulfill({ json: { game_id: body.game_id, pick: body.team } }); };
      return setTimeout(save, 700); // slow enough to see "Saving…" and a hidden model pick
    }
    if (u.pathname === "/teams/NJD/schedule") {
      return route.fulfill({ json: { team: "NJD", live: null, recent: [], plays_today: true,
        upcoming: [{ id: 101, opponent: "BUF", home: true, opponent_logo: null, date: today, start_time_utc: GAMES[0].startTimeUTC, state: "FUT" }] } });
    }
    return route.fulfill({ status: 503, json: { detail: "QA fixture: unavailable" } });
  };
  return { state, handle };
}

(async () => {
  const browser = await chromium.launch();
  const results = [];
  try {
    for (const width of [390, 1440]) {
      const touch = width === 390;
      const ctx = await browser.newContext({ viewport: { width, height: touch ? 844 : 900 }, hasTouch: touch, isMobile: touch, serviceWorkers: "block", reducedMotion: "reduce", timezoneId: TZ });
      await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: base });
      // No share sheet in automation: the card falls back to copying, which the check can read back.
      await ctx.addInitScript(() => { try { Object.defineProperty(Navigator.prototype, "share", { value: undefined, configurable: true }); } catch { /* none */ } });
      const p = await ctx.newPage();
      p.setDefaultTimeout(6000);
      const server = makeServer();
      const errors = [], external = new Set(), urls = [], api = [];
      p.on("pageerror", (e) => errors.push(e.message));
      p.on("request", (r) => urls.push(r.url()));
      await ctx.route("**/*", (r) => {
        const u = new URL(r.request().url());
        if (u.hostname === "127.0.0.1" && u.port === new URL(base).port) return r.continue();
        if (u.hostname !== "127.0.0.1" || u.port !== API_PORT) { external.add(u.origin); return r.abort(); }
        api.push(`${r.request().method()} ${u.pathname}`);
        return server.handle(r, u);
      });

      const card = (title) => p.locator(".pulse-game").filter({ has: p.locator(".pulse-game-title", { hasText: new RegExp(`^${title}$`) }) });
      const team = (title, abbrev) => card(title).getByRole("button", { name: abbrev, exact: true });
      const activate = async (el) => {
        await el.waitFor();
        if (touch) { await el.scrollIntoViewIfNeeded(); await el.tap(); return; }
        await el.focus();
        await p.keyboard.press("Shift+Tab"); await p.keyboard.press("Tab");
        assert(await el.evaluate((e) => document.activeElement === e && e.matches(":focus-visible")), "visible focus");
        await p.keyboard.press("Enter");
      };
      const snap = async (name, fullPage = false) => {
        await p.evaluate(() => document.fonts.ready);
        await p.waitForTimeout(150);
        assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `overflow ${name}`);
        // Evidence never shows a recovery code: the panel holding it must be closed, the restore field empty.
        assert.equal(await p.locator("details.pickem-restore[open] code").count(), 0, `recovery code hidden in ${name}`);
        assert.equal(await p.locator("#pickem-code").evaluateAll((els) => els.filter((e) => e.value).length), 0, `restore field empty in ${name}`);
        await p.screenshot({ path: `${out}${width}-${name}.png`, fullPage, animations: "disabled" });
      };
      const pickemMeCalls = () => api.filter((a) => a === "POST /pickem/me").length;

      try {
        // 1. First visit: join form, a read-only preview, no model pick and no pick'em player request.
        await p.goto(base + "/pickem");
        await p.getByRole("heading", { name: "Beat the Pulse", level: 1 }).waitFor();
        await p.getByLabel("Pick a display name to play").waitFor();
        await card("BUF at NJD").waitFor();
        assert.equal(await p.locator(".pulse-game button").count(), 0, "no pick buttons before joining");
        assert.equal(await p.getByText(/PuckPulse picked/).count(), 0);
        assert.equal(pickemMeCalls(), 0);
        await snap("first-visit");

        // 2. Join, then pick: "Saving…" with the model hidden until the server confirms.
        await p.getByLabel("Pick a display name to play").fill("QA Fan");
        if (touch) await p.getByRole("button", { name: "Join" }).tap(); else await p.keyboard.press("Enter");
        await team("BUF at NJD", "NJD").waitFor();
        await activate(team("BUF at NJD", "NJD"));
        await card("BUF at NJD").getByText("Saving your NJD pick…").waitFor();
        assert.equal(await team("BUF at NJD", "NJD").getAttribute("aria-pressed"), "false", "not shown as saved yet");
        assert.equal(await card("BUF at NJD").getByText(/PuckPulse picked/).count(), 0, "model hidden until saved");
        await card("BUF at NJD").getByText("You picked NJD · PuckPulse picked NJD (62%)").waitFor();
        assert.equal(await team("BUF at NJD", "NJD").getAttribute("aria-pressed"), "true");
        await snap("reveal");

        // 3. Change the pick before the lock.
        await activate(team("BUF at NJD", "BUF"));
        await card("BUF at NJD").getByText("You picked BUF · PuckPulse picked NJD (62%)").waitFor();
        assert.equal(await team("BUF at NJD", "NJD").getAttribute("aria-pressed"), "false");
        assert.deepEqual(server.state.pickPosts.filter((b) => b.game_id === 101).map((b) => b.team), ["NJD", "BUF"]);

        // 4. Missing model choice: saved, said plainly, not part of the head-to-head.
        await activate(team("COL at DAL", "DAL"));
        await card("COL at DAL").getByText(/No stored PuckPulse pick for this game/).waitFor();

        // 5. Rejected late pick and 6. timeout: never shown as accepted.
        await activate(team("EDM at VAN", "VAN"));
        await card("EDM at VAN").getByRole("alert").filter({ hasText: "picks are locked. No pick was saved." }).waitFor();
        assert.equal(await team("EDM at VAN", "VAN").getAttribute("aria-pressed"), "false");
        assert.equal(await card("EDM at VAN").getByText(/PuckPulse picked/).count(), 0);
        await activate(team("TOR at BOS", "BOS"));
        await card("TOR at BOS").getByRole("alert").filter({ hasText: "We couldn't confirm this pick." }).waitFor();
        assert.match(await card("TOR at BOS").getByRole("alert").innerText(), /No pick was saved/);
        assert.equal(await team("TOR at BOS", "BOS").getAttribute("aria-pressed"), "false");

        // 7. Postponed: apart and unpickable. Final: locked.
        await p.getByText("Not counted tonight").waitFor();
        await card("SEA at LAK").getByText(/Postponed · not scored/).waitFor();
        assert(await team("SEA at LAK", "LAK").isDisabled());
        assert(await team("NYR at MTL", "MTL").isDisabled());
        await p.getByText("2 of 4 open games picked").waitFor();
        for (const b of await p.locator(".pulse-team").all()) {
          const box = await b.boundingBox();
          assert(box.height >= 44, `team target ${box.height}`);
        }
        await snap("tonight", true);

        // 8. The same saved picks on Explore, Scores and My Team.
        await p.goto(base + "/explore");
        const row = p.locator("main .explore-row").filter({ hasText: "Beat the Pulse" });
        await row.getByText("2 of 4 picked tonight").waitFor();
        await snap("explore");
        await p.goto(base + "/");
        await p.locator(".pickem-promo").getByText("2 of 4 picked").waitFor();
        assert.equal(await p.locator(".pickem-promo [role=progressbar]").getAttribute("aria-valuenow"), "2");
        await snap("scores");
        await p.evaluate(() => { localStorage.setItem("nhl-dash:followed-teams", JSON.stringify(["NJD"])); localStorage.setItem("nhl-dash:favorite-team", "NJD"); });
        await p.goto(base + "/my-team");
        const mine = p.locator(".my-team-pulse");
        await mine.getByText("You picked BUF · PuckPulse picked NJD (62%)").waitFor();
        assert.equal(await mine.getByRole("link", { name: /2 of 4 picked · full slate/ }).getAttribute("href"), "/pickem");
        await activate(mine.getByRole("button", { name: "NJD", exact: true }));
        await mine.getByText("You picked NJD · PuckPulse picked NJD (62%)").waitFor();
        await snap("my-team");
        results.push(`${width} same pick on My Team, Scores and Explore`);

        // 9. Recovery on a "new device": history survives; the code never reaches a URL.
        await p.evaluate(() => localStorage.removeItem("puckpulse:pickem-key"));
        await p.goto(base + "/pickem");
        const restore = p.locator("details.pickem-restore");
        await activate(restore.locator("summary"));
        await p.locator("#pickem-code").fill(RECOVERY);
        if (touch) await p.getByRole("button", { name: "Use code" }).tap(); else await p.keyboard.press("Enter");
        const season = p.getByRole("region", { name: "All-time head-to-head" });
        await season.getByText("Same 40 games, all time").waitFor();
        await season.getByText("26–14 · 65%").waitFor();
        await season.getByText("24–16 · 60%").waitFor();
        await season.getByText(/1 game with no result yet \(2 nights left undecided\)/).waitFor();
        assert.equal(await p.locator("main").getByText(/season/i).count(), 0, "head-to-head figures are all-time, never a season");
        await card("NYR at MTL").getByText("MTL won · You MTL ✓ · PuckPulse MTL ✓").waitFor();
        await p.getByText("In progress").waitFor(); // tonight is open, never shown as won
        const dec20 = p.locator(".pulse-night").filter({ hasText: "Dec 20" });
        await dec20.getByText("Undecided").waitFor(); // a graded win plus a missing result is not a won night
        assert.equal(await dec20.getByText("Won", { exact: true }).count(), 0);

        // 10. A tied night's card opens only when asked, says so truthfully and copies without the code.
        assert.equal(await p.locator("#pulse-result-card").count(), 0);
        await activate(p.getByRole("button", { name: /Result card · Dec 25/ }));
        await p.getByText(/^I tied the Pulse on Dec 25\./).waitFor();
        await activate(p.getByRole("button", { name: "Share result" }));
        await p.getByText("Copied. Paste it wherever you like.").waitFor();
        const copied = await p.evaluate(() => navigator.clipboard.readText());
        assert.match(copied, /^I tied the Pulse on Dec 25\. Me 2–2, PuckPulse 2–2 on the same 4 games\. 2-night winning streak\./);
        assert.match(copied, /All-time: me 26–14, PuckPulse 24–16\./);
        assert(!/season/i.test(copied), "share text never claims a season");
        assert(!copied.includes("pp_"), "no key in share text");
        await snap("head-to-head-card", true);

        // 11. A later correction re-scores the night: tie -> loss, streak reset, truthful copy.
        server.state.corrected = true;
        await p.reload();
        await season.getByText("25–15 · 63%").waitFor();
        await activate(p.getByRole("button", { name: /Result card · Dec 25/ }));
        await p.getByText(/^The Pulse beat me on Dec 25\. Me 1–3, PuckPulse 2–2/).waitFor();
        assert.equal(await p.getByText(/winning streak/).count(), 0);
        await snap("corrected", true);

        if (touch) {
          await p.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
          await p.waitForTimeout(150);
          const last = await p.locator("main table, main section").last().boundingBox();
          const bar = await p.locator(".tabbar").boundingBox();
          assert(last.y + last.height <= bar.y + 1, "last section clears the tab bar");
        }

        // Privacy: keys travel in POST bodies only, never in a URL or the address bar.
        for (const k of [RECOVERY, NEW_KEY]) assert(!urls.some((u) => u.includes(k)), `key in a request URL: ${k}`);
        assert(!p.url().includes("pp_"));
        assert.deepEqual(errors, [], "page errors");
        console.log(`${width}: ok; external origins aborted: ${[...external].join(", ") || "none"}`);
      } catch (e) {
        console.error(width, p.url(), (await p.locator("main").innerText().catch(() => "")).slice(0, 800), errors, api.slice(-10));
        throw e;
      } finally {
        await ctx.close();
      }
    }
    console.log(results.join("\n"));
  } finally {
    await browser.close();
  }
})().catch((e) => { console.error(e.message); process.exitCode = 1; });
