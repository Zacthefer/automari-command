import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SidebarProvider } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";

const warmPage = vi.fn();
vi.mock("@/lib/page-data", () => ({ warmPage: (href: string, isAdmin: boolean) => warmPage(href, isAdmin) }));
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: { name: "Pat", email: "pat@example.com", role: "carrier" }, logout: () => {} }),
}));
vi.mock("next/navigation", () => ({ usePathname: () => "/dashboard" }));

const { Sidebar } = await import("./sidebar");
const link = (name: string) => screen.getByRole("link", { name });

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  vi.useFakeTimers();
  render(
    <TooltipProvider>
      <SidebarProvider>
        <Sidebar />
      </SidebarProvider>
    </TooltipProvider>
  );
});
afterEach(() => {
  cleanup();
  warmPage.mockReset();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("Sidebar early fetch", () => {
  it("starts after a short hover", () => {
    fireEvent.pointerEnter(link("Loads"));
    expect(warmPage).not.toHaveBeenCalled();
    vi.advanceTimersByTime(80);
    expect(warmPage).toHaveBeenCalledExactlyOnceWith("/loads", false);
  });

  it("skips links the mouse only passes over", () => {
    fireEvent.pointerEnter(link("Loads"));
    vi.advanceTimersByTime(40);
    fireEvent.pointerLeave(link("Loads"));
    vi.advanceTimersByTime(500);
    expect(warmPage).not.toHaveBeenCalled();
  });

  it("starts at once on touch or press", () => {
    fireEvent.pointerDown(link("Invoices"));
    expect(warmPage).toHaveBeenCalledExactlyOnceWith("/invoices", false);
  });

  it("does nothing for the page already open", () => {
    fireEvent.pointerEnter(link("Dashboard"));
    fireEvent.pointerDown(link("Dashboard"));
    vi.advanceTimersByTime(500);
    expect(warmPage).not.toHaveBeenCalled();
  });
});
