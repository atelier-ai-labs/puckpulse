import { isBot, resetWarmUp, warmOnFirstInteraction, warmUpChat } from "./warmUp.js";

describe("warmUpChat", () => {
  beforeEach(() => resetWarmUp());

  it("pings both backends, at most once every few minutes", () => {
    const fetchImpl = vi.fn(() => Promise.resolve({}));

    expect(warmUpChat(0, fetchImpl)).toBe(true);
    expect(fetchImpl.mock.calls.map(([url]) => url)).toEqual([
      expect.stringMatching(/nhl-intelligence.*\/health$/),
      expect.stringMatching(/\/health$/),
    ]);
    expect(warmUpChat(60_000, fetchImpl)).toBe(false);
    expect(warmUpChat(5 * 60_000, fetchImpl)).toBe(true);
    expect(fetchImpl).toHaveBeenCalledTimes(4);
  });

  it("never throws when a ping fails", async () => {
    const fetchImpl = vi.fn(() => Promise.reject(new Error("offline")));
    expect(() => warmUpChat(0, fetchImpl)).not.toThrow();
    await Promise.resolve();
  });

  it("skips crawlers and automated browsers", () => {
    const fetchImpl = vi.fn(() => Promise.resolve({}));
    const googlebot = { userAgent: "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)" };
    expect(warmUpChat(0, fetchImpl, googlebot)).toBe(false);
    expect(warmUpChat(0, fetchImpl, { userAgent: "Mozilla/5.0 Chrome/131", webdriver: true })).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(isBot({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) Safari/604.1" })).toBe(false);
  });
});

describe("warmOnFirstInteraction", () => {
  it("warms once, on the first sign of a person", () => {
    const target = new EventTarget();
    const warm = vi.fn();
    warmOnFirstInteraction(target, warm);
    expect(warm).not.toHaveBeenCalled();
    target.dispatchEvent(new Event("scroll"));
    target.dispatchEvent(new Event("pointerdown"));
    expect(warm).toHaveBeenCalledTimes(1);
  });

  it("does nothing after cleanup", () => {
    const target = new EventTarget();
    const warm = vi.fn();
    warmOnFirstInteraction(target, warm)();
    target.dispatchEvent(new Event("keydown"));
    expect(warm).not.toHaveBeenCalled();
  });
});
