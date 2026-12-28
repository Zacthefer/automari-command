import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  assignLanes,
  canShift,
  columnCount,
  parseViewParams,
  placeBlock,
  rangeFor,
  shiftAnchor,
  zoomSwitchAnchor,
  type LaneItem,
} from "./board-math";

const savedTz = process.env.TZ;
beforeAll(() => {
  process.env.TZ = "America/New_York";
});
afterAll(() => {
  process.env.TZ = savedTz;
});

const WEEK = { start: "2026-11-16", end: "2026-11-22" };

describe("ranges", () => {
  it("finds the day, Monday week and full month", () => {
    expect(rangeFor("day", "2026-11-19")).toEqual({ start: "2026-11-19", end: "2026-11-19" });
    expect(rangeFor("week", "2026-11-19")).toEqual(WEEK);
    expect(rangeFor("week", "2026-11-22")).toEqual(WEEK); // Sunday ends the week
    expect(rangeFor("week", "2026-11-16")).toEqual(WEEK);
    expect(rangeFor("month", "2028-02-10")).toEqual({ start: "2028-02-01", end: "2028-02-29" });
  });

  it("moves by day, week and month", () => {
    expect(shiftAnchor("day", "2026-12-31", 1)).toBe("2027-01-01");
    expect(shiftAnchor("week", "2026-11-19", -1)).toBe("2026-11-12");
    expect(shiftAnchor("month", "2027-01-31", 1)).toBe("2027-02-01");
    expect(shiftAnchor("month", "2027-01-31", -1)).toBe("2026-12-01");
  });

  it("stays in the years the server accepts", () => {
    expect(canShift("month", "2100-12-05", 1)).toBe(false);
    expect(canShift("day", "2000-01-01", -1)).toBe(false);
    expect(canShift("week", "2026-11-19", 1)).toBe(true);
  });

  it("keeps today in view when the zoom changes, else the first day shown", () => {
    expect(zoomSwitchAnchor(WEEK, "2026-11-19")).toBe("2026-11-19");
    expect(zoomSwitchAnchor(WEEK, "2026-12-01")).toBe("2026-11-16");
  });
});

describe("parseViewParams", () => {
  const parse = (query: string) => parseViewParams(new URLSearchParams(query));
  it.each([
    ["", { zoom: "week", anchor: null }],
    ["zoom=year&date=2026-11-19", { zoom: "week", anchor: "2026-11-19" }],
    ["date=2026-02-30", { zoom: "week", anchor: null }],
    ["date=2026-13-01", { zoom: "week", anchor: null }],
    ["date=1999-12-31", { zoom: "week", anchor: null }],
    ["date=2026-11-19&zoom=day", { zoom: "day", anchor: "2026-11-19" }],
  ])("reads %s", (query, expected) => expect(parse(query)).toEqual(expected));
});

describe("placeBlock", () => {
  it("fills every day a load touches", () => {
    expect(placeBlock("2026-11-16T08:00", "2026-11-18T10:00", WEEK, "week")).toEqual({
      colStart: 0,
      colEnd: 3,
      clippedStart: false,
      clippedEnd: false,
    });
  });

  it("treats a midnight end as the end of the day before", () => {
    expect(placeBlock("2026-11-20T00:00", "2026-11-21T00:00", WEEK, "week")).toMatchObject({ colStart: 4, colEnd: 5 });
  });

  it("clips at both edges", () => {
    expect(placeBlock("2026-11-10T08:00", "2026-11-30T08:00", WEEK, "week")).toEqual({
      colStart: 0,
      colEnd: 7,
      clippedStart: true,
      clippedEnd: true,
    });
  });

  it("is null outside the range, touching its edge, or without a time", () => {
    expect(placeBlock("2026-11-10T08:00", "2026-11-16T00:00", WEEK, "week")).toBeNull();
    expect(placeBlock("2026-11-23T00:00", null, WEEK, "week")).toBeNull();
    expect(placeBlock(null, null, WEEK, "week")).toBeNull();
  });

  it("gives a single moment one column, and an end before the start one column", () => {
    const day = { start: "2026-11-19", end: "2026-11-19" };
    expect(columnCount("day", day)).toBe(96);
    expect(placeBlock("2026-11-19T08:00", "2026-11-19T08:00", day, "day")).toMatchObject({ colStart: 32, colEnd: 33 });
    expect(placeBlock("2026-11-19T08:00", "2026-11-19T07:00", day, "day")).toMatchObject({ colStart: 32, colEnd: 33 });
  });

  it("isn't moved by the browser's daylight saving change", () => {
    const week = { start: "2026-11-01", end: "2026-11-07" }; // US clocks go back on Nov 1
    expect(columnCount("week", week)).toBe(7);
    expect(placeBlock("2026-11-02T00:00", "2026-11-03T00:00", week, "week")).toMatchObject({ colStart: 1, colEnd: 2 });
  });
});

describe("assignLanes", () => {
  const item = (id: string, colStart: number, colEnd: number, kind: LaneItem["kind"] = "load") => ({ id, kind, colStart, colEnd });
  const lanes = (items: LaneItem[]) => {
    const { placed, laneCount } = assignLanes(items);
    return { laneCount, ...Object.fromEntries(placed.map((p) => [p.item.id, p.lane])) };
  };
  it("stacks only what overlaps and reuses free lanes", () => {
    expect(lanes([])).toEqual({ laneCount: 1 });
    expect(lanes([item("a", 0, 2), item("b", 2, 4)])).toEqual({ laneCount: 1, a: 0, b: 0 });
    expect(lanes([item("a", 0, 3), item("b", 2, 5)])).toEqual({ laneCount: 2, a: 0, b: 1 });
    expect(lanes([item("a", 0, 2), item("b", 1, 3), item("c", 2, 4)])).toEqual({ laneCount: 2, a: 0, b: 1, c: 0 });
  });
  it("puts shop time first and doesn't depend on input order", () => {
    const items = [item("load", 0, 1), item("shop", 0, 1, "shop"), item("z", 0, 1), item("off", 0, 1, "time_off")];
    const expected = { laneCount: 4, shop: 0, off: 1, load: 2, z: 3 };
    expect(lanes(items)).toEqual(expected);
    expect(lanes([...items].reverse())).toEqual(expected);
  });
});
