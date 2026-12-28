// Listening to the guitar: single-note pitch (for the tuner) and chord recognition.
import { CHORDS, chordMidiNotes, getChord, type Chord } from '../../src/music/chords.ts';

// ---------------- Pitch (tuner) ----------------
// McLeod-style normalized square difference. Returns frequency in Hz, or null if no clear note.
export function detectPitch(buf: Float32Array, sampleRate: number): number | null {
  const n = Math.min(buf.length, 4096);
  const x = buf.subarray(buf.length - n);
  let rms = 0;
  for (let i = 0; i < n; i++) rms += x[i] * x[i];
  rms = Math.sqrt(rms / n);
  if (rms < 0.008) return null;

  const minLag = Math.floor(sampleRate / 1000);
  const maxLag = Math.min(Math.floor(sampleRate / 60), n >> 1);
  const w = n - maxLag;
  const nsdf = new Float32Array(maxLag + 1);
  for (let tau = minLag; tau <= maxLag; tau++) {
    let r = 0, m = 0;
    for (let i = 0; i < w; i++) {
      const a = x[i], b = x[i + tau];
      r += a * b;
      m += a * a + b * b;
    }
    nsdf[tau] = m > 0 ? (2 * r) / m : 0;
  }
  let max = 0;
  for (let t = minLag; t <= maxLag; t++) if (nsdf[t] > max) max = nsdf[t];
  if (max < 0.6) return null;
  // First peak that reaches 90% of the highest peak (avoids octave errors)
  const threshold = 0.9 * max;
  for (let t = minLag + 1; t < maxLag; t++) {
    if (nsdf[t] >= threshold && nsdf[t] >= nsdf[t - 1] && nsdf[t] >= nsdf[t + 1]) {
      const a = nsdf[t - 1], b = nsdf[t], c = nsdf[t + 1];
      const denom = a - 2 * b + c;
      const shift = denom !== 0 ? (0.5 * (a - c)) / denom : 0;
      return sampleRate / (t + shift);
    }
  }
  return null;
}

// ---------------- Chord recognition ----------------
// 1. Turn the spectrum into a "chroma" vector: how much of each of the 12 note names is sounding.
// 2. Compare it to what each chord shape *should* sound like (its notes plus their overtones).
// 3. The closest match wins.

export function computeChroma(db: Float32Array, sampleRate: number, fftSize: number): number[] {
  const chroma = new Array(12).fill(0);
  const binHz = sampleRate / fftSize;
  const lo = Math.floor(75 / binHz);
  const hi = Math.min(db.length - 2, Math.ceil(1400 / binHz));
  const mag = new Float32Array(hi + 2);
  let peak = 0;
  for (let k = lo - 1; k <= hi + 1; k++) {
    mag[k] = Math.pow(10, db[k] / 20);
    if (mag[k] > peak) peak = mag[k];
  }
  if (peak <= 0) return chroma;
  const floor = peak * 0.03;
  for (let k = lo; k <= hi; k++) {
    const m = mag[k];
    if (m < floor || m < mag[k - 1] || m < mag[k + 1]) continue; // keep spectral peaks only
    // refine the peak frequency
    const a = mag[k - 1], b = m, c = mag[k + 1];
    const denom = a - 2 * b + c;
    const shift = denom !== 0 ? (0.5 * (a - c)) / denom : 0;
    const f = (k + shift) * binHz;
    const midi = 69 + 12 * Math.log2(f / 440);
    const nearest = Math.round(midi);
    if (Math.abs(midi - nearest) > 0.4) continue;
    chroma[((nearest % 12) + 12) % 12] += Math.sqrt(m);
  }
  return normalize(chroma);
}

function normalize(v: number[]): number[] {
  const len = Math.sqrt(v.reduce((s, x) => s + x * x, 0));
  return len > 0 ? v.map(x => x / len) : v;
}

// Overtones of a plucked string: harmonic number → (semitones above, relative strength)
const HARMONICS: [number, number][] = [[0, 1], [12, 0.6], [19, 0.4], [24, 0.25], [28, 0.15], [31, 0.12], [34, 0.12]];

function chordTemplate(chord: Chord): number[] {
  const t = new Array(12).fill(0);
  for (const midi of chordMidiNotes(chord)) {
    for (const [semi, w] of HARMONICS) t[(midi + semi) % 12] += w;
  }
  return normalize(t.map(x => Math.sqrt(x)));
}

const TEMPLATES = CHORDS.map(c => ({ chord: c, template: chordTemplate(c) }));

export interface ChordScore { name: string; score: number }

export function scoreChords(chroma: number[], candidates?: string[]): ChordScore[] {
  const list = candidates ? TEMPLATES.filter(t => candidates.includes(t.chord.name)) : TEMPLATES;
  return list
    .map(({ chord, template }) => ({
      name: chord.name,
      // Slight preference for plain chords: overtones of a plain G can look a bit like G7.
      // "Colour" chords (sus, add9) only win when they clearly fit better.
      score: template.reduce((s, x, i) => s + x * chroma[i], 0) - (/7/.test(chord.name) ? 0.02 : 0) - (/sus|add/.test(chord.name) ? 0.03 : 0),
    }))
    .sort((a, b) => b.score - a.score);
}

// ---------------- Is it really a chord? ----------------
// A chord is several strings sounding at once. A voice (or a whistle, or one string) is ONE note: a
// fundamental plus overtones at 2×, 3×, 4×, 5× its frequency, and those overtones happen to spell a
// major chord (G, G, D, G, B...). So the note names alone can't tell a sung "G" from a strummed G chord.
// What can: in a chord, some peaks are NOT overtones of a lower one (B2 is not a whole multiple of G2).

