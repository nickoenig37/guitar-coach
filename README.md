# Guitar Coach 🎸

A beginner guitar trainer that runs in your browser, on your computer or iPhone.

- **Chords**: diagrams with coloured fingers, step-by-step instructions, hear the chord, and **Check me**: the microphone tells you when you're playing it right.
- **Songs**: chords and lyrics that scroll along with a metronome (**Play along**), or **Wait for me** mode, where the song moves on only when the mic hears the right chord. Add your own songs in ChordPro format.
- **Strumming**: animated strum patterns with a metronome.
- **Practice**: a 60-second chord-change drill scored by the microphone, plus "What am I playing?".
- **Tuner**: a microphone tuner, string by string.
- Progress (learned chords, streak, best scores) is saved in your browser.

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
