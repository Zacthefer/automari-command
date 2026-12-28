import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FRESH_MS, MAX_AGE_MS, clearPageCache, loadPageData, peekPageData, type PageSource } from "./page-cache";

const signIn = (token: string) => localStorage.setItem("automari_token", token);
const source = (fetch: () => Promise<string>, key = "loads"): PageSource<string> => ({ key, fetch });

beforeEach(() => {
  vi.useFakeTimers();
  signIn("carrier-a");
});

afterEach(() => {
  clearPageCache();
  localStorage.clear();
  vi.useRealTimers();
});

describe("page cache", () => {
  it("remembers the last data for a page", async () => {
    const s = source(async () => "rows");
    expect(peekPageData(s)).toBeUndefined();
    await loadPageData(s);
    expect(peekPageData(s)).toBe("rows");
  });

  it("never shows one login's data to another", async () => {
    const s = source(async () => "carrier A rows");
    await loadPageData(s);
    signIn("carrier-b");
    expect(peekPageData(s)).toBeUndefined();
    const b = vi.fn(async () => "carrier B rows");
    expect(await loadPageData(source(b))).toBe("carrier B rows");
    expect(b).toHaveBeenCalledTimes(1);
  });

  it("does not save data that arrives after the login changed", async () => {
    let resolve!: (v: string) => void;
    const s = source(() => new Promise((r) => (resolve = r)));
    const pending = loadPageData(s);
    signIn("carrier-b");
    resolve("carrier A rows");
    await pending;
    expect(peekPageData(s)).toBeUndefined();
    signIn("carrier-a");
    expect(peekPageData(s)).toBeUndefined();
  });

  it("does not share a request in progress with another login", async () => {
    void loadPageData(source(() => new Promise(() => {})));
    signIn("carrier-b");
    expect(await loadPageData(source(async () => "carrier B rows"))).toBe("carrier B rows");
  });

  it("remembers nothing when signed out", async () => {
    localStorage.clear();
    const s = source(async () => "rows");
    await loadPageData(s);
    signIn("carrier-a");
    expect(peekPageData(s)).toBeUndefined();
  });

  it("forgets data after five minutes", async () => {
    const s = source(async () => "rows");
    await loadPageData(s);
    vi.advanceTimersByTime(MAX_AGE_MS - 1);
    expect(peekPageData(s)).toBe("rows");
    vi.advanceTimersByTime(1);
    expect(peekPageData(s)).toBeUndefined();
  });

  it("shares one request when two callers ask at once", async () => {
    let resolve!: (v: string) => void;
    const fetch = vi.fn(() => new Promise<string>((r) => (resolve = r)));
    const first = loadPageData(source(fetch));
    const second = loadPageData(source(fetch));
    resolve("rows");
    expect(await Promise.all([first, second])).toEqual(["rows", "rows"]);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("reuses data fetched moments ago, then asks the server again", async () => {
    const fetch = vi.fn(async () => "rows");
    await loadPageData(source(fetch));
    await loadPageData(source(fetch));
    expect(fetch).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(FRESH_MS);
    await loadPageData(source(fetch));
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("clearing drops saved data and ignores requests that started before", async () => {
    await loadPageData(source(async () => "old", "bols"));
    let resolve!: (v: string) => void;
    const slow = source(() => new Promise((r) => (resolve = r)));
    const pending = loadPageData(slow);
    clearPageCache();
    resolve("old");
    await pending;
    expect(peekPageData(source(async () => "", "bols"))).toBeUndefined();
    expect(peekPageData(slow)).toBeUndefined();
  });

  it("a failed request keeps the old data and can be tried again", async () => {
    await loadPageData(source(async () => "rows"));
    vi.advanceTimersByTime(FRESH_MS);
    const failing = source(async () => {
      throw new Error("offline");
    });
    await expect(loadPageData(failing)).rejects.toThrow("offline");
    expect(peekPageData(failing)).toBe("rows");
    expect(await loadPageData(source(async () => "new rows"))).toBe("new rows");
  });

  it("keeps separate data per key", async () => {
    await loadPageData(source(async () => "all", "loads:"));
    await loadPageData(source(async () => "paid", "loads:paid"));
    expect(peekPageData(source(async () => "", "loads:"))).toBe("all");
    expect(peekPageData(source(async () => "", "loads:paid"))).toBe("paid");
  });
});
