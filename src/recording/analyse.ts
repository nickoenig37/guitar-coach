// Works out where the beats are in a recording of a song we know, and which of the song's chords plays on each beat.
// Knowing the song helps a lot: roughly how fast it is, how many beats are in a bar, and the handful of chords it
// uses. No DOM or Web Audio in here: it runs in a worker, and in the tests.
import { magnitudes } from '../audio/noteFeatures';

export interface SongFacts {
  bpm: number;
  beatsPerBar: number;
  chords: { name: string; root: number; pcs: number[] }[]; // the chords as you finger them (root and pcs 0-11, C = 0)
  form: number[]; // our chart of the song: which chord (index into chords) is on each beat
  parts: number[]; // the beats where a verse, chorus... starts in it
  capo: number; // the capo the record uses, as far as the song's note says
}
export interface RecordingMap {
  beats: number[]; // when each beat falls, in seconds. The first one starts a bar
  chords: (string | null)[]; // the chord on each beat (null: nothing to play)
  shift: number; // the recording sounds this many semitones above the chord names (0-11)
  bpm: number;
  sure: number; // 0..1: how well the song's chords fit the recording
}

const RATE = 11025; // everything is measured on a copy at about this rate

function thin(x: Float32Array, by: number): Float32Array {
  // two passes of a moving average are plenty to keep the highs from folding back into what we look at
  const n = Math.floor(x.length / by), y = new Float32Array(n);
  const w = new Float32Array(2 * by - 1);
  for (let i = 0; i < w.length; i++) w[i] = (by - Math.abs(i - by + 1)) / (by * by);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let k = 0; k < w.length; k++) s += w[k] * (x[i * by + k - by + 1] ?? 0);
    y[i] = s;
  }
  return y;
}
const hann = (n: number) => Float64Array.from({ length: n }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n));

/** How suddenly the sound changes, about 86 times a second: high at every drum hit and strum. */
function attacks(x: Float32Array, hop: number): Float32Array {
  const N = 1024, win = hann(N), n = Math.max(0, Math.floor((x.length - N) / hop)), out = new Float32Array(n), buf = new Float64Array(N);
  const edges = Array.from({ length: 25 }, (_, i) => Math.round(3 * Math.pow(N / 2 / 3, i / 24)));
  let prev = new Float32Array(24);
  for (let f = 0; f < n; f++) {
    for (let i = 0; i < N; i++) buf[i] = x[f * hop + i] * win[i];
    const m = magnitudes(buf), cur = new Float32Array(24);
    let flux = 0;
    for (let b = 0; b < 24; b++) {
      let s = 0;
      for (let k = edges[b]; k < Math.max(edges[b] + 1, edges[b + 1]); k++) s += m[k] ?? 0;
      cur[b] = Math.log1p(8 * s);
      if (f) flux += Math.max(0, cur[b] - prev[b]);
    }
    out[f] = flux; prev = cur;
  }
  // relative to what's going on around it (about a second)
  const r = 43, res = new Float32Array(n);
  let sum = 0, e = 0;
  for (let i = -r; i < n; i++) {
    if (i + r < n) sum += out[i + r];
    if (i - r - 1 >= 0) sum -= out[i - r - 1];
    if (i >= 0) { res[i] = Math.max(0, out[i] - sum / (2 * r + 1)); e += res[i] * res[i]; }
  }
  const sd = Math.sqrt(e / Math.max(1, n)) || 1;
  return res.map(v => Math.min(4, v / sd));
}

