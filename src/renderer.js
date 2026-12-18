import '@fontsource/bodoni-moda/latin-400.css';
import '@fontsource/bodoni-moda/latin-400-italic.css';
import '@fontsource/bodoni-moda/latin-700.css';
import '@fontsource/ibm-plex-sans-condensed/latin-400.css';
import '@fontsource/ibm-plex-sans-condensed/latin-500.css';
import '@fontsource/ibm-plex-sans-condensed/latin-600.css';
import '@fontsource/caveat/latin-600.css';

import { createStore, startLive, stopLive, startSim, latest } from './signals.js';
import { createStrip } from './strip.js';
import { measure, UNITS } from './features.js';
import { createDealer, isBluff, CALL_ABOVE, BLUFF_BELOW } from './dealer.js';
import { deal, shuffle, settle, rank, HANDS, STACK } from './game.js';

const MS = {
  calibrate: 25000,
  shuffle: 3000,
  stare: 5000,
  lag: 2000,   // the SDK's pulse trails the moment, so the read window starts late...
  think: 3000, // ...and keeps going while the dealer thinks
};

const $ = (id) => document.getElementById(id);
const app = $('app');
const params = new URLSearchParams(location.search);
const store = createStore();
const dealer = createDealer(); // lives for the whole session, so rematches start with what it learned
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const NAMES = { pulse: 'Pulse', breathing: 'Breathing', blinks: 'Blinking', expression: 'Expression' };
const SUITS = ['♠', '♥', '♦', '♣'];
function signed(n, digits = 0) {
  const shown = Math.abs(n).toFixed(digits);
  if (Number(shown) === 0) return `±${shown}`;
  return `${n > 0 ? '+' : '−'}${shown}`;
}
const pct = (p) => `${Math.round(p * 100)}%`;

let strip;

function say(text) {
  $('line').textContent = text;
}

function timer(ms) {
  const bar = $('timer');
  bar.style.transition = 'none';
  bar.style.transform = 'scaleX(1)';
  bar.getBoundingClientRect();
  bar.style.transition = `transform ${ms}ms linear`;
  bar.style.transform = 'scaleX(0)';
}

function showCard(el, card) {
  const suit = SUITS[Math.floor(Math.random() * SUITS.length)];
  el.querySelectorAll('.rank').forEach((r) => { r.textContent = rank(card); });
  el.querySelector('.suit').textContent = suit;
  el.dataset.red = suit === '♥' || suit === '♦';
  el.classList.add('up');
}

function hideCards() {
  $('player-card').classList.remove('up');
  $('dealer-card').classList.remove('up');
}

function chips(you, house) {
  $('player-chips').textContent = you;
  $('dealer-chips').textContent = house;
}

// Resolves with the value of the first option whose key is pressed or button clicked.
function choose(options) {
  return new Promise((resolve) => {
    const done = (value) => {
      removeEventListener('keydown', onKey);
      options.forEach(([, button]) => { button.disabled = true; button.onclick = null; });
      resolve(value);
    };
    const onKey = (e) => {
      const hit = options.find(([key]) => e.key.toLowerCase() === key);
      if (hit) { e.preventDefault(); done(hit[2]); }
    };
    options.forEach(([, button, value]) => { button.disabled = false; button.onclick = () => done(value); });
    addEventListener('keydown', onKey);
  });
}

async function calibrate() {
  say('Sit back. I’m learning what calm looks like on you.');
  $('hand-count').textContent = 'Getting to know you';
  let calm = 0;
  let from = null;
  const spans = [];
  while (calm < MS.calibrate) {
    await sleep(250);
    const ok = store.face.ok && store.pulse.length > 0;
    const now = performance.now();
    if (ok && from === null) from = now;
    if (!ok && from !== null) { spans.push([from, now]); from = null; }
    if (ok) calm += 250;
    $('timer').style.transform = `scaleX(${1 - calm / MS.calibrate})`;
  }
  spans.push([from, performance.now()]);
  say(`Got it. Resting pulse ${Math.round(latest(store.pulse))}. Let’s play.`);
  await sleep(2500);
  return spans;
}

