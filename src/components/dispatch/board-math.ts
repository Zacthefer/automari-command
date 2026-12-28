import type { BoardRange, Zoom } from "@/types/dispatch";

// Board dates are plain "YYYY-MM-DD" and "YYYY-MM-DDTHH:MM" strings on the carrier's clock.
// They are read as if they were UTC, so the browser's own time zone and daylight saving
// never move a column.

const DAY_MS = 86_400_000;
const QUARTER_MINUTES = 15;
const DAY_COLUMNS = 96;

export interface BoardView {
  zoom: Zoom;
  /** A day inside the range; null until the server says what today is. */
  anchor: string | null;
}

export interface Placement {
  /** 0-based, end exclusive. */
  colStart: number;
  colEnd: number;
  clippedStart: boolean;
  clippedEnd: boolean;
}

export interface LaneItem {
  id: string;
  kind: "shop" | "time_off" | "load";
  colStart: number;
  colEnd: number;
}

const dayMs = (day: string) => Date.parse(`${day}T00:00:00Z`);
const toDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export function addDays(day: string, days: number): string {
  return toDay(dayMs(day) + days * DAY_MS);
}

export function rangeFor(zoom: Zoom, anchor: string): BoardRange {
  if (zoom === "day") return { start: anchor, end: anchor };
  const date = new Date(dayMs(anchor));
  if (zoom === "week") {
    const start = addDays(anchor, -((date.getUTCDay() + 6) % 7)); // Monday first
    return { start, end: addDays(start, 6) };
  }
  const [year, month] = [date.getUTCFullYear(), date.getUTCMonth()];
  return { start: toDay(Date.UTC(year, month, 1)), end: toDay(Date.UTC(year, month + 1, 0)) };
}

export function shiftAnchor(zoom: Zoom, anchor: string, direction: 1 | -1): string {
  if (zoom === "day") return addDays(anchor, direction);
  if (zoom === "week") return addDays(anchor, 7 * direction);
  const date = new Date(dayMs(anchor));
  return toDay(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + direction, 1));
}

const inYears = (day: string) => day >= "2000-01-01" && day <= "2100-12-31";

/** The server only accepts the years 2000 to 2100. */
export function canShift(zoom: Zoom, anchor: string, direction: 1 | -1): boolean {
  const { start, end } = rangeFor(zoom, shiftAnchor(zoom, anchor, direction));
  return inYears(start) && inYears(end);
}

/** Switching zoom keeps today in view if it is showing, else stays on the first day shown. */
export function zoomSwitchAnchor(range: BoardRange, today: string): string {
  return today >= range.start && today <= range.end ? today : range.start;
}

export function parseViewParams(params: { get(name: string): string | null }): BoardView {
  const zoom = params.get("zoom");
  const date = params.get("date") ?? "";
  const real = /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(dayMs(date)) && toDay(dayMs(date)) === date;
  return {
    zoom: zoom === "day" || zoom === "month" ? zoom : "week",
    anchor: real && inYears(date) ? date : null,
  };
}

export function rangeDays(range: BoardRange): string[] {
  const count = Math.round((dayMs(range.end) - dayMs(range.start)) / DAY_MS) + 1;
  return Array.from({ length: count }, (_, i) => addDays(range.start, i));
}

export function columnCount(zoom: Zoom, range: BoardRange): number {
  return zoom === "day" ? DAY_COLUMNS : rangeDays(range).length;
}

/** Where a block sits, at least one column wide. Null when it is outside the range. */
export function placeBlock(
  startLocal: string | null,
  endLocal: string | null,
  range: BoardRange,
  zoom: Zoom
): Placement | null {
  if (!startLocal) return null;
  const columns = columnCount(zoom, range);
  const unit = zoom === "day" ? QUARTER_MINUTES : 1440;
  const minutes = (local: string) => (Date.parse(`${local}:00Z`) - dayMs(range.start)) / 60_000;
  const from = minutes(startLocal);
  const to = Math.max(from, minutes(endLocal ?? startLocal));
  if (Number.isNaN(from) || Number.isNaN(to)) return null;
  const first = Math.floor(from / unit);
  const last = Math.max(Math.ceil(to / unit), first + 1);
  if (last <= 0 || first >= columns) return null;
  return {
    colStart: Math.max(first, 0),
    colEnd: Math.min(last, columns),
    clippedStart: from < 0,
    clippedEnd: to > columns * unit,
  };
}

const KIND_RANK = { shop: 0, time_off: 1, load: 2 };

/** Stacks overlapping blocks. Items come back in reading order: by column, then lane. */
export function assignLanes<T extends LaneItem>(items: T[]): { placed: { item: T; lane: number }[]; laneCount: number } {
  const sorted = [...items].sort(
    (a, b) =>
      a.colStart - b.colStart ||
      KIND_RANK[a.kind] - KIND_RANK[b.kind] ||
      b.colEnd - b.colStart - (a.colEnd - a.colStart) ||
      (a.id < b.id ? -1 : 1)
  );
  const laneEnds: number[] = [];
  const placed = sorted.map((item) => {
    const free = laneEnds.findIndex((end) => end <= item.colStart);
    const lane = free === -1 ? laneEnds.length : free;
    laneEnds[lane] = item.colEnd;
    return { item, lane };
  });
  placed.sort((a, b) => a.item.colStart - b.item.colStart || a.lane - b.lane);
  return { placed, laneCount: Math.max(1, laneEnds.length) };
}
