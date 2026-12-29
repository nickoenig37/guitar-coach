// Single-note songs: famous riffs and melodies you play by picking one string at a time.
// Notes are written as  NOTE[@string]:beats  e.g. "E3@5:1.5" = E3 on the 5th (A) string for 1.5 beats.
// Without @string, the app picks the easiest spot (frets 0–4 near the nut). "r:1" is a 1-beat rest.
// "[G]" means: hold a G chord shape for the notes that follow (used by the country picking lessons).
// Strings are numbered like guitarists do: 1 = thin high e … 6 = thick low E.

import { OPEN_MIDI } from './chords';

export interface RiffNote {
  midi: number;
  string: number; // 1..6
  fret: number;
  beat: number; // start, in beats from the beginning
  beats: number; // length
  section: number;
  chord?: string; // the chord shape to hold (picking lessons)
}
export interface Riff {
  id: string;
  title: string;
  artist: string;
  bpm: number;
  beatsPerBar: number;
  level: 1 | 2 | 3;
  note: string;
  youtube: string;
  group?: 'country'; // country picking lessons get their own list
  band?: 'rock' | string; // 'rock': the bass plays the riff along. Otherwise the band's chords, one per bar ("C", or "C:2 G:2" in beats)
  sections: string[];
  sectionBeats: number[]; // where each section starts (it may begin with a rest)
  notes: RiffNote[];
  totalBeats: number;
}

const NOTE_INDEX: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