function readPanel(decision, dealerCard) {
  const rows = decision.reads.map((r) => `
    <tr>
      <th scope="row">${NAMES[r.feature]}</th>
      <td>${signed(r.value, r.feature === 'breathing' ? 1 : 0)} ${UNITS[r.feature]}</td>
      <td><span class="lean" style="--w:${Math.abs(r.weight) / 1.5}" data-dir="${r.weight > 0 ? 'bluff' : 'honest'}"></span></td>
    </tr>`).join('');
  $('read').innerHTML = `
    <header><h2>My read</h2><p class="verdict">${decision.call ? 'Call.' : 'Fold.'}</p></header>
    ${rows ? `<table><thead><tr><td></td><td></td><td class="ends"><span>honest</span><span>bluff</span></td></tr></thead>${rows}</table>`
      : '<p>I couldn’t see you clearly, so I went on the odds alone.</p>'}
    <p>I read <strong>${pct(decision.pBluff)}</strong> bluff. Against that, my ${rank(dealerCard)} wins
    <strong>${pct(decision.pWin)}</strong> of the time, and calling pays off above ${pct(CALL_ABOVE)}.</p>`;
  $('read').hidden = false;
}

// Plain-language advice for the card in hand, for players new to poker.
function hint(card) {
  const beats = card - 2;
  const odds = `Your ${rank(card)} beats ${beats} of the 12 other cards.`;
  if (card >= BLUFF_BELOW) {
    return `${odds} Bet to win 3 if I call. Check to play safe for 1.`;
  }
  return `${odds} Check and you'll likely lose 1. Or bluff: bet, and if I fold you win 1. If I call, you'll likely lose 3.`;
}

function aftermath(bet, decision, hand) {
  const top = decision?.reads[0];
  const tell = top && top.weight > 0.3 ? `Your ${NAMES[top.feature].toLowerCase()} gave you away.` : '';
  if (!bet) return hand.player > hand.dealer ? 'Your card’s higher. Your chip.' : 'Mine’s higher. My chip.';
  if (!decision.call) return isBluff(bet, hand.player) ? 'You bluffed me. Well played.' : 'Glad I folded.';
  if (isBluff(bet, hand.player)) return hand.dealer > hand.player ? `Thought so. ${tell}` : 'Bluffing with a lucky card. I’ll allow it.';
  return hand.player > hand.dealer ? 'You meant it. Noted.' : 'Strong hand, stronger card.';
}

async function playHand(n, card, calm, score) {
  $('hand-count').textContent = `Hand ${n} of ${HANDS}`;
  $('read').hidden = true;
  hideCards();
  say(n === 1 ? 'We each put in a chip. One card each.' : 'A chip each. New cards.');
  const shuffleStart = performance.now();
  await sleep(MS.shuffle);
  calm.push([shuffleStart, performance.now()]);

  const hand = deal(card);
  showCard($('player-card'), hand.player);
  const revealed = performance.now();
  const close = strip.mark(revealed);
  $('hint').textContent = hint(hand.player);
  say('Look at your card. Now look at me.');
  timer(MS.stare);
  await sleep(MS.stare);

  say('Your move.');
  const bet = await choose([['c', $('check'), false], ['b', $('bet'), true]]);
  const acted = performance.now();
  say(bet ? 'A bet.' : 'Check.');
  close(bet ? 'bet' : 'check', acted);
  await sleep(MS.think);

  const features = measure(store, [revealed + MS.lag, acted + MS.think], calm);
  let decision = null;
  if (bet) {
    decision = dealer.decide(hand.dealer, features);
    readPanel(decision, hand.dealer);
    close(`${pct(decision.pBluff)} bluff`, acted);
    say(decision.call ? 'I call.' : 'I fold.');
    await sleep(1200);
  }

  $('hint').textContent = '';
  showCard($('dealer-card'), hand.dealer);
  const won = settle(hand, bet, decision?.call);
  score.you += won;
  score.house -= won;
  chips(score.you, score.house);
  dealer.learn(features, bet, hand.player);
  say(aftermath(bet, decision, hand));
  score.hands.push({ n, ...hand, bet, call: decision?.call, pBluff: decision?.pBluff, won });

  if (n < HANDS && score.you > 0 && score.house > 0) {
    $('actions').hidden = true;
    $('next').hidden = false;
    await choose([[' ', $('next')], ['enter', $('next')]]);
    $('next').hidden = true;
    $('actions').hidden = false;
  }
}

function tellSentence(t) {
  if (t.size === null || Math.abs(t.size) < 0.5) return null;
  const n = Math.abs(t.shift);
  const more = t.shift > 0;
  switch (t.feature) {
    case 'pulse': return `Your pulse runs ${n.toFixed(0)} bpm ${more ? 'higher' : 'lower'} when you bluff.`;
    case 'breathing': return `You take ${n.toFixed(1)} ${more ? 'more' : 'fewer'} breaths a minute when you bluff.`;
    case 'blinks': return `You blink ${n.toFixed(0)} ${more ? 'more' : 'fewer'} times a minute when you bluff.`;
    default: return `Your face moves ${n.toFixed(0)} points ${more ? 'further from' : 'closer to'} neutral when you bluff.`;
  }
}

