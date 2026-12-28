import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "./api-dispatch";
import { loadPageData, peekPageData } from "./page-cache";

const { DispatchApiError } = api;
const fetchMock = vi.fn();
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

async function failure(response: Response) {
  fetchMock.mockResolvedValue(response);
  const error = await api.assignLoad("l1", { truck_id: "t1", driver_id: null, confirm: false }).catch((e) => e);
  expect(error).toBeInstanceOf(DispatchApiError);
  return error as InstanceType<typeof DispatchApiError>;
}

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  localStorage.setItem("automari_token", "tok");
});
afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
  localStorage.clear();
  sessionStorage.clear();
});

describe("errors", () => {
  const clash = { type: "driver_time_off", message: "Marcus Johnson is off Nov 18–19.", block_id: "b1", load_id: 7 };

  it("keeps the known clashes from a 409", async () => {
    const error = await failure(json(409, { error: "This assignment clashes.", clashes: [clash, { type: "bogus", message: "x" }, null] }));
    expect(error).toMatchObject({ status: 409, message: "This assignment clashes." });
    expect(error.clashes).toEqual([
      { type: "driver_time_off", message: clash.message, block_id: "b1", load_id: null, load_number: null, starts_at: null, ends_at: null },
    ]);
  });
  it("copes with a 409 without clashes, and ignores clashes on other statuses", async () => {
    expect((await failure(json(409, { error: "x" }))).clashes).toEqual([]);
    expect((await failure(json(422, { error: "x", clashes: [clash] }))).clashes).toEqual([]);
  });
  it.each([
    [422, { error: "The end must be after the start." }, "The end must be after the start."],
    [403, { detail: "No tenant associated with this user" }, "No tenant associated with this user"],
    [422, { detail: [{ loc: ["body", "note"], msg: "Too long" }] }, "note: Too long"],
    [422, { detail: [{ loc: ["body"], msg: "Extra" }, { loc: ["body", "kind"], msg: "Extra" }] }, "Extra. kind: Extra"],
    [418, null, "Request failed (418)."],
    [404, { error: "Truck with id 'abc' not found" }, "This was changed or removed. Refresh the board and try again."],
  ])("%s %j", async (status, body, message) => {
    expect(await failure(json(status, body))).toMatchObject({ status, message });
  });
  it("never shows a proxy's HTML or an endless message", async () => {
    expect((await failure(new Response("<html>", { status: 502 }))).message).toBe("Something went wrong on our side. Try again in a minute.");
    expect((await failure(new Response("<html>", { status: 418 }))).message).toBe("Request failed (418).");
    expect((await failure(json(422, { error: "x".repeat(900) }))).message).toHaveLength(400);
  });
  it("reports a lost connection, and lets an abort through", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    await expect(api.getBoard()).rejects.toMatchObject({ status: null, message: expect.stringContaining("Couldn't reach Automari") });
    fetchMock.mockRejectedValue(new DOMException("stop", "AbortError"));
    await expect(api.getBoard()).rejects.toMatchObject({ name: "AbortError" });
  });
  it("signs out on a 401", async () => {
    const location = { href: "/dispatch" };
    vi.stubGlobal("location", location);
    sessionStorage.setItem("automari_user", "{}");
    expect((await failure(json(401, {}))).status).toBe(401);
    expect(localStorage.getItem("automari_token")).toBeNull();
    expect(sessionStorage.getItem("automari_user")).toBeNull();
    expect(location.href).toBe("/login");
  });
});

describe("requests", () => {
  beforeEach(() => fetchMock.mockImplementation(async () => json(200, {})));
  const block = { kind: "shop", driver_id: null, truck_id: "t1", starts_at: "a", ends_at: "b", note: null } as const;

  it.each([
    ["board, server's week", () => api.getBoard(), "GET", "/api/dispatch/board", undefined],
    ["board, a range", () => api.getBoard({ start: "2026-11-16", end: "2026-11-22" }), "GET", "/api/dispatch/board?start=2026-11-16&end=2026-11-22", undefined],
    ["assign", () => api.assignLoad("l1", { truck_id: "t1", driver_id: null, confirm: true }), "PUT", "/api/loads/l1/assignment", { truck_id: "t1", driver_id: null, confirm: true }],
    ["unassign", () => api.unassignLoad("l1"), "DELETE", "/api/loads/l1/assignment", undefined],
    ["in transit", () => api.markInTransit("l1"), "POST", "/api/loads/l1/status", { status: "in_transit" }],
    ["dates", () => api.updateSchedule("l1", { loaded_miles: 5 }), "PATCH", "/api/loads/l1/schedule", { loaded_miles: 5 }],
    ["new block", () => api.createBlock(block), "POST", "/api/dispatch/blocks", block],
    ["edit block", () => api.updateBlock("b1", { note: null }), "PATCH", "/api/dispatch/blocks/b1", { note: null }],
  ])("%s", async (_name, call, method, path, body) => {
    await call();
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url.endsWith(path)).toBe(true);
    expect(init.method).toBe(method);
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer tok");
    expect(init.body === undefined ? undefined : JSON.parse(init.body as string)).toEqual(body);
  });

  it("deletes a block (204, no body)", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    await expect(api.deleteBlock("b1")).resolves.toBeUndefined();
  });

  it("a save, even a failed one, clears what other pages had; reading the board doesn't", async () => {
    const page = { key: "loads:", fetch: async () => ["old"] };
    await loadPageData(page);
    await api.getBoard();
    expect(peekPageData(page)).toEqual(["old"]);
    fetchMock.mockResolvedValue(json(500, {}));
    await api.unassignLoad("l1").catch(() => {});
    expect(peekPageData(page)).toBeUndefined();
  });
});
