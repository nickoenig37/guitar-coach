// From "which notes are sounding" to "is that the chord, and if not, what's wrong with it?"
// Pure functions: the benchmark (bench/) and the unit tests run exactly this code.
import { CHORDS, NOTE_NAMES, OPEN_MIDI, getChord, type Chord } from '../music/chords';
import { matchesTarget, plainChord } from './detect';
import { NOTE_COUNT, NOTE_LO } from './noteFeatures';
import type { NoteReading } from './noteModel';
import { CHORD_BIAS, CHORD_COEF } from './noteWeights';

export interface ChordScore { name: string; score: number } // score: 0..1, 0.5 or more = "yes, that's it"

export interface ChordReading {
  p: Float32Array; // how likely each note is sounding, from MIDI NOTE_LO
  pcs: Float32Array; // the same per note name (0 = C), with the capo taken off
  count: number; // roughly how many notes are sounding
  capo: number;
  rms: number;
}

export type Shape = Pick<Chord, 'name' | 'frets'>;
/** Fewer notes than this is one string, a voice or a noise, whatever its overtones spell. */
const MIN_NOTES = 2;

const pc = (m: number) => ((m % 12) + 12) % 12;
const clip = (v: number) => Math.min(0.997, Math.max(0.003, v));

export function readChord(r: NoteReading, capo = 0): ChordReading {
  const pcs = new Float32Array(12);
  let count = 0;
  for (let i = 0; i < NOTE_COUNT; i++) {
    const c = pc(NOTE_LO + i - capo);
    if (r.p[i] > pcs[c]) pcs[c] = r.p[i];
    count += clip(r.p[i]);
  }
  return { p: r.p, pcs, count, capo, rms: r.rms };
}

// Every major, minor, 7, m7, maj7, add9, sus4 and sus2 chord, as sets of note names (one bit each)
const bits = (notes: number[]) => notes.reduce((b, n) => b | (1 << pc(n)), 0);
const ALL_CHORDS = [[0, 4, 7], [0, 3, 7], [0, 4, 7, 10], [0, 3, 7, 10], [0, 4, 7, 11], [0, 2, 4, 7], [0, 5, 7], [0, 2, 7]]
  .flatMap(k => Array.from({ length: 12 }, (_, r) => bits(k.map(n => n + r))));

/** How well a set of note names explains what's sounding (log likelihood: 0 = perfectly). */
function fit(pcs: Float32Array, set: number): number {
  let s = 0;
  for (let c = 0; c < 12; c++) { const q = clip(pcs[c]); s += Math.log(set & (1 << c) ? q : 1 - q); }
  return s;
}

/** The numbers the chord decision is made from (bench/train/fit.py has the same function). */
function chordEvidence(r: ChordReading, { set, root, key }: Tones, fits: number[]): number[] {
  const inn: number[] = [], out: number[] = [];
  for (let c = 0; c < 12; c++) (set & (1 << c) ? inn : out).push(clip(r.pcs[c]));
  inn.sort((a, b) => a - b); out.sort((a, b) => b - a);
  let rival = -Infinity; // the best chord that is neither part of this one nor this one with something added
  ALL_CHORDS.forEach((o, i) => { if ((o & set) !== set && (o & set) !== o && fits[i] > rival) rival = fits[i]; });
  const mine = fit(r.pcs, set);
  return [inn[0], inn[1], inn.reduce((a, b) => a + b, 0) / inn.length, out[0], out[1], out[2], mine, mine - rival, r.count, clip(r.pcs[root]), Math.min(...key.map(k => clip(r.pcs[k])))];
}

function chance(r: ChordReading, t: Tones, fits: number[]): number {
  return 1 / (1 + Math.exp(-chordEvidence(r, t, fits).reduce((s, v, i) => s + v * CHORD_COEF[i], CHORD_BIAS)));
}
/** Is it all one note and its overtones? A voice's overtones spell a major chord, but a strum always has a note in between them. */
const OVERTONES = [0, 12, 19, 24];
const MORE_OVERTONES = [...OVERTONES, 28, 31, 34, 36]; // (on their own these would also reject real strums in a noisy room)
function oneVoice(r: ChordReading, overtones = OVERTONES): boolean {
  let low = -1;
  for (let i = 0; i < r.p.length; i++) {
    if (r.p[i] < 0.12) continue;
    if (low < 0) low = i;
    else if (!overtones.includes(i - low)) return false;
  }
  return true;
}
const allFits = (r: ChordReading) => ALL_CHORDS.map(s => fit(r.pcs, s));

