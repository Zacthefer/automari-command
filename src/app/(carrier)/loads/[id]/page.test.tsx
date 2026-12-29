import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LoadDetail, RateConfirmation } from "@/types";
import LoadDetailPage from "./page";

vi.mock("next/navigation", () => ({ useParams: () => ({ id: "l1" }) }));

// Microseconds and an offset: any parse and re-format would change these
const V1 = "2026-12-29T01:44:16.011266-05:00";
const V2 = "2026-12-29T01:45:02.504913-05:00";
const STALE =
  "This rate con changed after you opened it, so nothing was saved. Check the latest details before you decide.";

function rateCon(over: Partial<RateConfirmation> = {}): RateConfirmation {
  return {
    id: "r1", load_id: "l1", version: 1, status: "review", filename: null, content_type: null, confidence: null,
    field_confidence: null, review_reasons: null, changes: null, revision_reason: null, load_number: "LD-1",
    broker_name: "Broker", broker_email: null, carrier_name: null, origin: "A", destination: "B", pickup_at: null,
    delivery_at: null, equipment_type: null, commodity: null, weight: null, payment_terms: null,
    special_instructions: null, stops: null, linehaul: 2400, fuel_surcharge: null, accessorial_items: [],
    accessorial_total: null, total_rate: 2400, approved_at: null, created_at: "2026-12-29T01:00:00-05:00",
    updated_at: V1, ...over,
  };
}

/** What the second person saved while this page was open. */
const corrected = () => rateCon({ linehaul: 2000, total_rate: 2000, updated_at: V2 });

function loadWith(rateCons: RateConfirmation[], over: Partial<LoadDetail> = {}): LoadDetail {
  return {
    id: "l1", load_number: "LD-1", status: "needs_review", broker_name: "Broker", origin: "A", destination: "B",
    pickup_at: null, delivery_at: null, invoice_id: null, payment_path: null, payment_status: "not_ready",
    submitted_at: null, paid_at: null, current_total: null, original_total: null, missing: [],
    created_at: "2026-12-29T01:00:00-05:00", broker_email: null, carrier_name: null, equipment_type: null,
    commodity: null, weight: null, payment_terms: null, special_instructions: null, stops: null,
    payment_provider: null, payment_external_ref: null, payment_note: null, payment_status_at: null, due_at: null,
    aging_days: null, pipeline: [],
    packet: { load_id: "l1", complete: true, missing: [], documents: [], total_amount: null },
    rate_confirmations: rateCons, documents: [], events: [], ...over,
  };
}

type Reply = () => Response | Promise<Response>;
const json = (body: unknown, status = 200): Reply => () => new Response(JSON.stringify(body), { status });
const conflict = json({ error: STALE }, 409);
const saved = json(rateCon());

const fetchMock = vi.fn();
let loads: Reply[] = [];
let saves: Reply[] = [];

/** Each GET of the load and each save takes the next reply; the last one repeats. */
function serve(nextLoads: Reply[], nextSaves: Reply[] = [saved]) {
  loads = nextLoads;
  saves = nextSaves;
}

const calls = () =>
  (fetchMock.mock.calls as [string, RequestInit][]).map(([url, init]) => ({
    method: init.method ?? "GET",
    path: url.replace(/^https?:\/\/[^/]+/, ""),
    body: init.body ? JSON.parse(init.body as string) : undefined,
  }));
const sent = () => calls().filter((c) => c.method !== "GET");
const fetches = () => calls().filter((c) => c.method === "GET").length;

const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;
const card = (version: number) => screen.getByText(`v${version}`).closest("div.rounded-lg") as HTMLElement;

const buttonIn = (version: number, name: string) =>
  within(card(version)).getByRole("button", { name }) as HTMLButtonElement;

/** A reply that arrives when the test says so. */
function held() {
  let resolve!: (response: Response) => void;
  const response = new Promise<Response>((r) => (resolve = r));
  return { reply: () => response, arrive: async (reply: Reply) => resolve(await reply()) };
}

/** Lets the page apply whatever it has queued, before checking that something did not happen. */
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));

/** Rate cons that aren't approved start closed. */
async function open(version = 1) {
  fireEvent.click(await screen.findByText(`v${version}`));
}

