import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { clearPageCache } from "@/lib/page-cache";

let role = "carrier";
const getBols = vi.fn();
const stats = vi.fn();
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { name: "Pat Example", role } }) }));
vi.mock("@/lib/api", () => ({
  getBols: () => getBols(),
  getDashboardStats: () => stats(),
  getAdminStats: () => stats(),
  getMyBillingStatus: async () => ({ subscription_status: "active" }),
}));

const { default: DashboardPage } = await import("./page");
const numbers = new Proxy({}, { get: () => 1 });

beforeEach(() => localStorage.setItem("automari_token", "tok"));
afterEach(() => {
  cleanup();
  clearPageCache();
  localStorage.clear();
  getBols.mockReset();
  stats.mockReset();
});

it.each(["carrier", "admin"])("Retry after a failed load brings the %s dashboard back", async (who) => {
  role = who;
  getBols.mockResolvedValue([]);
  stats.mockRejectedValueOnce(new Error("offline")).mockResolvedValue(numbers);
  render(<DashboardPage />);
  fireEvent.click(await screen.findByRole("button", { name: "Retry" }));
  expect(await screen.findByText("Total BOLs")).toBeTruthy();
  expect(document.querySelector('[data-slot="skeleton"]')).toBeNull();
  expect(screen.queryByRole("alert")).toBeNull();
});
