import { useCallback, useEffect, useState } from "react";
import { loadPageData, peekPageData, type PageSource } from "@/lib/page-cache";

interface State<T> {
  source: PageSource<T> | null;
  data: T | undefined;
  loading: boolean;
  error: string | null;
}

function start<T>(source: PageSource<T> | null, previous?: T): State<T> {
  const data = (source ? peekPageData(source) : undefined) ?? previous;
  return { source, data, loading: source !== null && data === undefined, error: null };
}

/**
 * A page's data: the last known data right away if there is any, then the server's answer.
 * `loading` is true only when there is nothing to show. `source` must keep its identity between
 * renders (a module constant or useMemo). `keepPrevious` leaves the old rows up while a new
 * source loads.
 */
export function usePageData<T>(source: PageSource<T> | null, { keepPrevious = false } = {}) {
  const [state, setState] = useState<State<T>>(() => start(source));
  const [attempt, setAttempt] = useState(0);

  if (state.source !== source) setState(start(source, keepPrevious ? state.data : undefined));

  useEffect(() => {
    if (!source) return;
    let current = true;
    loadPageData(source).then(
      (data) => {
        if (current) setState({ source, data, loading: false, error: null });
      },
      (err) => {
        if (current)
          setState((s) => ({ ...s, loading: false, error: err instanceof Error ? err.message : "Failed to load" }));
      }
    );
    return () => {
      current = false;
    };
  }, [source, attempt]);

  /** Asks the server again. With `showLoading`, the page goes back to its loading state meanwhile. */
  const reload = useCallback(({ showLoading = false } = {}) => {
    // Without a source nothing would ever finish loading
    if (showLoading) setState((s) => ({ ...s, loading: s.source !== null }));
    setAttempt((n) => n + 1);
  }, []);

  return { data: state.data, loading: state.loading, error: state.error, reload };
}