export function noteToMidi(name: string): number {
  const m = name.match(/^([A-G])([#b]?)(-?\d)$/);
  if (!m) throw new Error('Bad note ' + name);
  return 12 * (parseInt(m[3], 10) + 1) + NOTE_INDEX[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
}

/** The band's chords for a melody: "C | G:2 C:2" → which chord from which beat. */
export function riffChords(r: Pick<Riff, 'band' | 'beatsPerBar'>): { beat: number; chord: string }[] {
  if (!r.band || r.band === 'rock') return [];
  return r.band.split('|').flatMap((bar, i) => {
    let at = i * r.beatsPerBar;
    return bar.trim().split(/\s+/).map(x => { const [chord, len] = x.split(':'), beat = at; at += +(len ?? r.beatsPerBar); return { beat, chord }; });
  });
}

/** string number (1 = high e) → MIDI note of the open string */
export const openMidiOf = (s: number) => OPEN_MIDI[6 - s];

/** Easiest place to play a note: the highest string where it sits in frets 0–4; otherwise the lowest fret available. */
export function placeNote(midi: number): { string: number; fret: number } {
  for (let s = 1; s <= 6; s++) {
    const f = midi - openMidiOf(s);
    if (f >= 0 && f <= 4) return { string: s, fret: f };
  }
  let best = { string: 6, fret: 99 };
  for (let s = 1; s <= 6; s++) {
    const f = midi - openMidiOf(s);
    if (f >= 0 && f < best.fret) best = { string: s, fret: f };
  }
  return best;
}

function parseRiff(def: Omit<Riff, 'notes' | 'sections' | 'sectionBeats' | 'totalBeats'> & { parts: [string, string][] }): Riff {
  const notes: RiffNote[] = [];
  const sectionBeats: number[] = [];
  let beat = 0;
  let chord: string | undefined;
  def.parts.forEach(([, body], si) => {
    sectionBeats.push(beat);
    for (const tok of body.trim().split(/\s+/)) {
      if (!tok || tok === '|') continue;
      if (tok.startsWith('[')) { chord = tok.slice(1, -1); continue; } // [G] = hold a G chord from here
      const [what, len] = tok.split(':');
      const beats = parseFloat(len);
      if (what !== 'r') {
        const [name, str] = what.split('@');
        const midi = noteToMidi(name);
        const pos = str ? { string: +str, fret: midi - openMidiOf(+str) } : placeNote(midi);
        notes.push({ midi, ...pos, beat, beats, section: si, chord });
      }
      beat += beats;
    }
  });
  const { parts, ...rest } = def;
  return { ...rest, sections: parts.map(p => p[0]), sectionBeats, notes, totalBeats: beat };
}

const NOTE_COPY = 'Single notes: pick one string at a time. Tab shows the string and fret for each note.';

export const RIFFS: Riff[] = [
  parseRiff({
    id: 'seven-nation', band: 'rock', title: 'Seven Nation Army', artist: 'The White Stripes', bpm: 112, beatsPerBar: 4, level: 1, youtube: '',
    note: 'The stadium chant! The whole riff is on one string, the A string (5th): frets 7-7-10-7-5-3-2.',
    parts: [
      ['Main riff', 'E3@5:1.5 E3@5:.5 G3@5:.75 E3@5:.75 D3@5:.5 C3@5:2 B2@5:2'],
      ['Riff (ending 2)', 'E3@5:1.5 E3@5:.5 G3@5:.75 E3@5:.75 D3@5:.5 C3@5:1 D3@5:1 C3@5:1 B2@5:1'],
      ['Main riff', 'E3@5:1.5 E3@5:.5 G3@5:.75 E3@5:.75 D3@5:.5 C3@5:2 B2@5:2'],
      ['Riff (ending 2)', 'E3@5:1.5 E3@5:.5 G3@5:.75 E3@5:.75 D3@5:.5 C3@5:1 D3@5:1 C3@5:1 B2@5:1'],
    ],
  }),
  parseRiff({
    id: 'smoke-water', band: 'rock', title: 'Smoke on the Water', artist: 'Deep Purple', bpm: 112, beatsPerBar: 4, level: 1, youtube: '',
    note: 'The most famous beginner riff ever. All on the G string (3rd): frets 0-3-5, 0-3-6-5, 0-3-5, 3-0.',
    parts: [
      ['Riff', 'G3@3:1 Bb3@3:1 C4@3:2 G3@3:1 Bb3@3:1 Db4@3:.5 C4@3:1.5 G3@3:1 Bb3@3:1 C4@3:2 Bb3@3:1 G3@3:3'],
      ['Riff again', 'G3@3:1 Bb3@3:1 C4@3:2 G3@3:1 Bb3@3:1 Db4@3:.5 C4@3:1.5 G3@3:1 Bb3@3:1 C4@3:2 Bb3@3:1 G3@3:3'],
    ],
  }),
  parseRiff({
    id: 'ode-joy', band: 'C | G | C | G | C | G | C | G:2 C:2', title: 'Ode to Joy', artist: 'Beethoven', bpm: 100, beatsPerBar: 4, level: 1, youtube: '',
    note: 'A perfect first melody: steady quarter notes on the B and high e strings. ' + NOTE_COPY,
    parts: [
      ['Phrase 1', 'E4:1 E4:1 F4:1 G4:1 G4:1 F4:1 E4:1 D4:1 C4:1 C4:1 D4:1 E4:1 E4:1.5 D4:.5 D4:2'],
      ['Phrase 2', 'E4:1 E4:1 F4:1 G4:1 G4:1 F4:1 E4:1 D4:1 C4:1 C4:1 D4:1 E4:1 D4:1.5 C4:.5 C4:2'],
    ],
  }),
  parseRiff({
    id: 'happy-birthday', band: 'C | C | G | G | C | C | F | C:2 G:1 | C', title: 'Happy Birthday', artist: 'Traditional', bpm: 100, beatsPerBar: 3, level: 1, youtube: '',
    note: 'Learn this one and you can play it at every party. ' + NOTE_COPY,
    parts: [
      ['Happy birthday to you ×2', 'r:2 G3:.75 G3:.25 A3:1 G3:1 C4:1 B3:2 G3:.75 G3:.25 A3:1 G3:1 D4:1 C4:2'],
      ['Happy birthday dear…', 'G3:.75 G3:.25 G4:1 E4:1 C4:1 B3:1 A3:1 F4:.75 F4:.25 E4:1 C4:1 D4:1 C4:3'],
    ],
  }),
  parseRiff({
    id: 'mario', title: 'Super Mario Bros. Theme', artist: 'Koji Kondo (Nintendo)', bpm: 100, beatsPerBar: 4, level: 2, youtube: '',
    note: 'The famous opening, then the start of the main tune. Bouncy and short. ' + NOTE_COPY,
    parts: [
      ['Intro', 'E4:.5 E4:.5 r:.5 E4:.5 r:.5 C4:.5 E4:.5 r:.5 G4:.5 r:1.5 G3:.5 r:1.5'],
      ['Main tune', 'C4:1.5 G3:1.5 E3:1 A3:1 B3:1 Bb3:.5 A3:1.5 G3:.66 E4:.67 G4:.67 A4:1 F4:.5 G4:.5 r:.5 E4:1 C4:.5 D4:.5 B3:1.5'],
    ],
  }),
  parseRiff({
    id: 'tetris', band: 'E | Am | E | Am | Dm | C | E | Am', title: 'Tetris Theme (Korobeiniki)', artist: 'Traditional Russian folk song', bpm: 110, beatsPerBar: 4, level: 2, youtube: '',
    note: 'The Tetris music! Mostly on the B and high e strings. ' + NOTE_COPY,
    parts: [
      ['Part A', 'E4:1 B3:.5 C4:.5 D4:1 C4:.5 B3:.5 A3:1 A3:.5 C4:.5 E4:1 D4:.5 C4:.5 B3:1.5 C4:.5 D4:1 E4:1 C4:1 A3:1 A3:2'],
      ['Part B', 'r:.5 D4:1 F4:.5 A4:1 G4:.5 F4:.5 E4:1.5 C4:.5 E4:1 D4:.5 C4:.5 B3:1 B3:.5 C4:.5 D4:1 E4:1 C4:1 A3:1 A3:2'],
    ],
  }),
  parseRiff({
    id: 'got', band: 'Cm | Cm | C | C | Cm | Cm | C | C', title: 'Game of Thrones Theme', artist: 'Ramin Djawadi', bpm: 150, beatsPerBar: 3, level: 2, youtube: '',
    note: 'The famous opening pattern, in a waltz-like 3 beats per bar. Watch for the change from E♭ (D string fret 1) to E (D string fret 2). ' + NOTE_COPY,
    parts: [
      ['Minor', 'G3:1 C3:1 Eb3:.5 F3:.5 G3:1 C3:1 Eb3:.5 F3:.5'],
      ['Major', 'G3:1 C3:1 E3:.5 F3:.5 G3:1 C3:1 E3:.5 F3:.5'],
      ['Minor', 'G3:1 C3:1 Eb3:.5 F3:.5 G3:1 C3:1 Eb3:.5 F3:.5'],
      ['Major', 'G3:1 C3:1 E3:.5 F3:.5 G3:1 C3:1 E3:.5 F3:.5'],
    ],
  }),
  parseRiff({
    id: 'fur-elise', band: 'Am | Am | Am | E | Am | Am | Am | E | Am', title: 'Für Elise', artist: 'Beethoven', bpm: 90, beatsPerBar: 3, level: 2, youtube: '',
    note: 'The classic piano tune works great on guitar. The tricky bit is going back and forth between E and D♯. ' + NOTE_COPY,
    parts: [
      ['Opening', 'r:2 E4:.5 D#4:.5 E4:.5 D#4:.5 E4:.5 B3:.5 D4:.5 C4:.5 A3:1 r:.5 C3:.5 E3:.5 A3:.5 B3:1 r:.5 E3:.5 G#3:.5 B3:.5 C4:1 r:.5 E3:.5 E4:.5 D#4:.5'],
      ['Again', 'E4:.5 D#4:.5 E4:.5 B3:.5 D4:.5 C4:.5 A3:1 r:.5 C3:.5 E3:.5 A3:.5 B3:1 r:.5 E3:.5 C4:.5 B3:.5 A3:3'],
    ],
  }),
  parseRiff({
    id: 'megalovania', band: 'D0 | C0 | B0 | Bb0', title: 'Megalovania', artist: 'Toby Fox (Undertale)', bpm: 120, beatsPerBar: 4, level: 3, youtube: '',
    note: 'A fast challenge: the same run four times, each starting on a lower note (D, C, B, B♭). Start at 50% speed. ' + NOTE_COPY,
    parts: [
      ['Run on D', 'D3:.25 D3:.25 D4:.5 A3:.75 G#3:.5 G3:.5 F3:.5 D3:.25 F3:.25 G3:.25'],
      ['Run on C', 'C3:.25 C3:.25 D4:.5 A3:.75 G#3:.5 G3:.5 F3:.5 D3:.25 F3:.25 G3:.25'],
      ['Run on B', 'B2:.25 B2:.25 D4:.5 A3:.75 G#3:.5 G3:.5 F3:.5 D3:.25 F3:.25 G3:.25'],
      ['Run on B♭', 'Bb2:.25 Bb2:.25 D4:.5 A3:.75 G#3:.5 G3:.5 F3:.5 D3:.25 F3:.25 G3:.25'],
    ],
  }),
  parseRiff({
    id: 'iron-man', band: 'rock', title: 'Iron Man', artist: 'Black Sabbath', bpm: 76, beatsPerBar: 4, level: 1, youtube: '',
    note: 'The heaviest riff ever, and it all lives on the A string: frets 2, 5, 7, 10 and 9. Slow and stompy. Transcribed from memory, so compare it with the recording. ' + NOTE_COPY,
    parts: [
      ['Riff', 'B2@5:2 D3@5:2 D3@5:1 E3@5:1 E3@5:2 G3@5:.5 F#3@5:.5 G3@5:.5 F#3@5:.5 G3@5:.5 F#3@5:.5 D3@5:1 D3@5:1 E3@5:1 E3@5:2'],
      ['Riff again', 'B2@5:2 D3@5:2 D3@5:1 E3@5:1 E3@5:2 G3@5:.5 F#3@5:.5 G3@5:.5 F#3@5:.5 G3@5:.5 F#3@5:.5 D3@5:1 D3@5:1 E3@5:1 E3@5:2'],
    ],
  }),
  parseRiff({
    id: 'come-as-you-are', band: 'rock', title: 'Come As You Are', artist: 'Nirvana', bpm: 120, beatsPerBar: 4, level: 1, youtube: '',
    note: 'The murky grunge riff on the two thickest strings, mostly open and frets 1 and 2. (Kurt tuned down, so the record sounds lower.) Transcribed from memory, so compare it with the recording. ' + NOTE_COPY,
    parts: [
      ['Riff, part 1', 'E2@6:.5 E2@6:.5 F2@6:.5 F#2@6:.5 A2@5:.5 F#2@6:.5 A2@5:.5 F#2@6:.5'],
      ['Riff, part 2', 'F#2@6:.5 F2@6:.5 E2@6:.5 B2@5:.5 E2@6:.5 E2@6:.5 B2@5:.5 F2@6:.5'],
      ['Whole riff', 'E2@6:.5 E2@6:.5 F2@6:.5 F#2@6:.5 A2@5:.5 F#2@6:.5 A2@5:.5 F#2@6:.5 F#2@6:.5 F2@6:.5 E2@6:.5 B2@5:.5 E2@6:.5 E2@6:.5 B2@5:.5 F2@6:.5'],
    ],
  }),
  parseRiff({
    id: 'star-wars', band: 'G | G | G | G | D', title: 'Star Wars (Main Theme)', artist: 'John Williams', bpm: 100, beatsPerBar: 4, level: 2, youtube: '',
    note: 'The fanfare! The quick three-note pickups are triplets: three notes squeezed into one beat. ' + NOTE_COPY,
    parts: [
      ['Fanfare', 'r:3 D3:.34 D3:.33 D3:.33 G3:2 D4:2'],
      ['Answer', 'C4:.34 B3:.33 A3:.33 G4:2 D4:1 C4:.34 B3:.33 A3:.33 G4:2 D4:1'],
      ['Ending', 'C4:.34 B3:.33 C4:.33 A3:3'],
    ],
  }),
  parseRiff({
    id: 'pirates', band: 'Dm | Dm | F | C | Dm | Dm | F | C | Dm', title: "He's a Pirate (Pirates of the Caribbean)", artist: 'Klaus Badelt & Hans Zimmer', bpm: 130, beatsPerBar: 3, level: 2, youtube: '',
    note: 'The swashbuckling theme, mostly on the B and high e strings. Feel it in a rolling "ONE two three" pulse. Transcribed from memory, so compare it with the recording. ' + NOTE_COPY,
    parts: [
      ['Phrase 1', 'r:2 A3:.5 C4:.5 D4:1 D4:1 D4:.5 E4:.5 F4:1 F4:1 F4:.5 G4:.5 E4:1 E4:1 D4:.5 C4:.5 C4:.5 D4:1.5'],
      ['Phrase 2', 'r:.5 A3:.5 C4:.5 D4:1 D4:1 D4:.5 E4:.5 F4:1 F4:1 F4:.5 G4:.5 E4:1 E4:1 D4:.5 C4:.5 D4:2.5'],
    ],
  }),
  parseRiff({
    id: 'jingle-bells', band: 'C | C | C | C | F | C | G | G | C | C | C | C | F | C | G | C', title: 'Jingle Bells', artist: 'James Lord Pierpont (1857)', bpm: 120, beatsPerBar: 4, level: 1, youtube: '',
    note: 'Perfect for December! The chorus, all on the two thinnest strings. ' + NOTE_COPY,
    parts: [
      ['Jingle bells', 'E4:1 E4:1 E4:2 E4:1 E4:1 E4:2 E4:1 G4:1 C4:1.5 D4:.5 E4:4'],
      ['Oh what fun', 'F4:1 F4:1 F4:1.5 F4:.5 F4:1 E4:1 E4:1 E4:.5 E4:.5 E4:1 D4:1 D4:1 E4:1 D4:2 G4:2'],
      ['Jingle bells (again)', 'E4:1 E4:1 E4:2 E4:1 E4:1 E4:2 E4:1 G4:1 C4:1.5 D4:.5 E4:4'],
      ['…open sleigh!', 'F4:1 F4:1 F4:1.5 F4:.5 F4:1 E4:1 E4:1 E4:.5 E4:.5 G4:1 G4:1 F4:1 D4:1 C4:4'],
    ],
  }),
];

// ---------------- Country picking lessons ----------------
const HOLD = 'Hold the chord shape with your fretting hand the whole time; your picking hand does the work.';
export const COUNTRY_PICKING: Riff[] = [
  parseRiff({
    id: 'alt-bass', group: 'country', title: 'Alternating Bass: G, C and D', artist: 'Country picking lesson 1', bpm: 90, beatsPerBar: 4, level: 1, youtube: '',
    note: 'The heartbeat of country guitar: pick the root note of the chord, then another bass note, back and forth. G: 6th string then 4th. C: 5th then 4th. D: 4th then 5th. ' + HOLD,
    parts: [
      ['G', '[G] G2@6:1 D3@4:1 G2@6:1 D3@4:1 [G] G2@6:1 D3@4:1 G2@6:1 D3@4:1'],
      ['C', '[C] C3@5:1 E3@4:1 C3@5:1 E3@4:1 [C] C3@5:1 E3@4:1 C3@5:1 E3@4:1'],
      ['D', '[D] D3@4:1 A2@5:1 D3@4:1 A2@5:1 [D] D3@4:1 A2@5:1 D3@4:1 A2@5:1'],
      ['All three', '[G] G2@6:1 D3@4:1 G2@6:1 D3@4:1 [C] C3@5:1 E3@4:1 C3@5:1 E3@4:1 [D] D3@4:1 A2@5:1 D3@4:1 A2@5:1 [G] G2@6:4'],
    ],
  }),
  parseRiff({
    id: 'bass-walks', group: 'country', title: 'Bass Walks', artist: 'Country picking lesson 2', bpm: 85, beatsPerBar: 4, level: 1, youtube: '',
    note: 'A bass walk connects two chords by stepping through the notes in between, the classic Johnny Cash and Hank Williams sound. G up to C: G, A, B, C. C down to G: C, B, A, G. G down to Em: G, F#, E.',
    parts: [
      ['G walks up to C', '[G] G2@6:1 D3@4:1 G2@6:1 D3@4:1 G2@6:2 A2@5:1 B2@5:1 [C] C3@5:1 E3@4:1 C3@5:1 E3@4:1'],
      ['C walks down to G', '[C] C3@5:1 E3@4:1 C3@5:1 E3@4:1 C3@5:2 B2@5:1 A2@5:1 [G] G2@6:1 D3@4:1 G2@6:1 D3@4:1'],
      ['G walks down to Em', '[G] G2@6:1 D3@4:1 G2@6:1 D3@4:1 G2@6:2 F#2@6:1 r:1 [Em] E2@6:1 B2@5:1 E2@6:1 B2@5:1'],
      ['Em walks back up to G', '[Em] E2@6:1 B2@5:1 E2@6:1 B2@5:1 E2@6:2 F#2@6:2 [G] G2@6:4'],
    ],
  }),
  parseRiff({
    id: 'boom-chick', group: 'country', title: 'Boom-Chick in E (Johnny Cash style)', artist: 'Country picking lesson 3', bpm: 100, beatsPerBar: 4, level: 2, youtube: '',
    note: 'The "boom" is a bass note on beats 1 and 3. In the gaps, brush the thin strings for the "chick". The gems are the booms. E: low E then A string fret 2. A: A string then low E. B7: A string fret 2 then low E fret 2. This is the Folsom Prison Blues groove!',
    parts: [
      ['E', '[E] E2@6:1 r:1 B2@5:1 r:1 [E] E2@6:1 r:1 B2@5:1 r:1 [E] E2@6:1 r:1 B2@5:1 r:1 [E] E2@6:1 r:1 B2@5:1 r:1'],
      ['A', '[A] A2@5:1 r:1 E2@6:1 r:1 [A] A2@5:1 r:1 E2@6:1 r:1'],
      ['Back to E', '[E] E2@6:1 r:1 B2@5:1 r:1 [E] E2@6:1 r:1 B2@5:1 r:1'],
      ['B7 and home', '[B7] B2@5:1 r:1 F#2@6:1 r:1 [B7] B2@5:1 r:1 F#2@6:1 r:1 [E] E2@6:1 r:1 B2@5:1 r:1 E2@6:2 r:2'],
    ],
  }),
  parseRiff({
    id: 'travis', group: 'country', title: 'Travis Picking: G, C, D and Em', artist: 'Country picking lesson 4', bpm: 75, beatsPerBar: 4, level: 2, youtube: '',
    note: 'Fingerpicking like Merle Travis and Chet Atkins: your thumb alternates between two bass strings on every beat, and your fingers pick the G and B strings in between. Slow it right down at first: it feels like patting your head and rubbing your tummy! ' + HOLD,
    parts: [
      ['G', '[G] G2@6:.5 B3@2:.5 D3@4:.5 G3@3:.5 G2@6:.5 B3@2:.5 D3@4:.5 G3@3:.5 [G] G2@6:.5 B3@2:.5 D3@4:.5 G3@3:.5 G2@6:.5 B3@2:.5 D3@4:.5 G3@3:.5'],
      ['C', '[C] C3@5:.5 C4@2:.5 E3@4:.5 G3@3:.5 C3@5:.5 C4@2:.5 E3@4:.5 G3@3:.5 [C] C3@5:.5 C4@2:.5 E3@4:.5 G3@3:.5 C3@5:.5 C4@2:.5 E3@4:.5 G3@3:.5'],
      ['D', '[D] D3@4:.5 D4@2:.5 A2@5:.5 A3@3:.5 D3@4:.5 D4@2:.5 A2@5:.5 A3@3:.5 [D] D3@4:.5 D4@2:.5 A2@5:.5 A3@3:.5 D3@4:.5 D4@2:.5 A2@5:.5 A3@3:.5'],
      ['Em', '[Em] E2@6:.5 B3@2:.5 E3@4:.5 G3@3:.5 E2@6:.5 B3@2:.5 E3@4:.5 G3@3:.5 [Em] E2@6:.5 B3@2:.5 E3@4:.5 G3@3:.5 E2@6:.5 B3@2:.5 E3@4:.5 G3@3:.5'],
      ['G, C, D, G', '[G] G2@6:.5 B3@2:.5 D3@4:.5 G3@3:.5 G2@6:.5 B3@2:.5 D3@4:.5 G3@3:.5 [C] C3@5:.5 C4@2:.5 E3@4:.5 G3@3:.5 C3@5:.5 C4@2:.5 E3@4:.5 G3@3:.5 [D] D3@4:.5 D4@2:.5 A2@5:.5 A3@3:.5 D3@4:.5 D4@2:.5 A2@5:.5 A3@3:.5 [G] G2@6:2 B3@2:2'],
    ],
  }),
  parseRiff({
    id: 'hammer-runs', group: 'country', title: 'Hammer-ons & Scale Runs', artist: 'Country picking lesson 5', bpm: 80, beatsPerBar: 4, level: 2, youtube: '',
    note: 'Two tricks that make simple chords sound like a pro. Hammer-on: pick the open D string, then slam a finger down on fret 2 so it sounds without picking again (pick both notes at first if the app misses the hammer). Scale run: walk up the G major scale from the low G to the open G string, the classic bluegrass way to finish a song. ' + HOLD,
    parts: [
      ['Hammer-on in Em', '[Em] E2@6:1 D3@4:.5 E3@4:.5 B2@5:1 D3@4:.5 E3@4:.5 [Em] E2@6:1 D3@4:.5 E3@4:.5 B2@5:1 D3@4:.5 E3@4:.5'],
      ['Hammer-on in C', '[C] C3@5:1 D3@4:.5 E3@4:.5 G2@6:1 D3@4:.5 E3@4:.5 [C] C3@5:1 D3@4:.5 E3@4:.5 G2@6:1 D3@4:.5 E3@4:.5'],
      ['G run up', '[G] G2@6:.5 A2@5:.5 B2@5:.5 C3@5:.5 D3@4:.5 E3@4:.5 F#3@4:.5 G3@3:2.5 r:2'],
      ['G run down', '[G] G3@3:.5 F#3@4:.5 E3@4:.5 D3@4:.5 C3@5:.5 B2@5:.5 A2@5:.5 G2@6:2.5 r:2'],
      ['Put it together', '[C] C3@5:1 D3@4:.5 E3@4:.5 G2@6:1 D3@4:.5 E3@4:.5 [G] G2@6:.5 A2@5:.5 B2@5:.5 C3@5:.5 D3@4:.5 E3@4:.5 F#3@4:.5 G3@3:.5 [G] G3@3:4'],
    ],
  }),
];

export const STRING_LABEL = ['', 'e', 'B', 'G', 'D', 'A', 'E'];
export const STRING_COLORS = ['', '#c084fc', '#38bdf8', '#4ade80', '#ffd23f', '#ff9f1c', '#ff4f5e']; // index = string number
