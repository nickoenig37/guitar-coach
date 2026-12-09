// Listening to the guitar: single-note pitch (for the tuner) and chord recognition.
import { CHORDS, chordMidiNotes, getChord, type Chord } from '../music/chords';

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

/**
 * Is the player sounding the target chord? We're a little forgiving: chords that share
 * most of their notes (like C and Am) are hard to tell apart, so if the target is
 * essentially tied for first place we count it.
 */
export function matchesTarget(scores: ChordScore[], targetName: string): boolean {
  if (!scores.length) return false;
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
