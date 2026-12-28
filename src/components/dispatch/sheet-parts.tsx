import type { ComponentProps, ReactNode } from "react";
import { Label } from "@/components/ui/label";

export const FIELD =
  "h-10 w-full min-w-0 rounded-lg border border-input bg-[var(--field)] px-3 text-base text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-60 md:text-sm";

export function Field({ id, label, hint, children }: { id: string; label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint ? (
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function DateTimeField({ id, label, ...props }: { id: string; label: string } & ComponentProps<"input">) {
  return (
    <Field id={id} label={label}>
      <input id={id} type="datetime-local" min="2000-01-01T00:00" max="2100-12-31T23:59" className={FIELD} {...props} />
    </Field>
  );
}

/**
 * A date typed without its time (or the reverse) reads as empty, so without this check it would
 * be dropped silently. Returns what to tell the user, or null when every field is whole.
 */
export function halfTyped(form: HTMLFormElement): string | null {
  const input = [...form.querySelectorAll<HTMLInputElement>('input[type="datetime-local"]')].find(
    (field) => field.validity.badInput
  );
  if (!input) return null;
  input.focus();
  return `"${input.labels?.[0]?.textContent}" needs both a date and a time.`;
}

export function SheetError({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
      {children}
    </p>
  );
}
