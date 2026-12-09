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
  { name: 'Fmaj7', fullName: 'F major 7 (easy F)', frets: [-1, -1, 3, 2, 1, 0], fingers: [0, 0, 3, 2, 1, 0], level: 2,
    tip: 'A friendly stand-in for F until you can play barre chords.' },
  { name: 'F', fullName: 'F major (barre)', frets: [1, 3, 3, 2, 1, 1], fingers: [1, 3, 4, 2, 1, 1],
    barre: { fret: 1, fromString: 0, toString: 5 }, level: 3,
    tip: 'Your first barre chord: the index finger lies flat across all strings. Hard at first, and normal for it to buzz.' },
  { name: 'Bm', fullName: 'B minor (barre)', frets: [-1, 2, 4, 4, 3, 2], fingers: [0, 1, 3, 4, 2, 1],
    barre: { fret: 2, fromString: 1, toString: 5 }, level: 3,
    tip: 'Barre at fret 2 from the A string down. Skip the low E.' },
];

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

/** MIDI notes that sound when this chord is strummed. */
export function chordMidiNotes(chord: Chord): number[] {
  const notes: number[] = [];
  chord.frets.forEach((f, i) => { if (f >= 0) notes.push(OPEN_MIDI[i] + f); });
  return notes;
}

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}
