// The polygraph strip: chart paper scrolling right to left, one ink trace per
// signal, and the dealer's red pen marks over the moments it read.

const SECONDS = 40;
const LANES = [
  { key: 'pulse', label: 'Pulse', unit: 'bpm', span: 24 },
  { key: 'breathing', label: 'Breathing', unit: 'per min', span: 12 },
  { key: 'expression', label: 'Expression', unit: 'off neutral', range: [0, 100] },
  { key: 'blinks', label: 'Blinks', ticks: true },
];

const PAPER = '#dfe7dc';
const GRID = '#c3d3c1';
const GRID_MAJOR = '#a9bfa7';
const INK = '#1d2b4f';
const PEN = '#c41e3a';

// First index with t >= from, in a list sorted by t.
function lowerBound(list, from, time = (x) => x.t) {
  let lo = 0;
  let hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (time(list[mid]) < from) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export function createStrip(canvas, store) {
  const ctx = canvas.getContext('2d');
  const marks = [];
  let w = 0;
  let h = 0;

  function resize() {
    const dpr = devicePixelRatio || 1;
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  const x = (t, now) => w - ((now - t) / 1000) * (w / SECONDS);

  function grid(now) {
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, w, h);
    const step = w / SECONDS;
    const offset = ((now / 1000) % 1) * step;
    for (let i = 0; i <= SECONDS + 1; i++) {
      const gx = w - i * step + offset;
      const second = Math.floor(now / 1000) - i + 1;
      ctx.strokeStyle = second % 5 === 0 ? GRID_MAJOR : GRID;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, h);
      ctx.stroke();
    }
    const lane = h / LANES.length;
    ctx.strokeStyle = GRID_MAJOR;
    for (let i = 1; i < LANES.length; i++) {
      ctx.beginPath();
      ctx.moveTo(0, i * lane);
      ctx.lineTo(w, i * lane);
      ctx.stroke();
    }
  }

  function trace(spec, top, height, now) {
    const series = store[spec.key];
    const from = now - SECONDS * 1000;
    ctx.strokeStyle = INK;
    ctx.fillStyle = INK;

    if (spec.ticks) {
      const start = lowerBound(series, from, (t) => t);
      ctx.lineWidth = 2;
      for (let i = start; i < series.length; i++) {
        const tx = x(series[i], now);
        ctx.beginPath();
        ctx.moveTo(tx, top + height * 0.3);
        ctx.lineTo(tx, top + height * 0.8);
        ctx.stroke();
      }
      return `${series.length - start} in ${SECONDS}s`;
    }

    const start = lowerBound(series, from);
    const visible = series.slice(Math.max(0, start - 1));
    if (!visible.length) return 'waiting';
    let [lo, hi] = spec.range ?? [];
    if (!spec.range) {
      const sorted = visible.map((s) => s.v).sort((a, b) => a - b);
      const mid = sorted[sorted.length >> 1];
      lo = mid - spec.span / 2;
      hi = mid + spec.span / 2;
    }
    const y = (v) => top + height * 0.85 - ((v - lo) / (hi - lo)) * height * 0.6;
    ctx.lineWidth = 1.6;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    visible.forEach((s, i) => (i ? ctx.lineTo(x(s.t, now), y(s.v)) : ctx.moveTo(x(s.t, now), y(s.v))));
    ctx.stroke();
    const end = visible[visible.length - 1];
    ctx.beginPath();
    ctx.arc(x(end.t, now), y(end.v), 3, 0, Math.PI * 2);
    ctx.fill();
    return `${Math.round(end.v)} ${spec.unit}`;
  }

  function labels(readings) {
    const lane = h / LANES.length;
    ctx.font = '500 13px "IBM Plex Sans Condensed"';
    ctx.textBaseline = 'top';
    LANES.forEach((spec, i) => {
      const text = `${spec.label}  ${readings[i]}`;
      const tw = ctx.measureText(text).width;
      ctx.fillStyle = PAPER;
      ctx.fillRect(8, i * lane + 6, tw + 10, 18);
      ctx.fillStyle = INK;
      ctx.fillText(text, 13, i * lane + 8);
    });
  }

  // Red pen loop around a stretch of time, a little uneven like a real one.
  function pen(mark, now) {
    const x1 = x(mark.from, now);
    const x2 = x(mark.to ?? now, now);
    if (x2 < 0) return;
    ctx.strokeStyle = PEN;
    ctx.fillStyle = PEN;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.ellipse((x1 + x2) / 2, h / 2 + 4, Math.max(14, (x2 - x1) / 2 + 10), h / 2 - 14, -0.015, 0.15, Math.PI * 2 + 0.05);
    ctx.stroke();
    if (mark.text) {
      ctx.font = '600 24px Caveat';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(mark.text, Math.max(6, x1 - 4), 30);
    }
  }

  function draw() {
    const now = performance.now();
    if (canvas.clientWidth !== w || canvas.clientHeight !== h) resize();
    if (w < 50 || h < 50) return requestAnimationFrame(draw);
    grid(now);
    const lane = h / LANES.length;
    const readings = LANES.map((spec, i) => trace(spec, i * lane, lane, now));
    labels(readings);
    marks.forEach((m) => pen(m, now));
    requestAnimationFrame(draw);
  }

  requestAnimationFrame(draw);

  return {
    // Open a mark at `from`; returns a function that closes it with a label.
    mark(from, text = '') {
      const m = { from, to: null, text };
      marks.push(m);
      return (label = m.text, to = performance.now()) => {
        m.to = to;
        m.text = label;
      };
    },
    clear() {
      marks.length = 0;
    },
  };
}