/** The beat length in frames: what repeats best near the tempo we expect. */
function beatLength(env: Float32Array, expected: number, bpb: number): number {
  const at = (lag: number) => {
    const l = Math.floor(lag), a = lag - l;
    let s = 0;
    const n = env.length - l - 1;
    for (let i = 0; i < n; i++) s += env[i] * (env[i + l] * (1 - a) + env[i + l + 1] * a);
    return n > 0 ? s / n : 0;
  };
  let best = expected, top = -1;
  for (let c = 0.8; c <= 1.25; c *= 1.004) {
    const lag = expected * c, near = Math.exp(-0.5 * (Math.log(c) / 0.13) ** 2);
    const v = (at(lag) + at(lag * 2) + 1.5 * at(lag * bpb) + at(lag * bpb * 2)) * near;
    if (v > top) { top = v; best = lag; }
  }
  // finer, over a longer stretch
  let fine = best; top = -1;
  for (let c = 0.99; c <= 1.0101; c += 0.0005) { const v = at(best * c * bpb * 4) + at(best * c * bpb * 2) + at(best * c * bpb); if (v > top) { top = v; fine = best * c; } }
  return fine;
}

/** The beats: the steadiest line through the strongest attacks (Ellis 2007, dynamic programming). */
function trackBeats(env: Float32Array, len: number): number[] {
  const n = env.length, score = new Float32Array(n), from = new Int32Array(n).fill(-1), tight = 400;
  const smooth = env.map((_, i) => 0.25 * (env[i - 1] ?? 0) + 0.5 * env[i] + 0.25 * (env[i + 1] ?? 0));
  const lo = Math.round(len * 0.75), hi = Math.round(len * 1.33);
  const cost = Float32Array.from({ length: hi + 1 }, (_, d) => (d < lo ? 0 : -tight * Math.log(d / len) ** 2));
  for (let i = 0; i < n; i++) {
    let best = 0, b = -1;
    for (let d = lo; d <= hi && d <= i; d++) { const v = score[i - d] + cost[d]; if (v > best) { best = v; b = i - d; } }
    score[i] = smooth[i] + best; from[i] = b;
  }
  let end = n - 1;
  for (let i = Math.max(0, n - hi); i < n; i++) if (score[i] > score[end]) end = i;
  const beats: number[] = [];
  for (let i = end; i >= 0; i = from[i]) beats.unshift(i);
  return beats;
}

/** Which of the 12 notes sound, in the chords' range and in the bass, a few times a second. */
function notes(x: Float32Array, rate: number, hop: number): { hi: Float32Array[]; lo: Float32Array[]; loud: number[] } {
  const N = 4096, win = hann(N), n = Math.max(0, Math.floor((x.length - N) / hop) + 1), buf = new Float64Array(N);
  const mags: Float32Array[] = [], loud: number[] = [];
  const tune = new Float64Array(20); // is the whole recording a little sharp or flat? (in steps of 5 cents)
  for (let f = 0; f < n; f++) {
    let e = 0;
    for (let i = 0; i < N; i++) { const v = x[f * hop + i]; buf[i] = v * win[i]; e += v * v; }
    const m = magnitudes(buf).subarray(0, 800);
    mags.push(m.slice()); loud.push(Math.sqrt(e / N));
    if (f % 4 === 0) for (let k = 40; k < 400; k++) if (m[k] > m[k - 1] && m[k] >= m[k + 1]) {
      const a = Math.log(m[k - 1] + 1e-9), b = Math.log(m[k] + 1e-9), c = Math.log(m[k + 1] + 1e-9), d = (0.5 * (a - c)) / (a - 2 * b + c || 1);
      const midi = 69 + 12 * Math.log2(((k + d) * rate) / N / 440);
      tune[((Math.floor((midi - Math.floor(midi)) * 20) % 20) + 20) % 20] += Math.sqrt(m[k]);
    }
  }
  let re = 0, im = 0;
  tune.forEach((v, i) => { const w = (2 * Math.PI * (i + 0.5)) / 20; re += v * Math.cos(w); im += v * Math.sin(w); });
  const off = Math.atan2(im, re) / (2 * Math.PI);
  const spread = (a: number, b: number) => { // bins → the 12 notes
    const list: { k: number; pc: number; w: number }[] = [];
    for (let k = 1; k < 800; k++) {
      const hz = (k * rate) / N;
      if (hz < a || hz > b) continue;
      const midi = 69 + 12 * Math.log2(hz / 440) - off, near = Math.round(midi), w = Math.max(0, 1 - Math.abs(midi - near) * (hz < 200 ? 1 : 1.6));
      if (w > 0) list.push({ k, pc: ((near % 12) + 12) % 12, w });
    }
    return list;
  };
  const up = spread(130, 1100), down = spread(45, 180);
  const fold = (list: ReturnType<typeof spread>) => mags.map(m => {
    const c = new Float32Array(12);
    for (const { k, pc, w } of list) c[pc] += w * Math.sqrt(m[k]);
    return c;
  });
  return { hi: fold(up), lo: fold(down), loud };
}
const mean = (rows: Float32Array[], a: number, b: number) => {
  const c = new Float32Array(12);
  for (let i = Math.max(0, a); i < Math.min(rows.length, Math.max(a + 1, b)); i++) for (let k = 0; k < 12; k++) c[k] += rows[i][k];
  // what stands out from the average, so drums and noise (which are in every note) don't count
  let avg = 0;
  for (const v of c) avg += v / 12;
  let e = 0;
  for (let k = 0; k < 12; k++) { c[k] -= avg; e += c[k] * c[k]; }
  const s = Math.sqrt(e) || 1;
  return c.map(v => v / s);
};

