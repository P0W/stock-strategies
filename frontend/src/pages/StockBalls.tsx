import React, { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { inr, niceDate } from "../format";
import { CHECKS, tiedRanks } from "../scorecard";
import { useScorecard } from "../useScorecard";
import { Balls, Failed, Icon, Loading, Note, Stock } from "../ui";

const COLOUR: Record<string, number> = { green: 2, yellow: 1, red: 0 };

export const StockBallsPage = () => {
  const { date, cards, error, retry } = useScorecard();
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("score");
  const [reverse, setReverse] = useState(false);

  const rows = useMemo(() => {
    const ranks = tiedRanks(cards ?? []);
    const ranked = (cards ?? []).map((c, i) => ({ ...c, pos: ranks[i] }));
    if (sort === "name") ranked.sort((a, b) => a.symbol.localeCompare(b.symbol));
    else if (sort !== "score") {
      const colour = (c: (typeof ranked)[0]) => COLOUR[c.score_card?.[sort]] ?? -1;
      ranked.sort((a, b) => colour(b) - colour(a) || a.pos - b.pos);
    }
    if (reverse) ranked.reverse();
    const q = search.trim().toLowerCase();
    return q ? ranked.filter((c) => `${c.symbol} ${c.stock}`.toLowerCase().includes(q)) : ranked;
  }, [cards, sort, reverse, search]);

  return (
    <>
      <div className="head">
        <div><h1>Stock Balls</h1><p>Company quality score{date && `, ${niceDate(date)}`}. Separate from your momentum score.</p></div>
        <Link className="btn" to="/csv-rebalance"><Icon name="swap" />Rebalance with this list</Link>
      </div>
      {error ? <Failed error={error} retry={retry} /> : !cards ? <Loading what="the scorecard" /> : <>
        <Note>This score is our own summary of Tickertape's colours. Use it as a quick health check, not as a signal to buy. Stocks with the same score share a rank.</Note>
        <section className="panel">
          <div className="bar">
            <input className="search" type="search" placeholder="Search stocks" aria-label="Search stocks" value={search} onChange={(e) => setSearch(e.target.value)} />
            <label className="field"><select aria-label="Sort by" value={sort} onChange={(e) => { setSort(e.target.value); setReverse(false); }}>
              <option value="score">Highest score</option><option value="name">Name</option>
              {CHECKS.map(([name]) => <option key={name} value={name}>Best {name.toLowerCase()}</option>)}
            </select></label>
            <button className="btn" aria-pressed={reverse} onClick={() => setReverse(!reverse)}>{reverse ? "Normal order" : "Reverse order"}</button>
            <div className="legend"><span><i className="dot green" />Good</span><span><i className="dot yellow" />Neutral</span><span><i className="dot red" />Caution</span></div>
          </div>
          <div className="scroll" style={{ paddingTop: 12 }}><table className="balls">
            <thead><tr><th className="l">#</th><th className="l">Stock</th><th className="l">Scorecard</th><th className="hide">Price</th><th>Score</th></tr></thead>
            <tbody>
              {rows.map((c) => <tr key={c.symbol}>
                <td className="l pos">{c.pos}</td>
                <td className="l"><Stock sym={c.symbol} name={c.stock} link={c.link} /></td>
                <td className="l"><Balls card={c.score_card} /></td>
                <td className="hide">{c.price ? inr(c.price, 2) : "No price"}</td>
                <td><span className="strong">{(c.composite_score * 100).toFixed(1)}</span></td>
              </tr>)}
              {!rows.length && <tr><td className="l" colSpan={5}>No stock matches that search.</td></tr>}
            </tbody>
          </table></div>
        </section>
      </>}
    </>
  );
};