beforeEach(() => {
  fetchMock.mockImplementation(async (_url: string, init: RequestInit) => {
    const queue = init.method ? saves : loads;
    return (queue.length > 1 ? queue.shift()! : queue[0])();
  });
  vi.stubGlobal("fetch", fetchMock);
  localStorage.setItem("automari_token", "login-token");
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  fetchMock.mockReset();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe("approve and reject", () => {
  it.each([
    ["Approve", { method: "PATCH", path: "/api/loads/rate-cons/r2", body: { approve: true, expected_updated_at: V2 } }],
    ["Reject", { method: "POST", path: "/api/loads/rate-cons/r2/reject", body: { expected_updated_at: V2 } }],
  ])("sends back exactly the updated_at it was given (%s)", async (name, request) => {
    serve([json(loadWith([rateCon(), rateCon({ id: "r2", version: 2, updated_at: V2 })]))]);
    render(<LoadDetailPage />);
    await open(2);

    fireEvent.click(button(name));

    await waitFor(() => expect(fetches()).toBe(2));
    expect(sent()).toEqual([request]);
  });

  it("leaves the version out when the server sent none", async () => {
    serve([json(loadWith([rateCon({ updated_at: undefined })]))]);
    render(<LoadDetailPage />);
    await open();

    fireEvent.click(button("Approve"));
    await waitFor(() => expect(fetches()).toBe(2));
    await waitFor(() => expect(button("Reject").disabled).toBe(false));
    fireEvent.click(button("Reject"));
    await waitFor(() => expect(fetches()).toBe(3));

    expect(sent().map((c) => c.body)).toEqual([{ approve: true }, {}]);
  });
});

describe("the reload after a save", () => {
  it.each(["Approve", "Reject"])("keeps the buttons off until it ends (%s)", async (name) => {
    const reload = held();
    serve([json(loadWith([rateCon()])), reload.reply]);
    render(<LoadDetailPage />);
    await open();

    fireEvent.click(button(name));
    await waitFor(() => expect(fetches()).toBe(2));
    await settle();

    expect(button("Approve").disabled).toBe(true);
    expect(button("Reject").disabled).toBe(true);
    await reload.arrive(json(loadWith([rateCon()])));
    await waitFor(() => expect(button("Approve").disabled).toBe(false));
  });

  it("can't put old values over a later conflict's values", async () => {
    const second = (over: Partial<RateConfirmation> = {}) => loadWith([rateCon(), rateCon({ id: "r2", version: 2, ...over })]);
    const newer = second({ linehaul: 2000, total_rate: 2000, updated_at: V2 });
    const reload = held();
    serve([json(second()), reload.reply, json(newer)], [saved, conflict]);
    render(<LoadDetailPage />);
    await open(1);
    await open(2);
    fireEvent.click(buttonIn(1, "Approve"));
    await waitFor(() => expect(fetches()).toBe(2));
    await settle();

    // Try the second one while the first reload is still on its way, with values from before the change
    fireEvent.click(buttonIn(2, "Approve"));
    await settle();
    await reload.arrive(json(second()));
    await waitFor(() => expect(buttonIn(2, "Approve").disabled).toBe(false));
    await settle();

    // Never "check the latest details" above values older than the ones that were refused
    const oldValuesShown = within(card(2)).queryAllByText("$2,400.00").length > 0;
    expect(screen.queryByRole("alert") !== null && oldValuesShown).toBe(false);
    expect(sent()).toHaveLength(1);

    fireEvent.click(buttonIn(2, "Approve"));
    await screen.findByRole("alert");
    expect(within(card(2)).getAllByText("$2,000.00")).toHaveLength(2);
  });

  it("gives the buttons back if it fails, with the error at the top", async () => {
    serve([json(loadWith([rateCon()])), json({ error: "Something broke" }, 500)]);
    render(<LoadDetailPage />);
    await open();

    fireEvent.click(button("Approve"));

    const shown = await screen.findByText("Something broke");
    expect(card(1).contains(shown)).toBe(false);
    await waitFor(() => expect(button("Approve").disabled).toBe(false));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(within(card(1)).getAllByText("$2,400.00")).toHaveLength(2);
  });
});

// A load can be ready to submit on its approved rate con while a newer one waits for review
describe("submit for payment next to a rate con in review", () => {
  const ready = { payment_status: "ready_to_submit" as const };
  const submitted = { payment_status: "submitted" as const };
  const submits = () => sent().filter((c) => c.path === "/api/loads/l1/submit");

  function startCountdown() {
    fireEvent.click(button("Submit for Payment"));
    fireEvent.click(button("Email packet to broker"));
  }

  it("can still be undone while a rate con is being saved and reloaded", async () => {
    const save = held();
    const reload = held();
    serve([json(loadWith([rateCon()], ready)), reload.reply], [save.reply]);
    render(<LoadDetailPage />);
    await open();
    startCountdown();
    const undo = () => screen.getByRole("button", { name: /Undo submit/ }) as HTMLButtonElement;

    fireEvent.click(button("Approve"));
    expect(undo().disabled).toBe(false);
    await save.arrive(saved);
    await waitFor(() => expect(fetches()).toBe(2));
    await settle();
    expect(undo().disabled).toBe(false);

    fireEvent.click(undo());

    // Undone, and a new one can't be started until the reload ends
    expect(button("Email packet to broker").disabled).toBe(true);
    await reload.arrive(json(loadWith([rateCon()], ready)));
    await waitFor(() => expect(button("Email packet to broker").disabled).toBe(false));
    expect(submits()).toHaveLength(0);
  });

  it("a countdown that commits keeps a message that arrived after it started", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    serve(
      [json(loadWith([rateCon()], ready)), json(loadWith([corrected()], ready))],
      [conflict, json(loadWith([corrected()], submitted))],
    );
    render(<LoadDetailPage />);
    await open();
    startCountdown();
    fireEvent.click(button("Approve"));
    await screen.findByRole("alert");

    await act(() => vi.advanceTimersByTimeAsync(5000));
    await waitFor(() => expect(submits()).toHaveLength(1));
    await settle();

    expect(screen.getByRole("alert").textContent).toBe(STALE);
  });

  it("pressing submit clears a message already shown", async () => {
    serve([json(loadWith([rateCon()], ready)), json(loadWith([corrected()], ready))], [conflict]);
    render(<LoadDetailPage />);
    await open();
    fireEvent.click(button("Approve"));
    await screen.findByRole("alert");

    startCountdown();

    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Undo submit/ }));
    expect(submits()).toHaveLength(0);
  });
});