/**
 * The separate notes sounding (MIDI numbers, lowest first): spectral peaks between ~70 Hz and 1.1 kHz that
 * aren't overtones of a lower peak. A sung or hummed note gives one; a strummed chord gives three or more.
 */
export function soundingNotes(db: Float32Array, sampleRate: number, fftSize: number): number[] {
  const binHz = sampleRate / fftSize;
  const lo = Math.max(2, Math.floor(70 / binHz)), hi = Math.min(db.length - 2, Math.ceil(1100 / binHz));
  let max = -Infinity;
  for (let k = lo; k <= hi; k++) if (db[k] > max) max = db[k];
  if (!Number.isFinite(max)) return [];
  const floor = max - 24; // peaks within 24 dB of the loudest
  const peaks: { f: number; midi: number }[] = [];
  for (let k = lo; k <= hi; k++) {
    const m = db[k];
    if (m < floor || m < db[k - 1] || m < db[k + 1]) continue;
    const a = db[k - 1], c = db[k + 1], denom = a - 2 * m + c;
    const f = (k + (denom !== 0 ? (0.5 * (a - c)) / denom : 0)) * binHz;
    const midi = 69 + 12 * Math.log2(f / 440);
    if (Math.abs(midi - Math.round(midi)) > 0.35) continue; // between notes: noise, not a string
    // A string makes a sharp spike that stands well above the spectrum around it; hiss, breath and
    // mouth noises only make small random bumps.
    if (m - localMedian(db, k, 14) < 14) continue;
    peaks.push({ f, midi: Math.round(midi) });
  }
  // (Low peaks are only a bin or two apart, so allow for that, plus a singer's vibrato.)
  const isOvertone = (f: number, f0: number) => {
    const k = Math.round(f / f0);
    return k >= 2 && k <= 10 && Math.abs(f - k * f0) <= f * 0.03 + binHz * 0.6;
  };
  // One note whose fundamental is weak (a phone mic loses the low E string's; some voices are like that too):
  // everything is an overtone of half (or a third, ...) of the lowest peak. Only for a fundamental of 75 Hz or
  // more: a real chord can also fit a lower one (open D, D3 A3 D4 F#4, is 2:3:4:5 of D2 at 73 Hz; E is
  // 3:4:5:6 of E1 at 41 Hz), but no guitar string or voice goes that low.
  if (peaks.length >= 2) {
    for (let div = 2; div <= 10; div++) { // (big divisors only when all we hear is high overtones)
      const f0 = peaks[0].f / div;
      if (f0 >= 75 && peaks.every(p => isOvertone(p.f, f0))) return [peaks[0].midi - Math.round(12 * Math.log2(div))];
    }
  }
  const roots: { f: number; midi: number }[] = [];
  for (const p of peaks) if (!roots.some(r => isOvertone(p.f, r.f) || Math.abs(p.f - r.f) < binHz * 1.5)) roots.push(p);
  return roots.map(r => r.midi);
}

function localMedian(db: Float32Array, k: number, r: number): number {
  const w: number[] = [];
  for (let j = Math.max(0, k - r); j <= Math.min(db.length - 1, k + r); j++) if (Math.abs(j - k) > 3) w.push(db[j]);
  w.sort((a, b) => a - b);
  return w[w.length >> 1] ?? -Infinity;
}

/** Does what we hear look like a strummed chord (several different notes), rather than one voice or string? */
export function isChordLike(pitchClasses: number[]): boolean {
  const pcs = [...new Set(pitchClasses.map(m => ((m % 12) + 12) % 12))];
  if (pcs.length >= 3) return true;
  if (pcs.length < 2) return false;
  // Two notes a third or sixth apart can only be two strings (one note's overtones make octaves, fifths and fourths)
  const d = (pcs[1] - pcs[0] + 12) % 12;
  return [3, 4, 8, 9].includes(d);
}

/** How many of the target chord's notes are among the separate notes we hear. */
export function chordTonesHeard(pitchClasses: number[], targetName: string): number {
  const ch = getChord(targetName);
  if (!ch) return 0;
  const want = new Set(chordMidiNotes(ch).map(m => m % 12));
  return new Set(pitchClasses.map(m => ((m % 12) + 12) % 12).filter(pc => want.has(pc))).size;
}

/**
 * Is the player sounding the target chord? We're a little forgiving: chords that share
 * most of their notes (like C and Am) are hard to tell apart, so if the target is
 * essentially tied for first place we count it.
 */
export function matchesTarget(scores: ChordScore[], targetName: string, notes?: number[]): boolean {
  if (!scores.length) return false;
  // At least two of the chord's own notes must be sounding as separate strings
  if (notes && getChord(targetName) && chordTonesHeard(notes, targetName) < 2) return false;
  const target = getChord(targetName)?.name ?? targetName;
  const best = scores[0];
  const t = scores.find(s => s.name === target);
  if (!t) return false;
  if (best.name === target) return t.score > 0.7;
  if (t.score > 0.78 && best.score - t.score < 0.025) return true;
  // Same chord with or without "colour" (Em for Em7, C for Cadd9, Dsus2 for D, an open string ringing on top)
  // is fine for a beginner.
  const colour = (n: string) => /sus|add|maj7|m7/.test(n);
  return best.score > 0.7 && plainChord(best.name) === plainChord(target) && (colour(best.name) || colour(target));
}

/** The basic chord a fancier one is built on: Em7 → Em, Cadd9 → C, Dsus4 → D, Cmaj7 → C. */
export function plainChord(name: string): string {
  const m = name.match(/^([A-G][#b]?)(m(?!aj))?/);
  return m ? m[1] + (m[2] ?? '') : name;
}
