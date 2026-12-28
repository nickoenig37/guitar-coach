// Strum windows for comparing note models: writes the audio Basic Pitch wants (22.05 kHz) and our own model's answers.
import fs from 'node:fs';
import { readNotes } from '../../src/audio/noteModel.ts';
import { applyCondition, type Condition } from '../lib/conditions.ts';
import { BANKS, mixStrum, realSingles, realStrums, speechFiles, targetsFor, type Clip, type Split } from '../lib/data.ts';
import { CHORDS } from '../../src/music/chords.ts';
import { biquad } from '../lib/dsp.ts';

const out = process.argv[2], N = 43844; // Basic Pitch's fixed input length
const audio = fs.openSync(`${out}/bp-in.f32`, 'w'), meta: unknown[] = [];
let seed = 5000;
// every chord shape on guitars that are NOT in GuitarSet (which Basic Pitch was trained on), put together from single notes
function* mixed(split: Split): Generator<Clip> {
  let s = split === 'train' ? 1 : 100000;
  for (let rep = 0; rep < 4; rep++) for (const bank of BANKS[split]) for (const shape of CHORDS) {
    const capo = rep % 2 ? rep : 0, m = mixStrum({ frets: shape.frets.map(f => (f < 0 ? f : f + capo)), bank, seed: s++, up: rep === 3 });
    if (m) yield { id: `${bank} ${shape.name}`, x: m.x, sr: 44100, onset: m.onset, next: Infinity, notes: m.notes, shape, capo };
  }
}
for (const split of ['train', 'test'] as Split[]) for (const cond of ['clean', 'hard'] as Condition[]) {
  const sets: [string, Iterable<Clip>][] = [['strum', realStrums(split)], ['single', realSingles(split, 12)], ['voice', speechFiles(split, 16)], ['mixed', mixed(split)]];
  for (const [kind, clips] of sets) for (const c of clips) {
    const { x, stretch } = applyCondition(c.x, c.sr, cond, seed++, c.onset * c.sr, (c.onset + 0.4) * c.sr);
    const on = c.onset / stretch, end = Math.min(on + 0.42, c.next / stretch + 0.02, x.length / c.sr);
    const p = Array.from(readNotes(x.subarray(Math.floor((on + 0.05) * c.sr), Math.floor(end * c.sr)), c.sr).p, v => +v.toFixed(4));
    const lp = biquad(biquad(x, c.sr, 'lowpass', 9500), c.sr, 'lowpass', 9500), y = new Float32Array(N), e = Math.floor(end * c.sr);
    for (let i = 0; i < N; i++) y[N - 1 - i] = lp[e - 1 - i * 2] ?? 0; // 44.1 -> 22.05 kHz, ending at the moment of the decision
    let pk = 0; for (const v of y) pk = Math.max(pk, Math.abs(v)); // (help it: bring quiet strums up to a normal level)
    fs.writeSync(audio, Buffer.from(y.map(v => (v * 0.5) / (pk || 1)).buffer));
    meta.push({ id: c.id, split, cond, kind, len: end - on, capo: c.capo, name: c.shape?.name, notes: c.notes, p, targets: targetsFor(c) });
  }
}
fs.writeFileSync(`${out}/meta.json`, JSON.stringify(meta));
console.log(meta.length, 'windows');
