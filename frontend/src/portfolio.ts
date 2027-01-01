import type { Prices, RankedStock, Ranking } from "./api";
import { addDays } from "./format";

export interface Bought extends RankedStock {
  shares: number;
  invested: number;
}

// Python's round() sends exact halves to the even digit; this matters for 32 stocks.
const weightFor = (n: number) => {
  const x = 1e4 / n;
  const r = Math.round(x);
  return (x % 1 === 0.5 && r % 2 ? r - 1 : r) / 100;
};

/** Same steps as build_portfolio() in backend/get_stocks.py. */
export const build = (list: RankedStock[], n: number, amount: number): Bought[] => {
  const weight = weightFor(n);
  return list
    .map((s) => ({ ...s, shares: Math.floor((amount * weight) / 100 / s.price) }))
    .filter((s) => s.shares > 0)
    .slice(0, n)
    .map((s) => ({ ...s, invested: s.shares * s.price }));
};

/* ---- Share splits and bonus issues ---- */

export interface Split {
  sym: string;
  date: string;
  /** New shares per old share. Null when the fall looks unusual but fits no common split. */
  k: number | null;
  drop: number;
}

const SPLITS = [1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 15, 20];

/**
 * Decides whether a one-day price change is a split. `week` is the source's own one-week
 * return: it stays near normal for a bonus issue but shows the full fall for a real crash.
 */
export const readDrop = (ratio: number, week: number): number | null | undefined => {
  if (ratio > 0.76) return undefined;
  const miss = (k: number) => Math.abs(ratio * k - 1);
  const k = SPLITS.reduce((a, b) => (miss(b) < miss(a) ? b : a));
  if (miss(k) > 0.09) return ratio < 0.65 ? null : undefined;
  return k < 2 && week <= -20 ? undefined : k;
};

export const findSplits = async (
  syms: string[],
  days: { date: string; prices: Prices }[],
  pricesOn: (date: string) => Promise<Prices | null>,
  rankingOn: (date: string) => Promise<Ranking>
): Promise<Split[]> => {
  const found: Split[] = [];
  for (const sym of syms) {
    const seen = days.filter((d) => d.prices[sym]);
    for (let i = 1; i < seen.length; i++) {
      let a = seen[i - 1];
      let b = seen[i];
      if (b.prices[sym] / a.prices[sym] > 0.85) continue;
      // Narrow a wide gap down to the single day of the largest fall.
      for (;;) {
        const gap = Math.round((+new Date(b.date) - +new Date(a.date)) / 864e5);
        let mid: typeof a | null = null;
        for (let step = 0; step < gap - 1 && !mid; step++) {
          const at = 1 + ((Math.floor(gap / 2) - 1 + step) % (gap - 1));
          const date = addDays(a.date, at);
          const prices = await pricesOn(date);
          if (prices?.[sym]) mid = { date, prices };
        }
        if (!mid) break;
        if (mid.prices[sym] / a.prices[sym] < b.prices[sym] / mid.prices[sym]) b = mid;
        else a = mid;
      }
      const ratio = b.prices[sym] / a.prices[sym];
      if (ratio > 0.76) continue;
      const week = (await rankingOn(b.date)).by.get(sym)?.week ?? 0;
      const k = readDrop(ratio, week);
      if (k !== undefined) found.push({ sym, date: b.date, k, drop: (1 - ratio) * 100 });
    }
  }
  return found;
};

const splitFactor = (splits: Split[], sym: string, date: string) =>
  splits.reduce((f, s) => (s.sym === sym && s.k && s.date <= date ? f * s.k : f), 1);

/* ---- What the basket is worth and what to change ---- */

export type ActionKind = "sell" | "buy" | "trim" | "add" | "hold";

export interface Action {
  sym: string;
  name: string;
  kind: ActionKind;
  held: number;
  target: number;
  change: number;
  amount: number;
  pos: number | null;
}

export interface Holding extends Bought {
  /** Buy price per share, restated for any split since. */
  paid: number;
  held: number;
  now: number;
  /** False when the stock left the Nifty 200 and the price is the last one seen. */
  current: boolean;
  posNow: number | null;
  profit: number;
  ret: number;
  trend: number[];
}

export interface Day {
  date: string;
  prices: Prices;
}

export const analyse = (
  from: Ranking,
  to: Ranking,
  n: number,
  amount: number,
  days: Day[],
  splits: Split[]
) => {
  const bought = build(from.list, n, amount);
  const target = build(to.list, n, amount);

  const holdings: Holding[] = bought.map((h) => {
    let last = h.price;
    const trend = days.map(({ date, prices }) => {
      last = prices[h.sym] ? prices[h.sym] * splitFactor(splits, h.sym, date) : last;
      return last;
    });
    const k = splitFactor(splits, h.sym, to.date);
    const listed = to.by.get(h.sym);
    const now = listed ? listed.price : last / k;
    const paid = h.price / k;
    return {
      ...h,
      trend,
      now,
      paid,
      held: Math.floor(h.shares * k + 1e-9),
      current: !!listed,
      posNow: listed?.pos ?? null,
      profit: (now - paid) * h.shares * k,
      ret: (now / paid - 1) * 100,
    };
  });

  const wanted = new Map(target.map((t) => [t.sym, t]));
  const owned = new Set(bought.map((h) => h.sym));
  const actions: Action[] = holdings.map((h) => {
    const t = wanted.get(h.sym)?.shares ?? 0;
    const change = t - h.held;
    return {
      sym: h.sym,
      name: h.name,
      kind: !t ? "sell" : change < 0 ? "trim" : change > 0 ? "add" : "hold",
      held: h.held,
      target: t,
      change,
      amount: change * h.now,
      pos: h.posNow,
    };
  });
  target
    .filter((t) => !owned.has(t.sym))
    .forEach((t) =>
      actions.push({
        sym: t.sym,
        name: t.name,
        kind: "buy",
        held: 0,
        target: t.shares,
        change: t.shares,
        amount: t.invested,
        pos: t.pos,
      })
    );

  const invested = holdings.reduce((s, h) => s + h.invested, 0);
  return {
    holdings,
    target,
    actions,
    invested,
    value: invested + holdings.reduce((s, h) => s + h.profit, 0),
    values: days.map((_, i) => holdings.reduce((s, h) => s + h.trend[i] * h.shares, 0)),
    cash: actions.reduce((s, a) => s + a.amount, 0),
  };
};

export type Analysis = ReturnType<typeof analyse>;
