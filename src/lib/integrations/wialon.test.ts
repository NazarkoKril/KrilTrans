import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

afterEach(() => vi.unstubAllGlobals());

describe("wialonUnits", () => {
  it("бере позицію, пальне, напругу й пробіг з Wialon", async () => {
    process.env.WIALON_TOKEN = "test";
    const calls: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      const svc = new URL(url).searchParams.get("svc")!;
      calls.push(svc);
      const body =
        svc === "token/login"
          ? { eid: "sid1" }
          : svc === "core/search_items"
            ? {
                items: [
                  {
                    id: 55,
                    nm: "BC 3031 IM",
                    pos: { t: 1797512548, y: 48.3, x: 25.9, s: 72, c: 90, sc: 14 },
                    lmsg: { p: { pwr_ext: 27.81 } },
                    sens: { "1": { id: 1, n: "Бак", t: "fuel level" }, "2": { id: 2, n: "Запалювання", t: "engine operation" } },
                    cnm: 612345,
                  },
                  { id: 56, nm: "Без позиції", pos: null },
                ],
              }
            : [{ "1": 412.4, "2": 1 }];
      return new Response(JSON.stringify(body));
    });
    const { wialonUnits, WIALON_ID_BASE } = await import("./wialon");
    const [u, ...rest] = await wialonUnits();
    expect(rest).toHaveLength(0);
    expect(calls).toEqual(["token/login", "core/search_items", "core/batch"]);
    expect(u).toMatchObject({ id: WIALON_ID_BASE + 55, name: "BC 3031 IM", lat: 48.3, lng: 25.9, speed: 72, moving: true, fuel: 412.4, power: 27.8, ignition: true, odometer: 612345, source: "wialon" });
  });
});
