import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DispatchBoard as Board, Zoom } from "@/types/dispatch";
import { DispatchBoard } from "./dispatch-board";
import { block, board, load, money, stop, truck, unreadable } from "./fixtures";
import { SidePanel } from "./side-panel";

afterEach(cleanup);

function show(data: Board, zoom: Zoom = "week") {
  const onOpenLoad = vi.fn();
  const onOpenBlock = vi.fn();
  const view = render(<DispatchBoard board={data} zoom={zoom} busy={false} onOpenLoad={onOpenLoad} onOpenBlock={onOpenBlock} />);
  const rows = [...view.container.querySelectorAll<HTMLElement>('[data-slot="truck-row"]')];
  return { ...view, rows, onOpenLoad, onOpenBlock };
}

describe("DispatchBoard", () => {
  it("draws each truck's loads, time off and shop time as buttons", () => {
    const data = board({ blocks: [block(), block({ id: "b2", kind: "shop", driver_id: null, truck_id: "t2" })] });
    const { rows, onOpenLoad, onOpenBlock } = show(data);
    const item = within(rows[0]).getByRole("button", { name: /^Load LD-88123, Assigned, lane 1 of 1\. Pickup Mon, Nov 16, 7:00 AM \(Central\)\./ });
    expect(item.textContent).toContain("LD-88123 · Assigned");
    fireEvent.click(item);
    expect(onOpenLoad).toHaveBeenCalledWith(data.loads[0]);
    fireEvent.click(within(rows[0]).getByRole("button", { name: /^Time off, Marcus Johnson/ }));
    expect(onOpenBlock).toHaveBeenCalledWith(data.blocks[0]);
    expect(within(rows[1]).getByRole("button", { name: /^Shop time, truck 1087/ })).toBeTruthy();
  });

  it("stacks overlapping loads and sizes the row to fit", () => {
    const { rows } = show(board({ loads: [load(), load({ id: "l2", load_number: "LD-2" })] }));
    const buttons = within(rows[0]).getAllByRole("button");
    expect(buttons.map((b) => b.style.gridRow.split(" ")[0])).toEqual(["2", "3"]);
    expect(rows[0].style.gridTemplateRows).toContain("repeat(2, 32px)");
  });

  it("adds no element per day: truck, lines, today, one per block, money", () => {
    const month = { start: "2026-11-01", end: "2026-11-30", days: 30 };
    const { rows } = show(board({ range: month }), "month");
    expect(rows.map((row) => row.childElementCount)).toEqual([5, 4]);
    cleanup();
    expect(show(board({ range: month, today: "2026-12-05" }), "month").rows[1].childElementCount).toBe(3);
  });

  it("marks today, and skips a load that falls outside the view", () => {
    const outside = load({ id: "x", pickup: stop({ start_local: "2026-11-23T00:00" }), delivery: stop() });
    const { container, rows } = show(board({ loads: [outside] }));
    expect(container.querySelector('[aria-current="date"]')?.textContent).toBe("ThuNov 19");
    expect(within(rows[0]).queryByRole("button")).toBeNull();
  });

  it("shows money, off days when there are any, and why a profit is missing", () => {
    const { rows } = show(
      board({
        trucks: [
          truck({ money: money({ off_days: 1, empty_days: 1, repair_spend: 1245 }) }),
          truck({ id: "t2", driver: null, money: money({ revenue: null, revenue_missing: 1, est_profit: null, est_profit_reason: "no_revenue" }) }),
          truck({ id: "t3", money: money({ revenue: 0, est_profit: null, est_profit_reason: "no_revenue" }) }),
        ],
        loads: [],
      })
    );
    expect(rows[0].textContent).toContain("Revenue$4,600Est. profit$2,288.88Loaded 4d · Empty 1d · Shop 1d · Off 1d");
    expect(rows[0].textContent).toContain("$1,245 repairs");
    expect(rows[1].textContent).toContain("1 load without a rate con");
    expect(rows[1].textContent).toContain("No driver");
    expect(within(rows[1]).getByRole("button", { name: "Est. profit unknown. No estimate: 1 load here has no approved rate con." })).toBeTruthy();
    expect(rows[2].textContent).toContain("Revenue$0");
    expect(within(rows[2]).getByRole("button", { name: /no loads deliver in this view/ })).toBeTruthy();
  });
});

describe("SidePanel", () => {
  const panel = (over: Partial<Board>) => {
    const events = { onOpenLoad: vi.fn(), onFixDates: vi.fn(), onOpenBlock: vi.fn() };
    render(<SidePanel board={board(over)} {...events} />);
    return events;
  };

  it("lists loads to fix with what the rate con says, never a guessed day", () => {
    const bad = unreadable();
    const { onOpenLoad, onFixDates } = panel({ check_dates: [bad] });
    expect(screen.getByRole("heading", { name: "Check dates (1)" })).toBeTruthy();
    expect(screen.getByText("Pickup (as written): ASAP")).toBeTruthy();
    expect(screen.getByText("Delivery (as written): blank")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Fix dates for load lf-0764" }));
    expect(onFixDates).toHaveBeenCalledWith(bad);
    expect(onOpenLoad).not.toHaveBeenCalled();
  });

  it("lists time off only for drivers without a row, and hides the section otherwise", () => {
    const { onOpenBlock } = panel({ blocks: [block(), block({ id: "b3", driver_id: "d3" })] });
    expect(screen.getByRole("heading", { name: "Other time off (1)" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Sam Lee/ }));
    expect(onOpenBlock).toHaveBeenCalledWith(expect.objectContaining({ id: "b3" }));
    cleanup();
    panel({ blocks: [block()] });
    expect(screen.queryByText(/Other time off/)).toBeNull();
    expect(screen.queryByText(/Check dates/)).toBeNull();
    expect(screen.getByText("Every load in this view is on a truck.")).toBeTruthy();
  });
});
