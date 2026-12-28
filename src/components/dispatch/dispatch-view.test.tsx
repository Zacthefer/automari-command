import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BoardRange, DispatchBoard, DispatchLoad } from "@/types/dispatch";
import { board, load, unreadable } from "./fixtures";

const getBoard = vi.fn<(range?: BoardRange, options?: { signal?: AbortSignal }) => Promise<DispatchBoard>>();
const assignLoad = vi.fn();
const updateSchedule = vi.fn();
let params = new URLSearchParams();
vi.mock("next/navigation", () => ({ useSearchParams: () => params }));
vi.mock("@/lib/api-dispatch", async (original) => ({ ...(await original<object>()), getBoard, assignLoad, updateSchedule }));

const { DispatchApiError } = await import("@/lib/api-dispatch");
const { DispatchView } = await import("./dispatch-view");

const settle = () => act(async () => {});
const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>("button", { name });
const frame = () => document.querySelector('[data-slot="board-frame"]');
const url = () => window.location.pathname + window.location.search;
const ranges = () => getBoard.mock.calls.map(([range]) => range);
const forRange = async (range?: BoardRange) => board(range ? { range: { ...range, days: 0 } } : {});

function pending() {
  let resolve: (b: DispatchBoard) => void = () => {};
  let reject: (e: unknown) => void = () => {};
  getBoard.mockReturnValueOnce(new Promise((res, rej) => ([resolve, reject] = [res, rej])));
  return { resolve: (b: DispatchBoard) => act(async () => resolve(b)), reject: (e: unknown) => act(async () => reject(e)) };
}
async function open(query = "") {
  params = new URLSearchParams(query);
  render(<DispatchView />);
  await settle();
}
function comeBack() {
  act(() => void document.dispatchEvent(new Event("visibilitychange")));
}

