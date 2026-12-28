import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import type { DispatchLoad, ScheduleBlock } from "@/types/dispatch";
import { block, board, load, stop, unreadable } from "./fixtures";

const api = vi.hoisted(() => ({
  assignLoad: vi.fn(),
  unassignLoad: vi.fn(),
  markInTransit: vi.fn(),
  updateSchedule: vi.fn(),
  createBlock: vi.fn(),
  updateBlock: vi.fn(),
  deleteBlock: vi.fn(),
}));
vi.mock("@/lib/api-dispatch", async (original) => ({ ...(await original<object>()), ...api }));

const { DispatchApiError } = await import("@/lib/api-dispatch");
const { AssignSheet } = await import("./assign-sheet");
const { BlockSheet } = await import("./block-sheet");
const { ScheduleSheet } = await import("./schedule-sheet");

afterEach(() => {
  cleanup();
  for (const mock of Object.values(api)) mock.mockReset();
});

const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>("button", { name });
const field = (name: string) => screen.getByLabelText<HTMLInputElement>(name);
const type = (name: string, value: string) => fireEvent.change(field(name), { target: { value } });
const settle = () => act(async () => {});
const inSheet = (content: ReactElement) =>
  render(
    <Sheet open>
      <SheetContent>{content}</SheetContent>
    </Sheet>
  );
const clash = { type: "driver_time_off", message: "Angela Rivera is off Nov 18.", block_id: null, load_id: null, load_number: null, starts_at: null, ends_at: null } as const;

describe("AssignSheet", () => {
  function open(item: DispatchLoad = load({ truck_id: null, driver_id: null, status: "booked" })) {
    const events = { onSaved: vi.fn(), onFailed: vi.fn(), onFixDates: vi.fn() };
    inSheet(<AssignSheet load={item} board={board()} {...events} />);
    return events;
  }

  it("fills in the truck's driver and says Saving at once", async () => {
    let answer: (l: DispatchLoad) => void = () => {};
    api.assignLoad.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const { onSaved } = open();
    expect(button("Assign").disabled).toBe(true);
    type("Truck", "t2");
    expect(field("Driver").value).toBe("d2");
    fireEvent.click(button("Assign"));
    expect(button("Saving…").disabled).toBe(true);
    expect(onSaved).not.toHaveBeenCalled();
    await act(async () => answer(load()));
    expect(api.assignLoad).toHaveBeenCalledExactlyOnceWith("l1", { truck_id: "t2", driver_id: "d2", confirm: false });
    expect(onSaved).toHaveBeenCalledWith("Load LD-88123 assigned to truck 1087.");
  });

  it("shows each clash, and saves only after Assign anyway", async () => {
    api.assignLoad.mockRejectedValueOnce(new DispatchApiError("clashes", 409, [clash])).mockResolvedValueOnce(load());
    const { onSaved } = open();
    type("Truck", "t2");
    fireEvent.click(button("Assign"));
    await settle();
    expect(screen.getByRole("alert").textContent).toContain("Angela Rivera is off Nov 18.");
    expect(onSaved).not.toHaveBeenCalled();
    fireEvent.click(button("Assign anyway"));
    await settle();
    expect(api.assignLoad).toHaveBeenLastCalledWith("l1", { truck_id: "t2", driver_id: "d2", confirm: true });
    expect(onSaved).toHaveBeenCalledOnce();
  });

  it("drops the clash list when the choice changes, and keeps the sheet usable after an error", async () => {
    api.assignLoad.mockRejectedValueOnce(new DispatchApiError("clashes", 409, [clash]));
    const { onFailed } = open();
    type("Truck", "t2");
    fireEvent.click(button("Assign"));
    await settle();
    type("Driver", "d3");
    expect(screen.queryByRole("alert")).toBeNull();
    api.assignLoad.mockRejectedValueOnce(new DispatchApiError("No tenant", 403));
    fireEvent.click(button("Assign"));
    await settle();
    expect(screen.getByRole("alert").textContent).toContain("Sign in with a carrier login");
    expect(onFailed).toHaveBeenCalledTimes(2);
    expect(button("Assign").disabled).toBe(false);
  });

  it("locks a delivered load's truck, and won't save an unchanged choice", () => {
    open(load({ status: "delivered" }));
    expect(field("Truck").disabled).toBe(true);
    expect(screen.getByText("Delivered loads keep the truck they ran on.")).toBeTruthy();
    expect(button("Save").disabled).toBe(true);
  });

  it.each([
    ["assigned", true, true],
    ["booked", true, false],
    ["needs_review", true, false],
    ["in_transit", false, false],
    ["paid", false, false],
  ] as const)("%s: unassign %s, in transit %s", (status, unassign, transit) => {
    open(load({ status }));
    expect(screen.queryByRole("button", { name: "Unassign" }) !== null).toBe(unassign);
    expect(screen.queryByRole("button", { name: "Mark in transit" }) !== null).toBe(transit);
  });

  it("always offers a way back to the dates, and says when a newer rate con was not used", () => {
    const item = load({ schedule_hand_fix_kept: ["pickup", "delivery"] });
    const { onFixDates } = open(item);
    expect(screen.getByText(/We kept the pickup and delivery dates you typed/)).toBeTruthy();
    fireEvent.click(button("Change dates"));
    expect(onFixDates).toHaveBeenCalledWith(item);
  });

  it("never shows a load's own truck as none when the truck list was cut short", () => {
    open(load({ truck_id: "t999" }));
    expect(field("Truck").value).toBe("t999");
  });
});

