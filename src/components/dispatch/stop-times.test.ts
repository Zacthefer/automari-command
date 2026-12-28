import { describe, expect, it } from "vitest";
import { load, stop, unreadable } from "./fixtures";
import { scheduleChanges, scheduleForm, stopForm, wallClock, zoneOptions } from "./stop-times";

const BOARD_TZ = "America/New_York";

describe("reading saved times", () => {
  it("shows each stop on its own clock, not the board's", () => {
    // 13:00 UTC is 7 AM in Chicago, though the board (Eastern) shows 8 AM
    expect(scheduleForm(load(), BOARD_TZ).pickup).toEqual({ start: "2026-11-16T07:00", end: "", tz: "America/Chicago" });
  });
  it("follows daylight saving", () => {
    expect(wallClock("2026-07-01T13:00:00Z", "America/Chicago")).toBe("2026-07-01T08:00");
    expect(wallClock("2026-07-01T13:00:00Z", "America/Phoenix")).toBe("2026-07-01T06:00");
    expect(wallClock("2026-11-16T05:00:00Z", "America/New_York")).toBe("2026-11-16T00:00");
  });
  it("shows a window's end only when it differs, and falls back to the board's zone", () => {
    expect(stopForm(stop({ start: "2026-11-16T13:00:00Z", end: "2026-11-16T17:00:00Z" }), BOARD_TZ)).toEqual({
      start: "2026-11-16T08:00",
      end: "2026-11-16T12:00",
      tz: BOARD_TZ,
    });
  });
  it("offers the US zones plus any other in use, once", () => {
    const options = zoneOptions(["America/Detroit", "America/Chicago", null, "America/Detroit"]);
    expect(options.map((o) => o.label)).toEqual([
      "Eastern", "Central", "Mountain", "Arizona", "Pacific", "Alaska", "Hawaii", "Detroit",
    ]);
  });
});

describe("scheduleChanges", () => {
  const blank = scheduleForm(unreadable(), BOARD_TZ);
  const saved = scheduleForm(load(), BOARD_TZ);

  it("sends nothing when nothing changed", () => {
    expect(scheduleChanges(saved, saved)).toEqual({ changes: {} });
  });
  it("sends a changed stop whole and leaves the other one alone", () => {
    expect(scheduleChanges(saved, { ...saved, pickup: { ...saved.pickup, start: "2026-11-17T09:00" } })).toEqual({
      changes: { pickup_start: "2026-11-17T09:00", pickup_end: "2026-11-17T09:00", pickup_tz: "America/Chicago" },
    });
  });
  it("sends times with a changed zone", () => {
    expect(scheduleChanges(saved, { ...saved, pickup: { ...saved.pickup, tz: "America/Denver" } })).toEqual({
      changes: { pickup_start: "2026-11-16T07:00", pickup_end: "2026-11-16T07:00", pickup_tz: "America/Denver" },
    });
  });
  it("lets one stop be saved before the other is known", () => {
    const form = { ...blank, pickup: { ...blank.pickup, start: "2026-12-30T08:00", end: "2026-12-30T12:00" } };
    expect(scheduleChanges(blank, form)).toEqual({
      changes: { pickup_start: "2026-12-30T08:00", pickup_end: "2026-12-30T12:00", pickup_tz: "America/Chicago" },
    });
  });
  it("refuses a cleared date, an end without a start, and a backwards window", () => {
    const cleared = { ...saved, delivery: { ...saved.delivery, start: "", end: "" } };
    expect(scheduleChanges(saved, cleared)).toEqual({ problem: "Enter the delivery date and time." });
    const endOnly = { ...blank, pickup: { ...blank.pickup, end: "2026-12-30T12:00" } };
    expect(scheduleChanges(blank, endOnly)).toEqual({ problem: "Enter the pickup date and time." });
    const backwards = { ...blank, pickup: { ...blank.pickup, start: "2026-12-30T12:00", end: "2026-12-30T08:00" } };
    expect(scheduleChanges(blank, backwards)).toEqual({ problem: "The pickup window ends before it starts." });
  });
  it("sends miles only when they change, and clears them", () => {
    expect(scheduleChanges(blank, { ...blank, miles: " 812.5 " })).toEqual({ changes: { loaded_miles: 812.5 } });
    expect(scheduleChanges(saved, { ...saved, miles: "" })).toEqual({ changes: { loaded_miles: null } });
    for (const miles of ["0", "-5", "6001", "abc"])
      expect(scheduleChanges(blank, { ...blank, miles })).toEqual({ problem: "Loaded miles must be between 1 and 6,000." });
  });
});
