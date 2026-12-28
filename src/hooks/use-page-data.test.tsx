import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearPageCache, FRESH_MS, loadPageData, type PageSource } from "@/lib/page-cache";
import { usePageData } from "./use-page-data";

const make = (key: string, fetch: () => Promise<string>): PageSource<string> => ({ key, fetch });

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  localStorage.setItem("automari_token", "tok");
});
afterEach(() => {
  cleanup();
  clearPageCache();
  localStorage.clear();
  vi.useRealTimers();
});

describe("usePageData", () => {
  it("first visit waits for the server", async () => {
    const s = make("a", async () => "rows");
    const { result } = renderHook(() => usePageData(s));
    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.data).toBe("rows"));
    expect(result.current.loading).toBe(false);
  });

  it("a repeat visit shows the last data at once, then swaps in the new data", async () => {
    await loadPageData(make("a", async () => "old"));
    vi.advanceTimersByTime(FRESH_MS);
    let resolve!: (v: string) => void;
    const s = make("a", () => new Promise((r) => (resolve = r)));
    const { result } = renderHook(() => usePageData(s));
    expect(result.current).toMatchObject({ data: "old", loading: false, error: null });
    await act(async () => resolve("new"));
    expect(result.current).toMatchObject({ data: "new", loading: false });
  });

  it("a failed refresh keeps the data and reports the error; reload recovers", async () => {
    await loadPageData(make("a", async () => "old"));
    vi.advanceTimersByTime(FRESH_MS);
    const fetch = vi.fn<() => Promise<string>>().mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce("new");
    const s = make("a", fetch);
    const { result } = renderHook(() => usePageData(s));
    await waitFor(() => expect(result.current.error).toBe("offline"));
    expect(result.current.data).toBe("old");
    act(() => result.current.reload());
    await waitFor(() => expect(result.current.data).toBe("new"));
    expect(result.current.error).toBeNull();
  });

  it("switching source never shows the old source's data, unless asked to keep it", async () => {
    const a = make("a", async () => "A");
    const b = make("b", () => new Promise(() => {}));
    for (const keepPrevious of [false, true]) {
      const { result, rerender, unmount } = renderHook(({ s }) => usePageData(s, { keepPrevious }), { initialProps: { s: a } });
      await waitFor(() => expect(result.current.data).toBe("A"));
      rerender({ s: b });
      expect(result.current.data).toBe(keepPrevious ? "A" : undefined);
      expect(result.current.loading).toBe(!keepPrevious);
      unmount();
    }
  });

  it("a slow answer for the old source is ignored after switching", async () => {
    let resolve!: (v: string) => void;
    const a = make("a", () => new Promise((r) => (resolve = r)));
    const b = make("b", async () => "B");
    const { result, rerender } = renderHook(({ s }) => usePageData(s), { initialProps: { s: a } });
    rerender({ s: b });
    await waitFor(() => expect(result.current.data).toBe("B"));
    await act(async () => resolve("A"));
    expect(result.current.data).toBe("B");
  });

  it("does nothing without a source", () => {
    const { result } = renderHook(() => usePageData<string>(null));
    expect(result.current).toMatchObject({ data: undefined, loading: false, error: null });
  });
});
