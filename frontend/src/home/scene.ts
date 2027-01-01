import sample from "./sample.json";

/**
 * Draws the 3D story behind the home page. Each ball is one stock from a real but undated day,
 * placed by its three standardised measurements. The score is their weighted sum, so every
 * cutoff score is a flat plane in this space.
 */

export interface Stock { v: number; m: number; t: number; score: number }
export const STOCKS: Stock[] = sample.map(([v, m, t, score]) => ({ v, m, t, score }));
export const WEIGHTS = { v: 0.4, m: 0.3, t: 0.3 };
export const PICKS = 15;

interface Parts {
  canvas: HTMLCanvasElement;
  tour: HTMLElement;
  hero: HTMLElement;
  steps: HTMLElement[];
  copies: HTMLElement[];
  onPast: (count: number) => void;
  onPick: (index: number) => void;
}
interface Ball extends Stock {
  i: number; size: number; lineSize: number; lit: number;
  hx: number; hy: number; hz: number; lx: number; ly: number;
  px: number; py: number; pr: number;
}
interface Point { x: number; y: number; depth: number; scale: number }
interface Area { left: number; right: number; top: number; bottom: number }

const COUNT = STOCKS.length;
const CUT = (STOCKS[PICKS - 1].score + STOCKS[PICKS].score) / 2;
const SWEEP_FROM = 3.1;
const CAMERA = 13;
const BASE = -1.9;
const LINE_SCALE = 1.28;
const HEADER = 68;
const MATH = '"STIX Two Text", Cambria, serif';
const TEXT = '"Inter Variable", system-ui, sans-serif';

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (t: number) => { const x = clamp(t); return x * x * (3 - 2 * x); };
const scatter = (i: number, k: number) => {
  const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return x - Math.floor(x);
};
/** How fast a stock flies past the formula. Falling stocks fly backwards. */
const speed = (s: Stock) => s.v * 0.55 + 0.25;
const lineX = (score: number) => (score + 0.15) * LINE_SCALE;

const makeBalls = () => {
  const masses = STOCKS.map((s) => s.m);
  const low = Math.min(...masses);
  const range = Math.max(...masses) - low;
  const balls: Ball[] = STOCKS.map((s, i) => {
    const weight = (s.m - low) / range;
    const front = i % 5 === 0;
    return {
      ...s, i, size: 0.085 + 0.085 * weight, lineSize: 0.05 + 0.06 * weight, lit: 0,
      hx: (scatter(i, 1) - 0.5) * 17, hy: (scatter(i, 2) - 0.5) * 4.6, hz: scatter(i, 4) * (front ? 2.6 : -4.5),
      lx: lineX(s.score), ly: 0, px: -99, py: -99, pr: 0,
    };
  });
  // Stack the balls on the score line, each in the lowest free place.
  const placed: Ball[] = [];
  [...balls].sort((a, b) => scatter(a.i, 3) - scatter(b.i, 3)).forEach((b) => {
    const reach = (o: Ball) => o.lineSize + b.lineSize + 0.01;
    const near = placed.filter((o) => Math.abs(o.lx - b.lx) < reach(o));
    const spots = [b.lineSize, ...near.map((o) => o.ly + Math.sqrt(reach(o) ** 2 - (o.lx - b.lx) ** 2))];
    b.ly = Math.min(...spots.filter((y) => near.every((o) => Math.hypot(o.lx - b.lx, o.ly - y) > reach(o) - 0.001)));
    placed.push(b);
  });
  return balls;
};

