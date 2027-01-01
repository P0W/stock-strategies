import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getRanking, Ranking } from "../api";
import { addDays, count, FIRST_DATE, inr, niceDate, pct, sampleDates, signedInr, tone } from "../format";
import type { Action, ActionKind, Holding, Split } from "../portfolio";
import { useMomentum } from "../useMomentum";
import { Drawer, Failed, Icon, Line, Loading, Note, Spark, Stock, ValueChart } from "../ui";

const PERIODS: [string, number][] = [["1M", 30], ["3M", 91], ["6M", 183], ["1Y", 365]];

type SortKey = "pos" | "sym" | "score" | "ret";

const ORDER: Record<ActionKind, (a: Action) => string> = {
  sell: (a) => `Sell all ${a.held}`,
  buy: (a) => `Buy ${a.change}`,
  add: (a) => `Buy ${a.change} more`,
  trim: (a) => `Sell ${-a.change} of ${a.held}`,
  hold: (a) => `Keep ${a.held}`,
};

const NumberField = ({ label, className, value, min, max, step, problem, onValue, onProblem }: {
  label: string; className: string; value: number; min: number; max?: number; step?: number;
  problem: string; onValue: (v: number) => void; onProblem: (text: string) => void;
}) => {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const valid = (t: string) => t !== "" && +t >= min && +t <= (max ?? Infinity);
  return (
    <label className={`field ${className}`}><span>{label}</span>
      <input type="number" min={min} max={max} step={step} value={text}
        onChange={(e) => {
          setText(e.target.value);
          if (valid(e.target.value)) { onProblem(""); onValue(Math.floor(+e.target.value)); }
        }}
        onBlur={() => { if (!valid(text)) { onProblem(problem); setText(String(value)); } }} />
    </label>
  );
};

const Controls = () => {
  const { from, to, n, amount, latest, set } = useMomentum();
  const [problem, setProblem] = useState("");
  const pick = (key: "from" | "to", value: string) => {
    const a = key === "from" ? value : from, b = key === "to" ? value : to;
    if (!value) return;
    if (a < FIRST_DATE || b > latest || a > b)
      return setProblem(`Choose dates between ${niceDate(FIRST_DATE)} and ${niceDate(latest)}, with From before To.`);
    setProblem("");
    set({ [key]: value });
  };
  return (
    <>
      <div className="head">
        <div><h1>Momentum</h1><p>Top {n} of the Nifty 200 by momentum score, equal weight</p></div>
        <div className="controls">
          <div className="seg" role="group" aria-label="Period">{PERIODS.map(([label, back]) => {
            const start = addDays(latest, -back), on = from === start && to === latest;
            return <button key={label} className={on ? "on" : ""} aria-pressed={on}
              onClick={() => { setProblem(""); set({ from: start, to: latest }); }}>{label}</button>;
          })}</div>
          <label className="field"><span>From</span><input type="date" min={FIRST_DATE} max={to} value={from} onChange={(e) => pick("from", e.target.value)} /></label>
          <label className="field"><span>To</span><input type="date" min={from} max={latest} value={to} onChange={(e) => pick("to", e.target.value)} /></label>
          <NumberField label="Stocks" className="n" value={n} min={1} max={50} problem="Choose between 1 and 50 stocks."
            onValue={(v) => set({ n: v })} onProblem={setProblem} />
          <NumberField label="Amount (₹)" className="amt" value={amount} min={10000} step={10000} problem="Enter at least ₹10,000."
            onValue={(v) => set({ amount: v })} onProblem={setProblem} />
        </div>
      </div>
      {problem && <p className="err" role="alert">{problem}</p>}
    </>
  );
};

export const SplitNotes = ({ splits }: { splits: Split[] }) => {
  const known = splits.filter((s) => s.k), odd = splits.filter((s) => !s.k);
  return (
    <>
      {!!known.length && <Note>
        <b>Share splits or bonuses.</b> {known.map((s) =>
          `${s.sym}: each share became ${s.k} on ${niceDate(s.date)}`).join("; ")}. Share counts and buy prices are adjusted, so this does not show as a loss. Worked out from the price change, so check your share count in smallcase.
      </Note>}
      {!!odd.length && <Note>
        <b>Check these.</b> {odd.map((s) => `${s.sym} fell ${s.drop.toFixed(0)}% in one day on ${niceDate(s.date)}`).join("; ")}. That can happen when a company is split into two. It is counted as a loss here, so your real return may be better.
      </Note>}
    </>
  );
};

export const SplitCheckFailed = () => {
  const { chartError, retry } = useMomentum();
  return chartError ? <Note>
    <b>Share splits were not checked.</b> Daily prices could not be loaded. The final share counts are right, but how many to buy or sell cannot be worked out yet. <button className="link" onClick={retry}>Try again</button>
  </Note> : null;
};

