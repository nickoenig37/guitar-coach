import { describe, expect, it, vi } from 'vitest';
import type { Day, Item } from '../../src/coach';
import { getChord } from '../../src/music/chords';
import { BUILTIN_SONGS } from '../../src/music/songs';
import { STRUM_MAP } from '../../src/music/strums';
import type { Progress } from '../../src/progress';

vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
const { allSteps, dueChords, findRiff, findSong, itemDone, knows, missingChords, nextIndex, pathFor, planToday, slowestPair } = await import('../../src/coach');
const { LESSONS } = await import('../../src/lessons');

const TODAY = '2026-03-20';
const empty = (): Progress => ({ learned: {}, drillBest: {}, songsPlayed: {}, songStages: {}, gameBest: {}, practiceDays: [] });
const withChords = (...c: string[]): Progress => ({ ...empty(), learned: Object.fromEntries(c.map(x => [x, 3])) });
const goals = [undefined, 'no-such-song', ...BUILTIN_SONGS.map(s => s.id)];
const someProfile = (goal?: string) => ({ level: 'some' as const, goal });
const unknownIn = (p: Progress, items: Item[]) => items.filter(i => i.kind === 'song').flatMap(i => { const s = findSong(i.route[1]); return s ? missingChords(p, s) : []; });

describe('the learning path', () => {
  it('only leads to things that exist, whatever the goal song', () => {
    for (const goal of goals) for (const s of allSteps(goal)) {
      const [page, arg] = s.route, where = `${goal}: ${s.id}`;
      if (page === 'chord') expect(getChord(arg), where).toBeDefined();
      else if (page === 'song') expect(findSong(arg) ?? findRiff(arg), where).toBeDefined();
      else if (page === 'strum') expect(STRUM_MAP[arg], where).toBeDefined();
      else if (page === 'lesson') expect(LESSONS.some(l => l.id === arg), where).toBe(true);
      else if (page === 'changes') arg.split('-').forEach(c => expect(getChord(c)?.name, where).toBe(c));
      else expect(s.route, where).toEqual(['tuner']);
    }
  });
  it('teaches every chord of a song before the song, and has no step twice in a unit', () => {
    for (const goal of goals) {
      const taught = empty();
      for (const u of pathFor(goal)) {
        expect(new Set(u.steps.map(s => s.id)).size).toBe(u.steps.length);
        for (const s of u.steps) {
          if (s.kind === 'chords') taught.learned[getChord(s.route[1])!.name] = 3;
          const song = s.kind === 'song' && findSong(s.route[1]);
          if (song) expect(missingChords(taught, song), `${goal}: ${song.id}`).toEqual([]);
          if (s.kind === 'changes') s.route[1].split('-').forEach(c => expect(knows(taught, c)).toBe(true));
        }
      }
    }
  });
  it('knowing Em does not tick off Em7, but Fmaj7 is enough for a goal song with an F', () => {
    const step = (p: Progress, id: string, goal?: string) => allSteps(goal).find(s => s.id === id)?.done(p);
    expect(step(withChords('Em'), 'chord:Em7')).toBe(false);
    expect(step(withChords('Cadd9'), 'chord:C')).toBe(false);
    const withF = BUILTIN_SONGS.find(s => s.chords.includes('F'))!;
    expect(step(withChords('Fmaj7'), 'chord:F', withF.id)).toBe(true);
  });
});

