// Turns the downloaded recordings into labelled test clips.
import fs from 'node:fs';
import path from 'node:path';
import { CHORDS, OPEN_MIDI, chordMidiNotes, type Chord } from '../../src/music/chords.ts';
import { readWav, resample, rms, rng } from './dsp.ts';

export const DATA = process.env.BENCH_DATA ?? path.join(import.meta.dirname, '..', '.cache');
export type Split = 'train' | 'test';
export const SR = 44100;

export interface Clip {
  id: string;
  x: Float32Array;
  sr: number;
  onset: number; // when the strum starts (s)
  next: number; // when the next strum or note starts (s)
  notes: number[]; // MIDI notes really sounding ~0.15 s after the strum (concert pitch)
  shape?: Chord; // the chord shape it corresponds to...
  capo: number; // ...with a capo here
}

const pc = (m: number) => ((m % 12) + 12) % 12;
export const pcsOf = (notes: number[]) => [...new Set(notes.map(pc))].sort((a, b) => a - b);

/** Which strums can fairly be called "chord X with a capo on fret k"? Exactly the same set of note names. */
function nameIt(notes: number[]): { shape: Chord; capo: number } | null {
  const want = pcsOf(notes).join();
  let best: { shape: Chord; capo: number; cost: number } | null = null;
  for (let k = 0; k <= 9; k++) for (const c of CHORDS) {
    if (pcsOf(chordMidiNotes(c).map(m => m + k)).join() !== want) continue;
    const cost = k + (c.barre ? 3 : 0) + c.level;
    if (!best || cost < best.cost) best = { shape: c, capo: k, cost };
  }
  return best;
}

interface GNote { midi: number; on: number; off: number }
export interface Take { id: string; player: number; x: Float32Array; sr: number; notes: GNote[] }

// Players 0-3 for tuning/training, 4 and 5 only for the final numbers.
export function* takes(kind: 'comp' | 'solo', split: Split): Generator<Take> {
  const d = path.join(DATA, 'guitarset');
  for (const f of fs.readdirSync(d).sort()) {
    if (!f.endsWith(`_${kind}.wav`)) continue;
    const player = +f.slice(0, 2);
    if ((player >= 4) !== (split === 'test')) continue;
    const { x, sr } = readWav(path.join(d, f));
    yield { id: f.slice(0, -4), player, x, sr, notes: (JSON.parse(fs.readFileSync(path.join(d, f.replace('.wav', '.json')), 'utf8')) as GNote[]).sort((a, b) => a.on - b.on) };
  }
}

/** Groups of notes that start together. */
export function strums(t: Take): { on: number; last: number; n: GNote[]; next: number }[] {
  const ev: { on: number; last: number; n: GNote[]; next: number }[] = [];
  for (const n of t.notes) {
    const e = ev[ev.length - 1];
    if (e && n.on - e.last <= 0.04 && n.on - e.on <= 0.12) { e.n.push(n); e.last = n.on; }
    else { if (e) e.next = n.on; ev.push({ on: n.on, last: n.on, n: [n], next: Infinity }); }
  }
  return ev;
}

/** Real strummed chords from GuitarSet: 4+ strings struck together, whose note names spell a chord the app teaches. */
export function* realStrums(split: Split, minGap = 0.25): Generator<Clip> {
  for (const t of takes('comp', split)) {
    let i = 0;
    for (const e of strums(t)) {
      i++;
      if (e.n.length < 4 || e.next - e.on < minGap) continue;
      const notes = t.notes.filter(n => n.on <= e.last && n.off > e.on + 0.15).map(n => n.midi);
      const named = notes.length >= 4 ? nameIt(notes) : null;
      if (!named || pcsOf(notes).length < 3) continue;
      const a = Math.max(0, Math.floor((e.on - 0.7) * t.sr)), b = Math.min(t.x.length, Math.floor((e.on + 1.6) * t.sr));
      yield { id: `${t.id}#${i}`, x: t.x.slice(a, b), sr: t.sr, onset: e.on - a / t.sr, next: e.next - a / t.sr, notes, ...named };
    }
  }
}

/** Real single notes and runs (GuitarSet solos) where only one string sounds: must never count as a chord. */
export function* realSingles(split: Split, every = 6): Generator<Clip> {
  let c = 0;
  for (const t of takes('solo', split)) for (const e of strums(t)) {
    if (e.n.length !== 1 || e.next - e.on < 0.25) continue;
    const notes = t.notes.filter(n => n.on <= e.last && n.off > e.on + 0.1).map(n => n.midi);
    if (notes.length !== 1 || t.notes.some(n => n !== e.n[0] && n.on < e.on && n.off > e.on - 0.05 && n.midi !== e.n[0].midi && n.off > e.on + 0.02) || c++ % every) continue;
    const a = Math.max(0, Math.floor((e.on - 0.7) * t.sr)), b = Math.min(t.x.length, Math.floor((e.on + 1.6) * t.sr));
    yield { id: `${t.id}~${e.on.toFixed(2)}`, x: t.x.slice(a, b), sr: t.sr, onset: e.on - a / t.sr, next: e.next - a / t.sr, notes, capo: 0 };
  }
}

