# Guitar Coach 🎸

A beginner guitar trainer that runs in your browser, on a computer, iPhone or iPad (it also works offline once loaded).

- **Chords**: 26 chords as diagrams with coloured fingers, step-by-step instructions, hear the chord, and **Check me**: the microphone tells you when you're playing it right. Includes a **capo calculator** (type a chart's chords, get the easiest capo + shapes).
- **Songs**: 70+ songs: country classics, modern country hits, cowboy and folk songs (lyrics for public-domain songs, chord charts for the rest), famous riffs and 5 country picking lessons. Each song has:
  - a **step-by-step** path, a **Rock Band-style rhythm game** that listens to you play (with a **backing band**: drums, bass, piano, strings and steel guitar in a groove that suits the song), **Play along** and **Wait for me** modes;
  - practice mode for one section, with a **speed trainer** that speeds up as you nail it;
  - a capo setting, an **easy chords** switch (Fmaj7 for F, Bm7 for Bm), favourites, bigger sheet text, and **record yourself**.
- **Strumming**: animated strum patterns with a metronome, and a strumming test game.
- **Practice**: chord-change drill, "What chord am I playing?", **Jam along** (drums + bass backing for any chord loop, with a song-idea generator), **Ear trainer**, and a **fretboard notes** trainer.
- **Tuner**: standard, half step down and drop D.
- **Home**: a daily 10-minute workout, a learning path, practice calendar, streaks and a sticker book. Progress is saved in your browser.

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
`src/audio/detect.ts`: the mic's frequency spectrum is folded into 12 note "buckets" (a chroma vector), then compared with what each chord shape should sound like, including the overtones of each string. The closest match wins. Similar chords (C/Am, G/Em) share most of their notes, so the app is slightly forgiving when checking you against a target chord.

It also checks that a chord is really being strummed. A sung, hummed or whistled note is one note plus overtones at 2×, 3×, 4×... its frequency, and those overtones happen to spell a major chord. So the app looks for **separate notes**: sharp spectral peaks that aren't overtones of a lower peak. A chord has three or more, a voice has one, and hiss or mouth noises have none (they don't make sharp peaks). Only then does the chord count.

## Backing band
`src/audio/band.ts` plays the song's chords with a groove picked from its strum pattern and tempo (country-pop, slow ballad, train beat, waltz, shuffle, rock, or stomp-and-clap folk), busier in choruses, with a crash at each new part, a drum fill before it, and a big last chord. While the microphone is scoring you it needs **headphones**: the drummer plays three quick, unevenly spaced hits before the count-in, and if they come back through the mic with one exact delay (`src/game/bleed.ts`), the band switches itself off so it can't be mistaken for your guitar.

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
The band's bass, piano, strings and clean-guitar samples are from the **FluidR3 GM** soundfont by Frank Wen, released under [Creative Commons Attribution 3.0](https://creativecommons.org/licenses/by/3.0/us/), via [midi-js-soundfonts](https://github.com/gleitz/midi-js-soundfonts) (pre-rendered by Benjamin Gleitzman). The drums are synthesised in the app.
