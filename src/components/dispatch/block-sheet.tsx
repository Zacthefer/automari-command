import { useState, type SubmitEvent } from "react";
import { addDays } from "@/components/dispatch/board-math";
import { DateTimeField, Field, FIELD, halfTyped, SheetError } from "@/components/dispatch/sheet-parts";
import { driverNameOf } from "@/components/dispatch/side-panel";
import { useSave, type SheetEvents } from "@/components/dispatch/use-save";
import { Button } from "@/components/ui/button";
import { SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { createBlock, deleteBlock, updateBlock } from "@/lib/api-dispatch";
import type { BlockChanges, DispatchBoard, ScheduleBlock } from "@/types/dispatch";

const KINDS: [ScheduleBlock["kind"], string][] = [
  ["time_off", "Driver time off"],
  ["shop", "Truck in the shop"],
];

interface BlockSheetProps extends SheetEvents {
  /** Null to add a new one. */
  block: ScheduleBlock | null;
  board: DispatchBoard;
}

export function BlockSheet({ block, board, onSaved, onFailed }: BlockSheetProps) {
  const [kind, setKind] = useState<ScheduleBlock["kind"]>(block?.kind ?? "time_off");
  const [subject, setSubject] = useState("");
  const [starts, setStarts] = useState(block?.start_local ?? `${board.today}T00:00`);
  const [ends, setEnds] = useState(block?.end_local ?? `${addDays(board.today, 1)}T00:00`);
  const [note, setNote] = useState(block?.note ?? "");
  const [confirming, setConfirming] = useState(false);
  const { saving, error, run, reset, setError } = useSave<"save" | "delete">(onFailed);

  const shop = kind === "shop";
  const changes: BlockChanges = {};
  if (block) {
    if (starts !== block.start_local) changes.starts_at = starts;
    if (ends !== block.end_local) changes.ends_at = ends;
    if (note.trim() !== (block.note ?? "")) changes.note = note.trim() || null;
  }
  const unchanged = block !== null && Object.keys(changes).length === 0;
  const subjectName = !block
    ? null
    : block.kind === "shop"
      ? `Truck ${board.trucks.find((truck) => truck.id === block.truck_id)?.unit_number ?? ""}`.trim()
      : driverNameOf(board, block.driver_id);
  const options = shop
    ? board.trucks.map((truck) => ({ id: truck.id, name: `Truck ${truck.unit_number}` }))
    : board.drivers.filter((driver) => driver.status === "active");

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const unfinished = halfTyped(event.currentTarget);
    if (unfinished) return setError(unfinished);
    if (!starts || !ends) return setError("Enter when it starts and ends.");
    // Same words as the server's own checks
    if (!block && !subject)
      return setError(shop ? "Shop time needs a truck and no driver." : "Time off needs a driver and no truck.");
    if (ends <= starts) return setError("The end must be after the start.");
    run(
      "save",
      () =>
        block
          ? updateBlock(block.id, changes)
          : createBlock({
              kind,
              driver_id: shop ? null : subject,
              truck_id: shop ? subject : null,
              starts_at: starts,
              ends_at: ends,
              note: note.trim() || null,
            }),
      () => onSaved(shop ? "Shop time saved." : "Time off saved.")
    );
  }

  return (
    <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col gap-4">
      <SheetHeader className="pr-12">
        <SheetTitle>{block ? (shop ? "Edit shop time" : "Edit time off") : "Add time off or shop time"}</SheetTitle>
        <SheetDescription>{subjectName ?? "It shows on the board, and we warn you if a load clashes with it."}</SheetDescription>
      </SheetHeader>
      <fieldset disabled={saving !== null} className="min-w-0 flex-1 space-y-4 overflow-y-auto px-4">
        {!block ? (
          <>
            <div role="radiogroup" aria-label="Kind" className="space-y-2">
              {KINDS.map(([value, name]) => (
                <label key={value} className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="block-kind"
                    value={value}
                    checked={kind === value}
                    onChange={() => {
                      setKind(value);
                      setSubject("");
                      reset();
                    }}
                    className="accent-[var(--ring)]"
                  />
                  {name}
                </label>
              ))}
            </div>
            <Field id="block-subject" label={shop ? "Truck" : "Driver"}>
              <select
                id="block-subject"
                value={subject}
                onChange={(e) => {
                  setSubject(e.target.value);
                  reset();
                }}
                className={FIELD}
              >
                <option value="">{shop ? "Choose a truck" : "Choose a driver"}</option>
                {options.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.name}
                  </option>
                ))}
              </select>
            </Field>
          </>
        ) : null}
        <DateTimeField
          id="block-starts"
          label="Starts"
          value={starts}
          onChange={(e) => {
            setStarts(e.target.value);
            reset();
          }}
        />
        <DateTimeField
          id="block-ends"
          label="Ends"
          value={ends}
          onChange={(e) => {
            setEnds(e.target.value);
            reset();
          }}
        />
        <p className="text-xs text-muted-foreground">Times are in your company&apos;s time zone ({board.timezone}).</p>
        <Field id="block-note" label="Note (optional)" hint="Don't enter medical details.">
          <textarea
            id="block-note"
            rows={3}
            maxLength={500}
            aria-describedby="block-note-hint"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className={`${FIELD} h-auto py-2`}
          />
        </Field>
      </fieldset>
      <SheetFooter>
        {error ? <SheetError>{error}</SheetError> : null}
        <Button type="submit" disabled={saving !== null || unchanged}>
          {saving === "save" ? "Saving…" : "Save"}
        </Button>
        {block && !confirming ? (
          <Button variant="destructive" disabled={saving !== null} onClick={() => setConfirming(true)}>
            Delete
          </Button>
        ) : null}
        {block && confirming ? (
          <div className="space-y-2">
            <p className="text-sm">{shop ? "Delete this shop time?" : "Delete this time off?"}</p>
            <div className="flex gap-2">
              <Button
                variant="destructive"
                disabled={saving !== null}
                onClick={() => run("delete", () => deleteBlock(block.id), () => onSaved("Deleted."))}
              >
                {saving === "delete" ? "Deleting…" : "Yes, delete"}
              </Button>
              <Button variant="outline" disabled={saving !== null} onClick={() => setConfirming(false)}>
                Keep it
              </Button>
            </div>
          </div>
        ) : null}
      </SheetFooter>
    </form>
  );
}