// ---- Strums put together from real recorded single notes, so every string is known exactly ----
export const BANKS: Record<Split, string[]> = { train: ['nsynth-010', 'nsynth-014', 'nsynth-021', 'tonejs-steel'], test: ['nsynth-015', 'nsynth-030', 'tonejs-nylon'] };
const bankCache = new Map<string, Map<number, Float32Array[]>>();
function bank(name: string) {
  let b = bankCache.get(name);
  if (!b) {
    b = new Map();
    for (const f of fs.readdirSync(path.join(DATA, 'notes', name)).sort()) {
      const midi = +f.split('-')[0];
      if (midi < 36 || midi > 80) continue;
      const w = readWav(path.join(DATA, 'notes', name, f));
      let x = w.sr === SR ? w.x : resample(w.x, w.sr / SR);
      let start = 0; let peak = 0; for (const v of x) peak = Math.max(peak, Math.abs(v)); // trim the silence in front
      while (start < x.length && Math.abs(x[start]) < peak * 0.03) start++;
      x = x.slice(Math.max(0, start - 60));
      const g = 0.1 / (rms(x, 0, SR * 0.4) || 1);
      b.set(midi, [...(b.get(midi) ?? []), x.map(v => v * g)]);
    }
    bankCache.set(name, b);
  }
  return b;
}
export function pluck(bankName: string, midi: number, r: () => number): Float32Array | null {
  const b = bank(bankName);
  for (const d of [0, 1, -1, 2, -2, 3, -3]) {
    const list = b.get(midi + d);
    if (list) { const x = list[Math.floor(r() * list.length)]; return d ? resample(x, Math.pow(2, -d / 12)) : x; }
  }
  return null;
}

export interface MixOptions { frets: number[]; bank: string; seed: number; thud?: number[]; up?: boolean; slow?: number }
/** One strum from recorded notes. frets as in Chord; strings listed in `thud` are touched, so they only click. */
export function mixStrum(o: MixOptions): { x: Float32Array; onset: number; notes: number[] } | null {
  const r = rng(o.seed), x = new Float32Array(Math.floor(SR * 2.4)), onset = 0.5, notes: number[] = [];
  let order = o.frets.map((f, i) => [f, i]).filter(([f]) => f >= 0);
  if (o.up) order = order.reverse();
  const gap = (o.slow ?? 0) + 0.006 + r() * 0.016;
  for (let k = 0; k < order.length; k++) {
    const [f, i] = order[k], midi = OPEN_MIDI[i] + f, thud = o.thud?.includes(i);
    const p = pluck(o.bank, midi, r);
    if (!p) return null;
    const at = Math.floor((onset + k * gap * (0.7 + r() * 0.6)) * SR), g = Math.pow(10, (r() * 2 - 1) * 4 / 20) * (i === 0 ? 0.9 : 1);
    const tune = Math.pow(2, ((r() * 2 - 1) * 7) / 1200), y = resample(p, tune); // strings are never perfectly in tune
    for (let j = 0; j < y.length && at + j < x.length; j++) x[at + j] += y[j] * g * (thud ? Math.exp(-j / (SR * 0.012)) : 1);
    if (!thud) notes.push(midi);
  }
  return { x, onset, notes };
}

export function* speechFiles(split: Split, every: number): Generator<Clip> {
  let c = 0;
  const root = path.join(DATA, 'speech');
  for (const w of fs.readdirSync(root).sort()) {
    if (!fs.statSync(path.join(root, w)).isDirectory()) continue;
    for (const f of fs.readdirSync(path.join(root, w)).sort()) {
      if ((parseInt(f.slice(0, 2), 16) % 2 === 0) !== (split === 'train')) continue; // the file name starts with the speaker's id
      if (c++ % every) continue;
      const wv = readWav(path.join(root, w, f)), y = resample(wv.x, wv.sr / SR);
      let on = 0, best = 0; // the loudest rise stands in for the "strum"
      for (let i = SR * 0.05; i < y.length - SR * 0.4; i += 441) { const d = rms(y, i, i + 2205) - rms(y, i - 2205, i); if (d > best) { best = d; on = i; } }
      const x = new Float32Array(Math.floor(SR * 0.5) + y.length); x.set(y, Math.floor(SR * 0.5));
      yield { id: `${w}/${f}`, x, sr: SR, onset: 0.5 + on / SR, next: Infinity, notes: [], capo: 0 };
    }
  }
}

export function* sungNotes(): Generator<Clip> {
  const d = path.join(DATA, 'notes', 'voice-000');
  for (const f of fs.readdirSync(d).sort()) {
    const w = readWav(path.join(d, f)), y = resample(w.x, w.sr / SR), x = new Float32Array(SR * 2);
    x.set(y.slice(0, SR * 1.5), SR * 0.5);
    yield { id: 'sung/' + f, x, sr: SR, onset: 0.5, next: Infinity, notes: [], capo: 0 };
  }
}

// ---- Which chord might the app be asking for? ----
export interface Target { name: string; expect: boolean; near: boolean }
const PLAIN = ['Em', 'Am', 'C', 'G', 'D', 'E', 'A', 'Dm', 'F', 'Bm', 'F#m'];
/** The right chord, plus wrong ones. "near" = shares two notes with what was played (C/Am, G/Em, Em/E, ...). */
export function targetsFor(c: Clip): Target[] {
  const heard = pcsOf(c.notes.map(m => m - c.capo)), out: Target[] = c.shape ? [{ name: c.shape.name, expect: true, near: false }] : [];
  for (const name of PLAIN) {
    const want = pcsOf(chordMidiNotes(CHORDS.find(ch => ch.name === name)!));
    const missing = want.filter(p => !heard.includes(p)).length, extra = heard.filter(p => !want.includes(p)).length;
    if (missing && extra) out.push({ name, expect: false, near: missing === 1 });
  }
  return out;
}
