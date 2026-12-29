import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { User } from "@/types";
import { UndoCountdownButton } from "@/components/ui/undo-countdown-button";
import { sendInvoice } from "./api";
import { AuthProvider, useAuth } from "./auth";

const person = (id: string, name: string): User => ({
  id, name, email: `${id}@example.com`, role: "carrier", tenant_id: `tenant-${id}`, tenant_name: null,
  is_active: true, created_at: "2026-12-01T12:00:00Z",
});
const X = person("user-x", "Xavier Example");
const Y = person("user-y", "Yara Example");

const tokenFor = (user: User, issued: number) =>
  `header.${Buffer.from(JSON.stringify({ sub: user.id, issued })).toString("base64url")}.signature`;
const signIn = (user: User, issued = 1) => localStorage.setItem("automari_token", tokenFor(user, issued));

interface Navigation {
  /** "push" adds a history entry, "replace" doesn't. */
  how: "push" | "replace";
  to: string;
  /** Whether the browser would have asked "Leave site?". */
  blocked: boolean;
}
let navigations: Navigation[];
const reload = vi.fn();
const send = vi.fn();
const replaced = (to: string): Navigation => ({ how: "replace", to, blocked: false });

/** True if something on the page would make the browser ask before leaving. */
function leaveIsGuarded() {
  const leave = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(leave);
  return leave.defaultPrevented;
}
const navigate = (how: Navigation["how"], to: string) => navigations.push({ how, to, blocked: leaveIsGuarded() });
/** Every request waits here until the test answers it. */
let asked: ((r: Response) => void)[];
/** Every name the provider has handed to the page, one per render. */
let rendered: string[];

function Page() {
  const { user, loading, error } = useAuth();
  rendered.push(user?.name ?? "");
  if (loading) return <p>Loading</p>;
  return (
    <>
      <p>{user ? `Signed in: ${user.name}` : `Signed out: ${error}`}</p>
      <input aria-label="Draft" />
      <UndoCountdownButton label="Send" onCommit={send} />
    </>
  );
}

beforeEach(() => {
  navigations = [];
  asked = [];
  rendered = [];
  vi.stubGlobal("location", {
    set href(to: string) {
      navigate("push", to);
    },
    replace: (to: string) => navigate("replace", to),
    reload,
  });
  vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>((resolve) => asked.push(resolve))));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  reload.mockReset();
  send.mockReset();
  localStorage.clear();
  sessionStorage.clear();
});

const open = () => render(<AuthProvider><Page /></AuthProvider>);
async function answer(i: number, body: unknown, status = 200) {
  await act(async () => {
    asked[i](new Response(JSON.stringify(body), { status }));
    await new Promise((r) => setTimeout(r, 0));
  });
}
async function openAs(user: User) {
  signIn(user);
  const view = open();
  await answer(0, user);
  expect(screen.getByText(`Signed in: ${user.name}`)).toBeTruthy();
  return view;
}
/** What the browser sends this tab when another tab changes storage. */
const otherTab = (key: string | null = "automari_token") =>
  act(() => void window.dispatchEvent(new StorageEvent("storage", { key })));
const pageShow = (persisted = false) =>
  act(() => void window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted })));
const expectLoading = () => {
  expect(screen.getByText("Loading")).toBeTruthy();
  expect(screen.queryByLabelText("Draft")).toBeNull();
};

it("never shows the previous user after a switch in another tab", async () => {
  sessionStorage.setItem("automari_user", JSON.stringify(X));
  signIn(Y);
  open();
  expectLoading();
  await answer(0, Y);
  expect(screen.getByText(`Signed in: ${Y.name}`)).toBeTruthy();
  expect(rendered).not.toContain(X.name);
});

it("an account switch in another tab reloads this one", async () => {
  await openAs(X);
  signIn(Y);
  otherTab("something_else");
  expect(navigations).toEqual([]);

  otherTab();
  expectLoading();
  expect(navigations).toEqual([replaced("/dashboard")]);
});

it.each([
  ["the token is removed", () => localStorage.removeItem("automari_token"), "automari_token"],
  ["storage is cleared", () => localStorage.clear(), null],
])("a sign-out in another tab signs this one out: %s", async (_name, signOut, key) => {
  await openAs(X);
  signOut();
  otherTab(key);
  expectLoading();
  expect(navigations).toEqual([replaced("/login")]);
});

