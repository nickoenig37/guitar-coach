import { describe, expect, it } from 'vitest';
import { analyse } from '../../src/recording/analyse';
import { factsOf } from '../../src/recording/facts';
import { mapFor } from '../../src/recording/load';
import { Stretcher } from '../../src/recording/track';
import { chartFromRecording, practiceChart } from '../../src/game/chart';
import { easySwap, parseChordPro } from '../../src/music/songs';

const RATE = 44100;
const song = parseChordPro('{title: T}\n{tempo: 100}\n{comment: Verse}\n[G]a [C]b [G]c [D]d\n{comment: Chorus}\n[Em]a [C]b [G]c [D]d', 't');
const PCS: Record<string, number[]> = { G: [7, 11, 2], C: [0, 4, 7], D: [2, 6, 9], Em: [4, 7, 11] };

/** A little band: a drum on every beat (harder on the first), a bass and a chord. */
function record(chords: string[], bpm: number, up = 0, lead = 1.3) {
  const beat = 60 / bpm, x = new Float32Array(Math.round((lead + chords.length * 4 * beat + 1) * RATE));
  let seed = 3;
  const noise = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  const add = (at: number, len: number, f: (t: number) => number) => { const a = Math.round(at * RATE); for (let i = 0; i < len * RATE && a + i < x.length; i++) x[a + i] += f(i / RATE); };
  chords.forEach((name, bar) => {
    const pcs = PCS[name];
    for (let b = 0; b < 4; b++) {
      const at = lead + (bar * 4 + b) * beat;
      add(at, 0.09, t => noise() * (b ? 0.12 : 0.25) * Math.exp(-t * 60));
      for (const pc of pcs) add(at, beat, t => { let s = 0; for (let h = 1; h < 5; h++) s += Math.sin(2 * Math.PI * h * 440 * 2 ** ((pc + 60 + up - 69) / 12) * t) / h; return 0.04 * s * Math.exp(-2 * t); });
      if (!(b % 2)) add(at, beat, t => 0.12 * Math.sin(2 * Math.PI * 440 * 2 ** ((pcs[0] + 36 + up - 69) / 12) * t) * Math.exp(-2 * t));
    }
  });
  return x;
}
const FORM = ['G', 'C', 'G', 'D', 'Em', 'C', 'G', 'D'], RECORD = [...FORM, 'C', 'D', 'C', 'D', ...FORM, 'Em', 'C', 'G', 'D'];

describe('playing with a recording', () => {
  it('finds the beats, the bars, the key and the chords, also where the record leaves our chart', () => {
    const m = analyse(record(RECORD, 104.3, 2), RATE, factsOf(song))!;
    expect(m.bpm).toBeCloseTo(104.3, 0);
    expect(m.shift).toBe(2);
    expect(Math.abs(m.beats[0] - 1.3)).toBeLessThan(0.025);
    m.beats.forEach((t, i) => expect(Math.abs(t - 1.3 - (i * 60) / 104.3), `beat ${i}`).toBeLessThan(0.03));
    const want = RECORD.flatMap(c => [c, c, c, c]);
    expect(m.chords.slice(0, want.length).filter((c, i) => c === want[i]).length / want.length).toBeGreaterThan(0.95);
  }, 20_000);
  it('the player can move the beat', () => {
    const x = record(RECORD, 100), at = (nudge: number) => analyse(x, RATE, factsOf(song), nudge)!.beats;
    const [a, later, earlier, next] = [at(0), at(1), at(-1), at(2)], bar = 2.4;
    const off = (b: number[]) => { const d = ((b[0] - a[0]) % bar + bar) % bar; return d > bar / 2 ? d - bar : d; };
    expect(off(later)).toBeCloseTo(0.3, 1);
    expect(off(earlier)).toBeCloseTo(-0.3, 1);
    expect(off(next)).toBeCloseTo(0.6, 1);
  }, 20_000);
  it('gives up on silence and on something far too short', () => {
    expect(analyse(new Float32Array(RATE * 20), RATE, factsOf(song))).toBeNull();
    expect(analyse(record(['G'], 100), RATE, factsOf(song))).toBeNull();
  });

  const map = { beats: Array.from({ length: 65 }, (_, i) => 1 + i * 0.6), chords: Array.from({ length: 64 }, (_, i) => (i < 4 ? null : 'G')), shift: 0, bpm: 100, sure: 1 };
  it('makes a chart of the whole recording, and of one part of it', () => {
    const c = chartFromRecording(song, map, 'beat');
    expect(c.notes[0].beat).toBe(4); // nothing to strum before the chords start
    expect(c.sections.map(s => s.beat)).toEqual([0, 32]);
    const p = practiceChart(c, 1, 2);
    expect(p.music).toEqual([{ beat: 0, from: 32 }, { beat: 32, from: 32 }]);
    expect(p.totalBeats).toBe(64);
  });
  it('follows the easy chords, and notices when the song was changed', () => {
    const f = parseChordPro('{title: T}\n[F]a [C]b', 'f'), m = { ...map, chords: map.chords.map((_, i) => (i % 2 ? 'F' : 'C')) };
    expect(mapFor(m, easySwap(f)!)!.chords.slice(0, 2)).toEqual(['C', 'Fmaj7']);
    expect(mapFor(m, song)).toBeNull();
  });

  it('at full speed the recording is untouched; slower, every beat still lands on time and the pitch stays', () => {
    const x = Float32Array.from({ length: RATE * 6 }, (_, i) => 0.3 * Math.sin((2 * Math.PI * 220 * i) / RATE));
    const same = new Stretcher([x], RATE).make(1, 3, 2 * RATE)[0];
    for (let i = 2000; i < 2 * RATE; i += 97) expect(Math.abs(same[i] - x[RATE + i])).toBeLessThan(1e-3);
    // clicks half a second apart, played at 60%
    const clicks = new Float32Array(RATE * 6);
    for (let c = 0; c < 12; c++) for (let i = 0; i < 200; i++) clicks[c * RATE / 2 + i] = Math.sin(i * 0.4) * Math.exp(-i / 40);
    const s = new Stretcher([clicks], RATE), out: number[] = [];
    for (let k = 0; k < 40; k++) out.push(...s.make(k * 0.125, (k + 1) * 0.125, Math.round(((k + 1) * 0.125 * RATE) / 0.6))[0]);
    for (let c = 1; c < 9; c++) {
      const at = Math.round((c * 0.5 * RATE) / 0.6), near = out.slice(at - 2200, at + 2200).map(Math.abs);
      expect(Math.abs(near.indexOf(Math.max(...near)) - 2200) / RATE, `click ${c}`).toBeLessThan(0.03);
    }
    const slow = new Stretcher([x], RATE).make(0, 3, 5 * RATE)[0];
    let ups = 0;
    for (let i = RATE; i < 3 * RATE; i++) if (slow[i - 1] < 0 && slow[i] >= 0) ups++;
    expect(ups / 2).toBeGreaterThan(218);
    expect(ups / 2).toBeLessThan(222);
  });
});