const Holdings = ({ onOpen }: { onOpen: (sym: string) => void }) => {
  const { from, result, days, checking } = useMomentum();
  const [sort, setSort] = useState<{ key: SortKey; dir: number }>({ key: "pos", dir: 1 });
  const rows = [...result!.holdings].sort((a, b) => {
    const x = a[sort.key], y = b[sort.key];
    return (x > y ? 1 : x < y ? -1 : 0) * sort.dir;
  });
  const head = (key: SortKey, label: string, className = "") => (
    <th className={className} aria-sort={sort.key !== key ? undefined : sort.dir > 0 ? "ascending" : "descending"}>
      <button onClick={() => setSort((s) => ({ key, dir: s.key === key ? -s.dir : key === "pos" || key === "sym" ? 1 : -1 }))}>
        {label}{sort.key === key ? (sort.dir > 0 ? " ↑" : " ↓") : ""}</button>
    </th>
  );
  const row = (h: Holding) => (
    <tr key={h.sym} className="click" onClick={() => onOpen(h.sym)}>
      <td className="l pos">{h.pos}</td>
      <td className="l"><Stock sym={h.sym} name={h.name} onOpen={() => onOpen(h.sym)} /></td>
      <td className="hide">{h.score.toFixed(2)}</td>
      <td className="hide">{h.held}</td>
      <td className="hide">{inr(h.paid, 2)}</td>
      <td>{inr(h.now, 2)}{!h.current && <span className="small mute" style={{ display: "block" }}>Last seen</span>}</td>
      <td className="hide">{days.length > 1 && <Spark values={h.trend} />}</td>
      <td className={tone(h.ret)}><span className="strong">{pct(h.ret)}</span><span className="small" style={{ display: "block" }}>{signedInr(h.profit)}</span></td>
    </tr>
  );
  return (
    <section className="panel">
      <div className="ph"><h2>Holdings bought on {niceDate(from)}</h2>
        <span className="small mute">{checking ? "Checking for share splits…" : "Select a stock for its history"}</span></div>
      <div className="scroll"><table>
        <thead><tr>{head("pos", "#", "l")}{head("sym", "Stock", "l")}{head("score", "Score", "hide")}
          <th className="hide">Shares</th><th className="hide">Bought at</th><th>Price</th><th className="hide">Trend</th>{head("ret", "Return")}</tr></thead>
        <tbody>{rows.map(row)}</tbody>
      </table></div>
    </section>
  );
};

const GROUPS: { title: string; kinds: ActionKind[]; color: string }[] = [
  { title: "Sell", kinds: ["sell"], color: "down" },
  { title: "Buy new", kinds: ["buy"], color: "up" },
  { title: "Adjust", kinds: ["add", "trim"], color: "mid" },
  { title: "Keep as is", kinds: ["hold"], color: "mute" },
];

const Changes = ({ onOpen }: { onOpen: (sym: string) => void }) => {
  const { to, result, checking, chartError } = useMomentum();
  const { actions, cash } = result!;
  const groups = GROUPS.map((g) => ({ ...g, list: actions.filter((a) => g.kinds.includes(a.kind)) })).filter((g) => g.list.length);
  return (
    <section className="panel">
      <div className="ph"><h2>Rebalance on {niceDate(to)}</h2></div>
      <div style={{ padding: "0 18px 16px" }}><Link className="btn main" style={{ width: "100%" }} to="/momentum/smallcase">Fill in smallcase</Link></div>
      {checking ? <p className="wait" role="status">Checking for share splits…</p> : chartError ? <SplitCheckFailed /> : <>
      <div className="split" aria-hidden="true">{groups.map((g) => <i key={g.title} style={{ flex: g.list.length, background: `var(--${g.color})` }} />)}</div>
      <div className="cash"><span className="mute">{cash < 0 ? "Cash you get back" : "Extra cash needed"}</span><b>{inr(Math.abs(cash))}</b></div>
      {groups.map((g) => (
        <React.Fragment key={g.title}>
          <div className="grp"><span className={g.color}>{g.title}</span><span className="mute">{count(g.list.length, "stock")}</span></div>
          {g.list.map((a) => (
            <div className="act" key={a.sym}>
              <div><Stock sym={a.sym} name={a.name} onOpen={() => onOpen(a.sym)} />
                <div className="small mute">{a.pos ? `Position ${a.pos} now` : "Not in the list now"}</div></div>
              <div className="r">{ORDER[a.kind](a)}<div className="small mute">{a.change ? inr(Math.abs(a.amount)) : "No order"}</div></div>
            </div>
          ))}
        </React.Fragment>
      ))}
      </>}
    </section>
  );
};

const HISTORY_POINTS = 9;

