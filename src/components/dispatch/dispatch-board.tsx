import { useLayoutEffect, useMemo, useRef, type CSSProperties } from "react";
import { assignLanes, columnCount, placeBlock, rangeDays, type LaneItem, type Placement } from "@/components/dispatch/board-math";
import { dayHeader, HOUR_LABELS, rangeLabel } from "@/components/dispatch/board-text";
import { LoadBlock, TimeBlock } from "@/components/dispatch/load-block";
import { MoneyCell } from "@/components/dispatch/money-cell";
import { cn } from "@/lib/utils";
import type { DispatchBoard as Board, DispatchLoad, ScheduleBlock, TruckRow, Zoom } from "@/types/dispatch";

const COLUMN_MIN: Record<Zoom, number> = { day: 12, week: 72, month: 36 };
const DAY_VIEW_OPENS_AT = 6 * 4; // 6 AM, in quarter hours
const PERIOD: Record<Zoom, string> = { day: "This day", week: "This week", month: "This month" };
const ROW = "grid grid-cols-[var(--truck-w)_repeat(var(--cols),minmax(var(--col-min),1fr))_var(--money-w)]";

type RowItem = LaneItem & Placement & ({ load: DispatchLoad } | { block: ScheduleBlock });

function rowItems(truck: TruckRow, board: Board, zoom: Zoom): RowItem[] {
  const items: RowItem[] = [];
  for (const load of board.loads) {
    if (load.truck_id !== truck.id) continue;
    const { pickup, delivery } = load;
    const start = pickup.start_local;
    const end = delivery.end_local ?? delivery.start_local ?? pickup.end_local ?? start;
    const placement = placeBlock(start, end, board.range, zoom);
    if (placement) items.push({ id: load.id, kind: "load", load, ...placement });
  }
  for (const block of board.blocks) {
    const mine = block.kind === "shop" ? block.truck_id === truck.id : truck.driver?.id === block.driver_id;
    const placement = mine ? placeBlock(block.start_local, block.end_local, board.range, zoom) : null;
    if (placement) items.push({ id: block.id, kind: block.kind, block, ...placement });
  }
  return items;
}

interface DispatchBoardProps {
  board: Board;
  zoom: Zoom;
  busy: boolean;
  onOpenLoad: (load: DispatchLoad) => void;
  onOpenBlock: (block: ScheduleBlock) => void;
}

