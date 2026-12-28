import { describe, it, expect } from "vitest";
import appSource from "../App.jsx?raw";
import { SECTIONS, EXPLORE_GROUPS, ROUTE_MAP, sectionFor } from "./navSections.js";

const appRoutes = [...appSource.matchAll(/<Route\s+path="([^"]+)"/g)].map((m) => m[1]);
const exploreLinks = EXPLORE_GROUPS.flatMap((g) => g.items.map((i) => i.to));

describe("navigation (PP-018)", () => {
  it("shows the five PP-026 destinations, with betting out of primary navigation", () => {
    expect(SECTIONS.map((s) => s.label)).toEqual(["My Team", "Scores", "Standings", "Players", "Explore"]);
    expect(exploreLinks).toEqual(expect.arrayContaining(["/news", "/playoffs"]));
    expect(SECTIONS.map((s) => s.to)).not.toContain("/bets");
  });

  it("gives every section a one-sentence purpose and every Explore row a short hint", () => {
    for (const item of SECTIONS) {
      expect(item.purpose, item.label).toMatch(/^[A-Z].*\.$/);
      expect(item.purpose.match(/[.!?](\s|$)/g), item.label).toHaveLength(1);
    }
    for (const item of EXPLORE_GROUPS.flatMap((g) => g.items)) {
      expect(item.hint, item.label).toMatch(/^[A-Z]/);
      expect(item.hint.length, item.label).toBeLessThanOrEqual(48);
      expect(item.icon, item.label).toBeTruthy();
    }
  });

  it("groups Explore per the PP-032 spec and keeps the Pick'em route as Beat the Pulse", () => {
    expect(EXPLORE_GROUPS.map((g) => [g.title, g.items.map((i) => i.label)])).toEqual([
      ["Player tools", ["Player DNA", "Compare players", "Time machine"]],
      ["Around the NHL", ["Playoff race", "News", "Beat the Pulse", "Draft lottery", "Track record"]],
      ["Betting research", ["Bets", "My Bets", "Report Card"]],
    ]);
    expect(EXPLORE_GROUPS.flatMap((g) => g.items).find((i) => i.label === "Beat the Pulse").to).toBe("/pickem");
    expect(exploreLinks).not.toContain("/post-kit");
  });

  it("keeps Bets, My bets and Report card reachable through Explore", () => {
    const betting = EXPLORE_GROUPS.find((g) => g.betting);
    expect(betting.items.map((i) => i.to)).toEqual(["/bets", "/my-bets", "/report-card"]);
  });

  it("accounts for every route in App.jsx, and only those", () => {
    expect(appRoutes.length).toBeGreaterThan(20);
    expect([...appRoutes].sort()).toEqual(Object.keys(ROUTE_MAP).sort());
  });

  it("leaves no orphaned route", () => {
    const sectionKeys = SECTIONS.map((s) => s.key);
    for (const [path, route] of Object.entries(ROUTE_MAP)) {
      if (route.kind === "section") expect(SECTIONS.find((s) => s.key === route.from)?.to, path).toBe(path);
      if (route.kind === "explore") expect(exploreLinks, path).toContain(path);
      if (route.kind === "detail" || route.kind === "explore") expect(sectionKeys, path).toContain(route.from);
      if (route.kind === "redirect" || route.kind === "fallback") expect(ROUTE_MAP, path).toHaveProperty([route.to]);
      if (route.kind === "owner") expect(path).toBe("/post-kit"); // the one deliberately unlinked owner tool (PP-017)
    }
    // Everything Explore links to is a real route.
    for (const to of exploreLinks) expect(ROUTE_MAP, to).toHaveProperty([to]);
  });

  it("highlights the section a page is reached from", () => {
    expect(sectionFor("/")).toBe("scores");
    expect(sectionFor("/games/2025020001")).toBe("scores");
    expect(sectionFor("/tonight")).toBe("scores");
    expect(sectionFor("/explore")).toBe("explore");
    expect(sectionFor("/bets")).toBe("explore");
    expect(sectionFor("/my-bets")).toBe("explore");
    expect(sectionFor("/report-card")).toBe("explore");
    expect(sectionFor("/pickem")).toBe("explore");
    expect(sectionFor("/track-record")).toBe("explore");
    expect(sectionFor("/news")).toBe("explore");
    expect(sectionFor("/playoffs")).toBe("explore");
    expect(sectionFor("/my-team")).toBe("myteam");
    expect(sectionFor("/compare")).toBe("players");
    expect(sectionFor("/teams/BOS")).toBe("standings");
  });
});
