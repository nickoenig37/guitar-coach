// Writes training examples for the note model: the spectrum of a short window + which notes were really sounding.
// usage: node --import ./bench/hooks.mjs bench/train/dump.ts <train|test> <folder> [part] [of]
import fs from 'node:fs';
import { NOTE_COUNT, NOTE_LO, noteSpectrum } from '../../src/audio/noteFeatures.ts';
import { CHORDS } from '../../src/music/chords.ts';
import { applyCondition, type Condition } from '../lib/conditions.ts';
import { BANKS, mixStrum, speechFiles, strums, sungNotes, takes, type Split } from '../lib/data.ts';
import { rng } from '../lib/dsp.ts';

const split = (process.argv[2] ?? 'train') as Split, outDir = process.argv[3], part = +(process.argv[4] ?? 0), of = +(process.argv[5] ?? 1);
const r = rng((split === 'train' ? 11 : 99) + part * 1000);
const X = fs.openSync(`${outDir}/${split}-${part}-x.f32`, 'w'), Y = fs.openSync(`${outDir}/${split}-${part}-y.i8`, 'w'), M = fs.openSync(`${outDir}/${split}-${part}-src.i8`, 'w');
const count: Record<number, number> = {};

// label: 1 sounding, 0 silent, -1 not clear cut (starts or stops inside the window): left out of training
function emit(x: Float32Array, sr: number, from: number, to: number, label: (midi: number) => number, src: number) {
  const a = Math.max(0, Math.floor(from * sr)), b = Math.min(x.length, Math.floor(to * sr));
  if (b - a < sr * 0.12) return;
  const sp = noteSpectrum(x.subarray(a, b), sr), y = new Int8Array(NOTE_COUNT);
  if (sp.rms < 1e-5) return;
  for (let i = 0; i < NOTE_COUNT; i++) y[i] = label(NOTE_LO + i);
  fs.writeSync(X, Buffer.from(sp.raw.buffer)); fs.writeSync(X, Buffer.from(sp.local.buffer)); fs.writeSync(Y, Buffer.from(y.buffer)); fs.writeSync(M, Buffer.from([src]));
  count[src] = (count[src] ?? 0) + 1;
}
const conds: Condition[] = ['clean', 'phone', 'hard', 'phone', 'hard'];
let seed = (split === 'train' ? 1000 : 900000) + part * 10_000_000, nth = 0;

// 0/1: real recordings, GuitarSet strummed / picked takes
for (const [src, kind] of [[0, 'comp'], [1, 'solo']] as const) for (const t of takes(kind, split)) for (const e of strums(t)) {
  if (nth++ % of !== part) continue;
  const gap = Math.min(0.5, e.next - e.on);
  if (gap < 0.17 || (src === 1 && r() < 0.45)) continue;
  for (let k = 0; k < (src === 0 ? 2 : 1); k++) {
    const a = Math.max(0, Math.floor((e.on - 0.3) * t.sr)), cut = t.x.slice(a, Math.floor((e.on + 0.8) * t.sr)), on = e.on - a / t.sr;
    const { x, stretch } = applyCondition(cut, t.sr, conds[Math.floor(r() * 5)], seed++, on * t.sr, (on + 0.4) * t.sr);
    const from = e.last - e.on + 0.01 + r() * 0.04, len = Math.min(gap + 0.02 - from, 0.2 + r() * 0.25);
    const wa = e.on + from, wb = wa + len, mid = (wa + wb) / 2;
    emit(x, t.sr, (on + from) / stretch, (on + from + len) / stretch, m => {
      let v = 0;
      for (const n of t.notes) if (n.midi === m && n.on < wb && n.off > wa - 0.03) { if (n.on < wa + 0.03 && n.off > mid) return 1; v = -1; }
      return v;
    }, src);
  }
}
// 2: strums put together from recorded single notes: chord shapes, often with strings missing, muted or wrong
for (let k = 0; k < (split === 'train' ? 9000 : 1200) / of; k++) {
  const frets = CHORDS[Math.floor(r() * CHORDS.length)].frets.slice(), capo = r() < 0.4 ? Math.floor(r() * 7) : 0, thud: number[] = [];
  for (let i = 0; i < 6; i++) {
    if (frets[i] >= 0) { if (r() < 0.15) { if (r() < 0.5) frets[i] = -1; else thud.push(i); } else if (r() < 0.06) frets[i] = Math.max(0, frets[i] + (r() < 0.5 ? 1 : -1)); } else if (r() < 0.15) frets[i] = 0;
  }
  if (r() < 0.12) { const s = Math.floor(r() * 6); for (let i = 0; i < 6; i++) if (i !== s) frets[i] = -1; if (frets[s] < 0) frets[s] = Math.floor(r() * 6); } // one string only
  if (r() < 0.05) frets.fill(0); // no fingers down: all the open strings
  if (r() < 0.05) { thud.length = 0; thud.push(0, 1, 2, 3, 4, 5); } // hand lying on the strings: only a click
  const banks = BANKS[split], mix = mixStrum({ frets: frets.map(f => (f < 0 ? f : f + capo)), bank: banks[Math.floor(r() * banks.length)], seed: seed++, thud, up: r() < 0.3 });
  if (!mix) continue;
  const { x, stretch } = applyCondition(mix.x, 44100, conds[Math.floor(r() * 5)], seed++, mix.onset * 44100, (mix.onset + 0.4) * 44100);
  const from = mix.onset + 0.06 + r() * 0.04, len = 0.18 + r() * 0.27;
  emit(x, 44100, from / stretch, (from + len) / stretch, m => (mix.notes.includes(m) ? 1 : 0), 2);
}
// 3: people talking and singing, noises: nothing here is a guitar string
for (const c of [...speechFiles(split, 3), ...(split === 'train' ? sungNotes() : [])]) {
  if (nth++ % of !== part) continue;
  const { x, stretch } = applyCondition(c.x, c.sr, conds[Math.floor(r() * 5)], seed++, c.onset * c.sr, (c.onset + 0.3) * c.sr);
  const from = c.onset + r() * 0.1;
  emit(x, c.sr, from / stretch, (from + 0.2 + r() * 0.2) / stretch, () => 0, 3);
}
console.log(split, 'windows by source (0 real strums, 1 real picking, 2 mixed from real notes, 3 voices/noise):', count);