describe("today's plan", () => {
  it('for a brand-new player: a tune-up and the first steps of the path', () => {
    for (const goal of goals) {
      const plan = planToday(empty(), { level: 'new', goal }, [], TODAY);
      expect(plan.map(i => i.key)).toEqual(['tune', 'lesson:parts', 'lesson:hold', 'lesson:diagram', 'chord:Em']);
    }
  });
  it('is never empty and never has a song with unknown chords, for any progress', () => {
    let seed = 11;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let n = 0; n < 1500; n++) {
      const goal = goals[Math.floor(random() * goals.length)], steps = allSteps(goal), p = empty(), much = random();
      p.doneOn = {};
      for (const s of steps) if (random() < much) {
        const arg = s.route[1];
        if (s.kind === 'chords') p.learned[getChord(arg)!.name] = random() < 0.2 ? 1 : 3;
        else if (s.kind === 'changes') p.drillBest[arg] = 25;
        else if (s.kind === 'song') p.songStages[arg] = 1 + Math.floor(random() * 6);
        else p.doneOn[s.id] = random() < 0.5 ? TODAY : '2026-03-01';
      }
      const plan = planToday(p, someProfile(goal), [], TODAY), where = JSON.stringify({ goal, p });
      expect(plan.length, where).toBeGreaterThan(0);
      expect(new Set(plan.map(i => i.key)).size, where).toBe(plan.length);
      expect(unknownIn(p, plan), where).toEqual([]);
    }
  });
  it('still has something to do when the whole path is finished', () => {
    const p = empty();
    p.doneOn = { tune: TODAY };
    for (const s of allSteps('whiskey-glasses')) {
      if (s.kind === 'chords') p.learned[s.route[1]] = 3; else if (s.kind === 'changes') p.drillBest[s.route[1]] = 40;
      else if (s.kind === 'song') p.songStages[s.route[1]] = 6; else p.doneOn[s.id] = TODAY;
    }
    expect(planToday(p, someProfile('whiskey-glasses'), [], TODAY).length).toBeGreaterThan(0);
  });
  it('practises the slowest change they know', () => {
    const p = { ...withChords('G', 'C', 'D', 'Em'), drillBest: { 'G-C': 30, 'D-G': 10, 'C-D': 25 } };
    expect(slowestPair(p, findSong('wagon-wheel'))!.every(c => p.learned[c])).toBe(true);
    expect(slowestPair(withChords('Em'))).toBeNull();
  });
  it('moves past skipped and finished items', () => {
    const items = ['a', 'b', 'c'].map(k => ({ key: k, keys: [k], route: [], kind: 'lesson', title: k, sub: '', mins: 1 }) as Item);
    const day: Day = { day: TODAY, items, skipped: ['b'], at: 0 };
    const p = { ...empty(), doneOn: { a: TODAY, c: '2026-03-19' } };
    expect(itemDone(items[0], p, TODAY)).toBe(true);
    expect(nextIndex(day, p, 1)).toBe(2);
    expect(nextIndex(day, { ...p, doneOn: { a: TODAY, c: TODAY } })).toBe(-1);
  });
});

describe('reviewing chords', () => {
  const due = (days: string[]) => dueChords({ ...withChords('G'), chordDays: { G: days } }, TODAY).length > 0;
  it('waits longer the more days a chord was played: 1, 1, 3, 7, then 14 days', () => {
    const before = (n: number) => new Date(Date.parse(TODAY) - n * 86400000).toISOString().slice(0, 10);
    [1, 1, 3, 7, 14, 14].forEach((wait, i) => {
      const history = Array.from({ length: i }, (_, k) => before(200 - k));
      expect(due([...history, before(wait - 1)]), `day ${i + 1}, too early`).toBe(false);
      expect(due([...history, before(wait)]), `day ${i + 1}, on time`).toBe(true);
    });
  });
  it('counts days correctly over a clock change and a new year', () => {
    expect(dueChords({ ...withChords('G'), chordDays: { G: ['2026-01-01', '2026-01-02', '2026-03-28'] } }, '2026-03-31')).toEqual(['G']);
    expect(dueChords({ ...withChords('G'), chordDays: { G: ['2025-12-31'] } }, '2026-01-01')).toEqual(['G']);
  });
  it('starts with the most overdue, and leaves out chords that are not learned yet', () => {
    const p = { ...withChords('G', 'C', 'D'), chordDays: { G: ['2026-03-18'], C: ['2026-03-01'], D: [TODAY] } };
    p.learned.Am = 1;
    expect(dueChords(p, TODAY)).toEqual(['C', 'G']);
  });
});
