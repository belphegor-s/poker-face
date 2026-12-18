import { test } from 'node:test';
import assert from 'node:assert/strict';
import { measure } from '../src/features.js';

const series = (from, to, step, v) => {
  const out = [];
  for (let t = from; t <= to; t += step) out.push({ t, v: typeof v === 'function' ? v(t) : v });
  return out;
};

test('shifts are measured against the calm baseline', () => {
  const store = {
    pulse: [...series(0, 10000, 500, 70), ...series(20000, 30000, 500, 78)],
    breathing: series(0, 30000, 1000, 14),
    expression: [...series(0, 10000, 500, 10), ...series(20000, 30000, 500, 25)],
    blinks: [1000, 4000, 7000, 21000, 22000, 23000, 24000, 25000, 26000],
  };
  const f = measure(store, [20000, 30000], [[0, 10000]]);
  assert.equal(f.pulse, 8);
  assert.equal(f.breathing, 0);
  assert.equal(f.expression, 15);
  assert.equal(f.blinks, 36 - 18);
});

test('too few samples gives null, not a guess', () => {
  const store = { pulse: [{ t: 21000, v: 80 }], breathing: [], expression: [], blinks: [] };
  const f = measure(store, [20000, 30000], [[0, 10000]]);
  assert.equal(f.pulse, null);
  assert.equal(f.breathing, null);
  assert.equal(f.blinks, 0);
});
