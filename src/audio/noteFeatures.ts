// The first half of "which strings are ringing?": turns a short piece of sound into numbers that describe each
// possible note. (The second half, noteModel.ts, weighs those numbers up.) No DOM or Web Audio in here, so the
// benchmark in bench/ runs exactly the same code as the app.

export const NOTE_LO = 38, NOTE_HI = 79; // MIDI range looked at: a guitar tuned down to D up to capo-9 open chords
export const NOTE_COUNT = NOTE_HI - NOTE_LO + 1;

const PER = 3; // spectrum resolution: 3 steps per semitone
const GRID_LO = 24, GRID_HI = 115; // MIDI range of that spectrum (33 Hz to 6.3 kHz)
const GRID_N = (GRID_HI - GRID_LO) * PER + 1;

// For each note we look at its own overtones (1, 2, 3...) and at the places that show whether it's really just an
// overtone of some lower string (1/2, 1/3, 2/5, and that string's other overtones at 3/2, 4/3, 5/2...).
const RATIOS = [1 / 4, 1 / 3, 2 / 5, 1 / 2, 3 / 5, 2 / 3, 3 / 4, 4 / 5, 1, 6 / 5, 5 / 4, 4 / 3, 3 / 2, 5 / 3, 2, 9 / 4, 5 / 2, 8 / 3, 3, 10 / 3, 7 / 2, 4, 5, 6, 7, 8];
const RATIO_STEPS = RATIOS.map(r => Math.round(12 * Math.log2(r) * PER));
const SPREAD = 2; // and two steps either side of each, to see whether it's a peak
export const FEATURES = RATIOS.length * (2 * SPREAD + 1) * 2 + 1;

// ---- FFT with stored twiddle factors ----
const twiddles = new Map<number, { cos: Float64Array; sin: Float64Array }>();
function twiddle(n: number) {
  let tw = twiddles.get(n);
  if (!tw) {
    tw = { cos: new Float64Array(n / 2), sin: new Float64Array(n / 2) };
    for (let i = 0; i < n / 2; i++) { tw.cos[i] = Math.cos((2 * Math.PI * i) / n); tw.sin[i] = -Math.sin((2 * Math.PI * i) / n); }
    twiddles.set(n, tw);
  }
  return tw;
}
function fft(re: Float64Array, im: Float64Array) {
  const n = re.length, { cos, sin } = twiddle(n);
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1, step = n / len;
    for (let i = 0; i < n; i += len) for (let k = 0, w = 0; k < half; k++, w += step) {
      const a = i + k, b = a + half;
      const ar = re[b] * cos[w] - im[b] * sin[w], ai = re[b] * sin[w] + im[b] * cos[w];
      re[b] = re[a] - ar; im[b] = im[a] - ai; re[a] += ar; im[a] += ai;
    }
  }
}

/** Loudness of each frequency step of a real signal (length a power of two), using a complex FFT of half the size. */
export function magnitudes(x: Float64Array): Float32Array {
  const n = x.length, h = n >> 1, re = new Float64Array(h), im = new Float64Array(h);
  for (let i = 0; i < h; i++) { re[i] = x[2 * i]; im[i] = x[2 * i + 1]; }
  fft(re, im);
  const mag = new Float32Array(h), { cos, sin } = twiddle(n);
  for (let k = 0; k < h; k++) {
    const j = (h - k) % h, er = (re[k] + re[j]) / 2, ei = (im[k] - im[j]) / 2, or = (im[k] + im[j]) / 2, oi = (re[j] - re[k]) / 2;
    const c = cos[k], s = sin[k], a = er + or * c - oi * s, b = ei + or * s + oi * c;
    mag[k] = Math.sqrt(a * a + b * b);
  }
  return mag;
}

const lowpass = new Map<number, Float32Array>();
/** Keep every `by`-th sample, after removing the highs that would fold back: a third of the work for everything after. */
function decimate(x: Float32Array, by: number): Float32Array {
  if (by === 1) return x;
  const half = 7 * by;
  let h = lowpass.get(by);
  if (!h) {
    h = new Float32Array(2 * half + 1);
    let sum = 0;
    for (let i = -half; i <= half; i++) {
      const t = (Math.PI * i * 0.98) / by;
      sum += h[i + half] = (i ? Math.sin(t) / t : 1) * (0.54 + 0.46 * Math.cos((Math.PI * i) / half));
    }
    for (let i = 0; i < h.length; i++) h[i] /= sum;
    lowpass.set(by, h);
  }
  const n = Math.floor(x.length / by), y = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const c = i * by;
    let s = x[c] * h[half];
    for (let k = 1; k <= half; k++) s += ((c >= k ? x[c - k] : 0) + (c + k < x.length ? x[c + k] : 0)) * h[half + k];
    y[i] = s;
  }
  return y;
}

export interface Spectrum { raw: Float32Array; local: Float32Array; tuning: number; rms: number }

