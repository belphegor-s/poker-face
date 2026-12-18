import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDealer, isBluff } from '../src/dealer.js';
import { deal, settle, shuffle, HANDS } from '../src/game.js';

const calm = { pulse: 0, breathing: 0, blinks: 0, expression: 0 };
const nervous = { pulse: 12, breathing: 3, blinks: 15, expression: 35 };

test('a bet holding 2-8 is a bluff, checking never is', () => {
  assert.equal(isBluff(true, 8), true);
  assert.equal(isBluff(true, 9), false);
  assert.equal(isBluff(false, 2), false);
});

test('decide never looks at the player card', () => {
  // decide() takes only the dealer card and the signals; the signature is the proof.
  assert.equal(createDealer().decide.length, 2);
});

test('ace always calls, deuce always folds', () => {
  const d = createDealer();
  assert.equal(d.decide(14, calm).call, true);
  assert.equal(d.decide(2, nervous).call, false);
});

test('nervous signals raise the bluff estimate', () => {
  const d = createDealer();
  assert.ok(d.decide(8, nervous).pBluff > d.decide(8, calm).pBluff);
});

test('the same middling card calls a nervous bet and folds a calm one', () => {
  const d = createDealer();
  assert.equal(d.decide(7, nervous).call, true);
  assert.equal(d.decide(7, calm).call, false);
});

test('missing signals fall back to the odds alone', () => {
  const r = createDealer().decide(9, {});
  assert.equal(r.reads.length, 0);
  assert.equal(r.pBluff, r.prior);
});

test('learns a tell the hunch did not expect', () => {
  // This player blinks less when bluffing and nothing else moves.
  const d = createDealer();
  const bluffing = { pulse: 0, breathing: 0, blinks: -12, expression: 0 };
  const honest = { pulse: 0, breathing: 0, blinks: 4, expression: 0 };
  const before = d.decide(8, bluffing).pBluff;
  for (let i = 0; i < 4; i++) {
    d.learn(bluffing, true, 3);
    d.learn(honest, true, 12);
  }
  assert.ok(d.decide(8, bluffing).pBluff > before);
  const [top] = d.tells();
  assert.equal(top.feature, 'blinks');
  assert.ok(top.size < 0);
});

test('no tells reported before enough bluffs', () => {
  const d = createDealer();
  d.learn(nervous, true, 3);
  assert.ok(d.tells().every((t) => t.size === null));
});

test('deal gives the dealer a different card in range', () => {
  for (let i = 0; i < 500; i++) {
    for (const player of [2, 8, 14]) {
      const { dealer } = deal(player);
      assert.notEqual(player, dealer);
      assert.ok(dealer >= 2 && dealer <= 14);
    }
  }
});

test('every match has at least four cards to bluff with', () => {
  for (let i = 0; i < 2000; i++) {
    const cards = shuffle().slice(0, HANDS);
    assert.equal(new Set(cards).size, HANDS);
    assert.ok(cards.filter((c) => c < 9).length >= 4);
  }
});

test('settle', () => {
  assert.equal(settle({ player: 3, dealer: 9 }, true, false), 1);
  assert.equal(settle({ player: 3, dealer: 9 }, true, true), -3);
  assert.equal(settle({ player: 12, dealer: 9 }, true, true), 3);
  assert.equal(settle({ player: 12, dealer: 9 }, false, false), 1);
  assert.equal(settle({ player: 4, dealer: 9 }, false, false), -1);
});