function summary(score) {
  const net = score.you - STACK;
  const tells = dealer.tells();
  const bluffs = score.hands.filter((h) => isBluff(h.bet, h.player)).length;
  const verdict = tellSentence(tells[0])
    ?? (tells[0].size === null
      ? `${bluffs === 0 ? 'You never bluffed.' : bluffs === 1 ? 'You bluffed once.' : `You bluffed ${bluffs} times.`} I need at least two bluffs and two honest hands to name your tell.`
      : 'Nothing about you changes when you bluff. That’s a poker face.');
  const bars = tells.map((t) => `
    <tr>
      <th scope="row">${NAMES[t.feature]}</th>
      <td>${t.size === null ? 'not enough hands' : `${signed(t.shift, 1)} ${UNITS[t.feature]}`}</td>
      <td><span class="lean" style="--w:${Math.min(1, Math.abs(t.size ?? 0) / 2)}" data-dir="${(t.size ?? 0) > 0 ? 'bluff' : 'honest'}"></span></td>
    </tr>`).join('');
  const history = score.hands.map((h) => `
    <tr>
      <td>${h.n}</td>
      <td>${rank(h.player)}</td>
      <td>${h.bet ? (isBluff(true, h.player) ? 'Bluffed' : 'Bet') : 'Checked'}</td>
      <td>${h.bet ? `${pct(h.pBluff)} bluff, ${h.call ? 'called' : 'folded'}` : ''}</td>
      <td>${rank(h.dealer)}</td>
      <td>${signed(h.won)}</td>
    </tr>`).join('');

  $('summary').innerHTML = `
    <h1>${net > 0 ? `You took ${net} off the house.` : net < 0 ? `The house took ${-net} off you.` : 'Dead even.'}</h1>
    <p class="tell">${verdict}</p>
    <div class="columns">
      <section>
        <h2>What moved when you bluffed</h2>
        <p class="note">Bluffs compared with your honest hands. Longer bars mean a more consistent shift.</p>
        <table class="tells">${bars}</table>
      </section>
      <section>
        <h2>Hands</h2>
        <table class="history">
          <thead><tr><th>#</th><th>You</th><th>Did</th><th>Dealer’s read</th><th>Their card</th><th>Chips</th></tr></thead>
          <tbody>${history}</tbody>
        </table>
      </section>
    </div>
    <div class="actions">
      <button id="again">Play again <kbd>Enter</kbd></button>
      <button id="quit" class="quiet">Quit and forget me</button>
    </div>
    <p class="note">The dealer keeps what it learned for a rematch. Nothing is written to disk, and quitting erases it.</p>`;
  app.dataset.screen = 'summary';
  $('quit').onclick = () => window.close();
  return choose([['enter', $('again')]]);
}

async function match(calm) {
  const score = { you: STACK, house: STACK, hands: [] };
  const cards = shuffle();
  chips(score.you, score.house);
  for (let n = 1; n <= HANDS && score.you > 0 && score.house > 0; n++) {
    await playHand(n, cards[n - 1], calm, score);
  }
  say('That’s the match.');
  await sleep(2000);
  await summary(score);
  app.dataset.screen = 'table';
  strip.clear();
  say('Again, then. I remember you.');
  await sleep(2000);
  return match(calm);
}

function watchFace() {
  setInterval(() => {
    $('face-hint').textContent = store.sim ? 'Simulated signals. Hold Shift to look nervous.'
      : store.face.ok ? '' : store.face.hint;
  }, 300);
}

window.shutdown = stopLive; // called by the main process before the window closes
$('leave').onclick = () => window.close();
$('sit').onclick = async () => {
  const key = params.get('key');
  const sim = params.get('sim') === '1';
  const error = $('consent-error');
  if (!key && !sim) {
    error.textContent = 'No Presage API key found. Add PRESAGE_API_KEY to the .env file and restart.';
    error.hidden = false;
    return;
  }
  $('sit').disabled = true;
  try {
    const stream = sim ? await startSim(store) : await startLive(key, store, say);
    if (stream) $('cam').srcObject = stream;
  } catch (e) {
    error.textContent = `The camera didn’t start: ${e.message}`;
    error.hidden = false;
    $('sit').disabled = false;
    return;
  }
  app.dataset.screen = 'table';
  strip = createStrip($('strip'), store);
  watchFace();
  match(await calibrate());
};