/**
 * Spectrum on a musical (semitone) scale. `tuning` is how far the guitar is off concert pitch in semitones
 * (-0.5..0.5); it is measured from the sound and corrected for, so a slightly flat guitar still lines up.
 */
export function noteSpectrum(sound: Float32Array, soundRate: number): Spectrum {
  const by = Math.max(1, Math.floor(soundRate / 14500)), x = decimate(sound, by), sampleRate = soundRate / by, len = x.length;
  let n = 8192; // (steps of about 2 Hz, enough to place the low strings)
  while (n < len) n *= 2;
  const buf = new Float64Array(n);
  let mean = 0, power = 0;
  for (let i = 0; i < len; i++) mean += x[i];
  mean /= len || 1;
  // (a Hann window; its cosine is stepped round a circle instead of worked out 5,000 times)
  const turn = (2 * Math.PI) / (len || 1), tc = Math.cos(turn), ts = Math.sin(turn);
  let c = Math.cos(turn / 2), s = Math.sin(turn / 2);
  for (let i = 0; i < len; i++) {
    const v = x[i] - mean;
    power += v * v;
    buf[i] = v * (0.5 - 0.5 * c);
    const next = c * tc - s * ts; s = s * tc + c * ts; c = next;
  }
  const mag = magnitudes(buf), binHz = sampleRate / n, half = n >> 1;

  const tuning = estimateTuning(mag, binHz);
  const db = new Float32Array(GRID_N);
  let max = -Infinity;
  for (let g = 0; g < GRID_N; g++) {
    const midi = GRID_LO + g / PER + tuning;
    const f = 440 * Math.pow(2, (midi - 69) / 12) / binHz, w = f * 0.0098; // half a step either side
    let m = 0;
    const lo = Math.ceil(f - w), hi = Math.min(half - 2, Math.floor(f + w));
    for (let k = lo; k <= hi; k++) if (mag[k] > m) m = mag[k];
    const k0 = Math.min(half - 2, Math.floor(f)), at = mag[k0] + (mag[k0 + 1] - mag[k0]) * (f - k0);
    db[g] = 20 * Math.log10(Math.max(m, at) + 1e-9);
    if (db[g] > max) max = db[g];
  }
  // Two views: how loud compared with the loudest thing, and how much it stands out from its neighbourhood
  // (which doesn't care that a phone microphone hears hardly any bass).
  const raw = new Float32Array(GRID_N), local = new Float32Array(GRID_N), R = 8 * PER;
  const sum = new Float64Array(GRID_N + 1); // running total, for the averages
  for (let g = 0; g < GRID_N; g++) sum[g + 1] = sum[g] + Math.max(db[g], max - 70);
  for (let g = 0; g < GRID_N; g++) {
    raw[g] = Math.max(0, 1 + (db[g] - max) / 60);
    const a = Math.max(0, g - R), b = Math.min(GRID_N, g + R + 1);
    local[g] = Math.max(-1, Math.min(1.5, (Math.max(db[g], max - 70) - (sum[b] - sum[a]) / (b - a)) / 20));
  }
  return { raw, local, tuning, rms: Math.sqrt(power / (len || 1)) };
}

/** Average distance of the clear peaks from the nearest semitone (a circular mean, so +49 and -49 cents agree). */
function estimateTuning(mag: Float32Array, binHz: number): number {
  const lo = Math.ceil(140 / binHz), hi = Math.min(mag.length - 2, Math.floor(1400 / binHz));
  let top = 0;
  for (let k = lo; k <= hi; k++) if (mag[k] > top) top = mag[k];
  let c = 0, s = 0, tot = 0;
  for (let k = lo; k <= hi; k++) {
    const m = mag[k];
    if (m < top * 0.05 || m < mag[k - 1] || m < mag[k + 1]) continue;
    const den = mag[k - 1] - 2 * m + mag[k + 1], f = (k + (den ? (0.5 * (mag[k - 1] - mag[k + 1])) / den : 0)) * binHz;
    const midi = 69 + 12 * Math.log2(f / 440), a = 2 * Math.PI * (midi - Math.round(midi)), w = Math.sqrt(m);
    c += w * Math.cos(a); s += w * Math.sin(a); tot += w;
  }
  if (!tot || Math.hypot(c, s) / tot < 0.35) return 0; // the peaks don't agree: probably not a tuned instrument
  return Math.atan2(s, c) / (2 * Math.PI);
}

/** The numbers describing one note, written into `out` starting at `at`. */
export function noteFeatures(sp: Spectrum, midi: number, out: Float32Array, at = 0) {
  const g0 = (midi - GRID_LO) * PER;
  let o = at;
  for (const st of RATIO_STEPS) for (let d = -SPREAD; d <= SPREAD; d++) {
    const g = g0 + st + d, inside = g >= 0 && g < GRID_N;
    out[o++] = inside ? sp.raw[g] : 0;
    out[o++] = inside ? sp.local[g] : 0;
  }
  out[o] = (midi - 58) / 20;
}
