// PP-032 Explore browser check. Run from the repo root against a production
// preview on 127.0.0.1:4131 built with VITE_API_BASE=http://127.0.0.1:8031.
// The API is synthetic and served by browser routes; every other off-origin
// request is aborted and listed. Captures are written next to this file.
const { chromium } = require("playwright");
const assert = require("assert/strict");
const path = require("path");

const out = path.join(__dirname, path.sep);
const base = process.env.PP_BASE || "http://127.0.0.1:4131";
const API_PORT = "8031";
const CROSBY = 8471675, OVECHKIN = 8471214;

const ROWS = [
  ["Player DNA", "/explore/player-impact"], ["Compare players", "/compare"], ["Time machine", "/time-machine"],
  ["Playoff race", "/playoffs"], ["News", "/news"], ["Beat the Pulse", "/pickem"], ["Draft lottery", "/draft-lottery"],
  ["Track record", "/track-record"], ["Bets", "/bets"], ["My Bets", "/my-bets"], ["Report Card", "/report-card"],
];
// Existing shared links and old URLs: [visited, expected path + search].
const SHARED = [
  [`/c/${CROSBY}-${OVECHKIN}`, `/compare?a=${CROSBY}&b=${OVECHKIN}`],
  [`/tm/${CROSBY}-20252026-19851986`, `/time-machine?player=${CROSBY}&season=20252026&target=19851986`],
  ["/t/pit", "/teams/PIT"],
  ["/g/2025020500", "/games/2025020500"],
  ["/v/2026-12-26", "/bets"],
  ["/leaderboard", "/players"],
  ["/pickem", "/pickem"],
];

const skater = (id, first, last, team, points, games) => ({
  player_id: id, first_name: first, last_name: last, position_code: id === CROSBY ? "C" : "L",
  team_abbrev: team, team_name: team, status: "active", headshot_url: `http://127.0.0.1:${API_PORT}/qa/headshot/${id}.svg`,
  season_stats: [{ id: 1, player_id: id, season_id: 20252026, games_played: games, goals: 20, assists: points - 20, points, updated_at: "2026-12-25T12:00:00Z" }],
  season_history: [{ season_id: 20252026, season_type: "regular_season", teams: team, games_played: games, goals: 20, assists: points - 20, points }],
  career_totals: { regular_season: { games_played: 1400, goals: 600, assists: 1000, points: 1600 }, playoffs: null },
  advanced_stats: null, war: null,
});
// Crosby's headshot loads. Ovechkin's is broken (404) at 390 and absent (null) at 1440: both must keep "AO".
const playersFor = (width) => ({
  [CROSBY]: skater(CROSBY, "Sidney", "Crosby", "PIT", 44, 36),
  [OVECHKIN]: { ...skater(OVECHKIN, "Alex", "Ovechkin", "WSH", 38, 35), headshot_url: width === 390 ? `http://127.0.0.1:${API_PORT}/qa/headshot/broken.png` : null },
});
// A plain silhouette with no text, so a loaded headshot is visibly distinct from the initials fallback.
const headshot = (id) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72"><rect width="72" height="72" fill="${id === CROSBY ? "#1d2a3f" : "#5a1f2b"}"/><circle cx="36" cy="28" r="13" fill="#9fb3cc"/><path d="M12 72c2-16 12-24 24-24s22 8 24 24z" fill="#9fb3cc"/></svg>`;

