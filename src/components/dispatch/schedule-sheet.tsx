import { useState, type SubmitEvent } from "react";
import { loadName, loadRoute } from "@/components/dispatch/board-text";
import { DateTimeField, Field, FIELD, halfTyped, SheetError } from "@/components/dispatch/sheet-parts";
import { scheduleChanges, scheduleForm, zoneOptions, type StopForm } from "@/components/dispatch/stop-times";
import { useSave, type SheetEvents } from "@/components/dispatch/use-save";
import { Button } from "@/components/ui/button";
import { SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { updateSchedule } from "@/lib/api-dispatch";
import type { DispatchLoad, StopName } from "@/types/dispatch";

const STOPS: [StopName, string][] = [
  ["pickup", "Pickup"],
  ["delivery", "Delivery"],
];

interface ScheduleSheetProps extends SheetEvents<DispatchLoad> {
  load: DispatchLoad;
  boardTz: string;
  onCancel: () => void;
}

export function ScheduleSheet({ load, boardTz, onSaved, onFailed, onCancel }: ScheduleSheetProps) {
  const [saved] = useState(() => scheduleForm(load, boardTz));
  const [form, setForm] = useState(saved);
  const { saving, error, run, reset, setError } = useSave<"save">(onFailed);
  const zones = zoneOptions([saved.pickup.tz, saved.delivery.tz, boardTz]);
  const unread = load.schedule_status === "needs_review";

  function setStop(stop: StopName, change: Partial<StopForm>) {
    setForm((f) => ({ ...f, [stop]: { ...f[stop], ...change } }));
    reset();
  }

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const unfinished = halfTyped(event.currentTarget);
    if (unfinished) return setError(unfinished);
    const result = scheduleChanges(saved, form);
    if ("problem" in result) return setError(result.problem);
    if (Object.keys(result.changes).length === 0) 
      return setError(unread ? "Enter a date and time first." : "Nothing has changed yet.");
    run("save", () => updateSchedule(load.id, result.changes), (updated) =>
      onSaved(
        updated.schedule_status === "ok"
          ? `${loadName(load)} saved.`
          : `${loadName(load)} saved. It still needs a pickup and a delivery time.`,
        updated
      )
    );
  }

  return (
    <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col gap-4">
      <SheetHeader className="pr-12">
        <SheetTitle>{unread ? "Fix dates" : "Change dates"}</SheetTitle>
        <SheetDescription>
          {loadName(load)} · {loadRoute(load)}
        </SheetDescription>
      </SheetHeader>
      <div className="flex-1 space-y-6 overflow-y-auto px-4">
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 break-words text-amber-900">
          <p className="font-medium">The rate con says:</p>
          <p>Pickup: {load.pickup_at_raw ?? "blank"}</p>
          <p>Delivery: {load.delivery_at_raw ?? "blank"}</p>
        </div>

        {STOPS.map(([stop, name]) => (
          <fieldset key={stop} disabled={saving !== null} className="space-y-3">
            <legend className="mb-3 font-medium">{name}</legend>
            <DateTimeField
              id={`${stop}-start`}
              label={`${name} date and time`}
              value={form[stop].start}
              onChange={(e) => setStop(stop, { start: e.target.value })}
            />
            <DateTimeField
              id={`${stop}-end`}
              label={`${name} window ends (optional)`}
              value={form[stop].end}
              onChange={(e) => setStop(stop, { end: e.target.value })}
            />
            <Field
              id={`${stop}-tz`}
              label={`${name} time zone`}
              hint={load[stop].tz === null || load[stop].tz_assumed ? "We guessed this time zone. Check it." : undefined}
            >
              <select
                id={`${stop}-tz`}
                value={form[stop].tz}
                aria-describedby={load[stop].tz === null || load[stop].tz_assumed ? `${stop}-tz-hint` : undefined}
                onChange={(e) => setStop(stop, { tz: e.target.value })}
                className={FIELD}
              >
                {zones.map((zone) => (
                  <option key={zone.value} value={zone.value}>
                    {zone.label}
                  </option>
                ))}
              </select>
            </Field>
          </fieldset>
        ))}

        <Field id="loaded-miles" label="Loaded miles (optional)" hint="Used for the truck's estimated profit.">
          <input
            id="loaded-miles"
            type="text"
            inputMode="decimal"
            autoComplete="off"
            aria-describedby="loaded-miles-hint"
            disabled={saving !== null}
            value={form.miles}
            onChange={(e) => {
              setForm((f) => ({ ...f, miles: e.target.value }));
              reset();
            }}
            className={FIELD}
          />
        </Field>
      </div>
      <SheetFooter>
        {error ? <SheetError>{error}</SheetError> : null}
        {load.truck_id === null ? <p className="text-xs text-muted-foreground">Next, you pick a truck and driver.</p> : null}
        <Button type="submit" disabled={saving !== null}>
          {saving ? "Saving…" : "Save dates"}
        </Button>
        <Button variant="ghost" disabled={saving !== null} onClick={onCancel}>
          Cancel
        </Button>
      </SheetFooter>
    </form>
  );
}