beforeEach(() => {
  window.history.replaceState(null, "", "/dispatch");
  if (!globalThis.CSS?.escape) vi.stubGlobal("CSS", { escape: (s: string) => s });
  getBoard.mockImplementation(forRange);
});
afterEach(() => {
  cleanup();
  for (const mock of [getBoard, assignLoad, updateSchedule]) mock.mockReset();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("loading", () => {
  it("shows placeholders, then the server's week", async () => {
    const first = pending();
    await open();
    expect(screen.queryByRole("heading")).toBeNull();
    await first.resolve(board());
    expect(ranges()).toEqual([undefined]);
    expect(screen.getByText("Nov 16–22, 2026")).toBeTruthy();
    expect(url()).toBe("/dispatch?zoom=week&date=2026-11-19");
  });

  it("asks what today is before opening a month with no date", async () => {
    await open("zoom=month");
    expect(ranges()).toEqual([undefined, { start: "2026-11-01", end: "2026-11-30" }]);
    expect(screen.getByText("November 2026")).toBeTruthy();
  });

  it("opens the view in the URL", async () => {
    await open("zoom=day&date=2026-11-20");
    expect(ranges()).toEqual([{ start: "2026-11-20", end: "2026-11-20" }]);
  });

  it("offers a retry when the first load fails, back through the placeholders", async () => {
    getBoard.mockRejectedValueOnce(new DispatchApiError("down", null));
    await open();
    expect(screen.getByRole("alert").textContent).toContain("Couldn't load the dispatch board");
    const second = pending();
    fireEvent.click(button("Retry"));
    expect(screen.queryByRole("alert")).toBeNull();
    await second.resolve(board());
    expect(frame()).toBeTruthy();
  });

  it("tells an admin without a carrier to use a carrier login, with no retry", async () => {
    getBoard.mockRejectedValue(new DispatchApiError("No tenant", 403));
    await open();
    expect(screen.getByRole("alert").textContent).toContain("Sign in with a carrier login");
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
  });

  it("points to Add trucks when there are none", async () => {
    getBoard.mockResolvedValue(board({ trucks: [], loads: [] }));
    await open();
    expect(screen.getByRole("link", { name: "Add trucks" }).getAttribute("href")).toBe("/cost-per-mile/trucks");
  });
});

describe("moving around", () => {
  it("keeps the board up while the next one loads", async () => {
    await open();
    const next = pending();
    fireEvent.click(button("Next week"));
    expect(screen.getByRole("status").textContent).toBe("Updating…");
    expect(frame()?.getAttribute("aria-busy")).toBe("true");
    expect(screen.getByText("Nov 23–29, 2026")).toBeTruthy();
    await next.resolve(board({ range: { start: "2026-11-23", end: "2026-11-29", days: 7 } }));
    expect(frame()?.getAttribute("aria-busy")).toBe("false");
    expect(url()).toBe("/dispatch?zoom=week&date=2026-11-26");
  });

  it("ignores an answer that arrives after a newer click", async () => {
    await open();
    const slow = pending();
    fireEvent.click(button("Next week"));
    fireEvent.click(button("Next week"));
    await settle();
    await slow.resolve(board({ range: { start: "2026-11-23", end: "2026-11-29", days: 7 } }));
    expect(getBoard.mock.calls[1][1]?.signal?.aborted).toBe(true);
    expect(screen.getByText("Nov 30 – Dec 6, 2026")).toBeTruthy();
  });

  it("goes back to the board on screen when a change fails", async () => {
    await open();
    getBoard.mockRejectedValueOnce(new DispatchApiError("down", null));
    fireEvent.click(button("Month"));
    await settle();
    expect(screen.getByRole("alert").textContent).toContain("Showing what was loaded before");
    expect(screen.getByText("Nov 16–22, 2026")).toBeTruthy();
    expect(button("Week").getAttribute("aria-pressed")).toBe("true");
    expect(url()).toBe("/dispatch?zoom=week&date=2026-11-19");
    expect(frame()).toBeTruthy();
  });
});

describe("Today", () => {
  it("opens the carrier's current day, even when the page was left open past midnight", async () => {
    await open("zoom=day&date=2026-11-19");
    getBoard.mockImplementation(async (range) => ({ ...(await forRange(range)), today: "2026-11-20" }));
    fireEvent.click(button("Today"));
    await settle();
    expect(ranges().slice(1)).toEqual([
      { start: "2026-11-19", end: "2026-11-19" },
      { start: "2026-11-20", end: "2026-11-20" },
    ]);
    expect(url()).toBe("/dispatch?zoom=day&date=2026-11-20");
    expect(screen.getByText("Fri, Nov 20, 2026 · Today")).toBeTruthy();
  });

  it("asks once when the day hasn't changed", async () => {
    await open("zoom=day&date=2026-11-25");
    fireEvent.click(button("Today"));
    await settle();
    expect(ranges().slice(1)).toEqual([{ start: "2026-11-19", end: "2026-11-19" }]);
  });
});

describe("staying fresh", () => {
  it("refetches on return to the tab, never on a timer", async () => {
    vi.useFakeTimers();
    await open();
    await act(() => vi.advanceTimersByTimeAsync(600_000));
    expect(getBoard).toHaveBeenCalledTimes(1);
    comeBack();
    await settle();
    expect(getBoard).toHaveBeenCalledTimes(2);
  });

  it("waits until an open form is closed", async () => {
    await open();
    fireEvent.click(button(/^Load LD-88123/));
    comeBack();
    await settle();
    expect(getBoard).toHaveBeenCalledTimes(1);
    fireEvent.click(button("Close"));
    await settle();
    expect(getBoard).toHaveBeenCalledTimes(2);
  });
});

describe("saving", () => {
  it("goes from Fix dates straight to choosing a truck", async () => {
    getBoard.mockResolvedValue(board({ check_dates: [unreadable()] }));
    await open();
    updateSchedule.mockResolvedValue(load({ id: "l9", load_number: "LF-0764", truck_id: null, driver_id: null, status: "booked" }));
    fireEvent.click(button(/^Fix dates/));
    fireEvent.change(screen.getByLabelText("Pickup date and time"), { target: { value: "2026-11-17T08:00" } });
    fireEvent.click(button("Save dates"));
    await settle();
    expect(getBoard).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("heading", { name: "Load LF-0764" })).toBeTruthy();
    expect(button("Assign")).toBeTruthy();
  });

  it("refetches once after a save and says what happened", async () => {
    await open();
    assignLoad.mockResolvedValue(load());
    fireEvent.click(button(/^Load LD-88123/));
    fireEvent.change(screen.getByLabelText("Truck"), { target: { value: "t2" } });
    fireEvent.click(button("Save"));
    await settle();
    expect(getBoard).toHaveBeenCalledTimes(2);
    expect(document.querySelector('[role="status"]')?.textContent).toBe("Load LD-88123 assigned to truck 1087.");
  });

  it("a late save doesn't pull the dispatcher back to the week they left", async () => {
    await open();
    let finish: (l: DispatchLoad) => void = () => {};
    assignLoad.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    fireEvent.click(button(/^Load LD-88123/));
    fireEvent.change(screen.getByLabelText("Truck"), { target: { value: "t2" } });
    fireEvent.click(button("Save"));
    fireEvent.click(button("Close"));
    pending(); // Next week is still on its way when the save lands
    fireEvent.click(button("Next week"));
    await act(async () => finish(load()));
    expect(ranges().at(-1)).toEqual({ start: "2026-11-23", end: "2026-11-29" });
    expect(screen.getByText("Nov 23–29, 2026")).toBeTruthy();
    expect(url()).toBe("/dispatch?zoom=week&date=2026-11-26");
  });

  it("still reports a failure after the form was closed", async () => {
    await open();
    let reject: (e: unknown) => void = () => {};
    assignLoad.mockReturnValue(new Promise((...settlers) => (reject = settlers[1])));
    fireEvent.click(button(/^Load LD-88123/));
    fireEvent.change(screen.getByLabelText("Truck"), { target: { value: "t2" } });
    fireEvent.click(button("Save"));
    fireEvent.click(button("Close"));
    await act(async () => reject(new DispatchApiError("Something went wrong on our side.", 500)));
    expect(document.body.textContent).toContain("Not saved. Something went wrong on our side.");
  });
});