it("signing in again as the same user changes nothing", async () => {
  await openAs(X);
  fireEvent.change(screen.getByLabelText("Draft"), { target: { value: "half typed" } });
  signIn(X, 2);
  otherTab();
  expect(navigations).toEqual([]);
  expect((screen.getByLabelText("Draft") as HTMLInputElement).value).toBe("half typed");
  expect(screen.getByText(`Signed in: ${X.name}`)).toBeTruthy();
});

it("catches a missed switch when the tab wakes: visibilitychange", async () => {
  const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
  await openAs(X);
  signIn(Y);
  act(() => void document.dispatchEvent(new Event("visibilitychange")));
  expect(navigations).toEqual([]);

  visibility.mockReturnValue("visible");
  act(() => void document.dispatchEvent(new Event("visibilitychange")));
  expectLoading();
  expect(navigations).toEqual([replaced("/dashboard")]);
});

it("catches a missed switch when the tab wakes: pageshow", async () => {
  await openAs(X);
  signIn(Y);
  pageShow();
  expectLoading();
  expect(navigations).toEqual([replaced("/dashboard")]);
});

it.each([
  ["it succeeds", X, 200],
  ["it fails", { error: "boom" }, 500],
])("drops a profile answer from before the switch: %s", async (_name, body, status) => {
  signIn(X);
  open();
  signIn(Y);
  otherTab();
  await answer(0, body, status);
  expectLoading();
  expect(rendered).not.toContain(X.name);
  expect(sessionStorage.getItem("automari_user")).toBeNull();
});

it("does nothing in a tab that loaded without a sign-in", () => {
  open();
  signIn(Y);
  otherTab();
  expect(screen.getByText("Signed out: null")).toBeTruthy();
  expect(navigations).toEqual([]);
});

it("stops listening once it is gone", async () => {
  const view = await openAs(X);
  view.unmount();
  signIn(Y);
  otherTab();
  pageShow(true);
  act(() => void document.dispatchEvent(new Event("visibilitychange")));
  expect(navigations).toEqual([]);
});

it.each([
  // After a switch the server refuses the send (not their invoice); after a sign-out there is no token
  ["switch", () => signIn(Y), 404, ["/dashboard"]],
  ["sign-out", () => localStorage.removeItem("automari_token"), 401, ["/login", "/login"]],
])("a pending send doesn't get in the way of following a %s", async (_name, change, refusal, visits) => {
  send.mockImplementation(() => sendInvoice("i1"));
  await openAs(X);
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  expect(leaveIsGuarded()).toBe(true);

  change();
  await act(async () => void window.dispatchEvent(new StorageEvent("storage", { key: "automari_token" })));
  expect(navigations).toEqual([replaced(visits[0])]);
  // The countdown button's own rule still holds: unmounting it commits
  expect(send).toHaveBeenCalledTimes(1);

  await answer(1, {}, refusal);
  expect(navigations).toEqual(visits.map(replaced));
});

it("Back to a page that was given up loads it again once the same user is back", async () => {
  await openAs(X);
  localStorage.removeItem("automari_token");
  otherTab();
  signIn(X, 2);
  pageShow(true);
  expect(reload).toHaveBeenCalledTimes(1);
});

it("Back after an expired sign-in never stays on the loading screen", async () => {
  signIn(X);
  open();
  await answer(0, {}, 401);
  expectLoading();

  signIn(X, 2);
  pageShow(true);
  expect(reload).toHaveBeenCalledTimes(1);
});

it("Back after an expired sign-in goes to sign-in without adding a history entry", async () => {
  signIn(X);
  open();
  await answer(0, {}, 401);
  navigations = [];

  pageShow(true);
  expect(navigations).toEqual([replaced("/login")]);
  expect(reload).not.toHaveBeenCalled();
});

it("Back to a page that was never given up leaves it alone", async () => {
  await openAs(X);
  pageShow(true);
  expect(reload).not.toHaveBeenCalled();
  expect(navigations).toEqual([]);
  expect(screen.getByText(`Signed in: ${X.name}`)).toBeTruthy();
});
