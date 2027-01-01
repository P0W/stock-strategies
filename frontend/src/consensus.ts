import { BrokerCall } from "./api";

export const plain = (name: string) => name.toLowerCase().replace(/\b(ltd|limited|the)\b|[^a-z0-9]/g, "");
export const callColor = (text: string) => (/buy|accumulate|add|outperform|overweight/i.test(text) ? "up" : /sell|reduce|under/i.test(text) ? "down" : "mid");
export const tally = (items: string[]) => {
  const counts = new Map<string, number>();
  items.forEach((i) => counts.set(i, (counts.get(i) ?? 0) + 1));
  return Array.from(counts).sort((a, b) => b[1] - a[1]);
};

const VERDICT = { up: "All buy", mid: "All hold", down: "All sell" };

const time = (c: BrokerCall) => +new Date(c.published_date) || 0;

// Only each broker's latest call counts, so one broker repeating itself is not consensus.
export const findConsensus = (calls: BrokerCall[]) => {
  const byStock = new Map<string, Map<string, BrokerCall>>();
  calls.forEach((c) => {
    const key = plain(c.stock);
    if (!byStock.has(key)) byStock.set(key, new Map());
    const brokers = byStock.get(key)!;
    const broker = c.broker.trim().toLowerCase();
    const known = brokers.get(broker);
    if (!known || time(c) > time(known)) brokers.set(broker, c);
  });
  return Array.from(byStock.values())
    .filter((brokers) => brokers.size > 1)
    .map((brokers) => {
      const latest = Array.from(brokers.values());
      const colors = new Set(latest.map((c) => callColor(c.recommendation)));
      const agree = colors.size === 1;
      const color = callColor(latest[0].recommendation) as keyof typeof VERDICT;
      const targets = latest.map((c) => c.target_price).filter((t) => t > 0);
      return {
        stock: latest[0].stock,
        brokers: latest.map((c) => c.broker),
        calls: tally(latest.map((c) => c.recommendation)).map(([name, n]) => `${n} ${name}`).join(", "),
        verdict: agree ? VERDICT[color] : "Mixed",
        color: agree ? color : "mid",
        strong: agree && latest.length > 2,
        average: targets.length ? targets.reduce((a, b) => a + b, 0) / targets.length : null,
        low: Math.min(...targets),
        high: Math.max(...targets),
      };
    })
    .sort((a, b) => b.brokers.length - a.brokers.length);
};