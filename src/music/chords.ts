// Chord shapes for a right-handed guitar in standard tuning.
// Strings are listed from the thickest (low E, string 6) to the thinnest (high E, string 1).
// fret: -1 = don't play this string (X), 0 = open string (O), n = press at fret n.
// finger: 0 = no finger, 1 = index, 2 = middle, 3 = ring, 4 = pinky.

export interface Chord {
  name: string;
  fullName: string;
  frets: number[];
  fingers: number[];
  barre?: { fret: number; fromString: number; toString: number }; // string indexes 0..5 (0 = low E)
  level: 1 | 2 | 3;
  tip: string;
}

export const STRING_NAMES = ['E', 'A', 'D', 'G', 'B', 'e'];
// MIDI note numbers of the open strings: E2 A2 D3 G3 B3 E4
export const OPEN_MIDI = [40, 45, 50, 55, 59, 64];
export const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export const CHORDS: Chord[] = [
  { name: 'Em', fullName: 'E minor', frets: [0, 2, 2, 0, 0, 0], fingers: [0, 2, 3, 0, 0, 0], level: 1,
    tip: 'The easiest chord there is. Two fingers, and you strum all six strings.' },
  { name: 'Am', fullName: 'A minor', frets: [-1, 0, 2, 2, 1, 0], fingers: [0, 0, 2, 3, 1, 0], level: 1,
    tip: 'Same shape as E major, moved over one string. Skip the low E string.' },
  { name: 'C', fullName: 'C major', frets: [-1, 3, 2, 0, 1, 0], fingers: [0, 3, 2, 0, 1, 0], level: 1,
    tip: 'Arch your fingers so the open G and high E strings can ring. Skip the low E.' },
  { name: 'G', fullName: 'G major', frets: [3, 2, 0, 0, 0, 3], fingers: [2, 1, 0, 0, 0, 3], level: 1,
    tip: 'Fingers spread wide. Strum all six strings.' },
  { name: 'D', fullName: 'D major', frets: [-1, -1, 0, 2, 3, 2], fingers: [0, 0, 0, 1, 3, 2], level: 1,
    tip: 'A small triangle shape. Only strum the 4 thinnest strings.' },
  { name: 'E', fullName: 'E major', frets: [0, 2, 2, 1, 0, 0], fingers: [0, 2, 3, 1, 0, 0], level: 1,
    tip: 'Like E minor plus your index finger on the G string. Big, full sound.' },
  { name: 'A', fullName: 'A major', frets: [-1, 0, 2, 2, 2, 0], fingers: [0, 0, 1, 2, 3, 0], level: 2,
    tip: 'Three fingers squeezed into fret 2. Keep the high E string ringing.' },
  { name: 'Dm', fullName: 'D minor', frets: [-1, -1, 0, 2, 3, 1], fingers: [0, 0, 0, 2, 3, 1], level: 2,
    tip: 'A sad-sounding D. Strum only the 4 thinnest strings.' },
  { name: 'E7', fullName: 'E seven', frets: [0, 2, 0, 1, 0, 0], fingers: [0, 2, 0, 1, 0, 0], level: 2,
    tip: 'E major with the ring finger lifted off. Bluesy.' },
  { name: 'A7', fullName: 'A seven', frets: [-1, 0, 2, 0, 2, 0], fingers: [0, 0, 2, 0, 3, 0], level: 2,
    tip: 'A major with the middle finger lifted. Let the G string ring open.' },
  { name: 'D7', fullName: 'D seven', frets: [-1, -1, 0, 2, 1, 2], fingers: [0, 0, 0, 2, 1, 3], level: 2,
    tip: 'An upside-down D shape. Great for leading back to G.' },
  { name: 'G7', fullName: 'G seven', frets: [3, 2, 0, 0, 0, 1], fingers: [3, 2, 0, 0, 0, 1], level: 2,
    tip: 'Like G, but your index finger plays fret 1 on the high E string.' },
  { name: 'C7', fullName: 'C seven', frets: [-1, 3, 2, 3, 1, 0], fingers: [0, 3, 2, 4, 1, 0], level: 3,
    tip: 'C major plus your pinky on the G string, fret 3.' },
  { name: 'B7', fullName: 'B seven', frets: [-1, 2, 1, 2, 0, 2], fingers: [0, 2, 1, 3, 0, 4], level: 3,
    tip: 'Uses all four fingers. Common in songs in the key of E.' },
  { name: 'Em7', fullName: 'E minor 7', frets: [0, 2, 2, 0, 3, 3], fingers: [0, 1, 2, 0, 3, 4], level: 2,
    tip: 'E minor plus two pinky-and-ring notes on top. The modern-country sound: it slides nicely to G and Cadd9.' },
  { name: 'Cadd9', fullName: 'C add 9', frets: [-1, 3, 2, 0, 3, 3], fingers: [0, 2, 1, 0, 3, 4], level: 2,
    tip: 'Like C, but your ring and pinky stay on fret 3 of the B and high E strings, just like in the four-finger "country" G. Super easy to switch between the two.' },
  { name: 'Cmaj7', fullName: 'C major 7', frets: [-1, 3, 2, 0, 0, 0], fingers: [0, 3, 2, 0, 0, 0], level: 1,
    tip: 'C major with your index finger lifted off. A dreamy sound, and the "Fast Car" chord.' },
  { name: 'Am7', fullName: 'A minor 7', frets: [-1, 0, 2, 0, 1, 0], fingers: [0, 0, 2, 0, 1, 0], level: 1,
    tip: 'A minor with your ring finger lifted so the G string rings open. Only two fingers!' },
  { name: 'Dsus4', fullName: 'D suspended 4', frets: [-1, -1, 0, 2, 3, 3], fingers: [0, 0, 0, 1, 3, 4], level: 2,
    tip: 'D with your pinky added on the high E string, fret 3. Flick it on and off a D chord for that country sparkle.' },
  { name: 'Dsus2', fullName: 'D suspended 2', frets: [-1, -1, 0, 2, 3, 0], fingers: [0, 0, 0, 1, 3, 0], level: 2,
    tip: 'D with the high E string left open. Lift and drop your middle finger to decorate a D chord.' },
  { name: 'Asus2', fullName: 'A suspended 2', frets: [-1, 0, 2, 2, 0, 0], fingers: [0, 0, 1, 2, 0, 0], level: 1,
    tip: 'A major with the B string open: an open, ringing sound. Just two fingers.' },
  { name: 'Bm7', fullName: 'B minor 7 (easy Bm)', frets: [-1, 2, 0, 2, 0, 2], fingers: [0, 1, 0, 2, 0, 3], level: 2,
    tip: 'The no-barre B minor: three fingers on fret 2 (A, G and high E strings), the D and B strings ring open. Swap it in for Bm in any song.' },
  { name: 'Fmaj7', fullName: 'F major 7 (easy F)', frets: [-1, -1, 3, 2, 1, 0], fingers: [0, 0, 3, 2, 1, 0], level: 2,
    tip: 'A friendly stand-in for F until you can play barre chords.' },
  { name: 'F', fullName: 'F major (barre)', frets: [1, 3, 3, 2, 1, 1], fingers: [1, 3, 4, 2, 1, 1],
    barre: { fret: 1, fromString: 0, toString: 5 }, level: 3,
    tip: 'Your first barre chord: the index finger lies flat across all strings. Hard at first, and normal for it to buzz.' },
  { name: 'F#m', fullName: 'F sharp minor (barre)', frets: [2, 4, 4, 2, 2, 2], fingers: [1, 3, 4, 1, 1, 1],
    barre: { fret: 2, fromString: 0, toString: 5 }, level: 3,
    tip: 'An E minor shape moved up with a full barre at fret 2. Once you can play F, this is the same idea.' },
  { name: 'Bm', fullName: 'B minor (barre)', frets: [-1, 2, 4, 4, 3, 2], fingers: [0, 1, 3, 4, 2, 1],
    barre: { fret: 2, fromString: 1, toString: 5 }, level: 3,
    tip: 'Barre at fret 2 from the A string down. Skip the low E.' },
];

