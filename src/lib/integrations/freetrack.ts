import "server-only";

/**
 * FreeTrack (gps.freetrack.ua) — заходимо як браузер: логін і пароль з налаштувань Vercel
 * (FREETRACK_LOGIN, FREETRACK_PASSWORD), далі читаємо ті самі дані, що й їхній сайт.
 * Пароль ніде не показується і не пишеться в базу.
 */
const BASE = "https://gps.freetrack.ua";
const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15";

export const freetrackConfigured = () => Boolean(process.env.FREETRACK_LOGIN && process.env.FREETRACK_PASSWORD);

class Jar {
  private c = new Map<string, string>();
  take(res: Response) {
    for (const line of res.headers.getSetCookie?.() ?? []) {
      const [pair] = line.split(";");
      const i = pair.indexOf("=");
      if (i > 0) this.c.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim());
    }
  }
  get(name: string) {
    return this.c.get(name);
  }
  header() {
    return [...this.c].map(([k, v]) => `${k}=${v}`).join("; ");
  }
}

export type FreetrackSession = { get: (path: string, init?: RequestInit) => Promise<Response> };

/** Увійти й повернути сесію, через яку можна робити запити від імені користувача. */
export async function freetrackLogin(): Promise<FreetrackSession> {
  if (!freetrackConfigured()) throw new Error("Немає FREETRACK_LOGIN / FREETRACK_PASSWORD у налаштуваннях");
  const jar = new Jar();
  const req = async (path: string, init: RequestInit = {}) => {
    let url = path.startsWith("http") ? path : BASE + path;
    let res: Response;
    let opts: RequestInit = init;
    for (let hop = 0; ; hop++) {
      const xsrf = jar.get("XSRF-TOKEN");
      res = await fetch(url, {
        ...opts,
        redirect: "manual",
        headers: {
          "user-agent": UA,
          accept: "text/html,application/json,*/*",
          cookie: jar.header(),
          ...(xsrf ? { "x-xsrf-token": decodeURIComponent(xsrf) } : {}),
          referer: BASE + "/",
          ...(opts.headers ?? {}),
        },
        cache: "no-store",
      });
      jar.take(res);
      const loc = res.headers.get("location");
      if (!loc || res.status < 300 || res.status >= 400 || hop > 5) break;
      url = new URL(loc, url).toString();
      opts = {};
    }
    return res;
  };

  const page = await (await req("/login")).text();
  const token = page.match(/name="_token"\s+value="([^"]+)"/)?.[1] ?? page.match(/name="csrf-token"\s+content="([^"]+)"/)?.[1];
  if (!token) throw new Error("FreeTrack: не знайшов форму входу");
  const body = new URLSearchParams({ _token: token, login: process.env.FREETRACK_LOGIN!, UPassword: process.env.FREETRACK_PASSWORD!, remember: "on" });
  const after = await req("/login", { method: "POST", body, headers: { "content-type": "application/x-www-form-urlencoded" } });
  const html = await after.text();
  if (/name="UPassword"/.test(html)) throw new Error("FreeTrack: невірний логін або пароль");
  return { get: req };
}
