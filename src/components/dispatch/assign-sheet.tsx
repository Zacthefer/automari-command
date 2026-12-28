import { useState } from "react";
import Link from "next/link";
import { describeStop, formatDollars, loadName, loadRoute } from "@/components/dispatch/board-text";
import { Field, FIELD, SheetError } from "@/components/dispatch/sheet-parts";
import { useSave, type SheetEvents } from "@/components/dispatch/use-save";
import { LoadStatusChip } from "@/components/loads/load-status-chip";
import { Button } from "@/components/ui/button";
import { SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { assignLoad, markInTransit, unassignLoad } from "@/lib/api-dispatch";
import type { DispatchBoard, DispatchLoad } from "@/types/dispatch";

const FINISHED = ["delivered", "invoiced", "paid"];
const CAN_UNASSIGN = ["assigned", "booked", "needs_review"];

interface AssignSheetProps extends SheetEvents {
  load: DispatchLoad;
  board: DispatchBoard;
  onFixDates: (load: DispatchLoad) => void;
}

export function AssignSheet({ load, board, onFixDates, onSaved, onFailed }: AssignSheetProps) {
  const [truckId, setTruckId] = useState(load.truck_id ?? "");
  const [driverId, setDriverId] = useState(load.driver_id ?? "");
  const { saving, error, clashes, run, reset } = useSave<"assign" | "confirm" | "transit" | "unassign">(onFailed);

  const trucks = board.trucks.map((truck) => ({
    id: truck.id,
    label: `Truck ${truck.unit_number}${truck.driver ? ` · ${truck.driver.name}` : ""}${truck.status === "inactive" ? " (inactive)" : ""}`,
  }));
  // A big fleet's list can be cut short: never show a load's own truck as "none"
  if (load.truck_id && !trucks.some((truck) => truck.id === load.truck_id)) {
    trucks.unshift({ id: load.truck_id, label: "Current truck" });
  }
  const drivers = board.drivers.filter((driver) => driver.status === "active" || driver.id === load.driver_id);
  const unread = load.schedule_status === "needs_review";
  const truckLocked = FINISHED.includes(load.status) && load.truck_id !== null;
  const unchanged = truckId === (load.truck_id ?? "") && driverId === (load.driver_id ?? "");

  function chooseTruck(id: string) {
    setTruckId(id);
    setDriverId(board.trucks.find((truck) => truck.id === id)?.driver?.id ?? "");
    reset();
  }

  function assign(confirm: boolean) {
    const unit = board.trucks.find((truck) => truck.id === truckId)?.unit_number;
    run(
      confirm ? "confirm" : "assign",
      () => assignLoad(load.id, { truck_id: truckId, driver_id: driverId || null, confirm }),
      () => onSaved(unit ? `${loadName(load)} assigned to truck ${unit}.` : `${loadName(load)} saved.`)
    );
  }

  return (
    <>
      <SheetHeader className="pr-12">
        <SheetTitle>{loadName(load)}</SheetTitle>
        <SheetDescription>{loadRoute(load)}</SheetDescription>
      </SheetHeader>
      <div className="flex-1 space-y-4 overflow-y-auto px-4">
        <div className="space-y-1.5">
          <LoadStatusChip status={load.status} />
          {unread ? (
            <>
              <p className="break-words">Pickup (as written): {load.pickup_at_raw ?? "blank"}</p>
              <p className="break-words">Delivery (as written): {load.delivery_at_raw ?? "blank"}</p>
            </>
          ) : (
            <>
              <p>Pickup: {describeStop(load.pickup, board.timezone)}</p>
              <p>Delivery: {describeStop(load.delivery, board.timezone)}</p>
            </>
          )}
          <p>Revenue: {formatDollars(load.revenue)}</p>
          {load.schedule_hand_fix_kept.length > 0 ? (
            <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-amber-900">
              A newer rate con came in. We kept the {load.schedule_hand_fix_kept.join(" and ")} dates you typed. Check them
              against the new one.
            </p>
          ) : null}
          <p className="flex gap-4 pt-1">
            <button
              type="button"
              disabled={saving !== null}
              onClick={() => onFixDates(load)}
              className="font-medium text-[var(--brand-link)] hover:underline disabled:opacity-50"
            >
              {unread ? "Fix dates" : "Change dates"}
            </button>
            <Link href={`/loads/${load.id}`} className="font-medium text-[var(--brand-link)] hover:underline">
              Open load
            </Link>
          </p>
        </div>

        <Field
          id="assign-truck"
          label="Truck"
          hint={truckLocked ? "Delivered loads keep the truck they ran on." : undefined}
        >
          <select
            id="assign-truck"
            value={truckId}
            disabled={truckLocked || saving !== null}
            aria-describedby={truckLocked ? "assign-truck-hint" : undefined}
            onChange={(e) => chooseTruck(e.target.value)}
            className={FIELD}
          >
            <option value="">Choose a truck</option>
            {trucks.map((truck) => (
              <option key={truck.id} value={truck.id}>
                {truck.label}
              </option>
            ))}
          </select>
        </Field>
        <Field id="assign-driver" label="Driver">
          <select
            id="assign-driver"
            value={driverId}
            disabled={saving !== null}
            onChange={(e) => {
              setDriverId(e.target.value);
              reset();
            }}
            className={FIELD}
          >
            <option value="">No driver</option>
            {drivers.map((driver) => (
              <option key={driver.id} value={driver.id}>
                {driver.name}
                {driver.status === "active" ? "" : " (inactive)"}
              </option>
            ))}
          </select>
        </Field>

        {error ? <SheetError>{error}</SheetError> : null}
        {clashes.length > 0 || saving === "confirm" ? (
          <div role="alert" className="space-y-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-amber-900">
            <p className="font-medium">This clashes with the schedule</p>
            <ul className="list-disc space-y-1 pl-4">
              {clashes.map((clash, i) => (
                <li key={i}>{clash.message}</li>
              ))}
            </ul>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" disabled={saving !== null} onClick={() => assign(true)}>
                {saving === "confirm" ? "Saving…" : "Assign anyway"}
              </Button>
              <Button size="sm" variant="outline" disabled={saving !== null} onClick={reset}>
                Change truck or driver
              </Button>
            </div>
          </div>
        ) : null}
      </div>

      <SheetFooter>
        <Button disabled={saving !== null || !truckId || unchanged || clashes.length > 0} onClick={() => assign(false)}>
          {saving === "assign" ? "Saving…" : load.truck_id ? "Save" : "Assign"}
        </Button>
        {load.status === "assigned" ? (
          <Button
            variant="outline"
            disabled={saving !== null}
            onClick={() =>
              run("transit", () => markInTransit(load.id), () => onSaved(`${loadName(load)} marked in transit.`))
            }
          >
            {saving === "transit" ? "Saving…" : "Mark in transit"}
          </Button>
        ) : null}
        {load.truck_id && CAN_UNASSIGN.includes(load.status) ? (
          <Button
            variant="ghost"
            disabled={saving !== null}
            onClick={() => run("unassign", () => unassignLoad(load.id), () => onSaved(`${loadName(load)} unassigned.`))}
          >
            {saving === "unassign" ? "Saving…" : "Unassign"}
          </Button>
        ) : null}
      </SheetFooter>
    </>
  );
}
