// Simulated listening conditions laid over a recording: phone microphone, room, noise, tuning, loudness.
import { biquad, resample, rms, rng } from './dsp.ts';

export type Condition = 'clean' | 'phone' | 'hard';

/** Pink-ish background noise (fans, traffic, hiss). */
export function roomNoise(n: number, r: () => number): Float32Array {
  const y = new Float32Array(n);
  let a = 0, b = 0, c = 0;
  for (let i = 0; i < n; i++) { const w = r() * 2 - 1; a = 0.997 * a + 0.03 * w; b = 0.96 * b + 0.08 * w; c = 0.6 * c + 0.25 * w; y[i] = a + b + c + 0.1 * w; }
  const g = 1 / (rms(y) || 1);
  for (let i = 0; i < n; i++) y[i] *= g;
  return y;
}

export function reverb(x: Float32Array, sr: number, seconds: number, wet: number, r: () => number): Float32Array {
  // sparse random reflections, thickening over time: cheap, and close enough to a small room
  const y = Float32Array.from(x), n = 48;
  for (let k = 0; k < n; k++) {
    const t = 0.004 + (k / n) * seconds + r() * 0.004, d = Math.floor(t * sr);
    const g = wet * Math.exp((-6.9 * t) / seconds) * (r() < 0.5 ? -1 : 1) * (0.5 + r()) * 0.55;
    for (let i = d; i < x.length; i++) y[i] += g * x[i - d];
  }
  return y;
}

/**
 * clean: as recorded. phone: bass cut and bumpy response of a small mic, light room, quiet noise.
 * hard: stronger bass cut, more room, more noise, a soft strum, guitar up to ±30 cents out of tune.
 * `level` is the loudness (RMS) of the strum itself, between samples a and b.
 */
export function applyCondition(x: Float32Array, sr: number, cond: Condition, seed: number, a: number, b: number): { x: Float32Array; stretch: number } {
  const r = rng(seed * 7919 + (cond === 'phone' ? 1 : cond === 'hard' ? 2 : 0));
  let y = x, stretch = 1;
  if (cond === 'hard') { stretch = Math.pow(2, ((r() * 2 - 1) * 30) / 1200); y = resample(x, stretch); }
  if (cond !== 'clean') {
    const h = cond === 'hard';
    y = biquad(y, sr, 'highpass', h ? 170 + r() * 80 : 100 + r() * 60);
    y = biquad(y, sr, 'peak', 900 + r() * 900, 1, (r() * 2 - 1) * (h ? 7 : 4));
    y = biquad(y, sr, 'peak', 2500 + r() * 2500, 1, r() * (h ? 9 : 6));
    y = reverb(y, sr, h ? 0.45 : 0.25, h ? 0.5 : 0.25, r);
  }
  const level = cond === 'hard' ? 0.015 + r() * 0.015 : cond === 'phone' ? 0.03 + r() * 0.03 : 0.06;
  const g = level / (rms(y, a / stretch, b / stretch) || 1);
  const out = new Float32Array(y.length);
  const noise = cond === 'clean' ? null : roomNoise(y.length, r), ng = cond === 'hard' ? 0.0025 : 0.001;
  for (let i = 0; i < y.length; i++) out[i] = y[i] * g + (noise ? noise[i] * ng : 0);
  return { x: out, stretch };
}
