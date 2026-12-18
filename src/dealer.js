// The dealer. It plays the odds like any poker player, then adjusts them by
// how your body moved while you decided. It starts with a mild hunch that
// stress means bluffing and replaces that hunch with what it learns about
// you, hand by hand, from the cards revealed at showdown.
//
// Model: Gaussian naive Bayes over the tell features, bluff vs honest, with
// the starting hunch counted as a few pseudo-hands so early reads stay modest.

import { FEATURES } from './features.js';

// Spreads come from live SmartSpectra readings: expression swings tens of
// points when you concentrate, and pulse moves several bpm between samples.
const HUNCH = {
  pulse: { bluff: 4, sd: 8 },
  breathing: { bluff: 1, sd: 4 },
  blinks: { bluff: 6, sd: 12 },
  expression: { bluff: 10, sd: 20 },
};
const HUNCH_WEIGHT = 3;   // pseudo-hands the hunch is worth
const MAX_EVIDENCE = 1.5; // cap on any one signal's log-odds, so no tell decides alone

export const LOW = 2;
export const HIGH = 14;
export const BLUFF_BELOW = 9; // a bet holding 2-8 is a bluff

// Calling costs 2 to win a pot of 4 (both antes plus the bet), so a call pays
// off when the dealer wins more than a third of the time.
export const CALL_ABOVE = 1 / 3;

const logit = (p) => Math.log(p / (1 - p));
const sigmoid = (x) => 1 / (1 + Math.exp(-x));
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

export const isBluff = (bet, card) => bet && card < BLUFF_BELOW;

export function createDealer() {
  const seen = Object.fromEntries(FEATURES.map((f) => [f, { bluff: [], honest: [] }]));
  const bets = { bluffs: 0, total: 0 };

  function stats(f) {
    const { bluff, honest } = seen[f];
    const h = HUNCH[f];
    const avg = (xs, prior) => (HUNCH_WEIGHT * prior + xs.reduce((a, b) => a + b, 0)) / (HUNCH_WEIGHT + xs.length);
    const mBluff = avg(bluff, h.bluff);
    const mHonest = avg(honest, 0);
    const sq = (xs, m) => xs.reduce((a, x) => a + (x - m) ** 2, 0);
    const n = bluff.length + honest.length;
    const sd = Math.sqrt((HUNCH_WEIGHT * h.sd ** 2 + sq(bluff, mBluff) + sq(honest, mHonest)) / (HUNCH_WEIGHT + n));
    return { mBluff, mHonest, sd };
  }

  // How often this player's bets have been bluffs. Starts at 1 in 3.
  const bluffRate = () => (2 + bets.bluffs) / (6 + bets.total);

  // Log-odds each signal adds toward "bluffing".
  function evidence(features) {
    return FEATURES.filter((f) => features[f] != null).map((f) => {
      const { mBluff, mHonest, sd } = stats(f);
      const x = features[f];
      const llr = ((x - mHonest) ** 2 - (x - mBluff) ** 2) / (2 * sd * sd);
      return { feature: f, value: x, weight: clamp(llr, -MAX_EVIDENCE, MAX_EVIDENCE) };
    });
  }

  // Share of a player's possible cards in [lo, hi] that the dealer's card beats.
  function beats(card, lo, hi) {
    let wins = 0;
    let total = 0;
    for (let c = lo; c <= hi; c++) {
      if (c === card) continue;
      total++;
      if (c < card) wins++;
    }
    return total ? wins / total : 0;
  }

  // Called after the player bets. Never sees the player's card.
  function decide(dealerCard, features) {
    const reads = evidence(features).sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight));
    const prior = bluffRate();
    const pBluff = sigmoid(logit(prior) + reads.reduce((s, r) => s + r.weight, 0));
    const pWin = pBluff * beats(dealerCard, LOW, BLUFF_BELOW - 1)
      + (1 - pBluff) * beats(dealerCard, BLUFF_BELOW, HIGH);
    return { call: pWin > CALL_ABOVE, pBluff, pWin, prior, reads };
  }

  // Called at showdown, once the player's card is known.
  function learn(features, bet, card) {
    const bluffed = isBluff(bet, card);
    if (bet) {
      bets.total++;
      if (bluffed) bets.bluffs++;
    }
    for (const f of FEATURES) {
      if (features[f] != null) seen[f][bluffed ? 'bluff' : 'honest'].push(features[f]);
    }
  }

  // What actually gave this player away: effect size per signal, from real
  // hands only. Needs at least two bluffs and two honest hands to say anything.
  function tells() {
    return FEATURES.map((f) => {
      const { bluff, honest } = seen[f];
      if (bluff.length < 2 || honest.length < 2) return { feature: f, size: null, bluffs: bluff.length };
      const m = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
      const ss = (xs) => xs.reduce((a, x) => a + (x - m(xs)) ** 2, 0);
      const sd = Math.sqrt((ss(bluff) + ss(honest)) / (bluff.length + honest.length - 2)) || 1;
      return { feature: f, size: (m(bluff) - m(honest)) / sd, shift: m(bluff) - m(honest), bluffs: bluff.length };
    }).sort((a, b) => Math.abs(b.size ?? 0) - Math.abs(a.size ?? 0));
  }

  return { decide, learn, tells, bluffRate };
}
