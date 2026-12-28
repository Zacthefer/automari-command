import { clearToken, getToken } from "@/lib/api";
import { clearPageCache } from "@/lib/page-cache";
import type {
  AssignmentClash,
  BlockChanges,
  BoardRange,
  DispatchBoard,
  DispatchLoad,
  NewBlock,
  ScheduleBlock,
  ScheduleChanges,
} from "@/types/dispatch";

// Dispatch calls. Kept apart from api.ts because an assignment clash (409) comes with a list
// the dispatcher has to see, and api.ts's ApiError drops the body.

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
const MAX_MESSAGE = 400;
const CLASH_TYPES = ["driver_time_off", "truck_shop", "truck_overlap", "unknown_window"];

interface Options {
  signal?: AbortSignal;
}

export class DispatchApiError extends Error {
  /** HTTP status; null when no response arrived. */
  status: number | null;
  clashes: AssignmentClash[];

  constructor(message: string, status: number | null, clashes: AssignmentClash[] = []) {
    super(message);
    this.name = "DispatchApiError";
    this.status = status;
    this.clashes = clashes;
  }
}

const isText = (value: unknown): value is string => typeof value === "string" && value.trim() !== "";
const textOrNull = (value: unknown) => (typeof value === "string" ? value : null);

function readMessage(body: Record<string, unknown>, status: number): string {
  if (isText(body.error)) return body.error;
  if (isText(body.detail)) return body.detail;
  if (Array.isArray(body.detail)) {
    const lines = body.detail
      .filter((item) => isText(item?.msg))
      .map((item) => {
        const names = Array.isArray(item.loc) ? item.loc.filter((l: unknown) => isText(l) && l !== "body") : [];
        return names.length ? `${names.at(-1)}: ${item.msg}` : item.msg;
      });
    if (lines.length) return lines.join(". ");
  }
  return `Request failed (${status}).`;
}

function readClashes(value: unknown): AssignmentClash[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((c) => CLASH_TYPES.includes(c?.type) && typeof c.message === "string")
    .map((c) => ({
      type: c.type,
      message: c.message,
      block_id: textOrNull(c.block_id),
      load_id: textOrNull(c.load_id),
      load_number: textOrNull(c.load_number),
      starts_at: textOrNull(c.starts_at),
      ends_at: textOrNull(c.ends_at),
    }));
}

async function readError(response: Response): Promise<DispatchApiError> {
  const { status } = response;
  // Fixed wording: these bodies hold internal ids or a proxy's HTML
  if (status === 404) {
    return new DispatchApiError("This was changed or removed. Refresh the board and try again.", status);
  }
  if (status >= 500) return new DispatchApiError("Something went wrong on our side. Try again in a minute.", status);
  let body: Record<string, unknown> = {};
  try {
    const parsed = JSON.parse(await response.text());
    if (parsed && typeof parsed === "object") body = parsed;
  } catch {
    // Not JSON: the generic message below
  }
  const message = readMessage(body, status).slice(0, MAX_MESSAGE);
  return new DispatchApiError(message, status, status === 409 ? readClashes(body.clashes) : []);
}

async function request<T>(path: string, init: { method?: string; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  const token = getToken();
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method: init.method ?? "GET",
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(init.body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: init.signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new DispatchApiError("Couldn't reach Automari. Check your connection and try again.", null);
  }
  if (response.status === 401) {
    clearToken();
    window.location.href = "/login";
    throw new DispatchApiError("Unauthorized", 401);
  }
  if (!response.ok) throw await readError(response);
  return (response.status === 204 ? undefined : await response.json()) as T;
}

/** Anything that saves: other pages must not keep showing what they had before. */
async function save<T>(method: string, path: string, body?: unknown, options: Options = {}): Promise<T> {
  try {
    return await request<T>(path, { method, body, signal: options.signal });
  } finally {
    clearPageCache();
  }
}

const loadPath = (id: string) => `/api/loads/${encodeURIComponent(id)}`;
const blockPath = (id: string) => `/api/dispatch/blocks/${encodeURIComponent(id)}`;

/** No range: the server's current week. */
export function getBoard(range?: BoardRange, options: Options = {}) {
  const query = range ? `?${new URLSearchParams({ start: range.start, end: range.end })}` : "";
  return request<DispatchBoard>(`/api/dispatch/board${query}`, options);
}

export function assignLoad(
  id: string,
  assignment: { truck_id: string; driver_id: string | null; confirm: boolean },
  options?: Options
) {
  return save<DispatchLoad>("PUT", `${loadPath(id)}/assignment`, assignment, options);
}

export function unassignLoad(id: string, options?: Options) {
  return save<DispatchLoad>("DELETE", `${loadPath(id)}/assignment`, undefined, options);
}

export function markInTransit(id: string, options?: Options) {
  return save<DispatchLoad>("POST", `${loadPath(id)}/status`, { status: "in_transit" }, options);
}

export function updateSchedule(id: string, changes: ScheduleChanges, options?: Options) {
  return save<DispatchLoad>("PATCH", `${loadPath(id)}/schedule`, changes, options);
}

export function createBlock(block: NewBlock, options?: Options) {
  return save<ScheduleBlock>("POST", "/api/dispatch/blocks", block, options);
}

export function updateBlock(id: string, changes: BlockChanges, options?: Options) {
  return save<ScheduleBlock>("PATCH", blockPath(id), changes, options);
}

export function deleteBlock(id: string, options?: Options) {
  return save<void>("DELETE", blockPath(id), undefined, options);
}