// The plane's normal and two directions inside it. World x is velocity, y temperature, z mass.
const LENGTH = Math.hypot(WEIGHTS.v, WEIGHTS.t, WEIGHTS.m);
const NORMAL = [WEIGHTS.v / LENGTH, WEIGHTS.t / LENGTH, WEIGHTS.m / LENGTH];
const flat = Math.hypot(NORMAL[0], NORMAL[2]);
const ACROSS = [NORMAL[2] / flat, 0, -NORMAL[0] / flat];
const ALONG = [
  NORMAL[1] * ACROSS[2] - NORMAL[2] * ACROSS[1],
  NORMAL[2] * ACROSS[0] - NORMAL[0] * ACROSS[2],
  NORMAL[0] * ACROSS[1] - NORMAL[1] * ACROSS[0],
];
const spread = (axis: number[]) => {
  const at = STOCKS.slice(0, PICKS).map((s) => s.v * axis[0] + s.t * axis[1] + s.m * axis[2]);
  return [Math.min(...at) - 0.5, Math.max(...at) + 0.5];
};
const [A0, A1] = spread(ACROSS);
const [B0, B1] = spread(ALONG);

const sphere = (shine: string, body: string, edge: string) => {
  const image = document.createElement("canvas");
  image.width = image.height = 96;
  const g = image.getContext("2d")!;
  const fill = g.createRadialGradient(34, 30, 2, 48, 48, 47);
  fill.addColorStop(0, shine);
  fill.addColorStop(0.35, body);
  fill.addColorStop(1, edge);
  g.fillStyle = fill;
  g.beginPath();
  g.arc(48, 48, 47, 0, 7);
  g.fill();
  return image;
};