/**
 * The four-finger "country" G. It's a different fingering of the same chord (same three notes), so it keeps the
 * name G and is NOT in CHORDS: the listener, "chords learned" and the band all just see a G.
 */
export const COUNTRY_G: Chord = {
  name: 'G', fullName: 'G major (country, 4 fingers)', frets: [3, 2, 0, 0, 3, 3], fingers: [2, 1, 0, 0, 3, 4], level: 2,
  tip: 'Your ring finger and pinky sit on fret 3 of the B and high E strings, and stay there when you change to Cadd9, Em7 or Dsus4.',
};

export const CHORD_MAP: Record<string, Chord> = Object.fromEntries(CHORDS.map(c => [c.name, c]));

/**
 * Look up a chord shape. Names the library doesn't have fall back to the closest basic chord:
 * C/G → C, Em7 → Em, Cadd9 → C, Dsus4 → D, Gmaj7 → G.
 */
export function getChord(name: string): Chord | undefined {
  if (CHORD_MAP[name]) return CHORD_MAP[name];
  const slashless = name.split('/')[0];
  if (CHORD_MAP[slashless]) return CHORD_MAP[slashless];
  const m = slashless.match(/^([A-G][#b]?)(m(?!aj))?/);
  return m ? CHORD_MAP[m[1] + (m[2] ?? '')] : undefined;
}

/**
 * The shape to show for a chord among the other chords it's played with. Next to a Cadd9 or Em7, G is shown as the
 * four-finger "country" G, so two fingers never have to move. Everywhere else it's the usual three-finger G.
 */
export function shapeFor(name: string, playedWith: readonly string[]): Chord | undefined {
  const chord = getChord(name);
  return chord?.name === 'G' && playedWith.some(c => c === 'Cadd9' || c === 'Em7') ? COUNTRY_G : chord;
}

/** MIDI notes that sound when this chord is strummed. */
export function chordMidiNotes(chord: Chord): number[] {
  const notes: number[] = [];
  chord.frets.forEach((f, i) => { if (f >= 0) notes.push(OPEN_MIDI[i] + f); });
  return notes;
}

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}
