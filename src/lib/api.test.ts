import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { User } from "@/types";
import {
  cacheUser,
  createCarrierLogin,
  getBolImageUrl,
  getCachedUser,
  getMe,
  login,
  rejectRateCon,
  reviewRateCon,
} from "./api";

const fetchMock = vi.fn();
const tokenFor = (sub: string) => `header.${Buffer.from(JSON.stringify({ sub })).toString("base64url")}.signature`;

beforeEach(() => vi.stubGlobal("fetch", fetchMock));
afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
  localStorage.clear();
  sessionStorage.clear();
});

describe("BOL photo link", () => {
  it("getBolImageUrl asks for a signed link and keeps the token out of the URL", async () => {
    const token = tokenFor("u1");
    localStorage.setItem("automari_token", token);
    const signed = "https://api.example.test/api/bol/b1/image?tenant=t1&expires=1&sig=abc";
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ url: signed, expires_in: 300 })));

    await expect(getBolImageUrl("b1")).resolves.toBe(signed);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url.endsWith("/api/bol/b1/image-url")).toBe(true);
    expect(url).not.toContain(token);
    expect((init.headers as Record<string, string>).Authorization).toBe(`Bearer ${token}`);
  });
});

describe("cached user", () => {
  const user = { id: "u1", name: "Pat Example" } as User;

  it("the cached user is only used with their own token", () => {
    cacheUser(user);
    expect(getCachedUser()).toBeNull(); // no token

    localStorage.setItem("automari_token", tokenFor("u1"));
    expect(getCachedUser()).toEqual(user);

    localStorage.setItem("automari_token", tokenFor("u2"));
    expect(getCachedUser()).toBeNull();

    for (const unreadable of ["tok", "a.%%%.c", `a.${Buffer.from("not json").toString("base64url")}.c`]) {
      localStorage.setItem("automari_token", unreadable);
      expect(getCachedUser()).toBeNull();
    }
  });
});

describe("rate con decisions", () => {
  const sent = () => JSON.parse((fetchMock.mock.lastCall as [string, RequestInit])[1].body as string);
  beforeEach(() => fetchMock.mockImplementation(async () => new Response("{}")));

  it("leaves out expected_updated_at when there is none", async () => {
    await reviewRateCon("r1", { approve: true, expected_updated_at: undefined });
    expect(sent()).toEqual({ approve: true });

    await rejectRateCon("r1", undefined, undefined);
    expect(sent()).toEqual({});
  });

  it("sends expected_updated_at with a rejection exactly as given", async () => {
    await rejectRateCon("r1", undefined, "2026-12-29T01:44:16.011266-05:00");
    expect(sent()).toEqual({ expected_updated_at: "2026-12-29T01:44:16.011266-05:00" });
  });
});

describe("401", () => {
  const user = { id: "u1", name: "Pat Example" } as User;
  let navigations: string[];
  beforeEach(() => {
    navigations = [];
    vi.stubGlobal("location", {
      set href(to: string) {
        navigations.push(`push ${to}`);
      },
      replace: (to: string) => navigations.push(`replace ${to}`),
    });
  });
  const answer401 = (error: string) =>
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ error }), { status: 401 }));

  it("from sign-in keeps the stored login and passes on the server's message", async () => {
    const token = tokenFor("u1");
    localStorage.setItem("automari_token", token);
    cacheUser(user);
    answer401("Invalid email or password");

    await expect(login("pat@example.com", "wrong")).rejects.toMatchObject({
      status: 401,
      message: "Invalid email or password",
    });
    expect(navigations).toEqual([]);
    expect(localStorage.getItem("automari_token")).toBe(token);
    expect(getCachedUser()).toEqual(user);
  });

  it.each([
    ["with a token", tokenFor("u1"), "push /login"],
    ["without a token", null, "replace /login"],
  ])("from any other call still signs out, %s", async (_name, token, navigation) => {
    if (token) localStorage.setItem("automari_token", token);
    cacheUser(user);
    answer401("Not authenticated");

    await expect(getMe()).rejects.toMatchObject({ status: 401, message: "Unauthorized" });
    expect(navigations).toEqual([navigation]);
    expect(localStorage.getItem("automari_token")).toBeNull();
    expect(sessionStorage.getItem("automari_user")).toBeNull();
  });

  it("from a POST that isn't sign-in still signs out", async () => {
    localStorage.setItem("automari_token", tokenFor("u1"));
    cacheUser(user);
    answer401("Not authenticated");

    const save = createCarrierLogin({ email: "sam@example.com", password: "x", name: "Sam", tenant_id: "t1" });

    await expect(save).rejects.toMatchObject({ status: 401, message: "Unauthorized" });
    expect((fetchMock.mock.lastCall as [string, RequestInit])[1].method).toBe("POST");
    expect(navigations).toEqual(["push /login"]);
    expect(localStorage.getItem("automari_token")).toBeNull();
    expect(sessionStorage.getItem("automari_user")).toBeNull();
  });
});
