// How well are strum starts noticed? Runs the app's own onset detector (the worklet in engine.ts) over whole real takes.
// Run: node --import ./bench/hooks.mjs bench/onsets.ts [train|test]
import fs from 'node:fs';
import path from 'node:path';
import { applyCondition, type Condition } from './lib/conditions.ts';
import { strums, takes, type Split } from './lib/data.ts';

const split = (process.argv[2] ?? 'test') as Split, every = +(process.argv[3] ?? 1);
let code = fs.readFileSync(path.join(import.meta.dirname, '../src/audio/engine.ts'), 'utf8').split('const ONSET_WORKLET = `')[1].split('`;')[0];
if (process.env.PATCH) for (const [a, b] of JSON.parse(process.env.PATCH)) { if (!code.includes(a)) throw new Error('not found: ' + a); code = code.replaceAll(a, b); } // to try other settings
interface Detector { port: { postMessage: (m: { t: number }) => void; onmessage?: (e: { data: { sens: number } }) => void }; process(i: Float32Array[][]): boolean }

function listen(x: Float32Array, sampleRate: number): number[] {
  const at: number[] = [], g = { frame: 0 };
  let Kind: (new () => Detector) | null = null;
  class AudioWorkletProcessor { port = { postMessage: (m: { t: number }) => { at.push(m.t); } }; }
  new Function('AudioWorkletProcessor', 'registerProcessor', 'sampleRate', 'g', code.replaceAll('currentFrame', 'g.frame'))(AudioWorkletProcessor, (_: string, K: new () => Detector) => { Kind = K; }, sampleRate, g);
  const d = new Kind!();
  for (; g.frame + 128 <= x.length; g.frame += 128) d.process([[x.subarray(g.frame, g.frame + 128)]]);
  return at;
}

const BINS: [string, number, number][] = [['0.14-0.20 s after the last', 0.14, 0.2], ['0.20-0.30 s after', 0.2, 0.3], ['0.30 s or more after', 0.3, 99]];
for (const cond of ['clean', 'phone', 'hard'] as Condition[]) {
  const hit = BINS.map(() => [0, 0]); let extra = 0, all = 0, seconds = 0, k = 0;
  for (const t of takes('comp', split)) {
    if (k++ % every) continue;
    const { x, stretch } = applyCondition(t.x, t.sr, cond, k, 0, t.x.length), heard = listen(x, t.sr).map(v => v * stretch), ev = strums(t);
    ev.forEach((e, i) => {
      const gap = e.on - (ev[i - 1]?.on ?? -9), b = BINS.findIndex(([, a, z]) => gap >= a && gap < z);
      if (e.n.length < 3 || b < 0) return;
      hit[b][1]++; if (heard.some(h => h > e.on - 0.05 && h < e.last + 0.06)) hit[b][0]++;
    });
    for (const h of heard) if (!t.notes.some(n => Math.abs(n.on - h) < 0.07)) extra++;
    all += heard.length; seconds += x.length / t.sr;
  }
  console.log(`${cond.padEnd(6)}`, ...BINS.map(([n], b) => `${n}: ${(100 * hit[b][0] / hit[b][1]).toFixed(1)}% of ${hit[b][1]}   `), `false starts ${(60 * extra / seconds).toFixed(1)} a minute (${(100 * extra / all).toFixed(1)}%)`);
}
