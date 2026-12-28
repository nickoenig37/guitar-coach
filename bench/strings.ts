// How trustworthy is "your B string isn't ringing"? Counts every claim about every string, right and wrong.
// Run: npm run bench:strings [train|test]     ("train" is what the limits in chordCheck.ts were chosen on)
import { STRING_LIMITS, checkStrings, diagnose, type StringState, type Strum } from '../src/audio/chordCheck.ts';
import { CHORDS, OPEN_MIDI, STRING_NAMES } from '../src/music/chords.ts';
import { applyCondition, type Condition } from './lib/conditions.ts';
import { strumAt } from './lib/v2.ts';
import { BANKS, SR, mixStrum, realStrums, type Split } from './lib/data.ts';

if (process.env.LIM) Object.assign(STRING_LIMITS, JSON.parse(process.env.LIM)); // to try other limits
const split = (process.argv[2] ?? 'test') as Split;
const pct = (a: number, b: number) => (b ? `${((100 * a) / b).toFixed(1)}% of ${b}` : '-');
let seed = split === 'test' ? 31337 : 777;
type Truth = 'ringing' | 'silent' | 'open instead' | 'wrong fret';
const count = new Map<string, Record<StringState, number>>();
const add = (k: string, s: StringState) => { const c = count.get(k) ?? { ok: 0, missing: 0, wrong: 0, unsure: 0, skip: 0 }; c[s]++; count.set(k, c); };
const heard = new Map<string, Record<string, number>>();
// Claims in a strum where at most one string is at fault: is the string we would name really the one at fault?
let named = 0, namedRight = 0; const falseBy: Record<string, number> = {};

const verd: Record<string, number> = {};
const real: Record<string, { n: number; right: number; blamed: number; other: number }> = {};
const all = (s: Strum, frets: number[]) => { const a = s.looks.map(r => checkStrings(r, frets)); return a[a.length - 1].map((x, i) => (a.some(v => v[i] === 'ok') && x !== 'skip' ? 'ok' : a.every(v => v[i] === x) ? x : 'unsure')); };

for (const cond of ['phone', 'hard'] as Condition[]) for (let rep = 0; rep < 3; rep++) for (const bank of BANKS[split]) for (const ch of CHORDS) {
  const play = (frets: number[], thud: number[], fault: number, what: Truth) => {
    const m = mixStrum({ frets, bank, seed: seed++, thud });
    if (!m) return;
    const { x, stretch } = applyCondition(m.x, SR, cond, seed++, m.onset * SR, (m.onset + 0.35) * SR);
    const r = strumAt(x, SR, m.onset / stretch, Infinity, 0), states = all(r, ch.frets), d = diagnose(r, ch);
    states.forEach((s, i) => { if (s !== 'skip') add(`${cond}|${i === fault ? what : 'ringing'}`, s); });
    const h = heard.get(what === 'ringing' ? 'nothing wrong' : what) ?? {}; h[d.heard] = (h[d.heard] ?? 0) + 1; heard.set(what === 'ringing' ? 'nothing wrong' : what, h);
    if (d.heard === 'close') { // the only time a string is named
      const bad = d.strings.map((s, i) => (s === 'missing' || s === 'wrong' ? i : -1)).filter(i => i >= 0);
      if (bad.length === 1) { named++; if (bad[0] === fault) namedRight++; else falseBy[`${ch.name} ${STRING_NAMES[bad[0]]}`] = (falseBy[`${ch.name} ${STRING_NAMES[bad[0]]}`] ?? 0) + 1; }
    }
  };
  play(ch.frets, [], -1, 'ringing');
  ch.frets.forEach((f, i) => {
    if (f < 0) return;
    if (rep === 0) play(ch.frets, [i], i, 'silent');
    if (rep === 1) play(ch.frets.map((v, k) => (k === i ? -1 : v)), [], i, 'silent');
    if (rep === 1 && f > 0) play(ch.frets.map((v, k) => (k === i ? 0 : v)), [], i, 'open instead');
    if (rep === 2 && f > 0) play(ch.frets.map((v, k) => (k === i ? (seed % 2 ? v + 1 : v - 1) : v)), [], i, 'wrong fret');
  });
}
// Real strums: each played note put on a string, plus one string "asked for" that was not played.
for (const cond of ['phone', 'hard'] as Condition[]) for (const c of realStrums(split, 0.3)) {
  const frets = [-1, -1, -1, -1, -1, -1], notes = c.notes.slice().sort((a, b) => b - a); // from the thin strings down
  let s = 5;
  for (const m of notes) { while (s >= 0 && (m - OPEN_MIDI[s] < 0 || m - OPEN_MIDI[s] > 14)) s--; if (s < 0) break; frets[s--] = m - OPEN_MIDI[s + 1]; }
  { // a good strum: does it get a string blamed anyway?
    const { x, stretch } = applyCondition(c.x, c.sr, cond, seed++, c.onset * c.sr, (c.onset + 0.35) * c.sr), d = diagnose(strumAt(x, c.sr, c.onset / stretch, c.next / stretch, c.capo), { name: c.shape!.name, frets: frets.map((f, i) => (f < 0 ? -1 : f - c.capo)) });
    verd[d.heard] = (verd[d.heard] ?? 0) + 1; real[cond] ??= { n: 0, right: 0, blamed: 0, other: 0 }; const t = real[cond]; t.n++;
    if (d.heard === 'right') t.right++; else if (d.heard === 'close' && d.strings.some(s => s === 'missing' || s === 'wrong')) t.blamed++; else if (d.heard === 'other-chord') t.other++;
  }
  const free = frets.map((f, i) => (f < 0 ? i : -1)).filter(i => i >= 0), i = free.length ? free[seed % free.length] : -1;
  if (i >= 0) for (let f = 0; f < 12; f++) { const m = OPEN_MIDI[i] + ((f + 2) % 12); if (c.notes.some(n => (n - m) % 12 === 0) && !c.notes.includes(m)) { frets[i] = m - OPEN_MIDI[i]; break; } }
  const { x, stretch } = applyCondition(c.x, c.sr, cond, seed++, c.onset * c.sr, (c.onset + 0.35) * c.sr);
  const r = strumAt(x, c.sr, c.onset / stretch, c.next / stretch, 0);
  all(r, frets).forEach((st, k) => { if (st !== 'skip') add(`${cond}|REAL ${k === i ? 'not played' : 'played'}`, st); });
}
console.log(`${split === 'test' ? 'HELD-OUT' : 'TRAINING'} recordings: what is said about each string (REAL = GuitarSet strums, the rest mixed from real single notes)\n`);
console.log('truth'.padEnd(28), 'ok'.padEnd(18), 'missing'.padEnd(18), 'wrong'.padEnd(18), 'unsure');
for (const [k, c] of count) { const n = c.ok + c.missing + c.wrong + c.unsure; console.log(k.replace('|', ' ').padEnd(28), ...(['ok', 'missing', 'wrong', 'unsure'] as const).map(s => pct(c[s], n).padEnd(18))); }
for (const [c, t] of Object.entries(real)) console.log(`\nREAL good strums (${c}): right ${pct(t.right, t.n)}, a string wrongly blamed ${pct(t.blamed, t.n)}, called another chord ${pct(t.other, t.n)}`);
console.log(JSON.stringify(verd));
console.log('\nverdict on the whole strum:'); for (const [k, h] of heard) console.log(' ', k.padEnd(16), JSON.stringify(h));
console.log(`\nWhen exactly one string is named, it is the one at fault: ${pct(namedRight, named)}`, falseBy);