export function DispatchBoard({ board, zoom, busy, onOpenLoad, onOpenBlock }: DispatchBoardProps) {
  const label = rangeLabel(zoom, board.range);
  const columns = columnCount(zoom, board.range);
  const days = rangeDays(board.range);
  const today = zoom === "day" ? -1 : days.indexOf(board.today);
  const rows = useMemo(
    () => board.trucks.map((truck) => ({ truck, ...assignLanes(rowItems(truck, board, zoom)) })),
    [board, zoom]
  );

  // Opens where the work is: today in a month, 6 AM in a day. A refresh leaves the scroll alone.
  const frame = useRef<HTMLDivElement>(null);
  const firstColumn = zoom === "day" ? DAY_VIEW_OPENS_AT : Math.max(today - 2, 0);
  useLayoutEffect(() => {
    const box = frame.current;
    const header = box?.querySelector<HTMLElement>('[data-slot="board-header"]');
    if (!box || !header) return;
    const pinned = (header.firstElementChild as HTMLElement).offsetWidth + (header.lastElementChild as HTMLElement).offsetWidth;
    box.scrollLeft = ((header.offsetWidth - pinned) / columns) * firstColumn;
  }, [zoom, board.range.start, columns, firstColumn]);

  const gridLines = zoom === "day" ? 24 : columns;

  return (
    <section aria-labelledby="dispatch-board-heading" className="overflow-hidden rounded-2xl border bg-card">
      <h2 id="dispatch-board-heading" className="sr-only">
        Board, {label}
      </h2>
      <div
        ref={frame}
        data-slot="board-frame"
        role="group"
        tabIndex={0}
        aria-label={`Dispatch board, ${label}`}
        aria-busy={busy}
        className={cn(
          "relative max-h-[calc(100dvh-16rem)] min-h-[320px] overflow-auto outline-none [--money-w:172px] [--truck-w:112px] focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-inset sm:[--truck-w:148px]",
          busy && "opacity-60"
        )}
        style={{ "--cols": columns, "--col-min": `${COLUMN_MIN[zoom]}px` } as CSSProperties}
      >
        <div style={{ minWidth: "calc(var(--truck-w) + var(--cols) * var(--col-min) + var(--money-w))" }}>
          <div
            data-slot="board-header"
            className={cn(ROW, "sticky top-0 z-30 h-12 items-center border-b bg-card text-xs text-muted-foreground")}
          >
            <span className="sticky left-0 z-40 flex h-full items-center bg-card px-3">Truck</span>
            {zoom === "day"
              ? HOUR_LABELS.map((hour) => (
                  <span key={hour} className="col-span-4 px-1 whitespace-nowrap">
                    {hour}
                  </span>
                ))
              : days.map((day, i) => {
                  const { top, bottom } = dayHeader(zoom, day);
                  return (
                    <span
                      key={day}
                      aria-current={i === today ? "date" : undefined}
                      className={cn(
                        "leading-tight",
                        zoom === "month" ? "text-center" : "px-1.5",
                        i === today && "font-medium text-[var(--brand-link)]"
                      )}
                    >
                      <span className="block">{top}</span>
                      <span className="block">{bottom}</span>
                    </span>
                  );
                })}
            <span className="z-40 flex h-full items-center bg-card px-3 lg:sticky lg:right-0">{PERIOD[zoom]}</span>
          </div>

          {rows.map(({ truck, placed, laneCount }) => (
            <div
              key={truck.id}
              data-slot="truck-row"
              className={cn(ROW, "relative gap-y-1 border-b last:border-b-0")}
              // The outer tracks center the lanes when the money cell makes the row taller
              style={{ gridTemplateRows: `minmax(4px, 1fr) repeat(${laneCount}, 32px) minmax(4px, 1fr)` }}
            >
              <div
                data-slot="truck-cell"
                className="sticky left-0 z-20 flex min-w-0 flex-col justify-center border-r bg-card px-3 py-2 text-sm"
                style={{ gridColumn: 1, gridRow: "1 / -1" }}
              >
                <span className="truncate font-medium">Truck {truck.unit_number}</span>
                <span className="truncate text-xs text-muted-foreground">
                  {truck.driver?.name ?? "No driver"}
                  {truck.status === "inactive" ? " · Inactive" : ""}
                </span>
              </div>
              <div
                aria-hidden
                className="pointer-events-none absolute inset-y-0 right-[var(--money-w)] left-[var(--truck-w)]"
                style={{
                  backgroundImage: "linear-gradient(to right, var(--border) 1px, transparent 1px)",
                  backgroundSize: `calc(100% / ${gridLines}) 100%`,
                }}
              />
              {today >= 0 ? (
                <div
                  aria-hidden
                  className="bg-[var(--brand-cyan-dim)]"
                  style={{ gridColumn: today + 2, gridRow: "1 / -1" }}
                />
              ) : null}
              {placed.map(({ item, lane }) => {
                const position = { ...item, lane, laneCount };
                return "load" in item ? (
                  <LoadBlock
                    key={item.id}
                    load={item.load}
                    position={position}
                    rowDriverId={truck.driver?.id ?? null}
                    boardTz={board.timezone}
                    onOpen={onOpenLoad}
                  />
                ) : (
                  <TimeBlock
                    key={item.id}
                    block={item.block}
                    position={position}
                    subject={item.block.kind === "shop" ? truck.unit_number : (truck.driver?.name ?? "Driver")}
                    onOpen={onOpenBlock}
                  />
                );
              })}
              <MoneyCell money={truck.money} />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
