import React, { useEffect, useMemo, useRef, useState } from "react";
import { count, inr, niceDate } from "../format";
import { CsvHolding, parseSmallcaseCsv, planFromScorecard, PlanKind, PlanRow } from "../scorecard";
import { useScorecard } from "../useScorecard";
import { Balls, Failed, Loading, Note, Stock } from "../ui";

const PARTS: [PlanKind, string, string][] = [
  ["sell", "Sell all", "down"],
  ["buy", "Buy new", "up"],
  ["keep", "Keep and adjust", ""],
  ["review", "Decide yourself: not in the scorecard", "mid"],
];

const orderText = (r: PlanRow) => {
  if (r.kind === "review") return ["No order", "Check this one"];
  if (r.kind === "buy" && !r.target) return ["No price", "Work out the count yourself"];
  if (!r.change) return ["No order", "Keep as is"];
  return [`${r.change > 0 ? "Buy" : "Sell"} ${Math.abs(r.change)}`, inr(Math.abs(r.amount))];
};

export const RebalancePage = () => {
  const { date, cards, error, retry } = useScorecard();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<{ holdings: CsvHolding[]; notes: string[] } | null>(null);
  const [problem, setProblem] = useState("");
  const [over, setOver] = useState(false);
  const [size, setSize] = useState("15");

  const read = async (f?: File) => {
    if (!f) return;
    setProblem("");
    try {
      const parsed = parseSmallcaseCsv(await f.text());
      setFile(parsed);
      setSize(String(parsed.holdings.length));
    } catch (e) {
      setProblem((e as Error).message);
    }
  };

  const wanted = Math.floor(Number(size));
  const valid = wanted >= 1 && wanted <= (cards?.length || 200);
  const [lastGood, setLastGood] = useState(15);
  useEffect(() => { if (valid) setLastGood(wanted); }, [valid, wanted]);
  const plan = useMemo(() => (file && cards ? planFromScorecard(file.holdings, cards, valid ? wanted : lastGood) : null), [file, cards, valid, wanted, lastGood]);
  const how = (kind: PlanKind) => plan!.rows.filter((r) => r.kind === kind);
  const left = plan ? plan.sold - plan.bought : 0;

  return (
    <>
      <div className="head">
        <div><h1>Rebalance</h1><p>Uses the Stock Balls score{date && ` from ${niceDate(date)}`}, not your momentum score</p></div>
        {file && <button className="btn" onClick={() => setFile(null)}>Use a different file</button>}
      </div>
      <Note>This page picks the top stocks by the Stock Balls score. That score is our own summary of Tickertape's colours, not a signal to buy. Stocks with the same score share a rank; if they tie for the last place, the one listed first is picked.</Note>
      {error ? <Failed error={error} retry={retry} /> : !cards ? <Loading what="the scorecard" /> : !plan ? (
        <div className={`drop ${over ? "over" : ""}`} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); read(e.dataTransfer.files[0]); }}>
          <h2>Add your smallcase export</h2>
          <p className="mute">In smallcase, choose Export to CSV. The file is read in your browser and is never uploaded.</p>
          <input ref={input} type="file" accept=".csv,text/csv" hidden aria-label="smallcase CSV file" onChange={(e) => { read(e.target.files?.[0]); e.target.value = ""; }} />
          <button className="btn main" onClick={() => input.current!.click()}>Choose CSV file</button>
          {problem && <p className="down" role="alert" style={{ marginTop: 16 }}>{problem}</p>}
        </div>
      ) : <>
        {!!file!.notes.length && <Note>{file!.notes.join(" ")}</Note>}
        <section className="panel stats">
          <div><span className="mute">Portfolio value</span><b>{inr(plan.total)}</b></div>
          <div><span className="mute">You sell {count(how("sell").length, "stock")}, plus trims</span><b>{inr(plan.sold)}</b></div>
          <div><span className="mute">You buy {count(how("buy").length, "stock")}, plus top-ups</span><b>{inr(plan.bought)}</b></div>
          <div><span className="mute">{left >= 0 ? "Cash left over" : "Extra cash needed"}</span><b>{inr(Math.abs(left))}</b></div>
        </section>
        <section className="panel">
          <div className="ph"><h2>Orders to place</h2>
            <label className="small mute ticks">Portfolio size <input className="search" style={{ width: 72 }} type="number" min="1" max={cards.length} value={size}
              onChange={(e) => setSize(e.target.value)} onBlur={() => !valid && setSize(String(lastGood))} /></label></div>
          <div className="scroll"><table>
            <thead><tr><th className="l">#</th><th className="l">Stock</th><th className="l hide">Scorecard</th><th className="hide">You hold</th><th className="hide">Target</th><th>Order</th></tr></thead>
            <tbody>{PARTS.map(([kind, title, color]) => !!how(kind).length && <React.Fragment key={kind}>
              <tr><td className="l" colSpan={6} style={{ background: "var(--raise)" }}><b className={`tag ${color}`}>{title}</b></td></tr>
              {how(kind).map((r) => {
                const [main, sub] = orderText(r);
                return <tr key={r.sym}>
                  <td className="l pos">{r.pos}</td>
                  <td className="l"><Stock sym={r.sym} name={r.name} link={r.card?.link} />{r.redFlag && <span className="small down">Has a red flag</span>}</td>
                  <td className="l hide">{r.card ? <Balls card={r.card.score_card} /> : "Not scored"}</td>
                  <td className="hide">{r.held || "None"}</td>
                  <td className="hide">{kind === "review" ? "Your choice" : r.target || "None"}</td>
                  <td>{main}<span className="small mute" style={{ display: "block" }}>{sub}</span></td>
                </tr>;
              })}
            </React.Fragment>)}</tbody>
          </table></div>
        </section>
      </>}
    </>
  );
};
