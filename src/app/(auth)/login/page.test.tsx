import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import LoginPage from "./page";

vi.mock("next/navigation", () => ({ useRouter: () => ({ prefetch: () => {} }) }));

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
/** How the API answers the next sign-in. */
let signInReply: () => Response | Promise<Response>;
let navigations: string[];

beforeEach(() => {
  navigations = [];
  vi.stubGlobal("location", {
    // next/image resolves its src against this
    get href() {
      return "http://localhost/login";
    },
    set href(to: string) {
      navigations.push(to);
    },
    assign: (to: string) => navigations.push(to),
    replace: (to: string) => navigations.push(to),
  });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => (url.endsWith("/health") ? json(200, {}) : signInReply())),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
  sessionStorage.clear();
});

const email = () => screen.getByLabelText<HTMLInputElement>("Email");
const password = () => screen.getByLabelText<HTMLInputElement>("Password");
const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 0)));
async function open() {
  render(<LoginPage />);
  await settle();
  fireEvent.change(email(), { target: { value: "pat@example.com" } });
  fireEvent.change(password(), { target: { value: "not-the-password" } });
}
async function submit() {
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
  await settle();
}

it.each(["Invalid email or password", "Account is deactivated"])(
  "a 401 shows \"%s\", keeps the email, and clears and focuses the password",
  async (message) => {
    signInReply = () => json(401, { error: message });
    await open();
    await submit();

    expect(navigations).toEqual([]);
    expect(screen.getByRole("alert").textContent).toBe(message);
    expect(email().value).toBe("pat@example.com");
    expect(password().value).toBe("");
    expect(document.activeElement).toBe(password());
  },
);

const connection = "Couldn't reach Automari. Check your connection and try again.";
const ourSide = "Something went wrong on our side. Try again in a minute.";

it.each([
  [
    "too many tries",
    () => json(429, { detail: "Too many requests. Please wait and try again." }),
    "Too many sign-in tries. Wait 15 minutes, then try again.",
  ],
  ["no connection", () => Promise.reject(new TypeError("Failed to fetch")), connection],
  ["a server error", () => json(500, { error: "Internal server error" }), ourSide],
  ["a gateway error page", () => new Response("<html>Bad gateway</html>", { status: 502 }), ourSide],
])("%s: says so and keeps both boxes", async (_name, reply, message) => {
  signInReply = reply;
  await open();
  await submit();

  expect(screen.getByRole("alert").textContent).toBe(message);
  expect(email().value).toBe("pat@example.com");
  expect(password().value).toBe("not-the-password");
  expect(navigations).toEqual([]);
});

it("the 60 s timeout keeps its own message", async () => {
  signInReply = () => Promise.reject(new DOMException("The operation was aborted.", "AbortError"));
  await open();
  await submit();

  expect(
    screen.getByText("Sign-in is taking too long — the server may be waking up. Please try again."),
  ).toBeTruthy();
});

it("the same message twice in a row is a new alert, so it is announced again", async () => {
  signInReply = () => json(429, { detail: "Too many requests. Please wait and try again." });
  await open();
  await submit();
  const first = screen.getByRole("alert");

  let answer!: (r: Response) => void;
  signInReply = () => new Promise<Response>((r) => (answer = r));
  await submit();
  expect(screen.queryByRole("alert")).toBeNull();

  answer(json(429, { detail: "Too many requests. Please wait and try again." }));
  await settle();
  const second = screen.getByRole("alert");
  expect(second.textContent).toBe(first.textContent);
  expect(second).not.toBe(first);
});

it("a good sign-in stores the token and goes to the dashboard", async () => {
  signInReply = () => json(200, { access_token: "test-token", token_type: "bearer" });
  await open();
  await submit();

  expect(localStorage.getItem("automari_token")).toBe("test-token");
  expect(navigations).toEqual(["/dashboard"]);
});
