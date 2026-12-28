// Old detector against new, on recordings neither was tuned on. Run: npm run bench   (after: node bench/fetch.mjs)
import { rankChords, strumMatches } from '../src/audio/chordCheck.ts';
import { CHORDS, OPEN_MIDI, chordMidiNotes } from '../src/music/chords.ts';
import { gameV1, looksV1, type Look } from './lib/v1.ts';
import { cost, strumAt } from './lib/v2.ts';
import { applyCondition, type Condition } from './lib/conditions.ts';
import { BANKS, SR, mixStrum, pcsOf, realSingles, realStrums, speechFiles, sungNotes, targetsFor, type Clip, type Split } from './lib/data.ts';

const split = (process.argv[2] ?? 'test') as Split;
const pct = (a: number, b: number) => (b ? `${((100 * a) / b).toFixed(1).padStart(5)}% of ${String(b).padEnd(5)}` : '   -          ');
const tally = new Map<string, { old: number; new: number; n: number }>();
const add = (k: string, o: boolean, n: boolean) => { const t = tally.get(k) ?? { old: 0, new: 0, n: 0 }; t.old += +o; t.new += +n; t.n++; tally.set(k, t); };
let seed = split === 'test' ? 42 : 4242;
const say: string[] = [];
for (const cond of ['clean', 'phone', 'hard'] as Condition[]) {
  let named = 0, total = 0;
  const hear = (c: Clip) => {
    const { x, stretch } = applyCondition(c.x, c.sr, cond, seed++, c.onset * c.sr, (c.onset + 0.35) * c.sr), on = c.onset / stretch, next = c.next / stretch;
    const looks: Look[] = looksV1(x, c.sr, on + 0.1, Math.min(on + 0.42, next + 0.03), c.capo);
    return { r: strumAt(x, c.sr, on, next, c.capo), old: (t: string) => gameV1(looks, on, next, t) };
  };
  for (const c of realStrums(split, 0.2)) {
    const h = hear(c), fast = c.next - c.onset < 0.27 ? ' (next strum within 0.27 s)' : '';
    for (const t of targetsFor(c)) add(`${cond}|REAL strums${fast}|${t.expect ? 'right chord accepted' : t.near ? 'similar wrong chord accepted' : 'other wrong chord accepted'}`, h.old(t.name), strumMatches(h.r, t.name));
    if (h.r.looks[0] && ['Em', 'Am', 'C', 'G', 'D', 'E', 'A', 'Dm', 'F', 'Bm', 'F#m'].includes(c.shape!.name)) { total++; if (rankChords(h.r.looks[0])[0]?.name === c.shape!.name) named++; }
  }
  say.push(`${cond}: names a real plain major/minor strum exactly right (out of ${CHORDS.length} chords): ${pct(named, total)}`);
  for (const [kind, clips] of [['REAL single strings', realSingles(split)], ['REAL speech and noises', speechFiles(split, 5)], ['REAL sung notes (also trained on)', sungNotes()]] as [string, Iterable<Clip>][]) for (const c of clips) {
    const h = hear(c), names = ['Em', 'Am', 'C', 'G', 'D', 'E', 'A', 'Dm', 'F'];
    add(`${cond}|${kind}|accepted as any of 9 chords`, names.some(h.old), names.some(n => strumMatches(h.r, n)));
  }
  // --- put together from real single notes, so we know every string ---
  let s = (split === 'test' ? 700000 : 1);
  const play = (frets: number[], bank: string, label: string, targets: [string, string][], o: { thud?: number[]; gap?: number; slow?: number } = {}) => {
    const m = mixStrum({ frets, bank, seed: s++, thud: o.thud, slow: o.slow });
    if (!m) return;
    const h = hear({ id: '', x: m.x, sr: SR, onset: m.onset, next: o.gap ? m.onset + o.gap : Infinity, notes: m.notes, capo: 0 });
    for (const [t, what] of targets) add(`${cond}|${label}|${what}`, h.old(t), strumMatches(h.r, t));
  };
  for (const bank of BANKS[split]) for (const ch of CHORDS) {
    const right: [string, string][] = [[ch.name, 'right chord accepted']], f = ch.frets, used = f.map((v, i) => (v >= 0 ? i : -1)).filter(i => i >= 0);
    play(f, bank, 'MIXED full chord', right);
    play(f, bank, 'MIXED slow strum (about 0.2 s)', right, { slow: 0.03 });
    play(f, bank, 'MIXED full chord, 8ths at 120 BPM', right, { gap: 0.25 });
    for (const i of used) {
      const rest = f.map((v, k) => (k === i ? -1 : v)), same = pcsOf(rest.flatMap((v, k) => (v < 0 ? [] : [OPEN_MIDI[k] + v]))).join() === pcsOf(chordMidiNotes(ch)).join();
      play(f, bank, `MIXED one string muted, ${same ? 'chord still complete' : 'a note of the chord lost'}`, [[ch.name, 'accepted']], { thud: [i] });
    }
    play(f, bank, 'MIXED all strings muted', [['Em', 'accepted (any)'], [ch.name, 'accepted (any)']], { thud: [0, 1, 2, 3, 4, 5] });
    const wrong = targetsFor({ id: '', x: new Float32Array(), sr: SR, onset: 0, next: 0, capo: 0, notes: chordMidiNotes(ch) }).filter(t => !t.expect);
    play(f, bank, 'MIXED full chord', wrong.map(t => [t.name, t.near ? 'similar wrong chord accepted' : 'other wrong chord accepted'] as [string, string]));
  }
  for (let k = 0; k < 20; k++) for (const bank of BANKS[split]) play([0, 0, 0, 0, 0, 0], bank, 'MIXED open strings only', ['Em', 'Em7', 'G', 'Am', 'D'].map(t => [t, `accepted as ${t}`] as [string, string]));
}
console.log(`\n${split === 'test' ? 'HELD-OUT recordings' : 'TRAINING recordings (not a fair test)'}: how often each detector says "yes"\n`);
console.log('condition / sound'.padEnd(52), 'question'.padEnd(34), 'before'.padEnd(18), 'now');
for (const [k, t] of tally) { const [c, a, b] = k.split('|'); console.log(`${c.padEnd(6)}${a}`.padEnd(52), b.padEnd(34), pct(t.old, t.n).padEnd(18), pct(t.new, t.n)); }
console.log('\n' + say.join('\n'));
console.log(`\n${(cost.ms / cost.n).toFixed(2)} ms per look (Node, this computer)`);

