// Listening to the guitar: single-note pitch (for the tuner) and chord recognition.
import { getChord } from '../music/chords';
import type { ChordScore } from './chordCheck';

// ---------------- Pitch (tuner) ----------------
/** How well x repeats after `tau` samples (1 = perfectly): the McLeod method's normalized square difference. */
function repeats(x: Float32Array, start: number, w: number, tau: number): number {
  let r = 0, m = 0;
  for (let i = start; i < start + w; i++) { const a = x[i], b = x[i + tau]; r += a * b; m += a * a + b * b; }
  return m > 0 ? (2 * r) / m : 0;
}

/**
 * Frequency in Hz of the newest sound in the buffer, or null if there's no clear single note. The search runs on a
 * 4x thinned-out copy (a sixteenth of the work), then the best spot is measured again at full precision.
 */
export function detectPitch(buf: Float32Array, sampleRate: number): number | null {
  const n = Math.min(buf.length, 4096);
  const x = buf.subarray(buf.length - n);
  let rms = 0;
  for (let i = 0; i < n; i++) rms += x[i] * x[i];
  rms = Math.sqrt(rms / n);
  if (rms < 0.008) return null;

  const D = 4, m = (n / D) | 0, lo = new Float32Array(m);
  for (let i = 0; i < m; i++) { // a short triangular average removes what would fold back
    let s = 0;
    for (let k = -3; k <= 3; k++) s += (x[i * D + k] ?? 0) * (4 - Math.abs(k));
    lo[i] = s / 16;
  }
  const rate = sampleRate / D, minLag = Math.max(2, Math.floor(rate / 1000)), maxLag = Math.min(Math.ceil(rate / 60), m >> 1), w = m - maxLag - 1;
  const nsdf = new Float32Array(maxLag + 2);
  let max = 0;
  for (let t = minLag; t <= maxLag + 1; t++) { nsdf[t] = repeats(lo, 0, w, t); if (t > minLag && nsdf[t] > max) max = nsdf[t]; }
  if (max < 0.6) return null;
  // First peak that comes close to the highest peak (avoids octave errors)
  for (let t = minLag + 1; t <= maxLag; t++) {
    if (!(nsdf[t] >= 0.84 * max && nsdf[t] >= nsdf[t - 1] && nsdf[t] >= nsdf[t + 1])) continue;
    const from = Math.max(2, (t - 1) * D), to = Math.min((n >> 1) - 1, (t + 1) * D), full = n - to - 2, fine: number[] = [];
    for (let u = from - 1; u <= to + 1; u++) fine.push(repeats(x, 0, full, u));
    let best = 1;
    for (let i = 1; i < fine.length - 1; i++) if (fine[i] > fine[best]) best = i;
    if (fine[best] < 0.9 * max) continue; // only looked good because the copy is coarse
    const a = fine[best - 1], b = fine[best], c = fine[best + 1], den = a - 2 * b + c;
    return sampleRate / (from - 1 + best + (den ? (0.5 * (a - c)) / den : 0));
  }
  return null;
}

// ---------------- Chord recognition ----------------
// The listening itself is in noteFeatures.ts → noteModel.ts (which notes are sounding) → chordCheck.ts (which chord).

/**
 * Is the player sounding the target chord? The same chord with or without "colour" (Em for Em7, C for Cadd9,
 * Dsus2 for D: usually an open string ringing on top) is fine for a beginner.
 */
export function matchesTarget(scores: ChordScore[], targetName: string): boolean {
  const target = getChord(targetName)?.name ?? targetName, best = scores[0], own = scores.find(s => s.name === target);
  if (!best || best.score < 0.5) return false;
  if (own && own.score >= 0.5) return true;
  const colour = (n: string) => /sus|add|maj7|m7/.test(n);
  return plainChord(best.name) === plainChord(target) && (colour(best.name) || colour(target));
}

/** The basic chord a fancier one is built on: Em7 → Em, Cadd9 → C, Dsus4 → D, Cmaj7 → C. */
export function plainChord(name: string): string {
  const m = name.match(/^([A-G][#b]?)(m(?!aj))?/);
  return m ? m[1] + (m[2] ?? '') : name;
}
