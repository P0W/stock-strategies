import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { inr, niceDate, tone } from "./format";
import { CHECKS } from "./scorecard";

const ICONS = {
  momentum: <><path d="M3 17l6-6 4 4 8-9" /><path d="M15 6h6v6" /></>,
  balls: <><circle cx="6" cy="6" r="2.5" /><circle cx="6" cy="18" r="2.5" /><path d="M12 6h9M12 18h9" /></>,
  swap: <path d="M4 8h14l-4-4M20 16H6l4 4" />,
  news: <><path d="M4 5h13v14H6a2 2 0 01-2-2z" /><path d="M17 9h3v8a2 2 0 01-2 2M8 9h5M8 13h5" /></>,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4 21c1-4 4-6 8-6s7 2 8 6" /></>,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2" /></>,
  moon: <path d="M20 14A8 8 0 0110 4a8 8 0 1010 10z" />,
  out: <path d="M10 4H5v16h5M15 8l4 4-4 4M19 12H9" />,
  close: <path d="M5 5l14 14M19 5L5 19" />,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8v.1" /></>,
};
export type IconName = keyof typeof ICONS;

export const Icon = ({ name }: { name: IconName }) => (
  <svg className="i" viewBox="0 0 24 24" aria-hidden="true">{ICONS[name]}</svg>
);

export const Note = ({ children }: { children: React.ReactNode }) => (
  <div className="note" role="status"><Icon name="info" /><span>{children}</span></div>
);

export const Failed = ({ error, retry }: { error: string; retry?: () => void }) => (
  <div className="panel wait" role="alert">
    <p>{error}</p>
    {retry && <p style={{ marginTop: 14 }}><button className="btn" onClick={retry}>Try again</button></p>}
  </div>
);

export const Loading = ({ what }: { what: string }) => (
  <div className="panel wait" role="status">Loading {what}…</div>
);

export const Stock = ({ sym, name, link, onOpen }: {
  sym: string; name: string; link?: string; onOpen?: () => void;
}) => (
  <>
    {onOpen ? <button className="sym" onClick={(e) => { e.stopPropagation(); onOpen(); }}>{sym}</button>
      : link ? <a className="sym" href={link} target="_blank" rel="noreferrer">{sym}</a>
      : <span className="sym">{sym}</span>}
    <span className="co">{name}</span>
  </>
);

export const Balls = ({ card }: { card: Record<string, string> | null | undefined }) => (
  <span className="dots">
    {CHECKS.map(([name, short]) => {
      const colour = card?.[name] ?? "none";
      const label = `${name}: ${colour === "none" ? "no data" : colour}`;
      return <span key={name} role="img" className={`dot ${colour}`} title={label} aria-label={label}>{short}</span>;
    })}
  </span>
);

/* ---- Charts ---- */

const points = (values: number[], w: number, h: number, pad = 2): [number, number][] => {
  const lo = Math.min(...values);
  const range = Math.max(...values) - lo || 1;
  return values.map((v, i) => [
    values.length < 2 ? w / 2 : (i / (values.length - 1)) * w,
    h - pad - ((v - lo) / range) * (h - 2 * pad),
  ]);
};
const path = (p: [number, number][]) =>
  p.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join("");

export const Line = ({ values, w, h, color, className, stretch, pad }: {
  values: number[]; w: number; h: number; color: string; className?: string; stretch?: boolean; pad?: number;
}) => (
  <svg className={className} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio={stretch ? "none" : undefined} aria-hidden="true">
    {values.length > 1 && <path d={path(points(values, w, h, pad))} fill="none" stroke={`var(--${color})`}
      strokeWidth={h < 40 ? 1.5 : 2} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />}
  </svg>
);

const H = 215, LEFT = 58, FOOT = 22;

