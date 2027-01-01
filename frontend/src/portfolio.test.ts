import type { RankedStock, Ranking, Scorecard } from "./api";
import { analyse, build, findSplits, readDrop } from "./portfolio";
import { parseSmallcaseCsv, planFromScorecard, tiedRanks } from "./scorecard";

const ranking = (date: string, prices: Record<string, number>, week = 0): Ranking => {
  const list = Object.entries(prices).map(([sym, price], i): RankedStock => ({
    sym, name: sym, price, score: 1, pos: i + 1, week,
  }));
  return { date, list, by: new Map(list.map((s) => [s.sym, s])), links: {} };
};

test("weights round like the Python backend", () => {
  const list = ranking("2026-01-01", Object.fromEntries(Array.from({ length: 32 }, (_, i) => [`S${i}`, 1]))).list;
  // 100 / 32 = 3.125, which Python rounds to 3.12.
  expect(build(list, 32, 100000)[0].shares).toBe(3120);
});

test("stocks too expensive for the amount are passed over", () => {
  const { list } = ranking("2026-01-01", { A: 10, DEAR: 90000, B: 20 });
  expect(build(list, 2, 1000).map((s) => s.sym)).toEqual(["A", "B"]);
});

test.each([
  ["1:1 bonus", 0.5, 1, 2],
  ["1:2 bonus", 0.66, -3, 1.5],
  ["1:20 split", 0.0505, 0, 20],
  ["crash near a 1:2 bonus ratio", 0.674, -37, undefined],
  ["ordinary fall", 0.8, -20, undefined],
  ["fall that fits no split", 0.5707, -5, null],
])("%s", (_, ratio, week, expected) => {
  expect(readDrop(ratio, week)).toBe(expected);
});

test("a split is dated to the day and does not count as a loss", async () => {
  const before = { A: 100, B: 50 }, splitDay = { A: 51, B: 50 }, after = { A: 55, B: 50 };
  const pricesOn = async (date: string) => (date < "2026-01-07" ? before : splitDay);
  const from = ranking("2026-01-01", before), to = ranking("2026-01-20", after);
  const days = [{ date: from.date, prices: before }, { date: to.date, prices: after }];
  const splits = await findSplits(["A", "B"], days, pricesOn, async (d) => ranking(d, after));
  expect(splits).toMatchObject([{ sym: "A", date: "2026-01-07", k: 2 }]);

  const result = analyse(from, to, 2, 10000, days, splits);
  const a = result.holdings[0];
  expect([a.held, a.paid]).toEqual([100, 50]);
  expect(a.ret).toBeCloseTo(10);
  expect(result.value).toBeCloseTo(10500);
  expect(result.values[1]).toBeCloseTo(result.value);
});

test("a stock that left the index keeps its last price and is sold", () => {
  const from = ranking("2026-01-01", { A: 100, B: 100 }), to = ranking("2026-01-03", { B: 100, C: 100 });
  const days = [from, ranking("2026-01-02", { A: 90, B: 100 }), to].map(({ date, list }) => ({
    date, prices: Object.fromEntries(list.map((s) => [s.sym, s.price])),
  }));
  const { holdings, actions } = analyse(from, to, 2, 1000, days, []);
  expect(holdings[0]).toMatchObject({ now: 90, current: false });
  expect(actions.map((a) => [a.sym, a.kind, a.change])).toEqual([["A", "sell", -5], ["B", "hold", 0], ["C", "buy", 5]]);
});

const CSV = `Smallcase,p=mv\r\n\r\nName,Ticker,Current Price (Rs.),Shares\r\n"Alpha, Ltd",A,"1,000",10\r\nAlpha,A,1000,5\r\nOld,GONE,100,10\r\nFlagged,F,100,40\r\nTotal,,,\r\n`;

test("smallcase CSV: quoted commas, repeated stocks and total rows", () => {
  const { holdings, notes } = parseSmallcaseCsv(CSV);
  expect(holdings).toEqual([
    { sym: "A", name: "Alpha, Ltd", shares: 15, price: 1000 },
    { sym: "GONE", name: "Old", shares: 10, price: 100 },
    { sym: "F", name: "Flagged", shares: 40, price: 100 },
  ]);
  expect(notes).toHaveLength(2);
  expect(() => parseSmallcaseCsv("a,b\n1,2")).toThrow(/Ticker and Shares/);
});

test("scorecard plan sells red flags and leaves unscored stocks alone", () => {
  const card = (symbol: string, composite_score: number, price?: number, flag = "green"): Scorecard => ({
    symbol, stock: symbol, composite_score, price, link: "", score_card: { "Red flags": flag },
  });
  const cards = [card("F", 0.9, 100, "red"), card("N", 0.8), card("A", 0.7, 1000), card("Z", 0.1, 10)];
  const plan = planFromScorecard(parseSmallcaseCsv(CSV).holdings, cards, 4);
  expect(plan.total).toBe(20000);
  expect(plan.rows.map((r) => [r.sym, r.kind, r.target, r.change])).toEqual([
    ["F", "sell", 0, -40], ["N", "buy", 0, 0], ["A", "keep", 5, -10], ["Z", "buy", 500, 500], ["GONE", "review", 10, 0],
  ]);
});

test("equal scores share a rank but the plan still buys exactly the chosen number", () => {
  const card = (symbol: string, composite_score: number): Scorecard => ({ symbol, stock: symbol, composite_score, price: 10, link: "", score_card: {} });
  const cards = [card("A", 0.3), card("B", 0.1 + 0.2 - 0.045), card("C", 0.255), card("D", 0.255), card("E", 0.1)];
  expect(tiedRanks(cards)).toEqual([1, 2, 2, 2, 5]);
  const plan = planFromScorecard([{ sym: "D", name: "D", shares: 30, price: 10 }], cards, 3);
  expect(plan.rows.map((r) => [r.sym, r.kind, r.pos])).toEqual([["A", "buy", 1], ["B", "buy", 2], ["C", "buy", 2], ["D", "sell", 2]]);
});