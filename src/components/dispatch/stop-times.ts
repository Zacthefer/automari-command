import type { DispatchLoad, ScheduleChanges, StopName, StopWindow } from "@/types/dispatch";

// The "Fix dates" form works in each stop's own time zone, unlike the board, which shows
// everything on the carrier's clock.

const US_ZONES: [string, string][] = [
  ["America/New_York", "Eastern"],
  ["America/Chicago", "Central"],
  ["America/Denver", "Mountain"],
  ["America/Phoenix", "Arizona"],
  ["America/Los_Angeles", "Pacific"],
  ["America/Anchorage", "Alaska"],
  ["Pacific/Honolulu", "Hawaii"],
];

const US_NAMES = new Map(US_ZONES);
/** "Central" for America/Chicago; the city for zones outside the usual list. */
export function zoneName(tz: string): string {
  return US_NAMES.get(tz) ?? tz.split("/").pop()!.replace(/_/g, " ");
}

/** The usual US zones, plus any others in use (America/Detroit, say). */
export function zoneOptions(inUse: (string | null)[]): { value: string; label: string }[] {
  const extra = [...new Set(inUse)].filter((name): name is string => name !== null && !US_NAMES.has(name));
  return [...US_NAMES.keys(), ...extra].map((value) => ({ value, label: zoneName(value) }));
}

/** ISO instant -> "YYYY-MM-DDTHH:MM" on that zone's clock. */
export function wallClock(iso: string | null, tz: string): string {
  if (!iso) return "";
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(new Date(iso));
  const part = (type: string) => parts.find((p) => p.type === type)!.value;
  return `${part("year")}-${part("month")}-${part("day")}T${part("hour")}:${part("minute")}`;
}

export interface StopForm {
  start: string;
  /** Empty means a single time rather than a window. */
  end: string;
  tz: string;
}

export function stopForm(stop: StopWindow, boardTz: string): StopForm {
  const tz = stop.tz ?? boardTz;
  const start = wallClock(stop.start, tz);
  const end = wallClock(stop.end, tz);
  return { start, end: end === start ? "" : end, tz };
}

export interface ScheduleForm {
  pickup: StopForm;
  delivery: StopForm;
  miles: string;
}

export function scheduleForm(load: DispatchLoad, boardTz: string): ScheduleForm {
  return {
    pickup: stopForm(load.pickup, boardTz),
    delivery: stopForm(load.delivery, boardTz),
    miles: load.loaded_miles === null ? "" : String(load.loaded_miles),
  };
}

export type ScheduleResult = { changes: ScheduleChanges } | { problem: string };

const STOPS: [StopName, string][] = [
  ["pickup", "pickup"],
  ["delivery", "delivery"],
];

/**
 * What to send. A stop that changed is sent whole (start, end and zone), so the server never
 * mixes a new time with an old one. An untouched stop isn't sent at all.
 */
export function scheduleChanges(saved: ScheduleForm, form: ScheduleForm): ScheduleResult {
  const changes: ScheduleChanges = {};
  for (const [stop, name] of STOPS) {
    const [before, now] = [saved[stop], form[stop]];
    if (before.start === now.start && before.end === now.end && before.tz === now.tz) continue;
    if (!now.start) {
      // Only a zone was picked: nothing to save until there's a time
      if (!before.start && !now.end) continue;
      return { problem: `Enter the ${name} date and time.` };
    }
    // Plain string comparison works: both are YYYY-MM-DDTHH:MM on the same clock
    if (now.end && now.end < now.start) return { problem: `The ${name} window ends before it starts.` };
    changes[`${stop}_start`] = now.start;
    changes[`${stop}_end`] = now.end || now.start;
    changes[`${stop}_tz`] = now.tz;
  }
  const miles = form.miles.trim();
  if (miles !== saved.miles) {
    const value = miles === "" ? null : Number(miles);
    if (value !== null && !(value > 0 && value <= 6000)) return { problem: "Loaded miles must be between 1 and 6,000." };
    changes.loaded_miles = value;
  }
  return { changes };
}
