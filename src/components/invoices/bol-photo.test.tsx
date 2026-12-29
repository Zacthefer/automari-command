import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { BolPhoto } from "./bol-photo";

const LOADING = "Loading the BOL photo…";
const FAILED = "Couldn't show the BOL photo.";

/** Every request for a link waits here until the test answers it. */
let asked: { path: string; resolve: (r: Response) => void; reject: (e: Error) => void }[] = [];

beforeEach(() => {
  asked = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(
      (url: string) =>
        new Promise<Response>((resolve, reject) => asked.push({ path: new URL(url).pathname, resolve, reject }))
    )
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function settle(answer: () => void) {
  await act(async () => {
    answer();
    await new Promise((r) => setTimeout(r, 0));
  });
}
const link = (i: number, url: string) =>
  settle(() => asked[i].resolve(new Response(JSON.stringify({ url, expires_in: 300 }))));
const refuse = (i: number, status: number) => settle(() => asked[i].resolve(new Response("{}", { status })));

const photo = () => screen.queryByAltText("Bill of Lading") as HTMLImageElement | null;
const visiblePhoto = () => screen.queryByRole("img", { name: "Bill of Lading" });
const placeholder = () => screen.queryByRole("status")?.textContent ?? null;
const alertText = () => screen.queryByRole("alert")?.textContent ?? null;
const tryAgain = () => screen.queryByRole("button", { name: "Try again" });
async function breakPhoto() {
  await settle(() => fireEvent.error(photo()!));
}

it("shows a placeholder until the photo loads", async () => {
  render(<BolPhoto bolId="b1" />);
  expect(placeholder()).toBe(LOADING);
  expect(asked.map((a) => a.path)).toEqual(["/api/bol/b1/image-url"]);

  await link(0, "https://example.test/one");
  expect(photo()?.getAttribute("src")).toBe("https://example.test/one");
  expect(photo()?.getAttribute("loading")).toBeNull();
  expect(visiblePhoto()).toBeNull();
  expect(placeholder()).toBe(LOADING);

  fireEvent.load(photo()!);
  expect(visiblePhoto()).not.toBeNull();
  expect(placeholder()).toBeNull();
  expect(alertText()).toBeNull();
});

it("says when no photo is stored", async () => {
  render(<BolPhoto bolId="b1" />);
  await refuse(0, 404);
  expect(screen.getByText("No image stored for this BOL.")).toBeTruthy();
  expect(screen.queryByRole("button")).toBeNull();
  expect(photo()).toBeNull();
  expect(placeholder()).toBeNull();
  expect(asked).toHaveLength(1);
});

it.each([
  ["a server error", () => refuse(0, 500)],
  ["no connection", () => settle(() => asked[0].reject(new TypeError("Failed to fetch")))],
])("a failed link can be retried (%s)", async (_name, fail) => {
  render(<BolPhoto bolId="b1" />);
  await fail();
  expect(alertText()).toContain(FAILED);
  expect(placeholder()).toBeNull();
  expect(asked).toHaveLength(1);

  await settle(() => fireEvent.click(tryAgain()!));
  expect(asked).toHaveLength(2);
  expect(alertText()).toBeNull();
  expect(placeholder()).toBe(LOADING);

  await link(1, "https://example.test/two");
  fireEvent.load(photo()!);
  expect(visiblePhoto()).not.toBeNull();
});

it("an expired link is replaced once, then reported", async () => {
  render(<BolPhoto bolId="b1" />);
  await link(0, "https://example.test/one");

  await breakPhoto();
  expect(asked).toHaveLength(2);
  expect(placeholder()).toBe(LOADING);
  expect(alertText()).toBeNull();

  await link(1, "https://example.test/two");
  expect(photo()?.getAttribute("src")).toBe("https://example.test/two");

  await breakPhoto();
  expect(alertText()).toContain(FAILED);
  expect(tryAgain()).not.toBeNull();
  expect(photo()).toBeNull();
  expect(asked).toHaveLength(2);
});

it("a loaded photo or Try again allows one more automatic new link", async () => {
  render(<BolPhoto bolId="b1" />);
  await link(0, "https://example.test/one");
  await breakPhoto();
  await link(1, "https://example.test/two");
  fireEvent.load(photo()!);

  await breakPhoto();
  expect(asked).toHaveLength(3);
  expect(placeholder()).toBe(LOADING);
  await link(2, "https://example.test/three");
  await breakPhoto();
  expect(alertText()).toContain(FAILED);

  await settle(() => fireEvent.click(tryAgain()!));
  await link(3, "https://example.test/four");
  await breakPhoto();
  expect(asked).toHaveLength(5);
  expect(alertText()).toBeNull();
});

/** True while focus is on the photo area or something in it. */
const focusStays = (area: Element | null) => document.activeElement !== document.body && !!area?.contains(document.activeElement);

it("keeps focus in the photo area after Try again", async () => {
  const { container } = render(<BolPhoto bolId="b1" />);
  const clickTryAgain = () =>
    settle(() => {
      tryAgain()!.focus();
      fireEvent.click(tryAgain()!);
    });
  await refuse(0, 500);

  await clickTryAgain();
  expect(focusStays(container.firstElementChild)).toBe(true);
  await refuse(1, 500);
  expect(alertText()).toContain(FAILED);
  expect(focusStays(container.firstElementChild)).toBe(true);

  await clickTryAgain();
  await link(2, "https://example.test/three");
  expect(focusStays(container.firstElementChild)).toBe(true);
  fireEvent.load(photo()!);
  expect(visiblePhoto()).not.toBeNull();
  expect(focusStays(container.firstElementChild)).toBe(true);
});

it("never takes focus on first load or on the automatic retry", async () => {
  render(<BolPhoto bolId="b1" />);
  await link(0, "https://example.test/one");
  await breakPhoto();
  await link(1, "https://example.test/two");
  expect(document.activeElement).toBe(document.body);
  await breakPhoto();
  expect(alertText()).toContain(FAILED);
  expect(document.activeElement).toBe(document.body);
});

it("ignores a late answer for another BOL", async () => {
  const view = render(<BolPhoto bolId="b1" />);
  view.rerender(<BolPhoto bolId="b2" />);
  expect(asked.map((a) => a.path)).toEqual(["/api/bol/b1/image-url", "/api/bol/b2/image-url"]);

  await link(1, "https://example.test/b2");
  await link(0, "https://example.test/b1");
  expect(photo()?.getAttribute("src")).toBe("https://example.test/b2");

  view.rerender(<BolPhoto bolId="b3" />);
  view.rerender(<BolPhoto bolId="b4" />);
  await refuse(2, 404);
  expect(screen.queryByText("No image stored for this BOL.")).toBeNull();

  view.unmount();
  await link(3, "https://example.test/b4");
  expect(document.body.textContent).toBe("");
  expect(photo()).toBeNull();
});
