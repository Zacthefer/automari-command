import {
  AlertTriangle,
  BadgeCheck,
  CalendarCheck,
  Circle,
  Navigation,
  PackageCheck,
  Receipt,
  Truck,
  type LucideIcon,
} from "lucide-react";
import { addDays } from "@/components/dispatch/board-math";
import { wallClock, zoneName } from "@/components/dispatch/stop-times";
import type { BoardRange, DispatchLoad, ScheduleBlock, StopWindow, TruckMoney, Zoom } from "@/types/dispatch";

export const NO_TENANT_TEXT = "Dispatch shows a carrier's own trucks. Sign in with a carrier login.";

const utc = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-US", { timeZone: "UTC", ...options });
const DAY = utc({ weekday: "short", month: "short", day: "numeric" });
const FULL_DAY = utc({ weekday: "short", month: "short", day: "numeric", year: "numeric" });
const TIME = utc({ hour: "numeric", minute: "2-digit" });
const MONTH_DAY = utc({ month: "short", day: "numeric" });
const MONTH_YEAR = utc({ month: "long", year: "numeric" });

const at = (local: string) => new Date(`${local}:00Z`);
const midnight = (day: string) => at(`${day}T00:00`);
// Newer engines put a narrow no-break space before AM/PM
const time = (local: string) => TIME.format(at(local)).replace(/\u202f/g, " ");

export function describeWindow(start: string | null, end: string | null): string {
  if (!start) return "no time";
  const startDay = DAY.format(at(start));
  if (end && end > start && start.endsWith("T00:00") && end.endsWith("T00:00")) {
    const lastDay = DAY.format(midnight(addDays(end.slice(0, 10), -1)));
    return lastDay === startDay ? startDay : `${startDay} – ${lastDay}`;
  }
  const from = `${startDay}, ${time(start)}`;
  if (!end || end === start) return from;
  if (end.slice(0, 10) === start.slice(0, 10)) return `${from} – ${time(end)}`;
  return `${from} – ${DAY.format(at(end))}, ${time(end)}`;
}

export function rangeLabel(zoom: Zoom, { start, end }: BoardRange): string {
  if (zoom === "day") return FULL_DAY.format(midnight(start));
  if (zoom === "month") return MONTH_YEAR.format(midnight(start));
  const [from, to] = [MONTH_DAY.format(midnight(start)), MONTH_DAY.format(midnight(end))];
  const [startYear, endYear] = [start.slice(0, 4), end.slice(0, 4)];
  if (startYear !== endYear) return `${from}, ${startYear} – ${to}, ${endYear}`;
  if (start.slice(0, 7) === end.slice(0, 7)) return `${from}–${Number(end.slice(8))}, ${endYear}`;
  return `${from} – ${to}, ${endYear}`;
}

export function dayHeader(zoom: Zoom, day: string): { top: string; bottom: string } {
  const weekday = utc({ weekday: zoom === "month" ? "narrow" : "short" }).format(midnight(day));
  return { top: weekday, bottom: zoom === "month" ? String(Number(day.slice(8))) : MONTH_DAY.format(midnight(day)) };
}

export const HOUR_LABELS = Array.from({ length: 24 }, (_, h) => `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}`);

const wholeDollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const cents = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
export function formatDollars(amount: number | null): string {
  if (amount === null) return "—";
  return (Math.round(amount * 100) % 100 === 0 ? wholeDollars : cents).format(amount);
}

interface StatusMeta {
  label: string;
  icon: LucideIcon;
  className: string;
}
const STATUS: Record<string, StatusMeta> = {
  needs_review: { label: "Needs review", icon: AlertTriangle, className: "border-amber-500 bg-amber-50 text-amber-900" },
  booked: {
    label: "Booked",
    icon: CalendarCheck,
    className: "border-[var(--brand-cyan)] bg-[var(--brand-cyan-dim)] text-[var(--brand-link)]",
  },
  assigned: { label: "Assigned", icon: Truck, className: "border-sky-500 bg-sky-50 text-sky-900" },
  in_transit: { label: "In transit", icon: Navigation, className: "border-indigo-500 bg-indigo-50 text-indigo-900" },
  delivered: { label: "Delivered", icon: PackageCheck, className: "border-violet-500 bg-violet-50 text-violet-900" },
  invoiced: { label: "Invoiced", icon: Receipt, className: "border-slate-400 bg-slate-100 text-slate-800" },
  paid: { label: "Paid", icon: BadgeCheck, className: "border-emerald-500 bg-emerald-50 text-emerald-900" },
};
export function statusMeta(status: string): StatusMeta {
  return STATUS[status] ?? { label: status, icon: Circle, className: "border-slate-400 bg-slate-100 text-slate-800" };
}

