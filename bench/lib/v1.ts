// The detector as it was before this work, driven exactly the way useListener + RockGame drove it.
import { computeChroma, isChordLike, matchesTarget, scoreChords, soundingNotes, type ChordScore } from '../baseline/detect-v1.ts';
import { analyserDb, rms } from './dsp.ts';

export interface Look { t: number; scores: ChordScore[]; notes: number[] }
/** Every ~33 ms look useListener would take between two times. */
export function looksV1(x: Float32Array, sr: number, from: number, to: number, capo: number): Look[] {
  let smooth = new Array(12).fill(0);
  const out: Look[] = [];
  for (let t = Math.max(0.2, from - 0.4); t <= to; t += 1 / 30) {
    const end = Math.floor(t * sr);
    if (end > x.length) break;
    if (rms(x, end - 2048, end) < 0.006) { smooth = smooth.map(v => v * 0.8); if (t >= from) out.push({ t, scores: [], notes: [] }); continue; }
    const db = analyserDb(x, end), raw = computeChroma(db, sr, 8192);
    const c = capo ? raw.map((_, i) => raw[(i + capo + 12) % 12]) : raw;
    smooth = smooth.map((v, i) => v * 0.55 + c[i] * 0.45);
    if (t < from) continue;
    const notes = soundingNotes(db, sr, 8192).map(m => m - capo);
    out.push({ t, scores: isChordLike(notes) ? scoreChords(smooth) : [], notes });
  }
  return out;
}
/** RockGame's vote: from 0.1 s after the strum up to 0.42 s, or just into the next strum. */
export function gameV1(looks: Look[], onset: number, next: number, target: string): boolean {
  const end = Math.min(onset + 0.42, next + 0.03);
  let yes = 0, no = 0;
  for (const l of looks) if (l.t >= onset + 0.1 && l.t <= end) { if (matchesTarget(l.scores, target, l.notes)) yes++; else no++; }
  return yes >= 2 && yes >= no;
}
/** Learn / "check me" screens: right for `hold` seconds without a break. Returns how long after the strum, or null. */
export function learnV1(looks: Look[], onset: number, target: string, hold = 0.6, limit = 1.5): number | null {
  let since: number | null = null;
  for (const l of looks) {
    if (l.t < onset || l.t > onset + limit) continue;
    if (matchesTarget(l.scores, target, l.notes)) { since ??= l.t; if (l.t - since >= hold - 0.02) return l.t - onset; } else since = null;
  }
  return null;
}