const setOf = (frets: number[]) => bits(frets.flatMap((f, i) => (f < 0 ? [] : [OPEN_MIDI[i] + f])));
interface Tones { set: number; root: number; key: number[] } // key: the notes that make it what it is (its third, seventh, ninth...)
/** The root is the chord name's letter; everything that isn't the root or the fifth is a "key" note. */
function tonesOf(name: string, frets: number[]): Tones {
  const root = NOTE_NAMES.indexOf(name.match(/^[A-G]#?/)?.[0] ?? 'C'), set = setOf(frets);
  return { set, root, key: NOTE_NAMES.map((_, i) => i).filter(i => set & (1 << i) && i !== root && i !== (root + 7) % 12) };
}
const LIBRARY = CHORDS.map(c => ({ name: c.name, frets: c.frets, tones: tonesOf(c.name, c.frets) }));

/** How likely each chord in the app is, best first. Empty when it doesn't sound like a chord at all. */
export function rankChords(r: ChordReading, candidates?: string[]): ChordScore[] {
  if (r.count < MIN_NOTES || oneVoice(r)) return []; // one note or none: a voice, one string, a noise
  const fits = allFits(r);
  return LIBRARY.filter(c => !candidates || candidates.includes(c.name))
    .map(c => ({ name: c.name, score: capped(r, c.tones, c.frets, chance(r, c.tones, fits)), fit: fit(r.pcs, c.tones.set) }))
    .sort((a, b) => (+(b.score >= 0.5) - +(a.score >= 0.5)) || b.fit - a.fit)
    .map(({ name, score }) => ({ name, score }));
}

// ---------------- What's wrong with it? ----------------

export type StringState =
  | 'ok' // ringing the right note
  | 'missing' // not ringing (muted, not pressed down, or not strummed)
  | 'wrong' // ringing a different note
  | 'unsure' // can't tell from this sound
  | 'skip'; // not part of this chord

export interface ChordDiagnosis {
  heard: 'nothing' | 'muffled' | 'unclear' | 'other-chord' | 'close' | 'right';
  other?: string; // the chord it sounded like instead
  strings: StringState[]; // low E first
}

// Chosen on the training recordings (bench/strings.ts), so that a string called "missing" or "wrong" nearly always is.
export const STRING_LIMITS = { ok: 0.5, missing: 0.015, missingUnderOctave: 0.005, wrongNote: 0.9, wrongTarget: 0.1 };

/** For each string of the shape: is its note there? */
export function checkStrings(r: ChordReading, frets: number[]): StringState[] {
  const at = (midi: number) => r.p[midi + r.capo - NOTE_LO] ?? 0;
  const notes = frets.map((f, i) => (f < 0 ? null : OPEN_MIDI[i] + f));
  const L = STRING_LIMITS;
  return notes.map((m, i) => {
    if (m === null) return 'skip';
    const p = at(m);
    if (p >= L.ok) return 'ok';
    // another string plays the very same note: no way to tell them apart
    if (notes.some((o, j) => j !== i && o === m)) return 'unsure';
    // The open string (finger not pressing) or a fret next door, unless that note belongs to another string
    const nearby = [...(frets[i] > 0 ? [OPEN_MIDI[i]] : []), m - 1, m + 1, m - 2, m + 2].filter((n, k, a) => n >= OPEN_MIDI[i] && a.indexOf(n) === k && !notes.includes(n));
    if (p <= L.wrongTarget && nearby.some(n => at(n) >= L.wrongNote)) return 'wrong';
    // Under the overtones of a lower string (an octave, an octave and a fifth, two octaves) it takes more to be sure
    const hidden = notes.some((o, j) => j !== i && o !== null && [12, 19, 24, 28].includes(m - o) && at(o) >= L.ok);
    return p <= (hidden ? L.missingUnderOctave : L.missing) ? 'missing' : 'unsure';
  });
}

/** Is the shape clearly not being held? (All the open strings together sound a lot like Em7.) */
function openHand(r: ChordReading, frets: number[]): boolean {
  const at = (midi: number) => r.p[midi + r.capo - NOTE_LO] ?? 0;
  const mine = frets.map((f, i) => (f < 0 ? -1 : OPEN_MIDI[i] + f));
  let open = 0, down = 0;
  frets.forEach((f, i) => { if (f > 0) { if (at(OPEN_MIDI[i]) >= 0.5 && !mine.includes(OPEN_MIDI[i])) open++; if (at(OPEN_MIDI[i] + f) >= 0.5) down++; } });
  return open >= 2 && open > down;
}
/** Two things the odds alone are too forgiving about: an open hand, and a chord without the note that makes it that chord. */
function capped(r: ChordReading, t: Tones, frets: number[], c: number): number {
  const third = t.key.find(k => [3, 4].includes(pc(k - t.root))), rest = t.key.filter(k => k !== third);
  const complete = (third === undefined || r.pcs[third] >= 0.2) && rest.every(k => r.pcs[k] >= (third === undefined ? 0.2 : 0.08));
  return complete && !openHand(r, frets) ? c : Math.min(c, 0.3);
}

/** Is this the chord? Gives a chance from 0 to 1 (0.5 or more = yes). Any voicing of the chord counts. */
export function chordChance(r: ChordReading, shape: Shape): number {
  if (r.count < MIN_NOTES || oneVoice(r)) return 0;
  const t = tonesOf(shape.name, shape.frets);
  return capped(r, t, shape.frets, chance(r, t, allFits(r)));
}

/** Which parts of a strum to listen to, in seconds after it starts: a quick look, then a longer one that also gives a slow strum time. */
export const LOOKS: [from: number, to: number][] = [[0.04, 0.26], [0.04, 0.4]];

/** One strum: a reading for each look (as far as the sound lasted), and how much of it was left after a quarter of a second. */
export interface Strum { looks: ChordReading[]; fade: number }

const MUTED = 0.025; // strings lying under a hand are gone this fast; ringing ones never are
const QUIET = 0.002;

/** Strings start fading at once; a sung note holds or swells. (Exactly 1: too short to tell.) */
const HELD = 0.9;
const sung = (s: Strum, r: ChordReading) => s.fade > HELD && s.fade !== 1 && oneVoice(r, MORE_OVERTONES);

/** Did this strum sound the target chord? What the game and "strum along" screens ask. Forgives an extra or lost colour note (Em for Em7). */
export function strumMatches(s: Strum, name: string): boolean {
  if (s.fade < MUTED) return false;
  const shape = getChord(name);
  return s.looks.some(r => r.rms >= QUIET && !sung(s, r) && ((!!shape && chordChance(r, shape) >= 0.5) || matchesTarget(rankChords(r), name)));
}

/** What one strum sounded like, measured against the shape the player was asked for (any fingering of it: only the frets matter). */
export function diagnose(s: Strum, shape: Shape): ChordDiagnosis {
  const blank = (st: StringState): StringState[] => shape.frets.map(f => (f < 0 ? 'skip' : st)), last = s.looks[s.looks.length - 1];
  if (!last || Math.max(...s.looks.map(r => r.rms)) < QUIET) return { heard: 'nothing', strings: blank('unsure') };
  if (s.fade < MUTED) return { heard: 'muffled', strings: blank('unsure') };
  const right = s.looks.find(r => !sung(s, r) && chordChance(r, shape) >= 0.5);
  if (right) return { heard: 'right', strings: checkStrings(right, shape.frets).map(x => (x === 'missing' || x === 'wrong' ? 'unsure' : x)) };
  if (last.count < MIN_NOTES || sung(s, last)) return { heard: 'unclear', strings: blank('unsure') };

  // Both looks have to agree before a string is called missing or wrong
  const all = s.looks.map(r => checkStrings(r, shape.frets));
  const strings = all[all.length - 1].map((x, i) => (all.some(a => a[i] === 'ok') && x !== 'skip' ? 'ok' : all.every(a => a[i] === x) ? x : 'unsure'));
  const used = strings.filter(x => x !== 'skip').length, ok = strings.filter(x => x === 'ok').length, bad = strings.filter(x => x === 'missing' || x === 'wrong').length;
  const other = openHand(last, shape.frets) ? undefined : rankChords(last).find(c => c.score >= 0.5);
  const elsewhere = other && plainChord(other.name) !== plainChord(shape.name);
  // Most of the shape is there: talk about the strings, not about another chord
  if (ok >= 2 && ok >= used / 2 && bad <= 2 && !openHand(last, shape.frets) && (!elsewhere || bad > 0)) return { heard: 'close', strings };
  if (elsewhere) return { heard: 'other-chord', other: other.name, strings };
  return { heard: 'unclear', strings: blank('unsure') };
}