export const loadName = (load: DispatchLoad) => `Load ${load.load_number ?? "without a number"}`;
export const loadRoute = (load: DispatchLoad) => `${load.origin ?? "Unknown"} → ${load.destination ?? "Unknown"}`;

/**
 * A stop's time on its own clock, as the rate con and the driver have it. The zone is named
 * when it isn't the board's, since the board itself is drawn on the carrier's clock.
 */
export function describeStop(stop: StopWindow, boardTz: string): string {
  const tz = stop.tz ?? boardTz;
  const text = describeWindow(wallClock(stop.start, tz) || null, wallClock(stop.end, tz) || null);
  return stop.start && tz !== boardTz ? `${text} (${zoneName(tz)})` : text;
}

interface Position {
  lane: number;
  laneCount: number;
  clippedStart: boolean;
  clippedEnd: boolean;
}
const laneText = ({ lane, laneCount }: Position) => `lane ${lane + 1} of ${laneCount}`;
const clipText = ({ clippedStart, clippedEnd }: Position) => [
  clippedStart && "Starts before this view.",
  clippedEnd && "Continues after this view.",
];
const sentences = (parts: (string | false)[]) => parts.filter(Boolean).join(" ");

export function loadAriaLabel(load: DispatchLoad, position: Position, rowDriverId: string | null, boardTz: string): string {
  return sentences([
    `${loadName(load)}, ${statusMeta(load.status).label}, ${laneText(position)}.`,
    `Pickup ${describeStop(load.pickup, boardTz)}.`,
    `Delivery ${describeStop(load.delivery, boardTz)}.`,
    (load.origin !== null || load.destination !== null) &&
      `${load.origin ?? "Unknown"} to ${load.destination ?? "unknown"}.`,
    load.driver_id !== rowDriverId && load.driver_name !== null && `Driver ${load.driver_name}.`,
    ...clipText(position),
    (load.pickup.tz_assumed || load.delivery.tz_assumed) && "Time zone assumed.",
  ]);
}

/** `subject` is the driver's name for time off, the unit number for shop time. */
export function blockAriaLabel(block: ScheduleBlock, position: Position, subject: string): string {
  return sentences([
    `${block.kind === "shop" ? `Shop time, truck ${subject}` : `Time off, ${subject}`}, ${laneText(position)}.`,
    `${describeWindow(block.start_local, block.end_local)}.`,
    ...clipText(position),
  ]);
}

export function profitReasonText({ est_profit_reason: reason, revenue_missing: missing }: TruckMoney): string {
  if (reason === "no_miles") return "No estimate: a load is missing its loaded miles.";
  if (reason === "no_cpm")
    return "No estimate: this truck has no cost per mile yet. Add its trips and expenses in Cost Per Mile.";
  if (missing === 1) return "No estimate: 1 load here has no approved rate con.";
  if (missing > 1) return `No estimate: ${missing} loads here have no approved rate con.`;
  return "No estimate: no loads deliver in this view.";
}

/** Off days are listed only when there are some, so the days always add up to the range. */
export function daysText(money: TruckMoney): { short: string; spoken: string } {
  const parts: [string, number][] = [
    ["Loaded", money.loaded_days],
    ["Empty", money.empty_days],
    ["Shop", money.shop_days],
  ];
  if (money.off_days > 0) parts.push(["Off", money.off_days]);
  const spoken = parts.map(([name, n]) => `${name.toLowerCase()} ${n} ${n === 1 ? "day" : "days"}`).join(", ");
  return {
    short: parts.map(([name, n]) => `${name} ${n}d`).join(" · "),
    spoken: spoken[0].toUpperCase() + spoken.slice(1),
  };
}
