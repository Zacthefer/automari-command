import type { ReactNode } from "react";
import { Info } from "lucide-react";
import { describeStop, describeWindow, formatDollars, loadName, loadRoute } from "@/components/dispatch/board-text";
import { Button } from "@/components/ui/button";
import type { DispatchBoard, DispatchLoad, ScheduleBlock } from "@/types/dispatch";

const ITEM =
  "block w-full rounded-lg text-left outline-none hover:underline focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-2";

function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="text-sm font-medium">{title}</h2>
      {note ? <p className="mt-1 text-xs text-muted-foreground">{note}</p> : null}
      <div className="mt-2.5 space-y-2">{children}</div>
    </section>
  );
}

/** Time off for drivers who aren't any row's driver: it has no row to sit on. */
export function otherTimeOff(board: DispatchBoard): ScheduleBlock[] {
  const onBoard = new Set(board.trucks.map((truck) => truck.driver?.id));
  return board.blocks.filter((block) => block.kind === "time_off" && !onBoard.has(block.driver_id ?? undefined));
}

export function driverNameOf(board: DispatchBoard, id: string | null): string {
  return board.drivers.find((driver) => driver.id === id)?.name ?? "Driver";
}

interface SidePanelProps {
  board: DispatchBoard;
  onOpenLoad: (load: DispatchLoad) => void;
  onFixDates: (load: DispatchLoad) => void;
  onOpenBlock: (block: ScheduleBlock) => void;
}

export function SidePanel({ board, onOpenLoad, onFixDates, onOpenBlock }: SidePanelProps) {
  const timeOff = otherTimeOff(board);
  return (
    <aside aria-label="Loads to plan" className="space-y-6 rounded-2xl border bg-card p-4 text-sm">
      <Section title={`Needs a truck (${board.unassigned.length})`}>
        {board.unassigned.length === 0 ? (
          <p className="text-xs text-muted-foreground">Every load in this view is on a truck.</p>
        ) : null}
        {board.unassigned.map((load) => (
          <div key={load.id} className="rounded-xl border p-3">
            <button type="button" data-item-id={load.id} onClick={() => onOpenLoad(load)} className={ITEM}>
              <span className="flex justify-between gap-2 font-medium">
                <span className="truncate">{loadName(load)}</span>
                <span className="shrink-0 tabular-nums">
                  {load.revenue === null ? "No rate con" : formatDollars(load.revenue)}
                </span>
              </span>
              <span className="mt-1 block text-xs text-muted-foreground">{loadRoute(load)}</span>
              <span className="mt-1 block text-xs text-muted-foreground">Pickup {describeStop(load.pickup, board.timezone)}</span>
              <span className="block text-xs text-muted-foreground">Delivery {describeStop(load.delivery, board.timezone)}</span>
            </button>
          </div>
        ))}
      </Section>

      {board.check_dates.length > 0 ? (
        <Section
          title={`Check dates (${board.check_dates.length})`}
          note="These loads' dates couldn't be read, so they aren't on the board."
        >
          {board.check_dates_truncated ? (
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Info aria-hidden className="size-3.5 shrink-0" />
              Showing the newest 200. More need dates checked.
            </p>
          ) : null}
          {board.check_dates.map((load) => (
            <div key={load.id} className="rounded-xl border border-amber-300 bg-amber-50 p-3">
              <button type="button" data-item-id={load.id} onClick={() => onOpenLoad(load)} className={ITEM}>
                <span className="block truncate font-medium">{loadName(load)}</span>
                <span className="mt-1 block text-xs text-subtle-foreground">{loadRoute(load)}</span>
                <span className="mt-1 block text-xs break-words text-amber-900">
                  Pickup (as written): {load.pickup_at_raw ?? "blank"}
                </span>
                <span className="block text-xs break-words text-amber-900">
                  Delivery (as written): {load.delivery_at_raw ?? "blank"}
                </span>
              </button>
              <Button
                size="sm"
                className="mt-2.5"
                aria-label={`Fix dates for ${loadName(load).toLowerCase()}`}
                onClick={() => onFixDates(load)}
              >
                Fix dates
              </Button>
            </div>
          ))}
        </Section>
      ) : null}

      {timeOff.length > 0 ? (
        <Section title={`Other time off (${timeOff.length})`} note="Drivers who aren't the regular driver of a truck here.">
          {timeOff.map((block) => (
            <div key={block.id} className="rounded-xl border p-3">
              <button type="button" data-item-id={block.id} onClick={() => onOpenBlock(block)} className={ITEM}>
                <span className="block font-medium">{driverNameOf(board, block.driver_id)}</span>
                <span className="mt-1 block text-xs text-muted-foreground">
                  {describeWindow(block.start_local, block.end_local)}
                </span>
              </button>
            </div>
          ))}
        </Section>
      ) : null}
    </aside>
  );
}
