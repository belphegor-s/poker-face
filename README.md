# Poker Face

One-card poker against a dealer that can't see your card, so it watches you instead.

The dealer reads your pulse, breathing, blinking and facial expression through the
webcam with the [Presage SmartSpectra SDK](https://presagetech.com), compares them with
your own calm baseline, and decides whether to call your bet. After every call it shows
its read, signal by signal. After ten hands it tells you what gave you away.

![The dealer reads a bluff](docs/read.png)

[Watch the demo](https://www.youtube.com/watch?v=nMiDQETQD2o)

## How it plays

1. **Calibration.** For 25 seconds the dealer learns what calm looks like on you.
2. **Each hand.** Both players ante 1 and get one card, 2 to ace. You look at yours,
   then hold the dealer's gaze for five seconds.
3. **You act.** Check, and the higher card takes the antes. Bet 2, and the dealer calls
   or folds.
4. **The read.** The dealer weighs the odds against how your signals moved while you
   decided, explains its call, and flips its card.

A bet holding 2 to 8 counts as a bluff. Stay calm and a bluff can win.

You don't need to know poker. The first screen explains the rules in four lines, and
each hand tells you what your card beats and what checking or betting risks. Your ten
cards come off one shuffled run of 2 to ace, so every match has at least four weak cards
to bluff with.

## How the dealer reads you

- **Baseline, not norms.** Every signal is a shift from you at rest: during calibration
  and in the seconds before each card is dealt. A pulse of 90 means nothing. A jump from
  72 to 80 while you bet does.
- **A window that allows for lag.** The SDK's pulse trails the moment, so each read runs
  from 2 seconds after you see your card until 3 seconds after you act.
- **It learns you.** The dealer starts with a mild hunch that stress means bluffing.
  At every showdown it sees your card and updates a small Bayesian model
  (naive Bayes, Gaussian per signal), so if *your* tell is blinking less, it learns that.
  No single signal can swing a read by more than 1.5 log-odds.
- **It plays poker.** The read becomes a bluff probability, then the odds of its card
  winning. Calling costs 2 to win 4, so it calls above 33%.
- **It never sees your card early.** `decide()` takes only the dealer's card and your
  signals. See `test/dealer.test.js`.

| File | What it does |
| --- | --- |
| `src/signals.js` | SmartSpectra SDK setup and the time series it feeds |
| `src/features.js` | Signal shifts from your baseline for one hand |
| `src/dealer.js` | The model: decide, learn, and the tells summary |
| `src/strip.js` | The polygraph strip |
| `src/game.js` | Shuffling, dealing and chips |
| `src/renderer.js` | The match flow and screens |

## Setup

Needs Node.js 20+, a webcam, and Windows x64, macOS on Apple Silicon, or Linux (glibc 2.35+).

1. Get an API key at [physiology.presagetech.com](https://physiology.presagetech.com/auth/register).
2. Copy `.env.example` to `.env` and paste the key after `PRESAGE_API_KEY=`.
3. Run:

```sh
npm install
npm start
```

Sit about an arm's length from the camera, face lit from the front.

No webcam? A phone works. I used an iPhone with the DroidCam OBS plugin and OBS's
*Start Virtual Camera*; any camera Windows lists will do.

Development:

```sh
npm test      # dealer, features and rules
npm run sim   # fake signals, no camera or key; hold Shift to look nervous
```

## Camera consent and data

- The app asks before the camera turns on. Nothing starts until you choose
  *Turn on camera and sit down*.
- SmartSpectra processes frames on your computer. No video or images leave it.
- SDK telemetry is turned off (`enableTelemetry: false`). The SDK still goes online to
  check its API key.
- Readings live in memory for the session. Nothing is written to disk. The dealer keeps
  what it learned for a rematch, and quitting erases it.
- No other services are used. No AI model and no analytics.
- It's a game. The reads are guesses and are not a lie detector or a health measurement.

## License

MIT for this code. The SmartSpectra SDK is Presage's own software under its own license.
