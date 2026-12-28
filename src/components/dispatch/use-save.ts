import { useState } from "react";
import { NO_TENANT_TEXT } from "@/components/dispatch/board-text";
import { DispatchApiError } from "@/lib/api-dispatch";
import type { AssignmentClash } from "@/types/dispatch";

/** What a sheet tells the page. */
export interface SheetEvents<Result = void> {
  onSaved: (message: string, result: Result) => void;
  /** Lets the page show the error if the sheet was closed before the answer came. */
  onFailed: (message: string) => void;
}

/** One save at a time. The board changes only after the server says yes. */
export function useSave<Action extends string>(onFailed: (message: string) => void) {
  const [saving, setSaving] = useState<Action | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [clashes, setClashes] = useState<AssignmentClash[]>([]);

  function reset() {
    setError(null);
    setClashes([]);
  }

  async function run<T>(action: Action, call: () => Promise<T>, done: (result: T) => void) {
    setSaving(action);
    reset();
    let result: T;
    try {
      result = await call();
    } catch (err) {
      setSaving(null);
      const known = err instanceof DispatchApiError ? err : null;
      if (known?.status === 401) return; // Already on the way to the sign-in page
      const message =
        known?.status === 403 ? NO_TENANT_TEXT : (known?.message ?? "Something went wrong. Try again in a minute.");
      if (known?.clashes.length) setClashes(known.clashes);
      else setError(message);
      onFailed(message);
      return;
    }
    done(result);
  }

  return { saving, error, clashes, run, reset, setError };
}
