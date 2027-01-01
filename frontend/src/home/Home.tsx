import React, { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import "@fontsource/stix-two-text/400-italic.css";
import "./home.css";
import { useSession } from "../session";
import { useTheme } from "../theme";
import { Icon } from "../ui";
import { PICKS, startScene, STOCKS, WEIGHTS } from "./scene";

const signed = (x: number) => `${x < 0 ? "\u2212" : "+"}${Math.abs(x).toFixed(2)}`;

const Contribution = ({ symbol, name, value }: { symbol: string; name: string; value: number }) => {
  const size = Math.min(50, (Math.abs(value) / 1.7) * 50);
  return (
    <div className="h-row">
      <span className="h-math" aria-hidden="true">{symbol}</span>
      <span className="h-track"><i className={value < 0 ? "neg" : ""} style={{ width: `${size}%`, left: `${value < 0 ? 50 - size : 50}%` }} /></span>
      <span><span className="sr">{name} </span>{signed(value)}</span>
    </div>
  );
};

/** Points given to each RSI value, as in _rsi_tent in get_stocks.py. */
const CURVE: [rsi: number, points: number][] = [[0, -1], [30, -0.5], [50, 0], [65, 1], [80, -0.5], [100, -1]];
const RsiCurve = () => {
  const x = (rsi: number) => 6 + rsi * 5.48;
  const y = (points: number) => 86 - points * 62;
  return (
    <svg viewBox="0 0 560 190" role="img" aria-label="Points by RSI. Zero at 50, a peak at 65, and below zero above 75.">
      <path d={`M6 ${y(0)}H554`} stroke="var(--line)" />
      <path d={`M${CURVE.map(([rsi, points]) => `${x(rsi)} ${y(points)}`).join("L")}`} fill="none" stroke="var(--accent)" strokeWidth="3" strokeLinejoin="round" />
      <circle cx={x(65)} cy={y(1)} r="6" fill="var(--accent)" />
      <text x={x(65) - 14} y="29" textAnchor="end">Peak at 65</text>
      <text x="6" y={y(0) - 9}>0 points</text>
      <text x="6" y="184">RSI 0</text>
      <text x="554" y="184" textAnchor="end">100</text>
    </svg>
  );
};

export const HomePage = () => {
  const { signInTrial } = useSession();
  const { theme, next, flip } = useTheme();
  const [paused, setPaused] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [past, setPast] = useState(0);
  const [picked, setPicked] = useState(0);
  const canvas = useRef<HTMLCanvasElement>(null);
  const tour = useRef<HTMLDivElement>(null);
  const hero = useRef<HTMLDivElement>(null);
  const steps = useRef<HTMLElement[]>([]);
  const copies = useRef<HTMLElement[]>([]);
  const scene = useRef<ReturnType<typeof startScene>>();

  useEffect(() => {
    scene.current = startScene({
      canvas: canvas.current!, tour: tour.current!, hero: hero.current!,
      steps: steps.current, copies: copies.current, onPast: setPast, onPick: setPicked,
    });
    return () => scene.current?.stop();
  }, []);
  useEffect(() => scene.current?.paint(), [theme]);
  useEffect(() => scene.current?.pause(paused), [paused]);
  useEffect(() => scene.current?.pick(picked), [picked]);

  const tryIt = async () => {
    setBusy(true);
    setError("");
    try {
      await signInTrial();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  const tryButton = <button className="btn main" disabled={busy} onClick={tryIt}>Try it without an account</button>;
  const problem = error && <p className="err solo" role="alert">{error}</p>;
  const showHow = () => {
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    steps.current[0].scrollIntoView({ behavior: calm ? "auto" : "smooth" });
  };
  const step = (i: number, children: React.ReactNode) => (
    <section className="h-step" ref={(el) => { if (el) steps.current[i] = el; }}>
      <div><div className="h-wrap"><div className="h-copy" ref={(el) => { if (el) copies.current[i] = el; }}>{children}</div></div></div>
    </section>
  );
  const stock = STOCKS[picked];

  return (
    <div className="home">
      <main>
        <div ref={tour}>
          <div className="h-stage">
            <header><div className="h-wrap">
              <span className="logo">p<b>=</b>mv</span>
              <button className="btn h-icon" onClick={() => setPaused(!paused)} aria-label={paused ? "Play the animation" : "Pause the animation"}>
                <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d={paused ? "M8 5v14l11-7z" : "M9 5v14M15 5v14"} /></svg>
              </button>
              <button className="btn h-icon" onClick={flip} aria-label={`Switch to ${next} mode`}><Icon name={theme === "dark" ? "sun" : "moon"} /></button>
              <Link className="btn" to="/login">Log in</Link>
            </div></header>
            <canvas ref={canvas} role="img" aria-label={`${STOCKS.length} stocks drawn as balls. They move past the formula p = mv, settle into a 3D chart, and line up by score as you scroll.`} />
          </div>
          <div className="h-story">
            <section className="h-hero"><div className="h-wrap" ref={hero}>
              <h1>Stocks in motion tend to stay in motion.</h1>
              <div>
                <p>A momentum model for the Nifty 200. It measures the stocks each trading day and ranks them by one number.</p>
                <div className="h-acts">{tryButton}<button className="btn" onClick={showHow}>See how it works</button></div>
                {problem}
              </div>
            </div></section>
            {step(0, <>
              <h2>Every stock is a point in three dimensions</h2>
              <dl>
                <div><dt className="h-math">v</dt><dd><b>Velocity</b>Price change over a year, a month and a week</dd></div>
                <div><dt className="h-math">m</dt><dd><b>Mass</b>Gap between the price and its volume-weighted average</dd></div>
                <div><dt className="h-math">T</dt><dd><b>Temperature</b>RSI, which rewards a steady climb and penalises overheating</dd></div>
              </dl>
            </>)}
            {step(1, <>
              <h2>One flat plane separates the top {PICKS}</h2>
              <div className="h-math h-formula"><em>p</em> = {WEIGHTS.v}<em>v</em> + {WEIGHTS.m}<em>m</em> + {WEIGHTS.t}<em>T</em></div>
              <p>Stocks on the same plane have the same score. Scroll to lower it from the top. It stops when {PICKS} are past it.</p>
              <div className="h-count"><b>{past}</b><span>stocks past the plane</span></div>
            </>)}
            {step(2, <>
              <h2>Flattened onto one line, it is a ranking</h2>
              <div className="h-pick">
                <label htmlFor="rank"><span>Rank {picked + 1} of {STOCKS.length}</span>{picked < PICKS && <span className="mute">In the top {PICKS}</span>}</label>
                <input
                  id="rank" type="range" min="1" max={STOCKS.length} value={picked + 1}
                  aria-valuetext={`Rank ${picked + 1}, score ${signed(stock.score)}`}
                  onChange={(e) => setPicked(Number(e.target.value) - 1)}
                />
                <Contribution symbol="v" name="Velocity" value={WEIGHTS.v * stock.v} />
                <Contribution symbol="m" name="Mass" value={WEIGHTS.m * stock.m} />
                <Contribution symbol="T" name="Temperature" value={WEIGHTS.t * stock.t} />
                <div className="h-sum"><span>Score</span><span>{signed(stock.score)}</span></div>
              </div>
              <p>Real scores from one sample day, rounded. Names are left out.</p>
            </>)}
          </div>
        </div>

        <div className="h-solid">
          <section className="h-wrap h-spec">
            <h2>The method, in full</h2>
            <div className="h-eqs">
              <div><div className="h-math">x = 0.35x<sub>year</sub> + 0.40x<sub>month</sub> + 0.25x<sub>week</sub></div><p>Each measurement blends three time periods. The month counts most and the week least.</p></div>
              <div><div className="h-math">z = (x &minus; &mu;) / &sigma;</div><p>Each blend is then compared with the other stocks that day. Zero is average, and +2 is far above it. These are the <span className="h-math">v</span>, <span className="h-math">m</span> and <span className="h-math">T</span> in the score.</p></div>
              <div><h3>Points for RSI</h3><RsiCurve /><p>Applied to each period before the blend.</p></div>
            </div>
            <table><tbody>
              <tr><th scope="row">Stocks covered</th><td>Nifty 200</td></tr>
              <tr><th scope="row">Updated</th><td>Every trading day</td></tr>
              <tr><th scope="row">Velocity, 40%</th><td>Percentage price change</td></tr>
              <tr><th scope="row">Mass, 30%</th><td>Percentage gap between the price and VWAP, the average price weighted by volume</td></tr>
              <tr><th scope="row">Temperature, 30%</th><td>14-period RSI, turned into points by the curve</td></tr>
              <tr><th scope="row">Default list</th><td>The {PICKS} highest scores in equal amounts, rounded to whole shares</td></tr>
              <tr><th scope="row">About the name</th><td>In physics, momentum multiplies mass and velocity. This score adds its parts, so the name is an analogy.</td></tr>
            </tbody></table>
          </section>
          <div className="h-wrap h-end"><h2>See the latest list.</h2><div>{tryButton}{problem}</div></div>
        </div>
      </main>
      <footer><div className="h-wrap">For learning only, not investment advice. Momentum can reverse quickly.</div></footer>
    </div>
  );
};
