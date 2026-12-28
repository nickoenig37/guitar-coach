// Small signal tools shared by the benchmark: FFT, an AnalyserNode stand-in, filters, WAV files, seeded randomness.
import fs from 'node:fs';

export function rng(seed: number) { // mulberry32: same numbers every run
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export function fft(re: Float64Array, im: Float64Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len, half = len >> 1;
    for (let k = 0; k < half; k++) {
      const cr = Math.cos(ang * k), ci = Math.sin(ang * k);
      for (let i = k; i < n; i += len) {
        const j = i + half, ar = re[j] * cr - im[j] * ci, ai = re[j] * ci + im[j] * cr;
        re[j] = re[i] - ar; im[j] = im[i] - ai; re[i] += ar; im[i] += ai;
      }
    }
  }
}

/** What AnalyserNode.getFloatFrequencyData returns (Blackman window, smoothing 0) for the samples ending at `end`. */
export function analyserDb(x: Float32Array, end: number, size = 8192): Float32Array {
  const re = new Float64Array(size), im = new Float64Array(size);
  for (let i = 0; i < size; i++) {
    const s = end - size + i;
    const w = 0.42 - 0.5 * Math.cos((2 * Math.PI * i) / size) + 0.08 * Math.cos((4 * Math.PI * i) / size);
    re[i] = s >= 0 && s < x.length ? x[s] * w : 0;
  }
  fft(re, im);
  const out = new Float32Array(size / 2);
  for (let k = 0; k < size / 2; k++) out[k] = 20 * Math.log10(Math.hypot(re[k], im[k]) / size + 1e-12);
  return out;
}

export function biquad(x: Float32Array, sr: number, type: 'highpass' | 'lowpass' | 'peak', f: number, q = 0.707, gainDb = 0): Float32Array {
  const w = (2 * Math.PI * f) / sr, al = Math.sin(w) / (2 * q), c = Math.cos(w), A = Math.pow(10, gainDb / 40);
  let b0, b1, b2, a0, a1, a2;
  if (type === 'highpass') { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = b0; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
  else if (type === 'lowpass') { b0 = (1 - c) / 2; b1 = 1 - c; b2 = b0; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
  else { b0 = 1 + al * A; b1 = -2 * c; b2 = 1 - al * A; a0 = 1 + al / A; a1 = -2 * c; a2 = 1 - al / A; }
  const y = new Float32Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = (b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v;
  }
  return y;
}

/** Read the sample at a fractional position (cubic): used to change the pitch a little, or the sample rate. */
export function resample(x: Float32Array, ratio: number): Float32Array { // ratio > 1 = higher pitch, shorter
  const n = Math.floor(x.length / ratio), y = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const p = i * ratio, k = Math.floor(p), f = p - k;
    const a = x[k - 1] ?? 0, b = x[k] ?? 0, c = x[k + 1] ?? 0, d = x[k + 2] ?? 0;
    y[i] = b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
  }
  return y;
}

export function rms(x: Float32Array, a = 0, b = x.length): number {
  let s = 0; const lo = Math.max(0, Math.floor(a)), hi = Math.min(x.length, Math.floor(b));
  for (let i = lo; i < hi; i++) s += x[i] * x[i];
  return Math.sqrt(s / Math.max(1, hi - lo));
}

export function readWav(file: string): { x: Float32Array; sr: number } {
  const b = fs.readFileSync(file);
  let o = 12, sr = 44100, ch = 1, bits = 16, fmt = 1;
  while (o < b.length - 8) {
    const id = b.toString('latin1', o, o + 4), len = b.readUInt32LE(o + 4); o += 8;
    if (id === 'fmt ') { fmt = b.readUInt16LE(o); ch = b.readUInt16LE(o + 2); sr = b.readUInt32LE(o + 4); bits = b.readUInt16LE(o + 14); }
    if (id === 'data') {
      const bytes = bits / 8, n = Math.floor(Math.min(len, b.length - o) / bytes / ch), x = new Float32Array(n);
      for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) {
        const p = o + (i * ch + c) * bytes;
        x[i] += (fmt === 3 ? b.readFloatLE(p) : bits === 16 ? b.readInt16LE(p) / 32768 : bits === 24 ? b.readIntLE(p, 3) / 8388608 : b.readInt32LE(p) / 2147483648) / ch;
      }
      return { x, sr };
    }
    o += len + (len & 1);
  }
  throw new Error('no audio in ' + file);
}

export function writeWav(file: string, x: Float32Array, sr: number) {
  const b = Buffer.alloc(44 + x.length * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + x.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(x.length * 2, 40);
  for (let i = 0; i < x.length; i++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, x[i])) * 32767), 44 + i * 2);
  fs.writeFileSync(file, b);
}
