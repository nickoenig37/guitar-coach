// The tuner's ear. It knows which string you're tuning, so it looks for that string's overtones instead of for "any note".
// Looking for any note goes wrong when other strings hum along or the room has mains hum, worst of all on G, B and high E.
import { detectPitch } from './detect';
import { magnitudes } from './noteFeatures';

const cents = (a: number, b: number) => 1200 * Math.log2(a / b);
const SIZE = 8192;
let hann: Float64Array | null = null;

function spectrum(buf: Float32Array): Float32Array {
  hann ??= Float64Array.from({ length: SIZE }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / SIZE));
  const x = new Float64Array(SIZE), from = Math.max(0, buf.length - SIZE);
  for (let i = 0; from + i < buf.length && i < SIZE; i++) x[i] = buf[from + i] * hann[i];
  return magnitudes(x);
}

/** The exact spot of the peak around bin b (fits a curve through the log of three points). */
function peakAt(mag: Float32Array, b: number): number {
  const l = Math.log(mag[b - 1] + 1e-12), m = Math.log(mag[b] + 1e-12), r = Math.log(mag[b + 1] + 1e-12), d = l - 2 * m + r;
  return b + (d ? (0.5 * (l - r)) / d : 0);
}

interface Fit { hz: number; share: number } // share: how much of all the sound this string and its overtones explain

/** Look for `target` (Hz) and its overtones, up to `range` cents either way. */
function fitString(mag: Float32Array, binHz: number, target: number, range: number): Fit | null {
  // every clear peak from a little below the string up to its 6th overtone
  const lo = Math.max(2, Math.floor((target * 0.6) / binHz)), hi = Math.min(mag.length - 2, Math.ceil((target * 6.5) / binHz));
  const peaks: { hz: number; e: number }[] = [];
  let top = 0;
  for (let b = lo; b <= hi; b++) if (mag[b] > top) top = mag[b];
  for (let b = lo; b <= hi; b++) if (mag[b] >= mag[b - 1] && mag[b] > mag[b + 1] && mag[b] > 0.03 * top) peaks.push({ hz: peakAt(mag, b) * binHz, e: mag[b] * mag[b] });
  // mains hum (50 or 60 Hz and its overtones) isn't a string
  const total = peaks.filter(p => ![50, 60, 100, 120, 150, 180].some(h => Math.abs(p.hz - h) < 2.5 && Math.abs(cents(h, target)) > 60)).reduce((s, p) => s + p.e, 0);
  let best: Fit | null = null;
  // each peak near one of the first three overtones is a guess; keep the one that explains the most
  for (const g of peaks) for (let k = 1; k <= 3; k++) {
    const f0 = g.hz / k;
    if (Math.abs(cents(f0, target)) > range) continue;
    const by = [0, 0, 0, 0, 0, 0, 0], where = [0, 0, 0, 0, 0, 0, 0]; // the strongest peak of each overtone: its energy, and the pitch it points to
    for (const p of peaks) {
      const n = Math.round(p.hz / f0), miss = Math.abs(cents(p.hz, n * f0)) / 30;
      if (n < 1 || n > 6 || miss >= 1) continue;
      const fits = p.e * (1 - miss * miss);
      if (fits > by[n]) { by[n] = fits; where[n] = p.hz / n; }
    }
    let e = 0, sum = 0, weight = 0;
    by.forEach((v, n) => { e += v; if (n >= 1 && n <= 4) { const w = Math.sqrt(v) * n; sum += w * where[n]; weight += w; } }); // (stiff strings: high overtones are a bit sharp)
    // If only every 2nd (3rd...) overtone is there, it's really a higher string: low E's 3rd overtone is a B
    const higher = [2, 3, 4, 5].some(q => by.reduce((a, v, n) => a + (n % q ? v : 0), 0) < 0.08 * e);
    if ((higher && by[1] + by[2] < 0.15 * e) || !weight) continue;
    const share = e / (total || 1);
    if (!best || share > best.share) best = { hz: sum / weight, share };
  }
  return best;
}

/**
 * The pitch (Hz) of the string being tuned, or of whatever else was clearly plucked; null if unsure.
 * `buf`: the latest sound, at least 8192 samples; `target`: what the string should be, in Hz.
 */
export function stringPitch(buf: Float32Array, sampleRate: number, target: number): number | null {
  let e = 0;
  const from = Math.max(0, buf.length - 4096);
  for (let i = from; i < buf.length; i++) e += buf[i] * buf[i];
  if (Math.sqrt(e / 4096) < 0.004) return null;
  const any = detectPitch(buf, sampleRate), fit = fitString(spectrum(buf), sampleRate / SIZE, target, 250);
  const agree = !!any && !!fit && Math.abs(cents(any, fit.hz)) < 60, near = !!fit && Math.abs(cents(fit.hz, target)) < 130;
  // Heard a lower note that has this one among its overtones (low E sounds high E too): be stricter
  const lower = !!any && !!fit && any > 70 && [2, 3, 4].some(k => Math.abs(cents(any * k, fit.hz)) < 30);
  if (fit && (agree ? fit.share > 0.25 : near && fit.share > (lower ? 0.85 : 0.6))) return fit.hz;
  if (!any) return null;
  // Not this string. An octave (or more) of it, or mains hum, is a mishearing rather than another string.
  const steps = Math.abs(cents(any, target)) / 1200;
  if (steps > 0.8 && Math.abs(steps - Math.round(steps)) < 0.1) return null;
  if ([50, 60, 100, 120].some(h => Math.abs(any - h) < 1)) return null;
  return any;
}
