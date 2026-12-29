import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { User } from "@/types";
import { cacheUser, getBolImageUrl, getCachedUser } from "./api";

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
