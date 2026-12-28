import type { DispatchBoard, DispatchLoad, ScheduleBlock, StopWindow, TruckMoney, TruckRow } from "@/types/dispatch";

// Example data for the dispatch tests.

export const stop = (over: Partial<StopWindow> = {}): StopWindow => ({
  start: null,
  end: null,
  start_local: null,
  end_local: null,
  tz: null,
  tz_assumed: false,
  appt_type: "unknown",
  ...over,
});

export const load = (over: Partial<DispatchLoad> = {}): DispatchLoad => ({
  id: "l1",
  load_number: "LD-88123",
  status: "assigned",
  broker_name: "Echo",
  origin: "Dallas, TX",
  destination: "Atlanta, GA",
  truck_id: "t1",
  driver_id: "d1",
  driver_name: "Marcus Johnson",
  assigned_at: null,
  schedule_status: "ok",
  pickup: stop({
    start: "2026-11-16T13:00:00Z",
    end: "2026-11-16T13:00:00Z",
    start_local: "2026-11-16T08:00",
    end_local: "2026-11-16T08:00",
    tz: "America/Chicago",
  }),
  delivery: stop({
    start: "2026-11-18T05:00:00Z",
    end: "2026-11-19T05:00:00Z",
    start_local: "2026-11-18T00:00",
    end_local: "2026-11-19T00:00",
    tz: "America/New_York",
  }),
  pickup_at_raw: "2026-11-16T08:00",
  delivery_at_raw: "2026-11-18",
  revenue: 2300,
  loaded_miles: 812,
  schedule_hand_fix_kept: [],
  ...over,
});

export const unreadable = (over: Partial<DispatchLoad> = {}): DispatchLoad =>
  load({
    id: "l9",
    load_number: "LF-0764",
    status: "needs_review",
    truck_id: null,
    driver_id: null,
    driver_name: null,
    schedule_status: "needs_review",
    pickup: stop({ tz: "America/Chicago" }),
    delivery: stop({ tz: "America/New_York" }),
    pickup_at_raw: "ASAP",
    delivery_at_raw: null,
    loaded_miles: null,
    ...over,
  });

export const money = (over: Partial<TruckMoney> = {}): TruckMoney => ({
  revenue: 4600,
  revenue_missing: 0,
  loaded_days: 4,
  shop_days: 1,
  off_days: 0,
  empty_days: 2,
  repair_spend: 0,
  loaded_miles: 1624,
  cost_per_mile: 1.4231,
  est_profit: 2288.88,
  est_profit_reason: null,
  ...over,
});

export const truck = (over: Partial<TruckRow> = {}): TruckRow => ({
  id: "t1",
  unit_number: "1042",
  status: "active",
  driver: { id: "d1", name: "Marcus Johnson" },
  money: money(),
  ...over,
});

export const block = (over: Partial<ScheduleBlock> = {}): ScheduleBlock => ({
  id: "b1",
  kind: "time_off",
  truck_id: null,
  driver_id: "d1",
  starts_at: "2026-11-20T05:00:00Z",
  ends_at: "2026-11-21T05:00:00Z",
  start_local: "2026-11-20T00:00",
  end_local: "2026-11-21T00:00",
  note: null,
  ...over,
});

export const board = (over: Partial<DispatchBoard> = {}): DispatchBoard => ({
  range: { start: "2026-11-16", end: "2026-11-22", days: 7 },
  today: "2026-11-19",
  timezone: "America/New_York",
  timezone_assumed: false,
  generated_at: "2026-11-19T15:00:00Z",
  trucks_truncated: false,
  check_dates_truncated: false,
  trucks: [truck(), truck({ id: "t2", unit_number: "1087", driver: { id: "d2", name: "Angela Rivera" } })],
  loads: [load()],
  unassigned: [],
  check_dates: [],
  blocks: [],
  drivers: [
    { id: "d1", name: "Marcus Johnson", status: "active", default_truck_id: "t1" },
    { id: "d2", name: "Angela Rivera", status: "active", default_truck_id: "t2" },
    { id: "d3", name: "Sam Lee", status: "active", default_truck_id: null },
    { id: "d4", name: "Old Driver", status: "inactive", default_truck_id: null },
  ],
  ...over,
});
