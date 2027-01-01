import React, { useEffect, useMemo, useRef, useState } from "react";
import { BrokerCall, getCalls, getScorecard } from "../api";
import { callColor, findConsensus, plain, tally } from "../consensus";
import { inr, latestDate, niceDate, pct, tone } from "../format";
import { Failed, Loading } from "../ui";

const DAYS = 15;
const TOP = 8;
const SORTS: Record<string, [label: string, compare: (a: BrokerCall, b: BrokerCall) => number]> = {
  date: ["Newest first", () => 0],
  stock: ["Stock name", (a, b) => a.stock.localeCompare(b.stock)],
  broker: ["Broker", (a, b) => a.broker.localeCompare(b.broker)],
  call: ["Type of call", (a, b) => a.recommendation.localeCompare(b.recommendation)],
  target: ["Highest target", (a, b) => b.target_price - a.target_price],
};

const shortDate = (text: string) => {
  const d = new Date(text);
  return isNaN(+d) ? text : d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
};

export const BrokerCallsPage = () => {
  const [calls, setCalls] = useState<BrokerCall[] | null>(null);
  const [prices, setPrices] = useState<Map<string, number>>(new Map());
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [end, setEnd] = useState(latestDate);
  const recent = end === latestDate();
  const [search, setSearch] = useState("");
  const [day, setDay] = useState("");
  const [sort, setSort] = useState("date");
  const [all, setAll] = useState(false);
  const list = useRef<HTMLElement>(null);

  useEffect(() => {
    let live = true;
    setCalls(null);
    setError("");
    setDay("");
    setAll(false);
    getCalls(DAYS, end).then((c) => live && setCalls(c), (e) => live && setError(e.message));
    // Calls only carry company names, so a price is shown only when the name matches exactly.
    getScorecard().then(({ data }) => live && setPrices(new Map(data.map((c) => [plain(c.stock), c.price ?? 0]))), () => {});
    return () => { live = false; };
  }, [attempt, end]);

  const days = useMemo(() => Array.from(new Set((calls ?? []).map((c) => c.published_date))), [calls]);
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    const name = plain(q);
    return (calls ?? [])
      .filter((c) => (!day || c.published_date === day) && (`${c.stock} ${c.broker}`.toLowerCase().includes(q) || (!!name && plain(c.stock).includes(name))))
      .sort(SORTS[sort][1]);
  }, [calls, search, day, sort]);
  const stocks = useMemo(() => tally((calls ?? []).map((c) => c.stock)), [calls]);
  const perStock = new Map(stocks);
  const consensus = useMemo(() => findConsensus(calls ?? []), [calls]);
  const brokersFor = new Map(consensus.map((c) => [plain(c.stock), c.brokers.length]));
  const showCalls = (stock: string) => {
    setSearch(stock);
    setDay("");
    list.current?.scrollIntoView({ block: "start" });
  };
  const topBroker = tally((calls ?? []).map((c) => c.broker))[0];

  return (
    <>
      <div className="head">
        <div><h1>Broker calls</h1><p>Lists saved over the {DAYS} days up to {niceDate(end)}</p></div>
        <label className="field"><span>Up to</span><input type="date" max={latestDate()} value={end}
          onChange={(e) => e.target.value && e.target.value <= latestDate() && setEnd(e.target.value)} /></label>
      </div>
      {error ? <Failed error={error} retry={() => setAttempt((a) => a + 1)} /> : !calls ? <Loading what="broker calls" /> : !calls.length ? <Failed error={`No broker calls were saved in the ${DAYS} days up to ${niceDate(end)}.`} /> : <>
        <section className="panel stats">
          <div><span className="mute">Calls</span><b>{calls.length}</b></div>
          <div><span className="mute">Stocks covered</span><b>{stocks.length}</b></div>
          <div><span className="mute">Buy calls</span><b>{calls.filter((c) => callColor(c.recommendation) === "up").length}</b></div>
          <div><span className="mute">Most active broker</span><b>{topBroker[0]}</b></div>
        </section>
        <section className="panel" style={{ marginBottom: 18 }}>
          <div className="ph"><h2>Broker consensus</h2><span className="small mute">Stocks covered by 2 or more brokers in these {DAYS} days</span></div>
          {(all ? consensus : consensus.slice(0, TOP)).map((c) => <div className="call" key={c.stock}>
            <div><button className="sym" onClick={() => showCalls(c.stock)}>{c.stock}</button><span className="co">{c.brokers.join(", ")}</span></div>
            <div className="b mute">{c.calls}</div>
            <div className={`tag ${c.color}`}>{c.verdict}</div>
            <div className="r t">{c.average === null ? "Not given" : `${inr(c.average)} avg`}{c.high > c.low && <div className="small mute">{inr(c.low)} to {inr(c.high)}</div>}</div>
            <div className={`d small r ${c.strong ? "strong" : "mute"}`}>{c.brokers.length} brokers{c.strong && ", strong"}</div>
          </div>)}
          {!consensus.length && <div className="call"><div className="mute">No stock was covered by more than one broker.</div></div>}
          {consensus.length > TOP && <div className="foot"><button className="btn" onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${consensus.length}`}</button></div>}
        </section>
        <section className="panel" ref={list}>
          <div className="bar noline">
            <input className="search" type="search" placeholder="Search stock or broker" aria-label="Search stock or broker" value={search} onChange={(e) => setSearch(e.target.value)} />
            <label className="field"><select aria-label="Date" value={day} onChange={(e) => setDay(e.target.value)}>
              <option value="">All dates</option>{days.map((d) => <option key={d} value={d}>{shortDate(d)}</option>)}</select></label>
            <label className="field"><select aria-label="Sort by" value={sort} onChange={(e) => setSort(e.target.value)}>
              {Object.entries(SORTS).map(([key, [label]]) => <option key={key} value={key}>{label}</option>)}</select></label>
          </div>
          {shown.map((c) => {
            const price = recent ? prices.get(plain(c.stock)) : undefined;
            const upside = price ? (c.target_price / price - 1) * 100 : null;
            const n = perStock.get(c.stock)!;
            const brokers = brokersFor.get(plain(c.stock));
            return <div className="call" key={[c.stock, c.broker, c.target_price, c.published_date].join()}>
              <div><a className="sym" href={c.url} target="_blank" rel="noreferrer">{c.stock}</a>{brokers ? <span className="co">{brokers} brokers</span> : n > 1 && <span className="co">{n} calls</span>}</div>
              <div className="b mute">{c.broker}</div>
              <div className={`tag ${callColor(c.recommendation)}`}>{c.recommendation}</div>
              <div className="r t">{inr(c.target_price)}{upside !== null && <div className={`small ${tone(upside)}`}>{pct(upside)} to target</div>}</div>
              <div className="d small mute r">{shortDate(c.published_date)}</div>
            </div>;
          })}
          {!shown.length && <div className="call">No call matches.</div>}
        </section>
      </>}
    </>
  );
};