describe("ScheduleSheet", () => {
  function open(item: DispatchLoad = unreadable()) {
    const events = { onSaved: vi.fn(), onFailed: vi.fn(), onCancel: vi.fn() };
    inSheet(<ScheduleSheet load={item} boardTz="America/New_York" {...events} />);
    return events;
  }

  it("shows what the rate con says and saves what was typed, in each stop's zone", async () => {
    const fixed = load({ truck_id: null });
    api.updateSchedule.mockResolvedValue(fixed);
    const { onSaved } = open();
    expect(screen.getByText("Pickup: ASAP")).toBeTruthy();
    fireEvent.click(button("Save dates"));
    expect(screen.getByRole("alert").textContent).toBe("Enter a date and time first.");
    type("Pickup date and time", "2026-12-30T08:00");
    type("Delivery date and time", "2027-01-01T14:00");
    type("Delivery time zone", "America/Denver");
    type("Loaded miles (optional)", "812");
    fireEvent.click(button("Save dates"));
    expect(button("Saving…").disabled).toBe(true);
    await settle();
    expect(api.updateSchedule).toHaveBeenCalledExactlyOnceWith("l9", {
      pickup_start: "2026-12-30T08:00",
      pickup_end: "2026-12-30T08:00",
      pickup_tz: "America/Chicago",
      delivery_start: "2027-01-01T14:00",
      delivery_end: "2027-01-01T14:00",
      delivery_tz: "America/Denver",
      loaded_miles: 812,
    });
    expect(onSaved).toHaveBeenCalledWith("Load LF-0764 saved.", fixed);
  });

  it("won't drop a date typed without its time", () => {
    open();
    type("Loaded miles (optional)", "812");
    // What the browser reports for 12/30/2026 --:--
    Object.defineProperty(field("Pickup date and time"), "validity", { value: { badInput: true } });
    fireEvent.click(button("Save dates"));
    expect(screen.getByRole("alert").textContent).toBe('"Pickup date and time" needs both a date and a time.');
    expect(document.activeElement).toBe(field("Pickup date and time"));
    expect(api.updateSchedule).not.toHaveBeenCalled();
  });

  it("says what's still missing after only one stop is saved", async () => {
    api.updateSchedule.mockResolvedValue(unreadable());
    const { onSaved } = open();
    type("Pickup date and time", "2026-12-30T08:00");
    fireEvent.click(button("Save dates"));
    await settle();
    expect(onSaved.mock.calls[0][0]).toContain("still needs");
  });

  it("keeps what was typed when the server refuses it", async () => {
    api.updateSchedule.mockRejectedValue(new DispatchApiError("Delivery ends before pickup starts.", 422));
    open();
    type("Pickup date and time", "2026-12-30T08:00");
    fireEvent.click(button("Save dates"));
    await settle();
    expect(screen.getByRole("alert").textContent).toBe("Delivery ends before pickup starts.");
    expect(field("Pickup date and time").value).toBe("2026-12-30T08:00");
    expect(button("Save dates").disabled).toBe(false);
  });

  it("catches mistakes before sending, and flags a guessed zone", () => {
    open(load({ pickup: stop({ ...load().pickup, tz_assumed: true }) }));
    expect(screen.getAllByText("We guessed this time zone. Check it.")).toHaveLength(1);
    type("Pickup window ends (optional)", "2026-11-15T08:00");
    fireEvent.click(button("Save dates"));
    expect(screen.getByRole("alert").textContent).toBe("The pickup window ends before it starts.");
    expect(api.updateSchedule).not.toHaveBeenCalled();
  });
});

