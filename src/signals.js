// Live signals from the SmartSpectra SDK, kept as plain time series that the
// dealer and the polygraph strip both read. Times are performance.now() ms.

import { SmartSpectraSDK } from '@smartspectra/node-sdk/renderer';
import { decodeMetrics } from '@smartspectra/node-sdk/messages';

// MetricType codes from the SDK's constants.js. Importing them from the package
// root would pull the native FFI binding into this browser bundle.
const METRICS = [
  2,          // BREATHING_RATE
  15,         // PULSE_RATE
  12, 13, 14, // BLINKING, TALKING, EXPRESSIONS
];

// Below these confidence scores the SDK itself calls the reading unstable.
const MIN_PULSE_CONFIDENCE = 40;
const MIN_BREATHING_CONFIDENCE = 45;
const NEUTRAL = 6; // ExpressionType.NEUTRAL

const last = (list) => (list?.length ? list[list.length - 1] : undefined);

export function createStore() {
  return {
    pulse: [],
    breathing: [],
    expression: [], // 0-100: how far the face is from neutral
    blinks: [],
    face: { ok: false, hint: 'Starting camera' },
  };
}

export function latest(series) {
  return last(series)?.v ?? null;
}

function record(store, m, now, state) {
  const pulse = last(m.cardio?.pulseRate);
  if (pulse?.confidence >= MIN_PULSE_CONFIDENCE) store.pulse.push({ t: now, v: pulse.value });

  const breath = last(m.breathing?.rate);
  if (breath?.confidence >= MIN_BREATHING_CONFIDENCE) store.breathing.push({ t: now, v: breath.value });

  for (const b of m.face?.blinking ?? []) {
    if (b.detected && !state.blinking) store.blinks.push(now);
    state.blinking = Boolean(b.detected);
  }

  const scores = last(m.face?.expression)?.scores;
  const neutral = scores?.find((s) => s.type === NEUTRAL);
  if (neutral) store.expression.push({ t: now, v: 100 - neutral.confidence });
}

let live = null;

// Resolves with the camera MediaStream once the SDK has it.
export function startLive(apiKey, store, onError) {
  const sdk = new SmartSpectraSDK({ apiKey, requestedMetrics: METRICS, enableTelemetry: false });
  live = sdk;
  const state = { blinking: false };
  return new Promise((resolve, reject) => {
    sdk.on('streamAvailable', resolve);
    sdk.on('metrics', (buf) => record(store, decodeMetrics(buf), performance.now(), state));
    sdk.on('validationStatus', (code, ts, hint) => { store.face = { ok: code === 0, hint }; });
    sdk.on('error', (code, message) => onError(message));
    sdk.start().catch(reject);
  });
}

// Waits for the SDK to finish measuring and release the camera.
export async function stopLive() {
  if (!live) return;
  const sdk = live;
  live = null;
  try {
    await sdk.stop();
  } finally {
    sdk.destroy();
  }
}

// Development only (npm run sim): fake signals so the table can be worked on
// without a camera or API key. Hold Shift to look nervous.
export function startSim(store) {
  let nervous = 0;
  let held = false;
  addEventListener('keydown', (e) => { if (e.key === 'Shift') held = true; });
  addEventListener('keyup', (e) => { if (e.key === 'Shift') held = false; });
  store.face = { ok: true, hint: '' };
  store.sim = true;
  setInterval(() => {
    const now = performance.now();
    nervous += ((held ? 1 : 0) - nervous) * 0.04;
    const wobble = Math.sin(now / 1700) + Math.sin(now / 610) * 0.5;
    store.pulse.push({ t: now, v: 71 + wobble * 1.5 + nervous * 10 });
    store.breathing.push({ t: now, v: 14 + Math.sin(now / 4000) + nervous * 3 });
    store.expression.push({ t: now, v: 8 + Math.random() * 4 + nervous * 25 });
    if (Math.random() < 0.03 + nervous * 0.04) store.blinks.push(now);
  }, 100);
  return Promise.resolve(null);
}
