import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "./api";
import * as cpm from "./api-cpm";
import { confirmImport } from "./api-imports";
import { clearPageCache, loadPageData, peekPageData } from "./page-cache";

const saved = { key: "invoices", fetch: async () => "rows" };
const reply = (status: number, body: unknown = {}) =>
  vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));

beforeEach(async () => {
  localStorage.setItem("automari_token", "tok");
  await loadPageData(saved);
  expect(peekPageData(saved)).toBe("rows");
});

afterEach(() => {
  clearPageCache();
  localStorage.clear();
  vi.unstubAllGlobals();
});

const file = () => new File(["x"], "x.pdf");

describe("saving anything clears the page cache", () => {
  it.each([
    ["marking an invoice paid", () => api.markInvoicePaid("i1")],
    ["deleting a compliance document", () => api.deleteComplianceDocument("c1")],
    ["uploading a BOL", () => api.uploadBol(file())],
    ["uploading a rate con", () => api.uploadRateCon(file())],
    ["adding an expense", () => cpm.createExpense({} as never)],
    ["importing a CSV", () => confirmImport("trucks", { name: "t.csv", bytes: new ArrayBuffer(1) }, "preview", [])],
  ])("%s", async (_name, save) => {
    vi.stubGlobal("fetch", reply(200));
    await save().catch(() => {});
    expect(peekPageData(saved)).toBeUndefined();
  });

  it("also when the save fails, because the server may have applied it", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("network"); }));
    await api.markInvoicePaid("i1").catch(() => {});
    expect(peekPageData(saved)).toBeUndefined();
  });

  it("reading does not clear it", async () => {
    vi.stubGlobal("fetch", reply(200, []));
    await api.getLoads();
    await cpm.getFleetOverview();
    expect(peekPageData(saved)).toBe("rows");
  });
});
