// Turns raw signal samples into one hand's tell features. Every feature is a
// shift from the player's own calm baseline, never a population norm: a
// resting pulse of 90 says nothing, a jump from 72 to 80 while betting does.

export const FEATURES = ['pulse', 'breathing', 'blinks', 'expression'];

export const UNITS = {
  pulse: 'bpm',
  breathing: 'breaths/min',
  blinks: 'blinks/min',
  expression: 'pts',
};

const inside = (t, spans) => spans.some(([a, b]) => t >= a && t <= b);
const duration = (spans) => spans.reduce((sum, [a, b]) => sum + (b - a), 0);

// Median, because live readings spike: pulse can jump 30 bpm between two
// low-confidence samples.
function median(samples, spans) {
  const hits = samples.filter((s) => inside(s.t, spans)).map((s) => s.v).sort((a, b) => a - b);
  if (hits.length < 2) return null;
  const mid = hits.length >> 1;
  return hits.length % 2 ? hits[mid] : (hits[mid - 1] + hits[mid]) / 2;
}

function perMinute(times, spans) {
  const ms = duration(spans);
  if (ms < 3000) return null;
  return (times.filter((t) => inside(t, spans)).length * 60000) / ms;
}

const shift = (now, calm) => (now == null || calm == null ? null : now - calm);

// store: { pulse, breathing, expression: [{t, v}], blinks: [t] }, times in ms.
// window: [start, end]. baseline: list of [start, end] spans of calm.
export function measure(store, window, baseline) {
  const w = [window];
  return {
    pulse: shift(median(store.pulse, w), median(store.pulse, baseline)),
    breathing: shift(median(store.breathing, w), median(store.breathing, baseline)),
    blinks: shift(perMinute(store.blinks, w), perMinute(store.blinks, baseline)),
    expression: shift(median(store.expression, w), median(store.expression, baseline)),
  };
}