describe("when the rate con changed after you opened it", () => {
  it.each(["Approve", "Reject"])("a conflict shows the latest details and never approves by itself (%s)", async (name) => {
    let arrive!: (response: Response) => void;
    const slow: Reply = () => new Promise((resolve) => (arrive = resolve));
    serve([json(loadWith([rateCon()])), slow], [conflict]);
    render(<LoadDetailPage />);
    await open();

    fireEvent.click(button(name));
    await waitFor(() => expect(fetches()).toBe(2));

    // Still waiting for the latest details: nothing to decide on yet
    expect(button("Approve").disabled).toBe(true);
    expect(button("Reject").disabled).toBe(true);
    expect(screen.queryByRole("alert")).toBeNull();

    arrive(await json(loadWith([corrected()]))());

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(STALE);
    expect(card(1).contains(alert)).toBe(true);
    expect(within(card(1)).getAllByText("$2,000.00")).toHaveLength(2); // header total and linehaul
    expect(within(card(1)).queryByText("$2,400.00")).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(alert));
    expect(button("Approve").disabled).toBe(false);
    expect(button("Reject").disabled).toBe(false);
    expect(sent()).toHaveLength(1);
  });

  it("approving after a conflict uses the new version", async () => {
    serve([json(loadWith([rateCon()])), json(loadWith([corrected()]))], [conflict, saved]);
    render(<LoadDetailPage />);
    await open();
    fireEvent.click(button("Approve"));
    await screen.findByRole("alert");

    fireEvent.click(button("Approve"));

    await waitFor(() => expect(fetches()).toBe(3));
    expect(sent().map((c) => c.body.expected_updated_at)).toEqual([V1, V2]);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("says so when the latest details can't be loaded", async () => {
    serve([json(loadWith([rateCon()])), json({ error: "Server error" }, 500)], [conflict]);
    render(<LoadDetailPage />);
    await open();

    fireEvent.click(button("Approve"));

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(`${STALE} Couldn't load the latest details. Reload the page.`);
    expect(card(1).contains(alert)).toBe(true);
    expect(within(card(1)).getAllByText("$2,400.00")).toHaveLength(2);
    expect(button("Approve").disabled).toBe(false);
    expect(sent()).toHaveLength(1);
  });

  it("a rate con that moved away still gets its message", async () => {
    serve([json(loadWith([rateCon()])), json(loadWith([]))], [conflict]);
    render(<LoadDetailPage />);
    await open();

    fireEvent.click(button("Approve"));

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(STALE);
    expect(screen.getByText("No rate confirmations yet.")).toBeTruthy();
    // At the top of the page: ahead of the first card
    expect(alert.compareDocumentPosition(screen.getByText("Load Details")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(alert));
  });

  it("typed payment details survive a conflict", async () => {
    const submitted = { payment_status: "submitted" as const };
    serve(
      [json(loadWith([rateCon()], submitted)), json(loadWith([corrected()], submitted))],
      [conflict, json(loadWith([corrected()], submitted))],
    );
    render(<LoadDetailPage />);
    await open();
    fireEvent.click(button("Update Payment"));
    const reference = () => screen.getByLabelText("Reference (optional)") as HTMLInputElement;
    const note = () => screen.getByLabelText("Note (optional)") as HTMLInputElement;
    fireEvent.change(reference(), { target: { value: "CHK-10" } });
    fireEvent.change(note(), { target: { value: "half a no" } });

    fireEvent.click(button("Approve"));
    await screen.findByRole("alert");

    expect(reference().value).toBe("CHK-10");
    expect(note().value).toBe("half a no");

    // The next action of any kind clears the message
    fireEvent.click(button("Update"));
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  });
});

it.each<[string, Reply, string]>([
  ["a 422", json({ detail: [{ loc: ["body", "approve"], msg: "Input is not valid" }] }, 422), "body,approve Input is not valid"],
  ["a 500", json({ error: "Something broke" }, 500), "Something broke"],
  ["no network", () => Promise.reject(new TypeError("Failed to fetch")), "Failed to fetch"],
])("other errors behave as before: %s", async (_name, reply, message) => {
  serve([json(loadWith([rateCon()]))], [reply]);
  render(<LoadDetailPage />);
  await open();

  fireEvent.click(button("Approve"));

  const shown = await screen.findByText(message);
  expect(card(1).contains(shown)).toBe(false);
  expect(shown.compareDocumentPosition(screen.getByText("Load Details")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(screen.queryByRole("alert")).toBeNull();
  await waitFor(() => expect(button("Approve").disabled).toBe(false));
  expect(fetches()).toBe(1);
});
