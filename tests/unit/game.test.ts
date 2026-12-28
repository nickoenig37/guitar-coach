import { describe, expect, it } from 'vitest';
import { hearsBand, PROBE_LEAD, PROBE_TIMES } from '../../src/game/bleed';
import { chartFromRiff, chartFromSong, practiceChart } from '../../src/game/chart';
import { COUNTRY_PICKING, RIFFS } from '../../src/music/riffs';
import { BUILTIN_SONGS } from '../../src/music/songs';

describe('charts', () => {
  it('a song chart has one strum per bar or beat, all inside the song', () => {
    for (const s of BUILTIN_SONGS) {
      const bars = s.steps.reduce((n, x) => n + x.bars, 0);
      expect(chartFromSong(s, 'bar', 80).notes).toHaveLength(bars);
      expect(chartFromSong(s, 'beat', 80).notes).toHaveLength(bars * s.beatsPerBar);
      const c = chartFromSong(s, 'pattern', 80);
      expect(c.totalBeats).toBe(bars * s.beatsPerBar);
      expect(c.notes.every((n, i) => n.beat < c.totalBeats && (!i || n.beat > c.notes[i - 1].beat) && n.lane >= 0)).toBe(true);
    }
  });
  it('shuffle songs swing the "&"s, others do not', () => {
    const offbeats = (id: string) => new Set(chartFromSong(BUILTIN_SONGS.find(s => s.id === id)!, 'pattern', 90).notes.map(n => +(n.beat % 1).toFixed(3)));
    expect(offbeats('blues-e')).toEqual(new Set([0, 0.667]));
    expect(offbeats('wagon-wheel')).toEqual(new Set([0, 0.5]));
  });
  const charts = [...RIFFS, ...COUNTRY_PICKING].map(r => chartFromRiff(r, r.bpm)).concat(BUILTIN_SONGS.map(s => chartFromSong(s, 'pattern', s.bpm)));
  it('looped parts keep every repeat at the same place in the bar as in the song', () => {
    for (const c of charts) c.sections.forEach((sec, i) => {
      const end = c.sections[i + 1]?.beat ?? c.totalBeats;
      const part = c.notes.filter(n => n.beat >= sec.beat && n.beat < end);
      const p = practiceChart(c, i, 3);
      expect(p.notes).toHaveLength(part.length * 3);
      expect(p.totalBeats % c.beatsPerBar).toBe(0);
      p.notes.forEach((n, k) => {
        const off = (n.beat - part[k % part.length].beat) / c.beatsPerBar;
        expect(Math.abs(off - Math.round(off)), `${c.title}: ${sec.name}`).toBeLessThan(1e-6);
        expect(n.beat < p.totalBeats && (!k || n.beat > p.notes[k - 1].beat)).toBe(true);
      });
    });
  });
});

describe('can the mic hear the band?', () => {
  const start = 10, beat = 0.8;
  const probes = PROBE_TIMES.map(t => start - PROBE_LEAD + t), sticks = [0, 1, 2, 3].map(i => start + i * beat);
  // a small repeatable random generator
  const random = (seed: number) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  it('yes, through a speaker, at any delay, even with some hits masked', () => {
    for (const delay of [0.01, 0.06, 0.2, 0.4]) {
      const jitter = random(7);
      const back = [...probes, ...sticks].map(t => t + delay + (jitter() - 0.5) * 0.01);
      expect(hearsBand(probes, sticks, back)).toBe(true);
      expect(hearsBand(probes, sticks, back.slice(1))).toBe(true);
      expect(hearsBand(probes, sticks, back.slice(0, 3))).toBe(true);
    }
  });
  it('no, when the player strums the count-in with headphones on', () => {
    const r = random(3);
    for (let i = 0; i < 500; i++) expect(hearsBand(probes, sticks, sticks.map(t => t + 0.03 + (r() - 0.5) * 0.1))).toBe(false);
    expect(hearsBand(probes, sticks, sticks)).toBe(false);
    expect(hearsBand(probes, sticks, [])).toBe(false);
  });
  it('rarely, when the player is noodling all the way through', () => {
    const r = random(5);
    let wrong = 0;
    for (let i = 0; i < 1000; i++) {
      const on: number[] = [];
      for (let t = start - 2; t < start + 4 * beat; t += 0.15 + r() * 0.4) on.push(t);
      if (hearsBand(probes, sticks, on)) wrong++;
    }
    expect(wrong / 1000).toBeLessThan(0.05);
  });
});
