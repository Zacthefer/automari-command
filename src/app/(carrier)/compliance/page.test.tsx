import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { clearPageCache, FRESH_MS } from "@/lib/page-cache";
import type { ComplianceDocument } from "@/types";

const getComplianceDocuments = vi.fn();
vi.mock("@/lib/api", () => ({ getComplianceDocuments: (p: unknown) => getComplianceDocuments(p) }));

const { default: CompliancePage } = await import("./page");
const doc = (holder_name: string): ComplianceDocument => ({
  id: holder_name, tenant_id: "t1", document_type: "cdl", holder_type: "driver", holder_name,
  document_number: null, issuing_authority: null, effective_date: null, expiration_date: null,
  status: "valid", notes: null, created_at: "2026-12-01T12:00:00Z", updated_at: "2026-12-01T12:00:00Z",
});
const skeleton = () => document.querySelector('[data-slot="skeleton"]');

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  localStorage.setItem("automari_token", "tok");
});
afterEach(() => {
  cleanup();
  clearPageCache();
  localStorage.clear();
  getComplianceDocuments.mockReset();
  vi.useRealTimers();
});

it("coming back shows the last list without the gray boxes, and says so if the refresh fails", async () => {
  getComplianceDocuments.mockResolvedValueOnce([doc("Pat Example")]);
  const first = render(<CompliancePage />);
  expect(skeleton()).not.toBeNull();
  expect(await screen.findByText("Pat Example")).toBeTruthy();
  first.unmount();
  vi.advanceTimersByTime(FRESH_MS);

  getComplianceDocuments.mockRejectedValueOnce(new Error("offline"));
  render(<CompliancePage />);
  expect(skeleton()).toBeNull();
  expect(screen.getByText("Pat Example")).toBeTruthy();
  expect((await screen.findByRole("alert")).textContent).toContain("may be out of date");
  expect(screen.getByText("Pat Example")).toBeTruthy();

  getComplianceDocuments.mockResolvedValueOnce([doc("Robin Example")]);
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  expect(await screen.findByText("Robin Example")).toBeTruthy();
  expect(screen.queryByRole("alert")).toBeNull();
});

it("a first load that fails never looks like an empty list", async () => {
  getComplianceDocuments.mockRejectedValueOnce(new Error("offline"));
  render(<CompliancePage />);
  expect(await screen.findByRole("alert")).toBeTruthy();
  expect(document.querySelector("table")).toBeNull();
});
