# Guitar Coach 🎸

A beginner guitar trainer that runs in your browser, on a computer, iPhone or iPad (it also works offline once loaded).

- **Chords**: 26 chords as diagrams with coloured fingers, step-by-step instructions, hear the chord, and **Check me**: the microphone tells you when you're playing it right. Includes a **capo calculator** (type a chart's chords, get the easiest capo + shapes).
- **Songs**: 70+ songs: country classics, modern country hits, cowboy and folk songs (lyrics for public-domain songs, chord charts for the rest), famous riffs and 5 country picking lessons. Each song has:
  - a **step-by-step** path, a **Rock Band-style rhythm game** that listens to you play, **Play along** and **Wait for me** modes;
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