describe("BlockSheet", () => {
  function open(item: ScheduleBlock | null = null) {
    const events = { onSaved: vi.fn(), onFailed: vi.fn() };
    inSheet(<BlockSheet block={item} board={board()} {...events} />);
    return events;
  }

  it("adds time off for an active driver", async () => {
    api.createBlock.mockResolvedValue(block());
    const { onSaved } = open();
    expect(screen.queryByRole("option", { name: "Old Driver" })).toBeNull();
    fireEvent.click(button("Save"));
    expect(screen.getByRole("alert").textContent).toBe("Time off needs a driver and no truck.");
    type("Driver", "d3");
    fireEvent.click(button("Save"));
    await settle();
    expect(api.createBlock).toHaveBeenCalledExactlyOnceWith({
      kind: "time_off",
      driver_id: "d3",
      truck_id: null,
      starts_at: "2026-11-19T00:00",
      ends_at: "2026-11-20T00:00",
      note: null,
    });
    expect(onSaved).toHaveBeenCalledWith("Time off saved.");
  });

  it("adds shop time for a truck, and checks the end", async () => {
    api.createBlock.mockResolvedValue(block());
    open();
    fireEvent.click(field("Truck in the shop"));
    type("Truck", "t2");
    type("Ends", "");
    fireEvent.click(button("Save"));
    expect(screen.getByRole("alert").textContent).toBe("Enter when it starts and ends.");
    type("Ends", "2026-11-18T00:00");
    fireEvent.click(button("Save"));
    expect(screen.getByRole("alert").textContent).toBe("The end must be after the start.");
    type("Ends", "2026-11-21T00:00");
    fireEvent.click(button("Save"));
    await settle();
    expect(api.createBlock.mock.calls[0][0]).toMatchObject({ kind: "shop", driver_id: null, truck_id: "t2" });
  });

  it("sends only what changed on an edit", async () => {
    api.updateBlock.mockResolvedValue(block());
    open(block({ note: "Family trip" }));
    expect(button("Save").disabled).toBe(true);
    type("Note (optional)", "");
    fireEvent.click(button("Save"));
    await settle();
    expect(api.updateBlock).toHaveBeenCalledExactlyOnceWith("b1", { note: null });
  });

  it("asks before deleting", async () => {
    api.deleteBlock.mockResolvedValue(undefined);
    const { onSaved } = open(block());
    fireEvent.click(button("Delete"));
    expect(api.deleteBlock).not.toHaveBeenCalled();
    fireEvent.click(button("Yes, delete"));
    expect(button("Deleting…").disabled).toBe(true);
    await settle();
    expect(onSaved).toHaveBeenCalledWith("Deleted.");
  });
});
