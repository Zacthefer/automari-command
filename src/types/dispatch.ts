import type { LoadStatus } from "@/types";

// Mirrors freight's app/modules/dispatch/schemas.py and the dispatch parts of loads/schemas.py.
// `*_local` values are "YYYY-MM-DDTHH:MM" on the board's clock; `start`/`end` are ISO UTC.

export type Zoom = "day" | "week" | "month";
export type StopName = "pickup" | "delivery";
export type ApptType = "appointment" | "window" | "fcfs" | "unknown";

export interface StopWindow {
  start: string | null;
  end: string | null;
  start_local: string | null;
  end_local: string | null;
  tz: string | null;
  tz_assumed: boolean;
  appt_type: ApptType;
}

export interface DispatchLoad {
  id: string;
  load_number: string | null;
  status: LoadStatus;
  broker_name: string | null;
  origin: string | null;
  destination: string | null;
  truck_id: string | null;
  driver_id: string | null;
  driver_name: string | null;
  assigned_at: string | null;
  schedule_status: "ok" | "needs_review";
  pickup: StopWindow;
  delivery: StopWindow;
  pickup_at_raw: string | null;
  delivery_at_raw: string | null;
  revenue: number | null;
  loaded_miles: number | null;
  /** Stops where a newer rate con arrived but the dispatcher's typed dates were kept. */
  schedule_hand_fix_kept: StopName[];
}

export interface TruckMoney {
  revenue: number | null;
  revenue_missing: number;
  loaded_days: number;
  shop_days: number;
  off_days: number;
  empty_days: number;
  repair_spend: number;
  loaded_miles: number | null;
  cost_per_mile: number | null;
  est_profit: number | null;
  est_profit_reason: "no_miles" | "no_cpm" | "no_revenue" | null;
}

export interface TruckRow {
  id: string;
  unit_number: string;
  status: string;
  driver: { id: string; name: string } | null;
  money: TruckMoney;
}

export interface ScheduleBlock {
  id: string;
  kind: "time_off" | "shop";
  truck_id: string | null;
  driver_id: string | null;
  starts_at: string;
  ends_at: string;
  start_local: string;
  end_local: string;
  note: string | null;
}

export interface BoardDriver {
  id: string;
  name: string;
  status: string;
  default_truck_id: string | null;
}

/** Both days inclusive. */
export interface BoardRange {
  start: string;
  end: string;
}

export interface DispatchBoard {
  range: BoardRange & { days: number };
  today: string;
  timezone: string;
  timezone_assumed: boolean;
  generated_at: string;
  trucks_truncated: boolean;
  check_dates_truncated: boolean;
  trucks: TruckRow[];
  loads: DispatchLoad[];
  unassigned: DispatchLoad[];
  check_dates: DispatchLoad[];
  blocks: ScheduleBlock[];
  drivers: BoardDriver[];
}

export interface AssignmentClash {
  type: "driver_time_off" | "truck_shop" | "truck_overlap" | "unknown_window";
  message: string;
  block_id: string | null;
  load_id: string | null;
  load_number: string | null;
  starts_at: string | null;
  ends_at: string | null;
}

/** Only the keys sent change. Times without an offset are read in the stop's own zone. */
export interface ScheduleChanges {
  pickup_start?: string;
  pickup_end?: string;
  pickup_tz?: string;
  delivery_start?: string;
  delivery_end?: string;
  delivery_tz?: string;
  loaded_miles?: number | null;
}

export interface NewBlock {
  kind: ScheduleBlock["kind"];
  driver_id: string | null;
  truck_id: string | null;
  starts_at: string;
  ends_at: string;
  note: string | null;
}
export type BlockChanges = Partial<Pick<NewBlock, "starts_at" | "ends_at" | "note">>;
