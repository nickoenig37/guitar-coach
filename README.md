# Guitar Coach 🎸

A beginner guitar trainer that runs in your browser, on a computer, iPhone or iPad (it also works offline once loaded).

- **Today**: a short practice plan that changes every day: tune, warm up, one new thing, then a song you have the chords for.
- **Learn**: a path of small steps towards a song you pick, with 11 picture lessons.
- **Chords**: 26 chords as diagrams with coloured fingers. Strum one and the app says if it's right, shows which string didn't ring and which finger to check. Includes a **capo helper** (type a chart's chords, get the easiest capo and shapes).
- **Songs**: 70+ songs: country classics, modern country hits, cowboy and folk songs (lyrics for public-domain songs, chord charts for the rest), famous riffs and 5 country picking lessons. Each song has:
  - a **step-by-step** path, a **Rock Band-style rhythm game** that listens to you play (with a **backing band**: real recorded drums, bass, guitars, piano, organ, strings, banjo and fiddle in a groove that suits the song), **Play along** and **Wait for me** modes;
  - practice mode for one section, with a **speed trainer** that speeds up as you nail it;
  - a capo setting, an **easy chords** switch (Fmaj7 for F, Bm7 for Bm), favourites, bigger sheet text, and **record yourself**.
- **Strumming**: animated strum patterns with a metronome, and a strumming test game.
- **More tools**: chord-change drill, "What chord is this?", **Jam along** (drums and bass for any chord loop), **Ear trainer**, and **Notes on the neck**.
- **Tuner**: one string at a time; standard, half step down and drop D.
- **Progress**: practice calendar, streaks and a sticker book, saved in your browser, with a backup file.

## Run it on your computer
```
npm install
npm run dev
```
Open the address it prints (http://localhost:5173).

## Put it on your iPhone
Push to GitHub. In the repo, go to **Settings → Pages** and set **Source: GitHub Actions**. Every push to `main` then publishes the app to `https://<your-username>.github.io/guitar-coach/`.
Open that address in Safari, tap **Share → Add to Home Screen**, and allow the microphone when asked.

## How chord detection works
Each strum is judged once, not many times a second. When the app hears a strum start (`src/audio/engine.ts`), it takes the next quarter of a second of sound, and a slightly longer piece if that isn't a clear yes. A very small neural network (`src/audio/noteModel.ts`, 24 KB, trained on real guitar recordings) says how likely each separate note is to be ringing. `src/audio/chordCheck.ts` compares those notes with the chord:

- `strumMatches` is the game's yes or no. Muted strums, open strings, single notes, voices and noise are turned down.
- `diagnose` also says what each string did (rang, didn't ring, played a different note, or can't tell), which colours the chord picture. `src/components/advice.ts` turns that into one thing to fix, and only names a string when the evidence is good.

It all runs on the device, offline. How often it's right, on what recordings, and how the model was trained: `bench/README.md`. The tuner (`src/audio/detect.ts`) measures how the sound wave repeats itself.

## Backing band
`src/audio/band.ts` plays the song's chords with a groove picked from its strum pattern and tempo (country-pop, slow ballad, train beat, waltz, shuffle, rock, or stomp-and-clap folk), busier in choruses, with a crash at each new part, a drum fill before it, and a big last chord. While the microphone is scoring you it needs **headphones**: the drummer plays three quick, unevenly spaced hits before the count-in, and if they come back through the mic with one exact delay (`src/game/bleed.ts`), the band switches itself off so it can't be mistaken for your guitar.

## Playing with your own recording
On a song's page, "Play with the real recording" takes a music file from the player's device (`src/recording/`). `analyse.ts` finds the beats (attacks, then the steadiest line through them) and which of the song's chords is on each beat, by following our chart through the recording: it may repeat or skip parts, or leave the chart and pick any of the song's chords. It runs in a worker. `track.ts` plays the recording bent to the game's beat at any speed with the pitch kept (WSOLA), moved to the player's key. The file is kept in IndexedDB on the device and never uploaded.

## Offline and updates
`scripts/service-worker.ts` (a small Vite plugin) writes `dist/sw.js` after each build, with the list of files and a version made from their contents. A new version is saved in full before it takes over, so a failed update always leaves the old one working. If you've just opened the app it switches by itself; if you're busy it shows "A new version is ready". Band samples are saved separately, the first time they're played.

## Tests
```
npm test                                # music, charts, daily plan, progress (vitest)
npx playwright install chromium         # once
npm run build && npm run e2e            # the built app in a real browser, with a pretend guitar
```
GitHub runs lint, both test suites and the build on every pull request and every push to `main`, and only publishes if they pass.

## Credits
The band's bass, piano, strings, organ, banjo, fiddle and electric-guitar samples are from the **FluidR3 GM** soundfont by Frank Wen, released under [Creative Commons Attribution 3.0](https://creativecommons.org/licenses/by/3.0/us/), via [midi-js-soundfonts](https://github.com/gleitz/midi-js-soundfonts) (pre-rendered by Benjamin Gleitzman). The drums are synthesised in the app.

The drums are mixed from **Virtuosity Drums** by Versilian Studios and Karoryfer Samples ([source](https://github.com/sfzinstruments/virtuosity_drums)), released into the public domain under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).
