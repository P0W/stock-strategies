import { findConsensus } from "./consensus";

const call = (stock: string, broker: string, recommendation: string, target_price: number, published_date = "January 01, 2027") =>
  ({ stock, broker, recommendation, target_price, published_date, url: "" });

test("one broker repeating a call is not consensus", () => {
  expect(findConsensus([call("A", "X", "Buy", 10), call("A", "x ", "Buy", 12), call("A", "X", "Buy", 14)])).toEqual([]);
});

test("uses each broker's latest call and puts the most covered stock first", () => {
  const found = findConsensus([
    call("A", "X", "Buy", 100), call("A Ltd", "Y", "Sell", 60), call("A", "X", "Sell", 50),
    call("B", "X", "Buy", 10), call("B", "Y", "Accumulate", 20), call("B", "Z", "Buy", 30),
  ]);
  expect(found.map((f) => [f.stock, f.verdict, f.strong, f.average])).toEqual([["B", "All buy", true, 20], ["A", "Mixed", false, 80]]);
});

test("a missing date does not hide a broker's newer call", () => {
  const found = findConsensus([call("A", "X", "Buy", 100), call("A", "Y", "Buy", 100, ""), call("A", "X", "Sell", 50, "January 02, 2027")]);
  expect(found[0]).toMatchObject({ verdict: "Mixed", average: 75 });
});

test("ignores missing targets in the average", () => {
  expect(findConsensus([call("A", "X", "Hold", 0), call("A", "Y", "Neutral", 40)])[0]).toMatchObject({ verdict: "All hold", average: 40, low: 40 });
});