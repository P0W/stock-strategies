import { addDays, latestDate } from "./format";

export interface User {
  fullName?: string;
  email?: string;
  phoneNumber?: string;
  num_stocks?: number;
  investment?: number;
}

export interface RankedStock {
  sym: string;
  name: string;
  price: number;
  score: number;
  /** Place in the momentum list, 1 is the strongest. */
  pos: number;
  /** One-week return in %, already corrected for splits by the data source. */
  week: number;
}

export interface Ranking {
  date: string;
  list: RankedStock[];
  by: Map<string, RankedStock>;
  links: Record<string, string>;
}

export interface Scorecard {
  stock: string;
  symbol: string;
  score_card: Record<string, string>;
  link: string;
  composite_score: number;
  price?: number;
}

export interface BrokerCall {
  stock: string;
  broker: string;
  recommendation: string;
  target_price: number;
  published_date: string;
  url: string;
}

export type Prices = Record<string, number>;

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    Object.setPrototypeOf(this, ApiError.prototype);
  }
}

let onExpired = () => {};
export const setOnExpired = (fn: () => void) => {
  onExpired = fn;
};

let renew: (() => Promise<unknown>) | null = null;
let renewing: Promise<unknown> | null = null;
/** How to start a new server session when the old one has lapsed, if that is allowed. */
export const setSessionRenewal = (fn: typeof renew) => {
  renew = fn;
};

const request = async <T>(url: string, body?: unknown, retried = false): Promise<T> => {
  let res: Response;
  try {
    res = await fetch(
      url,
      body === undefined
        ? undefined
        : {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          }
    );
  } catch {
    throw new ApiError(0, "Could not reach the server. Check your connection and try again.");
  }
  const data = await res.json().catch(() => null);
  if (res.status === 403) {
    if (renew && !retried) {
      renewing = renewing ?? renew().finally(() => { renewing = null; });
      if (await renewing.then(() => true, () => false)) return request<T>(url, body, true);
    }
    onExpired();
  }
  if (!res.ok || data === null)
    throw new ApiError(res.ok ? 502 : res.status, data?.error ?? "The server could not answer. Try again in a minute.");
  return data;
};

export const login = (username: string, hashedPassword: string) =>
  request<User>("/login", { username, hashedPassword });
export const register = (details: Record<string, string>) =>
  request<unknown>("/register", details);
export const logout = () => request<unknown>("/logout", {});
export const getProfile = () => request<User | null>("/profile");
export const saveProfile = (user: User) => request<unknown>("/profile", user);

// Saved lists never change once written, so each one is fetched once per visit.
const memory = new Map<string, Promise<any>>();
const once = <T>(key: string, load: () => Promise<T>): Promise<T> => {
  let hit = memory.get(key);
  if (!hit) {
    hit = load();
    memory.set(key, hit);
    hit.catch(() => memory.delete(key));
  }
  return hit;
};
export const forgetAll = () => memory.clear();

// The server has few worker threads, so only a handful of requests run at a time.
let running = 0;
const waiting: (() => void)[] = [];
const queued = async <T>(job: () => Promise<T>): Promise<T> => {
  if (running >= 6) await new Promise<void>((go) => waiting.push(go));
  else running++;
  try {
    return await job();
  } finally {
    const next = waiting.shift();
    if (next) next();
    else running--;
  }
};

// Asking for 200 stocks with a very large amount returns the full list in saved order.
const WHOLE_LIST = "200/1000000000";

export const getRanking = (date: string) =>
  once<Ranking>(`ranking ${date}`, () =>
    queued(async () => {
      const data = await request<any>(`/portfolio/${date}/${WHOLE_LIST}`);
      const list: RankedStock[] = data.portfolio.map((s: any, i: number) => ({
        sym: s.symbol,
        name: s.stock,
        price: s.price,
        score: s.composite_score,
        pos: i + 1,
        week: s.returns?.["1w"]?.return ?? 0,
      }));
      return {
        date,
        list,
        by: new Map(list.map((s) => [s.sym, s])),
        links: data.tickertape_links ?? {},
      };
    })
  );

/** Closing prices for a date, or null when nothing was saved that day. */
export const getPrices = (date: string) =>
  once<Prices | null>(`prices ${date}`, () =>
    queued(() =>
      request<Prices>(`/nifty200/${date}`).catch((e) => {
        if (e.status === 400) return null;
        throw e;
      })
    )
  );

const newest = async <T>(get: (date: string) => Promise<T>) => {
  const today = latestDate();
  let error: unknown;
  for (let back = 0; back < 3; back++) {
    const date = addDays(today, -back);
    try {
      return { date, data: await get(date) };
    } catch (e) {
      error = e;
      if (e instanceof ApiError && [0, 403].includes(e.status)) break;
    }
  }
  throw error;
};

export const getNewestRanking = () => newest(getRanking);

export const getScorecard = () =>
  newest((date) =>
    once(`scorecard ${date}`, () => request<Scorecard[]>(`/scorecard/${date}`))
  );

const callKey = (c: BrokerCall) =>
  [c.stock, c.broker, c.target_price, c.published_date].join("|");

/** Broker calls saved over the `days` days up to `end`, duplicates removed, newest first. */
export const getCalls = async (days: number, end: string) => {
  let failed: unknown;
  const lists = await Promise.all(
    Array.from({ length: days }, (_, i) => addDays(end, -i)).map((date) =>
      once(`calls ${date}`, () =>
        queued(() => request<BrokerCall[]>(`/stocknews/${date}`))
      ).catch((e) => {
        if (e.status !== 400) failed = e;
        return [] as BrokerCall[];
      })
    )
  );
  const calls = Array.from(
    new Map(lists.flat().map((c) => [callKey(c), c])).values()
  );
  if (!calls.length && failed) throw failed;
  return calls.sort(
    (a, b) => +new Date(b.published_date) - +new Date(a.published_date)
  );
};
