// The last data each page showed, kept in memory so going back to a page is instant.
// Every visit still asks the server again (see use-page-data.ts); this only fills the wait.
//
// Each entry belongs to the sign-in token that fetched it, so one company never sees another's
// data, even if a second tab signs in as someone else. Anything that saves must call
// clearPageCache(); the request helpers in api.ts, api-cpm.ts and api-imports.ts do.

export interface PageSource<T> {
  key: string;
  fetch: () => Promise<T>;
}

export const MAX_AGE_MS = 5 * 60_000;
/** Data this new isn't fetched again: it came from the early fetch when the menu link was hovered. */
export const FRESH_MS = 3_000;

const entries = new Map<string, { token: string; value: unknown; at: number }>();
const inFlight = new Map<string, { token: string; promise: Promise<unknown> }>();
let generation = 0;

function currentToken(): string | null {
  return typeof window === "undefined" ? null : localStorage.getItem("automari_token");
}

function readEntry(key: string, maxAge: number) {
  const entry = entries.get(key);
  if (!entry || entry.token !== currentToken() || Date.now() - entry.at >= maxAge) return undefined;
  return entry;
}

export function peekPageData<T>(source: PageSource<T>): T | undefined {
  return readEntry(source.key, MAX_AGE_MS)?.value as T | undefined;
}

export function loadPageData<T>(source: PageSource<T>): Promise<T> {
  const { key } = source;
  const token = currentToken();
  if (!token) return source.fetch();

  const fresh = readEntry(key, FRESH_MS);
  if (fresh) return Promise.resolve(fresh.value as T);

  const running = inFlight.get(key);
  if (running?.token === token) return running.promise as Promise<T>;

  const startedIn = generation;
  const promise = source
    .fetch()
    .then((value) => {
      // Skip data that was requested before a save or a sign-in change
      if (startedIn === generation && currentToken() === token) entries.set(key, { token, value, at: Date.now() });
      return value;
    })
    .finally(() => {
      if (inFlight.get(key)?.promise === promise) inFlight.delete(key);
    });
  inFlight.set(key, { token, promise });
  return promise;
}

export function clearPageCache(): void {
  generation += 1;
  entries.clear();
  inFlight.clear();
}