export const ValueChart = ({ dates, values, invested, message }: {
  dates: string[]; values: number[]; invested: number; message?: string;
}) => {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  const [at, setAt] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = box.current!;
    const measure = () => setW(el.clientWidth - 32);
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  const last = values.length - 1;
  if (message || last < 1 || w < 50)
    return <div className="chart" ref={box}><p className="wait" role="status">{message}</p></div>;

  let lo = Math.min(...values, invested), hi = Math.max(...values, invested);
  const pad = (hi - lo) * 0.08 || 1;
  lo -= pad; hi += pad;
  const t0 = +new Date(dates[0]), span = +new Date(dates[last]) - t0;
  const x = (i: number) => LEFT + ((+new Date(dates[i]) - t0) / span) * (w - LEFT - 6);
  const y = (v: number) => 6 + ((hi - v) / (hi - lo)) * (H - FOOT - 6);
  const line = path(values.map((v, i) => [x(i), y(v)]));
  const color = `var(--${values[last] >= invested ? "up" : "down"})`;

  const raw = (hi - lo) / 4, mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((s) => s * mag).find((s) => s >= raw)!;
  const grid: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v < hi; v += step) grid.push(v);
  const label = (v: number) => (hi >= 1e5 ? `₹${(v / 1e5).toFixed(step < 1e3 ? 3 : 2)}L` : `₹${(v / 1e3).toFixed(1)}K`);
  const marks = Math.min(w < 500 ? 3 : 5, values.length);
  const ticks = Array.from({ length: marks }, (_, k) => Math.round((k * last) / (marks - 1)));
  const axisDate = (iso: string) => new Date(iso + "T00:00").toLocaleDateString("en-IN",
    span > 300 * 864e5 ? { month: "short", year: "2-digit" } : { day: "numeric", month: "short" });

  const move = (e: React.PointerEvent<SVGSVGElement>) => {
    const px = e.clientX - e.currentTarget.getBoundingClientRect().left;
    let best = 0;
    values.forEach((_, i) => { if (Math.abs(x(i) - px) < Math.abs(x(best) - px)) best = i; });
    setAt(best);
  };

  return (
    <div className="chart" ref={box}>
      <svg viewBox={`0 0 ${w} ${H}`} role="img" onPointerMove={move} onPointerLeave={() => setAt(null)}
        aria-label={`Value from ${niceDate(dates[0])} to ${niceDate(dates[last])}: ${inr(values[0])} to ${inr(values[last])}`}>
        {grid.map((v) => <g key={v}>
          <line x1={LEFT} x2={w} y1={y(v)} y2={y(v)} stroke="var(--line)" />
          <text x={LEFT - 10} y={y(v) + 4} textAnchor="end" fontSize="12" fill="var(--mute)">{label(v)}</text>
        </g>)}
        <line x1={LEFT} x2={w} y1={y(invested)} y2={y(invested)} stroke="var(--mute)" strokeDasharray="3 4" />
        <path d={`${line}L${x(last)} ${H - FOOT}L${LEFT} ${H - FOOT}Z`} fill={color} opacity=".09" />
        <path d={line} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" />
        {ticks.map((i, k) => <text key={k} x={x(i)} y={H - 2} fontSize="12" fill="var(--mute)"
          textAnchor={!k ? "start" : k === marks - 1 ? "end" : "middle"}>{axisDate(dates[i])}</text>)}
        {at !== null && at <= last && <>
          <line x1={x(at)} x2={x(at)} y1="0" y2={H - FOOT} stroke="var(--mute)" />
          <circle cx={x(at)} cy={y(values[at])} r="4" fill={color} stroke="var(--surface)" strokeWidth="2" />
        </>}
      </svg>
      {at !== null && at <= last && <div className="tip" style={{
        opacity: 1,
        left: Math.max(95, Math.min(w - 70, x(at) + 16)),
        top: Math.max(48, y(values[at]) + 10),
      }}>{niceDate(dates[at])}: {inr(values[at])}</div>}
    </div>
  );
};

export const Spark = ({ values }: { values: number[] }) => (
  <Line className="spark" values={values} w={74} h={24} color={tone(values[values.length - 1] - values[0])} />
);

/* ---- Side drawer ---- */

export const Drawer = ({ label, onClose, children }: {
  label: string; onClose: () => void; children: React.ReactNode;
}) => {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    if (!el.open) el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog ref={ref} className="drawer" aria-label={label} onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={(e) => { if (e.target === ref.current && e.clientX < ref.current!.getBoundingClientRect().left) onClose(); }}>
      {children}
    </dialog>
  );
};

/* ---- Copy button ---- */

const copyText = async (text: string) => {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    document.body.append(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    return ok;
  }
};

export const Copy = ({ text, children, className = "copy" }: {
  text: string; children: React.ReactNode; className?: string;
}) => {
  const [state, setState] = useState<"" | "Copied" | "Not copied">("");
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <button className={`${className} ${state === "Copied" ? "ok" : ""}`} onClick={async () => {
      setState((await copyText(text)) ? "Copied" : "Not copied");
      clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setState(""), 1400);
    }}>{state || children}</button>
  );
};
