import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { clearPageCache, FRESH_MS } from "@/lib/page-cache";
import type { Applicant } from "@/types";

const getApplicants = vi.fn();

vi.mock("@/lib/api", () => ({ getApplicants: (params: unknown) => getApplicants(params) }));
vi.mock("next/link", () => ({
  default: ({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) => (
    <a href={href} className={className}>{children}</a>
  ),
}));

const { default: RecruitingPage } = await import("./page");

function applicant(id: string, name: string): Applicant {
  return {
    id, tenant_id: "t1", name, phone: null, email: null, cdl_class: "A", endorsements: [],
    years_experience: 3, accident_history: null, preferred_routes: null, availability: null,
    status: "new", notes: null, created_at: "2026-12-01T12:00:00Z", updated_at: "2026-12-01T12:00:00Z",
  };
}

const skeleton = () => document.querySelector('[data-slot="skeleton"]');

afterEach(() => {
  cleanup();
  getApplicants.mockReset();
  vi.restoreAllMocks();
});

describe("RecruitingPage", () => {
  it("switching filter shows the skeleton and loads the new list", async () => {
    getApplicants.mockResolvedValueOnce([applicant("a1", "Pat Example")]);
    render(<RecruitingPage />);
    expect(await screen.findByText("Pat Example")).toBeTruthy();

    let resolve!: (list: Applicant[]) => void;
    getApplicants.mockReturnValueOnce(new Promise((r) => (resolve = r)));
    fireEvent.click(screen.getByRole("button", { name: "Hired" }));
    expect(skeleton()).not.toBeNull();
    expect(getApplicants).toHaveBeenLastCalledWith({ limit: 50, status: "hired" });

    await act(async () => resolve([applicant("a2", "Robin Example")]));
    expect(screen.getByText("Robin Example")).toBeTruthy();
    expect(screen.queryByText("Pat Example")).toBeNull();
    expect(skeleton()).toBeNull();
  });

  it("clicking the active filter does nothing", async () => {
    getApplicants.mockResolvedValueOnce([applicant("a1", "Pat Example")]);
    render(<RecruitingPage />);
    expect(await screen.findByText("Pat Example")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "All" }));
    await act(async () => {});
    expect(getApplicants).toHaveBeenCalledTimes(1);
    expect(skeleton()).toBeNull();
    expect(screen.getByText("Pat Example")).toBeTruthy();
  });

  it("a failed load clears the skeleton and shows the error, not an empty list", async () => {
    getApplicants.mockRejectedValueOnce(new Error("Request failed with status 500"));
    render(<RecruitingPage />);
    expect(await screen.findByText("Request failed with status 500")).toBeTruthy();
    expect(skeleton()).toBeNull();
    expect(screen.queryByText("No applicants found")).toBeNull();

    getApplicants.mockResolvedValueOnce([applicant("a2", "Robin Example")]);
    fireEvent.click(screen.getByRole("button", { name: "Hired" }));
    expect(await screen.findByText("Robin Example")).toBeTruthy();
    expect(screen.queryByText("Request failed with status 500")).toBeNull();
  });

  it("coming back with a failed refresh keeps the last list next to the error", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    localStorage.setItem("automari_token", "tok");
    try {
      getApplicants.mockResolvedValueOnce([applicant("a1", "Pat Example")]);
      const first = render(<RecruitingPage />);
      expect(await screen.findByText("Pat Example")).toBeTruthy();
      first.unmount();
      vi.advanceTimersByTime(FRESH_MS);
      getApplicants.mockRejectedValueOnce(new Error("offline"));
      render(<RecruitingPage />);
      expect(await screen.findByText("offline")).toBeTruthy();
      expect(screen.getByText("Pat Example")).toBeTruthy();
    } finally {
      clearPageCache();
      localStorage.clear();
      vi.useRealTimers();
    }
  });

  it("unmounting while a load is pending, then resolving, does not throw or update state", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    let resolve!: (list: Applicant[]) => void;
    getApplicants.mockReturnValueOnce(new Promise((r) => (resolve = r)));
    const { unmount } = render(<RecruitingPage />);
    unmount();
    await act(async () => resolve([applicant("a1", "Pat Example")]));
    expect(consoleError).not.toHaveBeenCalled();
    expect(screen.queryByText("Pat Example")).toBeNull();
  });
});
