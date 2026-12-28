import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
// Loaded up front so the import flow's import() calls resolve at once
import "@/lib/csv-read";
import "@/lib/api-imports";
import "@/components/imports/import-sheet";
import { csvFile, hangingFetch, stubReducedMotion } from "@/components/imports/test-fixtures";
import type { Expense } from "@/types/cost-per-mile";

const getExpenses = vi.fn();

vi.mock("@/lib/api-cpm", () => ({ getExpenses: () => getExpenses() }));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));

const { default: ExpensesPage } = await import("./page");

afterEach(() => {
  cleanup();
  getExpenses.mockReset();
});

describe("ExpensesPage load states", () => {
  it("shows 'No expenses found' only after a successful empty load", async () => {
    getExpenses.mockResolvedValue([]);
    render(<ExpensesPage />);

    expect(await screen.findByText("No expenses found")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    // An empty list invites both kinds of upload
    expect(screen.getByRole("button", { name: "Upload fuel card" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Upload expenses" })).toBeTruthy();
  });

  it("shows a retryable error, never 'No expenses found', when loading fails", async () => {
    getExpenses.mockRejectedValueOnce(new Error("500")).mockResolvedValueOnce([]);
    render(<ExpensesPage />);

    expect(await screen.findByText(/Couldn't load your expenses/)).toBeTruthy();
    expect(screen.queryByText("No expenses found")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("No expenses found")).toBeTruthy();
  });
});

const expense = (id: string, overrides: Partial<Expense> = {}): Expense => ({
  id,
  tenant_id: "t",
  truck_id: null,
  driver_id: null,
  category: "maintenance",
  amount: 100,
  description: null,
  vendor: `Vendor ${id}`,
  expense_date: "2026-10-01T00:00:00Z",
  odometer_reading: null,
  gallons: null,
  source: "manual",
  external_id: null,
  notes: null,
  created_at: "",
  updated_at: "",
  ...overrides,
});

const rowFor = (id: string) => screen.getByText(`Vendor ${id}`).closest("tr")!;
const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;

describe("ExpensesPage uploads", () => {
  const fetchMock = vi.fn();

  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  it.each([
    ["Upload fuel card", "Upload expenses", "fuel"],
    ["Upload expenses", "Upload fuel card", "expenses"],
  ])("%s sends the file to its own import and turns the other button off", async (name, other, entity) => {
    stubReducedMotion(false);
    fetchMock.mockImplementation(hangingFetch());
    vi.stubGlobal("fetch", fetchMock);
    getExpenses.mockResolvedValue([expense("a")]);
    render(<ExpensesPage />);
    await screen.findByText("Vendor a");
    expect(button(other).disabled).toBe(false);

    const input = button(name).parentElement!.querySelector('input[type="file"]')!;
    await act(async () => {
      fireEvent.change(input, { target: { files: [csvFile("Date,Category,Amount\n10/01/2026,Repairs,5\n")] } });
    });

    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(String(fetchMock.mock.calls[0][0])).toMatch(new RegExp(`/api/imports/${entity}$`));
    expect(button(other).disabled).toBe(true);
  });

  it("turns Try again off while the other upload runs", async () => {
    stubReducedMotion(false);
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch")).mockImplementation(hangingFetch());
    vi.stubGlobal("fetch", fetchMock);
    getExpenses.mockResolvedValue([expense("a")]);
    render(<ExpensesPage />);
    await screen.findByText("Vendor a");
    const pick = (name: string) =>
      act(async () => {
        const input = button(name).parentElement!.querySelector('input[type="file"]')!;
        fireEvent.change(input, { target: { files: [csvFile("Date,Amount\n10/01/2026,5\n")] } });
      });

    await pick("Upload fuel card");
    await screen.findByRole("button", { name: "Try again" });
    expect(button("Try again").disabled).toBe(false);

    await pick("Upload expenses");
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(button("Try again").disabled).toBe(true);
    fireEvent.click(button("Try again"));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe("ExpensesPage rows", () => {
  const zone = process.env.TZ;
  beforeAll(() => {
    process.env.TZ = "America/New_York";
  });
  afterAll(() => {
    if (zone === undefined) delete process.env.TZ;
    else process.env.TZ = zone;
  });

  it("names where each expense came from", async () => {
    getExpenses.mockResolvedValue([
      expense("sheet", { source: "expense_import" }),
      expense("card", { source: "fuel_card_import" }),
      expense("typed", { source: "manual" }),
      expense("eld", { source: "eld_import" }),
    ]);
    render(<ExpensesPage />);
    await screen.findByText("Vendor sheet");
    const source = (id: string) => rowFor(id).lastElementChild!.textContent;
    expect([source("sheet"), source("card"), source("typed"), source("eld")]).toEqual([
      "Spreadsheet",
      "Fuel Card",
      "Manual",
      "ELD",
    ]);
  });

  it("shows an imported date as written in the file, west of UTC too", async () => {
    // Proves the zone switch worked: midnight UTC is still September 30 in New York
    expect(new Date("2026-10-01T00:00:00Z").getDate()).toBe(30);
    getExpenses.mockResolvedValue([
      expense("sheet", { source: "expense_import" }),
      expense("card", { source: "fuel_card_import" }),
      expense("typed", { source: "manual", expense_date: "2026-10-01T18:00:00Z" }),
    ]);
    render(<ExpensesPage />);
    await screen.findByText("Vendor sheet");
    for (const id of ["sheet", "card", "typed"]) {
      expect(rowFor(id).firstElementChild!.textContent).toBe("Oct 1, 2026");
    }
  });
});
