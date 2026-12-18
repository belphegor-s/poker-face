// Table rules. One card each from 2 to ace, ante 1. You act first: check and
// the higher card takes the antes, or bet 2 and the dealer calls or folds.

import { LOW, HIGH } from './dealer.js';

export const ANTE = 1;
export const BET = 2;
export const HANDS = 10;
export const STACK = 20;

export const RANKS = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };
export const rank = (card) => RANKS[card] ?? String(card);

// Your cards for a match come off one shuffled run of 2 to ace with no
// repeats. Ten of thirteen ranks always includes at least four of the seven
// weak ones, so every match gives you something to bluff with.
export function shuffle(random = Math.random) {
  const ranks = Array.from({ length: HIGH - LOW + 1 }, (_, i) => LOW + i);
  for (let i = ranks.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [ranks[i], ranks[j]] = [ranks[j], ranks[i]];
  }
  return ranks;
}

// The dealer's card is any rank but yours.
export function deal(player, random = Math.random) {
  let dealer = LOW + Math.floor(random() * (HIGH - LOW));
  if (dealer >= player) dealer++;
  return { player, dealer };
}

// Chips the player wins (positive) or loses (negative) this hand.
export function settle({ player, dealer }, bet, call) {
  if (bet && !call) return ANTE;
  const stake = bet ? ANTE + BET : ANTE;
  return player > dealer ? stake : -stake;
}
