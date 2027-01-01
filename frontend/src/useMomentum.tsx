import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import { ApiError, getNewestRanking, getPrices, getRanking, Ranking } from "./api";
import { addDays, FIRST_DATE, latestDate, niceDate, sampleDates } from "./format";
import { Analysis, analyse, build, Day, findSplits, Split } from "./portfolio";
import { store, useSession } from "./session";

const CHART_POINTS = 40;

interface Momentum {
  from: string;
  to: string;
  n: number;
  amount: number;
  set: (change: Partial<{ from: string; to: string; n: number; amount: number }>) => void;
  /** Newest date with a saved list. */
  latest: string;
  ranking: Ranking | null;
  result: Analysis | null;
  days: Day[];
  splits: Split[];
  /** Daily prices are still loading, so the chart and split check are not finished. */
  checking: boolean;
  chartError: string;
  error: string;
  retry: () => void;
}

const MomentumContext = createContext<Momentum>(null as unknown as Momentum);
export const useMomentum = () => useContext(MomentumContext);

const explain = (e: unknown, date: string) =>
  e instanceof ApiError && [400, 500].includes(e.status)
    ? `There is no saved list for ${niceDate(date)}. Choose another date.`
    : (e as Error).message;

const startDate = (latest: string) => {
  const saved = store.get("from");
  return saved && saved >= FIRST_DATE && saved < latest ? saved : addDays(latest, -30);
};

export const MomentumProvider = ({ children }: { children: React.ReactNode }) => {
  const { user } = useSession();
  const [dates, setDates] = useState(() => {
    const to = latestDate();
    return { from: startDate(to), to, latest: to, ready: false };
  });
  const [size, setSize] = useState({ n: user?.num_stocks || 15, amount: user?.investment || 500000 });
  const [lists, setLists] = useState<{ from: Ranking; to: Ranking } | null>(null);
  const [error, setError] = useState("");
  const [chart, setChart] = useState({ key: "", days: [] as Day[], splits: [] as Split[], error: "" });
  const [attempt, setAttempt] = useState(0);
  const { from, to, ready } = dates;
  const { n, amount } = size;

  useEffect(() => {
    setSize({ n: user?.num_stocks || 15, amount: user?.investment || 500000 });
  }, [user?.num_stocks, user?.investment]);

  useEffect(() => {
    let live = true;
    const load = async () => {
      setError("");
      if (!ready) {
        try {
          const { date } = await getNewestRanking();
          if (live) setDates({ from: startDate(date), to: date, latest: date, ready: true });
        } catch (e) {
          if (live) setError(explain(e, to));
        }
        return;
      }
      const failed = (date: string) => (e: unknown) => { throw new Error(explain(e, date)); };
      try {
        const [a, b] = await Promise.all([
          getRanking(from).catch(failed(from)),
          getRanking(to).catch(failed(to)),
        ]);
        if (live) setLists({ from: a, to: b });
      } catch (e) {
        if (live) setError((e as Error).message);
      }
    };
    load();
    return () => { live = false; };
  }, [from, to, ready, attempt]);

  // A page left open overnight has to pick up the new list.
  const { latest } = dates;
  useEffect(() => {
    if (!ready) return;
    let live = true;
    let last = 0;
    const look = async () => {
      if (document.hidden || latestDate() <= latest || Date.now() - last < 5 * 60e3) return;
      last = Date.now();
      const date = await getNewestRanking().then((r) => r.date, () => latest);
      if (live && date > latest) setDates((d) => ({ ...d, latest: date, to: d.to === latest ? date : d.to }));
    };
    const timer = setInterval(look, 60e3);
    document.addEventListener("visibilitychange", look);
    return () => { live = false; clearInterval(timer); document.removeEventListener("visibilitychange", look); };
  }, [ready, latest]);

  const current = lists && lists.from.date === from && lists.to.date === to ? lists : null;
  const held = useMemo(
    () => (current ? build(current.from.list, n, amount).map((h) => h.sym) : []),
    [current, n, amount]
  );
  const key = current ? [from, to, attempt, ...held].join() : "";

  useEffect(() => {
    if (!current) return;
    let live = true;
    const load = async () => {
      const ends = new Map([current.from, current.to].map((r) => [
        r.date, Object.fromEntries(r.list.map((s) => [s.sym, s.price])),
      ]));
      const pricesOn = async (date: string) => ends.get(date) ?? getPrices(date);
      const all = await Promise.all(sampleDates(from, to, CHART_POINTS).map(async (date) => ({
        date, prices: await pricesOn(date),
      })));
      const days = all.filter((d): d is Day => !!d.prices);
      const splits = await findSplits(held, days, pricesOn, getRanking);
      if (live) setChart({ key, days, splits, error: "" });
    };
    load().catch((e) => live && setChart({ key, days: [], splits: [], error: e.message }));
    return () => { live = false; };
    // `key` stands for every input used above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const finished = chart.key === key && !!key;
  const days = useMemo(() => (finished ? chart.days : []), [finished, chart.days]);
  const splits = useMemo(() => (finished ? chart.splits : []), [finished, chart.splits]);
  const result = useMemo(
    () => (current ? analyse(current.from, current.to, n, amount, days, splits) : null),
    [current, n, amount, days, splits]
  );

  const set: Momentum["set"] = (change) => {
    if (change.from || change.to) {
      if (change.from) store.set("from", change.from);
      setDates((d) => ({ ...d, from: change.from ?? d.from, to: change.to ?? d.to }));
    }
    if (change.n || change.amount) setSize((s) => ({ n: change.n ?? s.n, amount: change.amount ?? s.amount }));
  };

  return (
    <MomentumContext.Provider value={{
      from, to, n, amount, set, latest: dates.latest, ranking: current?.to ?? null, result, days, splits,
      checking: !finished, chartError: finished ? chart.error : "", error,
      retry: () => setAttempt((a) => a + 1),
    }}>{children}</MomentumContext.Provider>
  );
};