const StockHistory = ({ sym, onClose }: { sym: string; onClose: () => void }) => {
  const { from, to, n, ranking, splits } = useMomentum();
  const [lists, setLists] = useState<Ranking[] | null>(null);
  const [error, setError] = useState("");
  const start = from < addDays(to, -14) ? from : addDays(to, -90) < FIRST_DATE ? FIRST_DATE : addDays(to, -90);

  useEffect(() => {
    let live = true;
    setLists(null);
    setError("");
    Promise.all(sampleDates(start, to, HISTORY_POINTS).map((d) => getRanking(d).catch(() => null))).then((all) => {
      if (!live) return;
      const ok = all.filter((r): r is Ranking => !!r);
      if (ok.length > 1) setLists(ok);
      else setError("The history could not be loaded. Close this and try again.");
    });
    return () => { live = false; };
  }, [start, to]);

  const now = ranking?.by.get(sym);
  const split = splits.filter((s) => s.sym === sym && s.k);
  const seen = (lists ?? []).flatMap((r) => {
    const s = r.by.get(sym);
    return s ? [{ ...s, price: split.reduce((p, x) => (r.date < x.date ? p / x.k! : p), s.price) }] : [];
  });
  const places = seen.map((s) => s.pos);
  const change = seen.length > 1 ? (seen[seen.length - 1].price / seen[0].price - 1) * 100 : 0;
  const link = ranking?.links[sym];
  const fact = (label: string, value: React.ReactNode) => <div className="pair"><span className="mute">{label}</span><b>{value}</b></div>;

  return (
    <Drawer label={`${sym} details`} onClose={onClose}>
      <div className="top"><div><h1>{sym}</h1><p className="mute">{now?.name ?? seen[0]?.name}</p></div>
        <button className="icon" onClick={onClose} aria-label="Close"><Icon name="close" /></button></div>
      {now && <div className="big" style={{ fontSize: 28 }}>{inr(now.price, 2)}</div>}
      {error ? <p className="wait" role="alert">{error}</p> : !lists ? <p className="wait" role="status">Loading history…</p> : <>
        {seen.length > 1 ? <>
          <div className={`delta ${tone(change)}`}>{pct(change)} since {niceDate(start)}</div>
          <h3>Price</h3><Line className="mini" values={seen.map((s) => s.price)} w={390} h={120} pad={6} color={tone(change)} />
          <h3>Position in the momentum list</h3><Line className="mini" values={places.map((p) => -p)} w={390} h={120} pad={6} color="accent" />
          <p className="small mute">Higher is stronger. Checked on {lists.length} dates in this period.</p>
        </> : <p className="mute">This stock was not in the Nifty 200 for most of this period.</p>}
        <div style={{ marginTop: 18 }}>
          {fact("Position now", now ? `${now.pos} of ${ranking!.list.length}` : "Not in the list")}
          {now && fact("Momentum score", now.score.toFixed(2))}
          {!!places.length && fact("Best and worst position", `${Math.min(...places)} and ${Math.max(...places)}`)}
          {!!places.length && fact(`In the top ${n}`, `${places.filter((p) => p <= n).length} of ${lists.length} dates`)}
        </div>
        {link && <p style={{ marginTop: 20 }}><a className="link" href={link} target="_blank" rel="noreferrer">Open on Tickertape</a></p>}
      </>}
    </Drawer>
  );
};

export const MomentumPage = () => {
  const { from, to, result, days, splits, checking, chartError, error, retry } = useMomentum();
  const [open, setOpen] = useState<string | null>(null);
  if (error || !result) return <><Controls />{error ? <Failed error={error} retry={retry} /> : <Loading what="your momentum list" />}</>;

  const { holdings, invested, value, values } = result;
  const profit = value - invested, ret = invested ? (profit / invested) * 100 : 0;
  const message = from === to ? "Choose an earlier From date to see how the value moved."
    : checking ? "Loading daily prices…"
    : chartError ? "Daily prices could not be loaded, so the chart and the share split check are missing."
    : undefined;
  return (
    <>
      <Controls />
      <SplitNotes splits={splits} />
      <section className="panel hero">
        <div className="nums">
          <div><div className="mute">Value on {niceDate(to)}</div><div className="big">{inr(value)}</div>
            <div className={`delta ${tone(profit)}`}>{signedInr(profit)} ({pct(ret)})</div></div>
          <div><div className="pair"><span className="mute">Invested</span><b>{inr(invested)}</b></div>
            <div className="pair"><span className="mute">Stocks in profit</span><b>{holdings.filter((h) => h.profit > 0).length} of {holdings.length}</b></div>
            <div className="small mute" style={{ paddingTop: 9 }}>Charges and tax not included</div></div>
        </div>
        <ValueChart dates={days.map((d) => d.date)} values={values} invested={invested} message={message} />
      </section>
      <div className="cols"><Holdings onOpen={setOpen} /><Changes onOpen={setOpen} /></div>
      {open && <StockHistory sym={open} onClose={() => setOpen(null)} />}
    </>
  );
};
