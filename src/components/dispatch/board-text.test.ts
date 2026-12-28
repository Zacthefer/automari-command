import { describe, expect, it } from "vitest";
import {
  blockAriaLabel,
  daysText,
  describeStop,
  describeWindow,
  formatDollars,
  HOUR_LABELS,
  loadAriaLabel,
  profitReasonText,
  rangeLabel,
  statusMeta,
} from "./board-text";
import { block, load, money, stop } from "./fixtures";

describe("describeWindow", () => {
  it.each([
    [null, null, "no time"],
    ["2026-11-16T00:00", "2026-11-17T00:00", "Mon, Nov 16"],
    ["2026-11-16T00:00", "2026-11-18T00:00", "Mon, Nov 16 – Tue, Nov 17"],
    ["2026-11-16T08:00", null, "Mon, Nov 16, 8:00 AM"],
    ["2026-11-16T08:00", "2026-11-16T08:00", "Mon, Nov 16, 8:00 AM"],
    ["2026-11-16T08:00", "2026-11-16T12:00", "Mon, Nov 16, 8:00 AM – 12:00 PM"],
    ["2026-11-16T08:00", "2026-11-17T18:00", "Mon, Nov 16, 8:00 AM – Tue, Nov 17, 6:00 PM"],
  ])("%s to %s", (start, end, expected) => expect(describeWindow(start, end)).toBe(expected));
});

describe("rangeLabel", () => {
  it.each([
    ["day", "2026-11-19", "2026-11-19", "Thu, Nov 19, 2026"],
    ["week", "2026-11-16", "2026-11-22", "Nov 16–22, 2026"],
    ["week", "2026-11-30", "2026-12-06", "Nov 30 – Dec 6, 2026"],
    ["week", "2026-12-28", "2027-01-03", "Dec 28, 2026 – Jan 3, 2027"],
    ["month", "2026-11-01", "2026-11-30", "November 2026"],
  ] as const)("%s %s", (zoom, start, end, expected) => expect(rangeLabel(zoom, { start, end })).toBe(expected));
});

const TZ = "America/New_York";

describe("describeStop", () => {
  it("shows the time as typed, naming the zone when it isn't the board's", () => {
    expect(describeStop(load().pickup, TZ)).toBe("Mon, Nov 16, 7:00 AM (Central)");
    expect(describeStop(load().pickup, "America/Chicago")).toBe("Mon, Nov 16, 7:00 AM");
    expect(describeStop(load().delivery, TZ)).toBe("Wed, Nov 18");
    expect(describeStop(stop({ tz: "America/Chicago" }), TZ)).toBe("no time");
  });
});

describe("labels for screen readers", () => {
  const position = { lane: 0, laneCount: 2, clippedStart: false, clippedEnd: true };
  it("describes a load", () => {
    expect(loadAriaLabel(load(), position, "d1", TZ)).toBe(
      "Load LD-88123, Assigned, lane 1 of 2. Pickup Mon, Nov 16, 7:00 AM (Central). Delivery Wed, Nov 18. Dallas, TX to Atlanta, GA. Continues after this view."
    );
  });
  it("adds a different driver and an assumed zone, and skips an unknown route", () => {
    const odd = load({ load_number: null, origin: null, destination: null, pickup: stop({ tz_assumed: true }) });
    expect(loadAriaLabel(odd, { ...position, clippedEnd: false }, "d2", TZ)).toBe(
      "Load without a number, Assigned, lane 1 of 2. Pickup no time. Delivery Wed, Nov 18. Driver Marcus Johnson. Time zone assumed."
    );
  });
  it("describes time off and shop time, never the note", () => {
    const at = { lane: 1, laneCount: 2, clippedStart: true, clippedEnd: false };
    expect(blockAriaLabel(block({ note: "private" }), at, "Marcus Johnson")).toBe(
      "Time off, Marcus Johnson, lane 2 of 2. Fri, Nov 20. Starts before this view."
    );
    expect(blockAriaLabel(block({ kind: "shop" }), at, "1042")).toContain("Shop time, truck 1042, lane 2 of 2.");
  });
});

describe("money", () => {
  it("formats dollars", () => {
    expect([4600, 2288.88, -123.45, 0, null].map(formatDollars)).toEqual(["$4,600", "$2,288.88", "-$123.45", "$0", "—"]);
  });
  it("says why there is no estimate", () => {
    const reason = (est_profit_reason: "no_miles" | "no_cpm" | "no_revenue", revenue_missing = 0) =>
      profitReasonText(money({ est_profit: null, est_profit_reason, revenue_missing }));
    expect(reason("no_miles")).toBe("No estimate: a load is missing its loaded miles.");
    expect(reason("no_cpm")).toContain("no cost per mile yet");
    expect(reason("no_revenue")).toBe("No estimate: no loads deliver in this view.");
    expect(reason("no_revenue", 1)).toBe("No estimate: 1 load here has no approved rate con.");
    expect(reason("no_revenue", 2)).toBe("No estimate: 2 loads here have no approved rate con.");
  });
  it("lists off days only when there are some", () => {
    expect(daysText(money())).toEqual({
      short: "Loaded 4d · Empty 2d · Shop 1d",
      spoken: "Loaded 4 days, empty 2 days, shop 1 day",
    });
    expect(daysText(money({ off_days: 2, empty_days: 0 })).short).toBe("Loaded 4d · Empty 0d · Shop 1d · Off 2d");
  });
});

it("labels hours and unknown statuses", () => {
  expect([HOUR_LABELS[0], HOUR_LABELS[1], HOUR_LABELS[12], HOUR_LABELS[23]]).toEqual(["12 AM", "1 AM", "12 PM", "11 PM"]);
  expect(statusMeta("mystery").label).toBe("mystery");
});
