import type { Scorecard } from "./api";

export const CHECKS: [name: string, short: string][] = [
  ["Growth", "G"],
  ["Performance", "Pe"],
  ["Profitability", "Pr"],
  ["Valuation", "V"],
  ["Entry point", "E"],
  ["Red flags", "R"],
];

export interface CsvHolding {
  sym: string;
  name: string;
  shares: number;
  price: number;
}

const clean = (raw = "") => raw.replace(/\uFEFF/g, "").trim();
const toNumber = (raw = "") => parseFloat(clean(raw).replace(/[₹%\s,]/g, ""));

const parseCsv = (text: string): string[][] => {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch !== '"') field += ch;
      else if (text[i + 1] === '"') {
        field += '"';
        i++;
      } else quoted = false;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      rows.push([...row, field]);
      field = "";
      row = [];
    } else field += ch;
  }
  if (field || row.length) rows.push([...row, field]);
  return rows;
};

/** Reads a smallcase CSV export. The holdings table sits below a few rows of other details. */
export const parseSmallcaseCsv = (text: string) => {
  const rows = parseCsv(text);
  const has = (r: string[], word: string) => r.some((c) => c.toLowerCase().includes(word));
  const top = rows.findIndex((r) => has(r, "ticker") && has(r, "shares"));
  if (top < 0)
    throw new Error("This file has no holdings table. Use the CSV from Export in smallcase; it has Ticker and Shares columns.");
  const col = (word: string) => rows[top].findIndex((h) => h.toLowerCase().includes(word));
  const at = { name: col("name"), sym: col("ticker"), price: col("current price"), shares: col("shares") };

  const bySym = new Map<string, CsvHolding>();
  const merged = new Set<string>();
  let skipped = 0;
  rows.slice(top + 1).forEach((r) => {
    const sym = clean(r[at.sym]).toUpperCase();
    const shares = toNumber(r[at.shares]);
    if (!sym || !(shares > 0)) {
      if (r.some((c) => c.trim())) skipped++;
      return;
    }
    const price = toNumber(r[at.price]) || 0;
    const old = bySym.get(sym);
    if (old) {
      const total = old.shares + shares;
      old.price = (old.price * old.shares + price * shares) / total;
      old.shares = total;
      merged.add(sym);
    } else bySym.set(sym, { sym, name: clean(r[at.name]) || sym, shares, price });
  });
  if (!bySym.size) throw new Error("No holdings were found in this file.");

  const notes: string[] = [];
  if (merged.size) notes.push(`Added together repeated rows for ${Array.from(merged).join(", ")}.`);
  if (skipped) notes.push(`Skipped ${skipped} ${skipped === 1 ? "row" : "rows"} without a ticker or share count.`);
  return { holdings: Array.from(bySym.values()), notes };
};

/** Position of each stock in a list sorted by score. Stocks showing the same score share one: 1, 2, 2, 4. */
export const tiedRanks = (sorted: Scorecard[]) => {
  const shown = (c: Scorecard) => Math.round(c.composite_score * 1000);
  const ranks: number[] = [];
  sorted.forEach((c, i) => ranks.push(i && shown(c) === shown(sorted[i - 1]) ? ranks[i - 1] : i + 1));
  return ranks;
};

export type PlanKind = "sell" | "buy" | "keep" | "review";

export interface PlanRow {
  sym: string;
  name: string;
  kind: PlanKind;
  pos: number | null;
  card: Scorecard | null;
  held: number;
  target: number;
  change: number;
  amount: number;
  redFlag: boolean;
}

/**
 * Equal weight across the top `size` scorecard stocks; a held stock with a red flag is sold.
 * `pos` is the shared rank to show. `slot` is the place in the list, so a tie at the cut-off still gives `size` stocks.
 */
export const planFromScorecard = (holdings: CsvHolding[], cards: Scorecard[], size: number) => {
  const ranked = [...cards].sort((a, b) => b.composite_score - a.composite_score);
  const ranks = tiedRanks(ranked);
  const place = new Map(ranked.map((c, i) => [c.symbol.toUpperCase(), { slot: i + 1, pos: ranks[i], card: c }]));
  const total = holdings.reduce((s, h) => s + h.shares * h.price, 0);
  const sharesAt = (price: number) => (price > 0 ? Math.max(1, Math.round(total / size / price)) : 0);

  const rows: PlanRow[] = holdings.map((h) => {
    const hit = place.get(h.sym);
    const base = { sym: h.sym, name: h.name, held: h.shares, pos: hit?.pos ?? null, card: hit?.card ?? null };
    if (!hit) return { ...base, kind: "review", target: h.shares, change: 0, amount: 0, redFlag: false };
    const redFlag = hit.card.score_card?.["Red flags"] === "red";
    const sell = hit.slot > size || redFlag;
    const target = sell ? 0 : h.price ? sharesAt(h.price) : h.shares;
    const change = target - h.shares;
    return { ...base, name: hit.card.stock || h.name, kind: sell ? "sell" : "keep", target, change, amount: change * h.price, redFlag };
  });
  const owned = new Set(holdings.map((h) => h.sym));
  place.forEach(({ slot, pos, card }, sym) => {
    if (slot > size || owned.has(sym)) return;
    const target = sharesAt(card.price ?? 0);
    rows.push({
      sym, name: card.stock, kind: "buy", pos, card, held: 0, target, change: target,
      amount: target * (card.price ?? 0), redFlag: card.score_card?.["Red flags"] === "red",
    });
  });
  const slotOf = (r: PlanRow) => place.get(r.sym)?.slot ?? 9999;
  rows.sort((a, b) => slotOf(a) - slotOf(b));
  return {
    rows,
    total,
    sold: rows.reduce((s, r) => s + Math.max(0, -r.amount), 0),
    bought: rows.reduce((s, r) => s + Math.max(0, r.amount), 0),
  };
};