export const startScene = ({ canvas, tour, hero, steps, copies, onPast, onPick }: Parts) => {
  const g = canvas.getContext("2d")!;
  const balls = makeBalls();
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
  let width = 0;
  let height = 0;
  let stacked = false;
  let areas: Area[] = [];
  let colour = { accent: "", line: "", mute: "", text: "", bg: "" };
  let grey: HTMLCanvasElement;
  let green: HTMLCanvasElement;
  let paused = false;
  let dirty = true;
  let stage = 0;
  let sweep = 0;
  let clock = 0;
  let last = 0;
  let frame = 0;
  let past = -1;
  let picked = 0;
  let hover = -1;
  let turn = { yaw: 0, pitch: 0 };
  let drag: { x: number; y: number; yaw: number; pitch: number; moved: boolean } | null = null;
  let cam = { cy: 1, sy: 0, cp: 1, sp: 0, x: 0, y: 0, unit: 1 };

  const paint = () => {
    const css = getComputedStyle(document.documentElement);
    const read = (name: string) => css.getPropertyValue(name).trim();
    colour = { accent: read("--accent"), line: read("--line"), mute: read("--mute"), text: read("--text"), bg: read("--bg") };
    const dark = document.documentElement.dataset.theme === "dark";
    grey = dark ? sphere("#b4c2c8", "#63747c", "#27333a") : sphere("#eef2f3", "#a9b6bb", "#73838a");
    green = dark ? sphere("#dcfff9", "#3ccdb9", "#0d5a50") : sphere("#a9eee2", "#17907f", "#06483f");
    dirty = true;
  };

  const measure = () => {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    const sharp = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = width * sharp;
    canvas.height = height * sharp;
    g.setTransform(sharp, 0, 0, sharp, 0, 0);
    stacked = window.matchMedia("(max-width: 860px) and (orientation: portrait)").matches;
    const heroTop = hero.getBoundingClientRect().top - tour.getBoundingClientRect().top;
    areas = [{ left: 0, right: width, top: HEADER, bottom: heroTop - 14 }, ...copies.map((copy) => {
      const box = copy.getBoundingClientRect();
      return stacked
        ? { left: 0, right: width, top: HEADER, bottom: height - 18 - box.height - 10 }
        : { left: box.right + 20, right: width - 12, top: HEADER, bottom: height - 12 };
    })];
    dirty = true;
  };

  const areaNow = () => {
    const i = Math.min(2, Math.floor(stage));
    const t = ease(stage - i);
    const [a, b] = [areas[i], areas[i + 1]];
    return {
      left: mix(a.left, b.left, t), right: mix(a.right, b.right, t),
      top: mix(a.top, b.top, t), bottom: mix(a.bottom, b.bottom, t),
    };
  };

  const aim = (area: Area, inSpace: number, onLine: number) => {
    const free = inSpace * (1 - onLine);
    const yaw = (0.65 + Math.sin(clock * 0.16) * 0.38 + turn.yaw) * free;
    const pitch = (0.3 + turn.pitch) * free;
    const w = area.right - area.left;
    const h = area.bottom - area.top;
    const unit = mix(Math.min(Math.max(w / 12, h / 9), h / 6), Math.min(w / 9, h / 9), inSpace);
    const middle = area.top + h / 2;
    const floor = Math.min(area.bottom - 58, middle + 2.4 * unit);
    cam = {
      cy: Math.cos(yaw), sy: Math.sin(yaw), cp: Math.cos(pitch), sp: Math.sin(pitch),
      x: area.left + w / 2, y: mix(middle, floor + BASE * unit, onLine), unit,
    };
  };

  const project = (x: number, y: number, z: number): Point => {
    const across = x * cam.cy + z * cam.sy;
    const back = -x * cam.sy + z * cam.cy;
    const up = y * cam.cp - back * cam.sp;
    const depth = y * cam.sp + back * cam.cp;
    const scale = CAMERA / (CAMERA - depth);
    return { x: cam.x + across * cam.unit * scale, y: cam.y - up * cam.unit * scale, depth, scale };
  };

  const line = (a: { x: number; y: number }, b: { x: number; y: number }, stroke: string, w = 1) => {
    g.strokeStyle = stroke;
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(a.x, a.y);
    g.lineTo(b.x, b.y);
    g.stroke();
  };
  const write = (text: string, x: number, y: number, fill: string, font: string, align: CanvasTextAlign = "center") => {
    g.font = font;
    g.fillStyle = fill;
    g.textAlign = align;
    g.fillText(text, x, y);
  };

  const drawName = (area: Area, alpha: number) => {
    if (alpha <= 0) return;
    g.globalAlpha = alpha;
    const size = Math.min(width * (stacked ? 0.31 : 0.285), (area.bottom - area.top) * 0.95);
    g.font = `italic ${size}px ${MATH}`;
    g.textAlign = "left";
    const words = [["p", colour.accent], ["=", colour.mute], ["mv", colour.text]];
    const widths = words.map(([word]) => g.measureText(word).width);
    const gap = size * 0.13;
    let x = cam.x - (widths[0] + widths[1] + widths[2] + gap * 2) / 2;
    words.forEach(([word, fill], i) => {
      g.fillStyle = fill;
      g.fillText(word, x, cam.y + size * 0.14);
      x += widths[i] + gap;
    });
    g.globalAlpha = 1;
  };

  const AXES: [number, number, number, string][] = [[1, 0, 0, "v"], [0, 1, 0, "T"], [0, 0, 1, "m"]];
  const drawAxes = (area: Area, alpha: number) => {
    if (alpha <= 0) return;
    const end = 3.4;
    g.save();
    g.beginPath();
    g.rect(area.left, 0, area.right - area.left + 12, stacked ? area.bottom : height);
    g.clip();
    g.globalAlpha = alpha * 0.75;
    for (let i = -3; i <= 3; i++) {
      line(project(i, -end, -end), project(i, -end, end), colour.line);
      line(project(-end, -end, i), project(end, -end, i), colour.line);
    }
    g.restore();
    g.globalAlpha = alpha;
    AXES.forEach(([x, y, z]) => {
      line(project(-end * x, -end * y, -end * z), project(end * x, end * y, end * z), colour.mute, 1.25);
      for (let i = -3; i <= 3; i++) {
        const p = project(i * x, i * y, i * z);
        g.fillStyle = colour.mute;
        g.fillRect(p.x - 1.5, p.y - 1.5, 3, 3);
      }
    });
    g.globalAlpha = 1;
  };
  const drawAxisNames = (alpha: number) => {
    if (alpha <= 0) return;
    g.globalAlpha = alpha;
    g.lineJoin = "round";
    AXES.forEach(([x, y, z, name]) => {
      const p = project(3.75 * x, 3.65 * y, 3.75 * z);
      const at = clamp(p.x, 18, width - 18);
      g.font = `italic ${stacked ? 26 : 32}px ${MATH}`;
      g.textAlign = "center";
      g.strokeStyle = colour.bg;
      g.lineWidth = 7;
      g.strokeText(name, at, p.y + 9);
      g.fillStyle = colour.accent;
      g.fillText(name, at, p.y + 9);
    });
    g.globalAlpha = 1;
  };

  const drawPlane = (score: number, alpha: number) => {
    const out = score / LENGTH;
    const at = (a: number, b: number) => {
      const [x, y, z] = [0, 1, 2].map((k) => NORMAL[k] * out + ACROSS[k] * a + ALONG[k] * b);
      return project(x, y, z);
    };
    const outline = () => {
      g.beginPath();
      [at(A0, B0), at(A1, B0), at(A1, B1), at(A0, B1)].forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
      g.closePath();
    };
    g.globalAlpha = alpha * 0.13;
    g.fillStyle = colour.accent;
    outline();
    g.fill();
    g.globalAlpha = alpha * 0.3;
    for (let i = 1; i < 6; i++) {
      line(at(mix(A0, A1, i / 6), B0), at(mix(A0, A1, i / 6), B1), colour.accent);
      line(at(A0, mix(B0, B1, i / 6)), at(A1, mix(B0, B1, i / 6)), colour.accent);
    }
    g.globalAlpha = alpha;
    g.strokeStyle = colour.accent;
    g.lineWidth = 1.5;
    outline();
    g.stroke();
    g.globalAlpha = 1;
  };

  const drawScoreLine = (alpha: number) => {
    if (alpha <= 0) return;
    g.globalAlpha = alpha;
    const right = project(3.9, BASE, 0);
    line(project(-3.9, BASE, 0), right, colour.mute);
    for (let i = -2; i <= 2; i++) {
      const p = project(lineX(i), BASE, 0);
      line(p, { x: p.x, y: p.y + 6 }, colour.mute);
      write(i > 0 ? `+${i}` : i < 0 ? `\u2212${-i}` : "0", p.x, p.y + 25, colour.mute, `500 14px ${TEXT}`);
    }
    const cut = project(lineX(CUT), BASE, 0);
    const top = project(0, BASE + 3.1, 0).y;
    g.setLineDash([4, 4]);
    line(cut, { x: cut.x, y: top }, colour.accent, 1.5);
    g.setLineDash([]);
    write(`Top ${PICKS}`, cut.x + 10, top + 12, colour.accent, `600 16px ${TEXT}`, "left");
    write("Score", right.x, right.y + 47, colour.mute, `500 14px ${TEXT}`, "right");
    g.globalAlpha = 1;
  };

  const ring = (b: Ball) => {
    g.strokeStyle = colour.text;
    g.lineWidth = 2;
    g.beginPath();
    g.arc(b.px, b.py, b.pr + 5, 0, 7);
    g.stroke();
  };
  const label = (b: Ball) => {
    const text = `Rank ${b.i + 1}, score ${b.score.toFixed(2)}`;
    g.font = `600 14px ${TEXT}`;
    const w = g.measureText(text).width + 20;
    const x = clamp(b.px + 14, 8, width - w - 8);
    const y = Math.max(8, b.py - 40);
    g.fillStyle = colour.text;
    g.fillRect(x, y, w, 28);
    write(text, x + 10, y + 19, colour.bg, `600 14px ${TEXT}`, "left");
  };

  const draw = (now: number) => {
    frame = requestAnimationFrame(draw);
    const passed = Math.min(0.05, (now - last) / 1000 || 0);
    last = now;
    if (tour.getBoundingClientRect().bottom < 0) return;

    const arrived = (step: HTMLElement) => clamp(1 - step.getBoundingClientRect().top / height);
    const stageGoal = arrived(steps[0]) + arrived(steps[1]) + arrived(steps[2]);
    const second = steps[1].getBoundingClientRect();
    const sweepGoal = clamp((height * 0.25 - second.top) / (second.height - height * 1.05));
    const still = calm.matches;
    const quiet = still || paused;
    if (quiet && !dirty && stage === stageGoal && sweep === sweepGoal) return;
    dirty = false;

    const follow = still ? 1 : 1 - Math.exp(-passed * 7);
    const near = (from: number, goal: number) => (Math.abs(goal - from) < 0.002 ? goal : mix(from, goal, follow));
    stage = near(stage, stageGoal);
    sweep = near(sweep, sweepGoal);
    if (!quiet && !drag) clock += passed;

    const inSpace = ease(stage);
    const onLine = ease(stage - 2);
    const area = areaNow();
    aim(area, inSpace, onLine);
    g.clearRect(0, 0, width, height);
    const axes = ease(stage * 1.6 - 0.6) * (1 - ease((stage - 2) * 2.2));
    const plane = ease((stage - 1) * 1.6) * (1 - ease((stage - 2) * 2));
    const cutoff = mix(SWEEP_FROM, CUT, sweep);
    const moving = 1 - inSpace;
    if (!quiet && moving > 0.02) balls.forEach((b) => {
      b.hx += speed(b) * passed * moving;
      if (b.hx > 8.5) b.hx -= 17;
      if (b.hx < -8.5) b.hx += 17;
    });
    drawAxes(area, axes);

    let count = 0;
    const points = balls.map((b) => {
      const settle = ease((stage - 2) * 1.35 - (0.35 * b.i) / COUNT);
      const p = project(
        mix(mix(b.hx, b.v, inSpace), b.lx, settle),
        mix(mix(b.hy, b.t, inSpace), b.ly + BASE, settle),
        mix(mix(b.hz, b.m, inSpace), 0, settle),
      );
      const over = b.score > cutoff;
      if (over) count++;
      const wanted = stage < 1 ? (b.i < PICKS ? 1 - ease(stage * 2.5 - 0.8) : 0) : Number(over);
      b.lit = quiet || Math.abs(wanted - b.lit) < 0.01 ? wanted : mix(b.lit, wanted, Math.min(1, passed * 9));
      b.px = p.x;
      b.py = p.y;
      b.pr = mix(b.size, b.lineSize, settle) * cam.unit * p.scale;
      return { ...p, b, over };
    }).sort((a, b) => a.depth - b.depth);

    const dot = ({ x, y, depth, scale, b }: typeof points[number]) => {
      // Flying balls fade out before they reach the page's text.
      const room = mix(clamp((area.bottom - y - b.pr) / 30) * clamp((y - b.pr - HEADER + 12) / 20), 1, inSpace);
      if (room <= 0) return;
      const near = Math.max(mix(clamp(0.66 + depth * 0.09, 0.25, 1), 1, onLine), depth > 0 ? moving : 0);
      if (moving > 0.02 && !still) for (let i = 5; i; i--) {
        g.globalAlpha = moving * near * room * 0.28 * (1 - i / 6);
        g.drawImage(b.lit > 0.5 ? green : grey, x - speed(b) * cam.unit * scale * 0.25 * i - b.pr, y - b.pr, 2 * b.pr, 2 * b.pr);
      }
      if (inSpace > 0.5) {
        g.globalAlpha = 1;
        g.fillStyle = colour.bg;
        g.beginPath();
        g.arc(x, y, b.pr * 0.97, 0, 7);
        g.fill();
      }
      g.globalAlpha = near * room;
      if (b.lit < 1) g.drawImage(grey, x - b.pr, y - b.pr, 2 * b.pr, 2 * b.pr);
      if (b.lit > 0) {
        const r = b.pr * (1 + 0.22 * b.lit * (1 - onLine));
        g.globalAlpha = b.lit * room;
        g.drawImage(green, x - r, y - r, 2 * r, 2 * r);
      }
      g.globalAlpha = 1;
    };

    if (stage < 1) {
      points.filter((p) => p.depth < 0).forEach(dot);
      drawName(area, 1 - ease(stage * 2.2));
      points.filter((p) => p.depth >= 0).forEach(dot);
    } else if (plane > 0) {
      // Draw the far side of the plane first, judged from where the camera stands.
      const [nx, ny, nz] = NORMAL;
      const fromAbove = CAMERA * project(nx, ny, nz).depth * LENGTH > cutoff;
      points.filter((p) => p.over !== fromAbove).forEach(dot);
      drawPlane(cutoff, plane);
      points.filter((p) => p.over === fromAbove).forEach(dot);
    } else {
      points.forEach(dot);
    }
    drawAxisNames(axes);
    drawScoreLine(onLine);
    if (stage > 2.6) ring(balls[picked]);
    else if (hover >= 0 && stage > 0.9 && stage < 2.2) {
      ring(balls[hover]);
      label(balls[hover]);
    }
    if (count !== past) onPast((past = count));
  };

  const under = (e: PointerEvent) => {
    const box = canvas.getBoundingClientRect();
    let found = -1;
    let best = 12;
    balls.forEach((b) => {
      const gap = Math.hypot(b.px - e.clientX + box.left, b.py - e.clientY + box.top) - b.pr;
      if (gap < best) { best = gap; found = b.i; }
    });
    return found;
  };
  const turnable = () => stage > 0.9 && stage < 2.2;
  const down = (e: PointerEvent) => {
    drag = { x: e.clientX, y: e.clientY, ...turn, moved: false };
    canvas.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent) => {
    dirty = true;
    if (!drag) { hover = under(e); return; }
    const [dx, dy] = [e.clientX - drag.x, e.clientY - drag.y];
    if (Math.hypot(dx, dy) > 6) drag.moved = true;
    if (!drag.moved || !turnable()) return;
    turn = {
      yaw: drag.yaw + dx * 0.007,
      pitch: e.pointerType === "touch" ? drag.pitch : clamp(drag.pitch + dy * 0.005, -0.7, 0.9),
    };
  };
  const up = (e: PointerEvent) => {
    if (drag && !drag.moved) {
      hover = under(e);
      if (hover >= 0 && stage > 2.6) onPick(hover);
    }
    drag = null;
    dirty = true;
  };
  const cancel = () => {
    if (drag) turn = { yaw: drag.yaw, pitch: drag.pitch };
    drag = null;
    dirty = true;
  };
  const leave = () => { hover = -1; dirty = true; };
  const wake = () => { dirty = true; };
  canvas.addEventListener("pointerdown", down);
  canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerup", up);
  canvas.addEventListener("pointercancel", cancel);
  canvas.addEventListener("pointerleave", leave);
  window.addEventListener("resize", measure);

  let stopped = false;
  paint();
  measure();
  frame = requestAnimationFrame(draw);
  // The text sets how much room the scene has, so measure again once the fonts are in.
  Promise.all([document.fonts.load(`italic 90px ${MATH}`, "p=mvT"), document.fonts.ready]).catch(() => {}).then(() => {
    if (!stopped) measure();
  });

  return {
    paint,
    pick: (index: number) => { picked = index; wake(); },
    pause: (value: boolean) => { paused = value; wake(); },
    stop: () => {
      stopped = true;
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", measure);
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", up);
      canvas.removeEventListener("pointercancel", cancel);
      canvas.removeEventListener("pointerleave", leave);
    },
  };
};
