import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearPageCache, peekPageData } from "./page-cache";
import { invoiceList, loadList, warmPage } from "./page-data";

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  localStorage.setItem("automari_token", "tok");
  fetchMock = vi.fn(async () => new Response("[]", { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  clearPageCache();
  localStorage.clear();
  vi.unstubAllGlobals();
});
const paths = () => fetchMock.mock.calls.map(([url]) => new URL(url as string).pathname);

describe("warmPage", () => {
  it("fetches the page once, even when asked twice", async () => {
    warmPage("/invoices", false);
    warmPage("/invoices", false);
    await vi.waitFor(() => expect(peekPageData(invoiceList)).toEqual([]));
    expect(paths()).toEqual(["/api/invoices/"]);
  });

  it("fetches the right dashboard numbers for the role", () => {
    warmPage("/dashboard", false);
    expect(paths()).toContain("/api/dashboard/stats");
    clearPageCache();
    fetchMock.mockClear();
    warmPage("/dashboard", true);
    expect(paths()).toContain("/api/dashboard/admin-stats");
    expect(paths()).not.toContain("/api/dashboard/stats");
  });

  it("leaves Money and unknown pages alone", () => {
    warmPage("/payments", false);
    warmPage("/trucks-live", false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("a failed early fetch is silent and saves nothing", async () => {
    fetchMock.mockRejectedValue(new TypeError("network"));
    warmPage("/loads", false);
    await new Promise((r) => setTimeout(r, 0));
    expect(peekPageData(loadList(""))).toBeUndefined();
  });
});
