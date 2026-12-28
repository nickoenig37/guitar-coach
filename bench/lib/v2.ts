// The new detector, driven the way useListener does it in the app.
import { LOOKS, readChord, type Strum } from '../../src/audio/chordCheck.ts';
import { readNotes } from '../../src/audio/noteModel.ts';
import { rms } from './dsp.ts';

export const cost = { ms: 0, n: 0 };
export function strumAt(x: Float32Array, sr: number, on: number, next: number, capo: number): Strum {
  const stop = Math.min(next - 0.005, x.length / sr), looks = [];
  let last = 0;
  for (const [a, b] of LOOKS) {
    const end = Math.min(on + b, stop);
    if (end - on - a < 0.09 || end - last < 0.02) continue;
    const t = performance.now();
    looks.push(readChord(readNotes(x.subarray(Math.floor((on + a) * sr), Math.floor(end * sr)), sr), capo));
    cost.ms += performance.now() - t; cost.n++; last = end;
  }
  const late = Math.min(on + 0.3, stop);
  return { looks, fade: late - on < 0.2 ? 1 : rms(x, (late - 0.08) * sr, late * sr) / (rms(x, on * sr, (on + 0.08) * sr) || 1) };
}
