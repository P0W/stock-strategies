import React, { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { count, inr, niceDate, tone } from "../format";
import { bookmarkHref, pmvFillSource } from "../pmvFill";
import type { ActionKind, Analysis } from "../portfolio";
import { store } from "../session";
import { useMomentum } from "../useMomentum";
import { Copy, Failed, Loading, Stock } from "../ui";
import { SplitCheckFailed, SplitNotes } from "./Momentum";

const KINDS: Record<ActionKind, [order: number, text: string, color: string]> = {
  sell: [0, "Sell all", "down"],
  buy: [1, "Add stock", "up"],
  trim: [2, "Reduce", "mid"],
  add: [3, "Increase", "mid"],
  hold: [4, "No change", "mute"],
};

const listText = (date: string, target: Analysis["target"]) =>
  [`p=mv ${date}`, ...target.map((t) => `${t.sym}\t${t.shares}`)].join("\n");

/** Waits for the lists that both pages here need. */
const Ready = ({ title, children }: { title: string; children: (result: Analysis) => React.ReactNode }) => {
  const { result, checking, error, retry } = useMomentum();
  if (result && !checking && !error) return <>{children(result)}</>;
  return <><div className="head"><h1>{title}</h1></div>{error ? <Failed error={error} retry={retry} /> : <Loading what="your momentum list" />}</>;
};

const Bookmark = () => {
  const ref = useRef<HTMLAnchorElement>(null);
  const [clicked, setClicked] = useState(false);
  // React blocks javascript: links, so the address is set directly.
  useEffect(() => ref.current!.setAttribute("href", bookmarkHref), []);
  return (
    <>
      {/* eslint-disable-next-line jsx-a11y/anchor-is-valid */}
      <a ref={ref} className="btn bm" onClick={(e) => { e.preventDefault(); setClicked(true); }}>Fill p=mv shares</a>
      {clicked && <p className="mid small" role="status">Drag this button to your bookmarks bar. Then click it there while your smallcase Manage page is open.</p>}
    </>
  );
};

const Smallcase = ({ result }: { result: Analysis }) => {
  const { from, to, n, amount, latest, splits, chartError } = useMomentum();
  const key = [from, to, n, amount].join();
  const [done, setDone] = useState<Set<string>>(() => {
    try {
      const saved = JSON.parse(store.get("ticks") || "null");
      return new Set<string>(saved?.key === key ? saved.done : []);
    } catch { return new Set<string>(); }
  });
  const rows = [...result.actions].sort((a, b) => KINDS[a.kind][0] - KINDS[b.kind][0] || (a.pos ?? 999) - (b.pos ?? 999));
  const buys = rows.filter((a) => a.kind === "buy"), todo = rows.filter((a) => chartError || a.kind !== "hold");
  const tick = (sym: string) => {
    const next = new Set(done);
    if (!next.delete(sym)) next.add(sym);
    setDone(next);
    store.set("ticks", JSON.stringify({ key, done: Array.from(next) }));
  };
  return (
    <>
      <div className="head">
        <div><h1>Fill in smallcase</h1><p>Final share counts for {niceDate(to)}: {count(result.target.length, "stock")}, {inr(amount)}</p></div>
        <Link className="btn" to="/momentum">Change dates or amount</Link>
      </div>
      {to !== latest && <p className="err" role="alert">These share counts are for {niceDate(to)}, not the newest list ({niceDate(latest)}).</p>}
      <SplitNotes splits={splits} />
      <SplitCheckFailed />
      <section className="panel steps">
        <div className="step"><h2>1. Add the new stocks</h2>
          <p>{buys.length ? "In smallcase, press Ctrl+K and add these. Select a ticker to copy it." : "There are no new stocks to add this time."}</p>
          <ul className="adds">{buys.map((a) => <li key={a.sym}><Copy text={a.sym}>{a.sym}</Copy><span className="co" style={{ maxWidth: "none" }}>{a.name}</span></li>)}</ul></div>
        <div className="step"><h2>2. Fill every share count</h2><p>Copy the list, go to your smallcase Manage page, then click the bookmark.</p>
          <div className="row"><Copy className="btn main" text={listText(to, result.target)}>Copy list</Copy><Bookmark /></div>
          <p className="small">First time only: drag the dashed button to your bookmarks bar. Press Ctrl+Shift+B if the bar is hidden.</p></div>
        <div className="step"><h2>3. Review the orders yourself</h2><p>The bookmark only types numbers. It never places an order.</p>
          <Link className="btn" to="/momentum/practice">Try it on a practice page</Link></div>
      </section>
      <section className="panel">
        <div className="ph"><h2>Or type them in yourself</h2><span className="small mute" role="status">{todo.filter((a) => done.has(a.sym)).length} of {todo.length} done</span></div>
        <div className="scroll"><table>
          <thead><tr><th className="l">Done</th><th className="l">Stock</th><th className="l hide">What to do</th><th className="hide">Change</th><th>Set shares to</th></tr></thead>
          <tbody>{rows.map((a) => {
            const unsure = chartError && a.kind !== "sell" && a.kind !== "buy";
            const [, text, color] = unsure ? [0, "Set shares", "mid"] : KINDS[a.kind];
            return <tr key={a.sym} className={done.has(a.sym) ? "done" : ""}>
              <td className="l">{(unsure || a.kind !== "hold") && <input type="checkbox" className="tick" checked={done.has(a.sym)} onChange={() => tick(a.sym)} aria-label={`${a.sym} done`} />}</td>
              <td className="l"><Stock sym={a.sym} name={a.name} /></td>
              <td className={`l hide ${color}`}>{text}</td>
              <td className="hide mute">{chartError ? "Not checked" : a.change ? (a.change > 0 ? "+" : "−") + Math.abs(a.change) : "0"}</td>
              <td><span className="want">{a.target}</span></td>
            </tr>;
          })}</tbody>
        </table></div>
        <p className="small mute foot">Change assumes you hold the {niceDate(from)} list for {inr(amount)}. If your holdings differ, the final counts are still right and smallcase works out the change.</p>
      </section>
    </>
  );
};

export const SmallcasePage = () => {
  const { from, to, n, amount } = useMomentum();
  return <Ready title="Fill in smallcase">{(result) => <Smallcase key={[from, to, n, amount].join()} result={result} />}</Ready>;
};

interface PracticeRow { sym: string; name: string; was: number; text: string }

const Practice = ({ result }: { result: Analysis }) => {
  const { to } = useMomentum();
  const start = (): PracticeRow[] => result.holdings.map((h) => ({ sym: h.sym, name: h.name, was: h.held, text: String(h.held) }));
  const [rows, setRows] = useState(start);
  const [message, setMessage] = useState("");
  const closeFiller = () => document.getElementById("pmv-fill")?.remove();

  useEffect(() => {
    document.documentElement.dataset.pmvPractice = "1";
    return () => { delete document.documentElement.dataset.pmvPractice; closeFiller(); };
  }, []);

  const missing = result.target.filter((t) => !rows.some((r) => r.sym === t.sym));
  const runFiller = () => {
    const script = document.createElement("script");
    script.textContent = `(${pmvFillSource})()`;
    document.body.append(script);
    script.remove();
  };
  const review = () => {
    const wanted = new Map(result.target.map((t) => [t.sym, t.shares]));
    const ok = !missing.length && rows.every((r) => Number(r.text) === (wanted.get(r.sym) ?? 0));
    setMessage(ok ? "All share counts are correct. Practice only, no order placed." : "Some share counts do not match your list yet.");
  };
  return (
    <>
      <div className="head">
        <div><h1>Practice page</h1><p>A stand-in for the smallcase Manage page. Nothing here is real or sent anywhere.</p></div>
        <div className="ticks"><button className="btn" onClick={() => { closeFiller(); setMessage(""); setRows(start()); }}>Start again</button><Link className="btn" to="/momentum/smallcase">Back</Link></div>
      </div>
      <section className="panel steps">
        <div className="step"><h2>1. Add the new stocks</h2><p>{missing.length ? `${count(missing.length, "stock")} still to add.` : "All new stocks are on the page."}</p>
          <button className="btn" disabled={!missing.length} onClick={() => { closeFiller(); setRows([...rows, ...missing.map((t) => ({ sym: t.sym, name: t.name, was: 0, text: "1" }))]); }}>Add them for me</button></div>
        <div className="step"><h2>2. Copy, then run the bookmark</h2><p>This button runs the same code as the bookmark.</p>
          <div className="row"><Copy className="btn" text={listText(to, result.target)}>Copy list</Copy><button className="btn main" onClick={runFiller}>Fill p=mv shares</button></div></div>
        <div className="step"><h2>3. Review</h2><p>On smallcase, this is where you check and place the orders.</p>
          <button className="btn" onClick={review}>Review orders</button><p className="small" role="status">{message}</p></div>
      </section>
      <section className="panel"><div className="scroll" style={{ paddingTop: 14 }}><table>
        <thead><tr><th className="l">Stocks ({rows.length}/50)</th><th>Shares</th><th>Change</th></tr></thead>
        <tbody>{rows.map((r, i) => {
          const change = (Number(r.text) || 0) - r.was;
          return <tr key={r.sym}>
            <td className="l" style={{ whiteSpace: "normal" }}><div>{r.name}</div><div className="small mute">{r.sym}</div></td>
            <td><input className="qty" inputMode="numeric" value={r.text} aria-label={`${r.sym} shares`}
              onChange={(e) => { const text = e.target.value.replace(/\D/g, ""); setRows((all) => all.map((x, j) => (j === i ? { ...x, text } : x))); }} /></td>
            <td className={tone(change)}>{change}</td>
          </tr>;
        })}</tbody>
      </table></div></section>
    </>
  );
};

export const PracticePage = () => <Ready title="Practice page">{(result) => <Practice result={result} />}</Ready>;