(async () => {
  const browser = await chromium.launch();
  const results = [];
  try {
    for (const width of [390, 1440]) {
      const touch = width === 390;
      const ctx = await browser.newContext({ viewport: { width, height: touch ? 844 : 900 }, hasTouch: touch, isMobile: touch, serviceWorkers: "block", reducedMotion: "reduce" });
      const p = await ctx.newPage();
      p.setDefaultTimeout(6000);
      const errors = [], external = new Set(), api = [];
      let missingFeatured = false;
      const PLAYERS = playersFor(width);
      p.on("pageerror", (e) => errors.push(e.message));
      await ctx.route("**/*", (r) => {
        const u = new URL(r.request().url());
        if (u.hostname === "127.0.0.1" && u.port === new URL(base).port) return r.continue();
        if (u.hostname !== "127.0.0.1" || u.port !== API_PORT) { external.add(u.origin); return r.abort(); }
        api.push(u.pathname);
        const svg = u.pathname.match(/^\/qa\/headshot\/(\d+)\.svg$/);
        if (svg) return r.fulfill({ contentType: "image/svg+xml", body: headshot(Number(svg[1])) });
        const id = u.pathname.match(/^\/players\/(\d+)$/)?.[1];
        if (id && PLAYERS[id] && !(missingFeatured && Number(id) === OVECHKIN)) return r.fulfill({ json: PLAYERS[id] });
        if (id) return r.fulfill({ status: 404, json: { detail: "Player not found" } });
        // Everything else answers unavailable: destination pages must still render their own state.
        return r.fulfill({ status: 503, json: { detail: "QA fixture: unavailable" } });
      });

      const row = (label) => p.locator("main .explore-row").filter({ has: p.locator(".explore-row-label", { hasText: new RegExp(`^${label}$`) }) });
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
        await p.screenshot({ path: `${out}${width}-${name}.png`, fullPage, animations: "disabled" });
      };
      const settleOnExplore = async () => {
        await p.waitForURL((u) => u.pathname === "/explore");
        await row("Report Card").waitFor();
      };

      try {
        // 1. Featured comparison present: same season, opens the real comparison, Back returns.
        await p.goto(base + "/explore");
        const feature = p.locator("a.explore-feature");
        await feature.waitFor();
        assert.match(await feature.innerText(), /HEAD TO HEAD · 2025–26/i);
        assert.match(await feature.innerText(), /Crosby\s+vs\. Ovechkin/);
        assert.equal(await feature.getAttribute("href"), `/compare?a=${CROSBY}&b=${OVECHKIN}`);
        // Wait until every headshot has decoded or been dropped after an error, then check the disks.
        await p.waitForFunction(() => [...document.querySelectorAll(".explore-avatar img")].every((i) => i.complete && i.naturalWidth > 0));
        const avatars = await p.locator(".explore-avatar").evaluateAll((els) => els.map((e) => {
          const t = e.querySelector(".explore-avatar-initials");
          const r = t.getBoundingClientRect();
          return { initials: t.textContent, img: Boolean(e.querySelector("img")), visible: r.width > 0 && r.height > 0 && getComputedStyle(t).visibility !== "hidden" };
        }));
        assert.deepEqual(avatars, [{ initials: "SC", img: true, visible: true }, { initials: "AO", img: false, visible: true }], JSON.stringify(avatars));
        // The initials are decorative: the link is named by the text, never "SC" or "AO".
        assert.equal(await p.getByRole("link", { name: /Crosby\s+vs\. Ovechkin/ }).count(), 1);
        assert.equal(await p.getByRole("link", { name: /\b(SC|AO)\b/ }).count(), 0, "initials kept out of link names");
        await snap("explore");
        await snap("explore-full", true);
        await activate(feature);
        await p.waitForURL((u) => u.pathname === "/compare" && u.search === `?a=${CROSBY}&b=${OVECHKIN}`);
        await p.locator(".compare-name", { hasText: "Alex Ovechkin" }).waitFor();
        await snap("featured-compare");
        await p.goBack();
        await settleOnExplore();

        // 2. Rows: groups, single link each, 44px targets, and the last row clears the phone tab bar.
        const groups = await p.locator("main .explore-group-title").allInnerTexts();
        assert.deepEqual(groups, ["Player tools", "Around the NHL", "Betting research"]);
        assert.equal(await p.locator("main .explore-row").count(), ROWS.length);
        for (const [label, to] of ROWS) {
          assert.equal(await row(label).getAttribute("href"), to, label);
          const box = await row(label).boundingBox();
          assert(box.height >= 44, `${label} target ${box.height}`);
        }
        const betting = p.getByRole("region", { name: "Betting research" });
        assert.match(await betting.innerText(), /21\+/);
        assert.match(await betting.innerText(), /1-800-GAMBLER/);
        assert.equal(await p.locator('main a[href="/post-kit"]').count(), 0);
        if (touch) {
          await p.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
          await p.waitForTimeout(150);
          const last = await row("Report Card").boundingBox();
          const bar = await p.locator(".tabbar").boundingBox();
          assert(last.y + last.height <= bar.y, "last row clears tab bar");
          await snap("explore-bottom");
        }

        // 3. Every row reaches its working route and Back restores the list position.
        for (const [label, to] of ROWS) {
          await row(label).evaluate((e) => window.scrollTo({ top: Math.max(0, scrollY + e.getBoundingClientRect().top - innerHeight / 2), behavior: "instant" }));
          await p.waitForTimeout(60);
          if (!touch) await row(label).focus();
          const y = await p.evaluate(() => Math.round(scrollY));
          await activate(row(label));
          await p.waitForURL((u) => u.pathname === to);
          await p.locator("main h1, main h2").first().waitFor();
          assert.equal(new URL(p.url()).pathname, to, `${label} stays on ${to}`);
          if (to === "/pickem" || to === "/bets") await snap(`route-${to.slice(1)}`);
          await p.goBack();
          await settleOnExplore();
          await p.waitForFunction((target) => Math.abs(scrollY - target) <= 2, y, { timeout: 3000 })
            .catch(async () => assert.fail(`${label}: scroll ${await p.evaluate(() => scrollY)} != ${y}`));
          results.push(`${width} ${label} -> ${to} back@${y}`);
          if (label === "Report Card") await snap("back-restored");
        }

        // 4. Missing featured profile: the feature is omitted and every tool still works.
        missingFeatured = true;
        await p.evaluate(() => { try { localStorage.clear(); sessionStorage.clear(); } catch { /* none */ } });
        await p.goto(base + "/explore");
        await row("Report Card").waitFor();
        await p.waitForResponse((r) => r.url().endsWith(`/players/${OVECHKIN}`)).catch(() => {});
        await p.waitForTimeout(300);
        assert.equal(await p.locator("a.explore-feature").count(), 0, "feature omitted");
        assert.equal(await p.locator("main .explore-row").count(), ROWS.length);
        await snap("explore-no-featured");
        await activate(row("Beat the Pulse"));
        await p.waitForURL((u) => u.pathname === "/pickem");
        await p.goBack();
        await settleOnExplore();
        missingFeatured = false;

        // 5. Existing shared links still resolve.
        for (const [from, to] of SHARED) {
          await p.goto(base + from);
          await p.waitForURL((u) => u.pathname + u.search === to);
          results.push(`${width} ${from} -> ${to}`);
        }

        assert.deepEqual(errors, [], "page errors");
        console.log(`${width}: ok; external origins aborted: ${[...external].join(", ") || "none"}`);
      } catch (e) {
        console.error(width, p.url(), (await p.locator("body").innerText().catch(() => "")).slice(0, 600), errors, api.slice(-8));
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
