export const inr = (n: number, digits = 0) =>
  (n < 0 ? "−" : "") +
  "₹" +
  Math.abs(n).toLocaleString("en-IN", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });

export const signedInr = (n: number) => (n > 0 ? "+" : "") + inr(n);

export const pct = (n: number) =>
  (n > 0 ? "+" : n < 0 ? "−" : "") + Math.abs(n).toFixed(2) + "%";

export const tone = (n: number) => (n > 0 ? "up" : n < 0 ? "down" : "mute");

export const count = (n: number, word: string) =>
  `${n} ${word}${n === 1 ? "" : "s"}`;

export const niceDate = (iso: string) =>
  new Date(iso + "T00:00").toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

export const FIRST_DATE = "2023-10-04";

export const addDays = (iso: string, days: number) => {
  const d = new Date(iso + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

/** Today in India. The daily job runs in the morning, so before 9 AM it is still yesterday. */
export const latestDate = (now = Date.now()) => {
  const ist = new Date(now + 5.5 * 3600e3);
  const iso = ist.toISOString().slice(0, 10);
  return ist.getUTCHours() < 9 ? addDays(iso, -1) : iso;
};

const isWeekend = (iso: string) =>
  [0, 6].includes(new Date(iso + "T12:00:00Z").getUTCDay());

/** Weekdays from one date to another, both ends always included, thinned to at most `max`. */
export const sampleDates = (from: string, to: string, max: number) => {
  const all: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1))
    if (!isWeekend(d) || d === from || d === to) all.push(d);
  if (all.length <= max) return all;
  return Array.from(
    { length: max },
    (_, i) => all[Math.round((i * (all.length - 1)) / (max - 1))]
  );
};