/**
 * @param nudge  the player says the beat is off: move the bar lines by this many half beats from where we'd put them
 */
export function analyse(input: Float32Array, inputRate: number, song: SongFacts, nudge = 0): RecordingMap | null {
  const by = Math.max(1, Math.round(inputRate / RATE)), rate = inputRate / by, x = thin(input, by), bpb = song.beatsPerBar;
  if (x.length < rate * 8) return null;
  const hop = 128, env = attacks(x, hop), fps = rate / hop;
  const len = beatLength(env, (60 / song.bpm) * fps, bpb);
  let beats = trackBeats(env, len);
  if (beats.length < bpb * 4) return null;
  // carry the beat through to both ends, where there may be nothing to hear it by
  while (beats[0] - len > 0) beats.unshift(beats[0] - len);
  while (beats[beats.length - 1] + len < env.length) beats.push(beats[beats.length - 1] + len);
  // even out the wobble of single hits: a line through each beat and its neighbours
  beats = beats.map((_, i) => {
    const a = Math.max(0, i - 4), b = Math.min(beats.length - 1, i + 4), n = b - a + 1, mx = (a + b) / 2;
    let my = 0, sxy = 0, sxx = 0;
    for (let k = a; k <= b; k++) my += beats[k] / n;
    for (let k = a; k <= b; k++) { sxy += (k - mx) * (beats[k] - my); sxx += (k - mx) ** 2; }
    return my + (sxy / sxx) * (i - mx);
  });
  // (an attack shows up in the frame that first contains it, near that frame's end)
  let time = beats.map(b => (b * hop + 1024 * 0.62) / rate);

  // ---- the chords ----
  const chop = 512, { hi, lo, loud } = notes(x, rate, chop), frame = (t: number) => Math.round((t * rate - 2048) / chop);
  let n = time.length - 1;
  const between = () => Array.from({ length: n }, (_, i) => { const a = frame(time[i] + 0.04), b = frame(time[i + 1]); return { hi: mean(hi, a, b), lo: mean(lo, a, b), loud: Math.max(0, ...loud.slice(Math.max(0, a), Math.max(1, b))) }; });
  let rows = between();
  const level = [...rows.map(r => r.loud)].sort((a, b) => a - b)[Math.floor(n * 0.7)] || 1;
  const C = song.chords, none = C.length;
  const shapes = C.map(c => {
    const t = new Float32Array(12).fill(0);
    for (const p of c.pcs) t[p] = 1;
    const avg = c.pcs.length / 12, s = Math.sqrt(c.pcs.length * (1 - avg) ** 2 + (12 - c.pcs.length) * avg ** 2);
    return t.map(v => (v - avg) / s);
  });
  const fit = (i: number, c: number, k: number) => {
    let h = 0;
    for (let p = 0; p < 12; p++) h += rows[i].hi[(p + k) % 12] * shapes[c][p];
    return h + 0.45 * rows[i].lo[(C[c].root + k) % 12];
  };
  const QUIET = 0.12;
  // Follow our chart through the recording. A record repeats parts, skips some and has a solo we don't have, so it
  // may jump to the start of a part (cheap) or of any bar, or leave the chart and play any of the song's chords.
  const F = song.form, P = F.length, S = P + none + 1, startsPart = new Set(song.parts), NONE = S - 1;
  const run = (k: number, phase: number, keep: boolean) => { // the best path for this key and these bar lines
    const prev: Int16Array[] = [], fits = new Float64Array(none);
    let score = new Float64Array(S).fill(-Infinity), next = new Float64Array(S), top = 0, topAt = -1;
    for (let i = 0; i < n; i++) {
      const inBar = (((i - phase) % bpb) + bpb) % bpb, quiet = rows[i].loud < level * QUIET;
      const back = keep ? new Int16Array(S).fill(-1) : null;
      for (let c = 0; c < none; c++) fits[c] = quiet ? 0 : fit(i, c, k);
      next.fill(-Infinity);
      for (let p = inBar; p < P; p += bpb) {
        const before = p ? p - 1 : P - 1;
        let v = score[before], b = before;
        if (inBar === 0 || i === 0) { const j = top - (startsPart.has(p) ? 1 : 2.4); if (j > v) { v = j; b = topAt; } }
        next[p] = v + fits[F[p]];
        if (back) back[p] = b;
      }
      const move = inBar === 0 ? 0.9 : bpb === 4 && inBar === 2 ? 1.7 : 2.8;
      for (let c = 0; c <= none; c++) {
        const s = P + c, j = top - move - (c === none ? 0.6 : 0);
        next[s] = Math.max(score[s], j) + (c === none ? (quiet ? 1.2 : 0.18) : fits[c] - 0.12);
        if (back) back[s] = score[s] >= j ? s : topAt;
      }
      [score, next] = [next, score];
      top = -Infinity;
      for (let s = 0; s < S; s++) if (score[s] > top) { top = score[s]; topAt = s; }
      if (back) prev.push(back);
    }
    const path = new Array<number>(keep ? n : 0);
    for (let i = path.length - 1, s = topAt; i >= 0; i--) { path[i] = s === NONE ? none : s >= P ? s - P : F[s]; s = prev[i][s]; }
    return { total: top / n, path };
  };
  let best = { total: -Infinity, path: [] as number[] }, shift = 0, phase = 0;
  for (let k = 0; k < 12; k++) for (let ph = 0; ph < bpb; ph++) {
    const r = run(k, ph, false);
    r.total += k === ((song.capo % 12) + 12) % 12 || k === 0 ? 0.03 : 0; // (the likely keys)
    if (r.total > best.total) { best = r; shift = k; phase = ph; }
  }
  if (nudge) { // whole beats move the bar lines; for half a beat, the beats sit in between
    phase = (((phase + Math.floor(nudge / 2)) % bpb) + bpb) % bpb;
    if (nudge % 2) { time = time.slice(0, -1).map((t, i) => (t + time[i + 1]) / 2); n = time.length - 1; rows = between(); }
  }
  best = run(shift, phase, true);
  // start at the first bar with something to play, end after the last
  const heard = best.path.map((c, i) => c !== none && rows[i].loud >= level * QUIET);
  const first = heard.indexOf(true), last = heard.lastIndexOf(true);
  if (first < 0) return null;
  let start = first - ((((first - phase) % bpb) + bpb) % bpb);
  while (start < 0) start += bpb;
  const bars = Math.ceil((last + 1 - start) / bpb), end = Math.min(n, start + bars * bpb);
  let sum = 0, count = 0;
  best.path.forEach((c, i) => { if (c !== none && i >= start && i < end) { sum += fit(i, c, shift); count++; } });
  return {
    beats: time.slice(start, end + 1), chords: best.path.slice(start, end).map(c => (c === none ? null : C[c].name)),
    shift, bpm: (60 * (end - start)) / (time[end] - time[start]), sure: Math.max(0, Math.min(1, sum / Math.max(1, count) / 1.3)),
  };
}
