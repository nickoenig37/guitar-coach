// The coach: what to learn next, what to review, and today's session.
import { useEffect, useState } from 'react';
import { getChord } from './music/chords';
import { BUILTIN_SONGS, type Song } from './music/songs';
import { COUNTRY_PICKING, RIFFS } from './music/riffs';
import { STRUM_MAP } from './music/strums';
import { dayKey, LEARNED_AFTER, type Progress } from './progress';

// ---------------------------------------------------------------- who is learning

export interface Profile {
  level: 'new' | 'some' | 'songs'; // what they said when they first opened the app
  goal?: string; // the song they're working towards
}
const PROFILE_KEY = 'gc.profile';
const profileListeners = new Set<(p: Profile | null) => void>();
function loadProfile(): Profile | null {
  try {
    const v = JSON.parse(localStorage.getItem(PROFILE_KEY) ?? 'null');
    return v && typeof v === 'object' && typeof v.level === 'string' ? v as Profile : null;
  } catch { return null; }
}
export function saveProfile(p: Profile) {
  localStorage.setItem(PROFILE_KEY, JSON.stringify(p));
  profileListeners.forEach(l => l(p));
}
export function useProfile(): Profile | null {
  const [p, setP] = useState(loadProfile);
  useEffect(() => {
    profileListeners.add(setP);
    const onStorage = (e: StorageEvent) => { if (e.key === PROFILE_KEY || e.key === null) setP(loadProfile()); };
    window.addEventListener('storage', onStorage);
    return () => { profileListeners.delete(setP); window.removeEventListener('storage', onStorage); };
  }, []);
  return p;
}

export const ARTIST_GOALS: { artist: string; song: string }[] = [
  { artist: 'Morgan Wallen', song: 'whiskey-glasses' },
  { artist: 'Zach Bryan', song: 'something-orange' },
  { artist: 'Luke Combs', song: 'forever-after-all' },
  { artist: 'Dylan Gossett', song: 'beneath-oak-trees' },
];

// ---------------------------------------------------------------- what they can play

// Chords that can stand in for each other in a song: if you can play one, you can play a song that asks for the other.
const TWINS: Record<string, string[]> = {
  C: ['Cadd9'], Cadd9: ['C'], Em: ['Em7'], Em7: ['Em'], F: ['Fmaj7'], Bm: ['Bm7'], Fmaj7: ['F'], Bm7: ['Bm'],
};
const count = (p: Progress, c: string) => p.learned[getChord(c)?.name ?? c] ?? 0;
export const knows = (p: Progress, c: string) => [c, ...(TWINS[c] ?? [])].some(x => count(p, x) >= LEARNED_AFTER);
export const missingChords = (p: Progress, song: Song) => song.chords.filter(c => !knows(p, c));
export const songTitle = (s: { title: string }) => s.title.replace(/\s*\(chord chart\)/i, '');
export const findSong = (id?: string) => BUILTIN_SONGS.find(s => s.id === id);
export const findRiff = (id?: string) => [...RIFFS, ...COUNTRY_PICKING].find(r => r.id === id);

/** Days to wait before reviewing a chord, by how many different days you've played it right. */
const REVIEW_AFTER = [1, 1, 3, 7, 14];
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);

/** 0–4: how solid a chord is (playing it on different days is what makes it stick). */
export function strength(p: Progress, c: string): number {
  if (!count(p, c)) return 0;
  if (count(p, c) < LEARNED_AFTER) return 1;
  return Math.min(4, 1 + Math.max(1, p.chordDays?.[c]?.length ?? 1));
}

/** Learned chords that are due for a quick check, the most overdue first. */
export function dueChords(p: Progress, today = dayKey()): string[] {
  return Object.keys(p.learned).filter(c => getChord(c)?.name === c && count(p, c) >= LEARNED_AFTER).map(c => {
    const days = p.chordDays?.[c] ?? [];
    const last = days[days.length - 1];
    if (!last) return { c, over: 1 }; // learned before the app kept dates
    const wait = REVIEW_AFTER[Math.min(days.length, REVIEW_AFTER.length) - 1];
    return { c, over: daysBetween(last, today) - wait };
  }).filter(x => x.over >= 0).sort((a, b) => b.over - a.over).map(x => x.c);
}

// ---------------------------------------------------------------- the learning path

export type Kind = 'tune' | 'lesson' | 'chords' | 'strum' | 'changes' | 'song';
export interface Step { id: string; kind: Kind; title: string; body: string; route: string[]; done: (p: Progress) => boolean; goalSong?: boolean }
export interface Unit { title: string; blurb: string; steps: Step[] }

const BASICS = new Set(['parts', 'hold', 'diagram', 'clean', 'press']); // skipped once you know four chords
/** `standIn`: knowing a chord that can replace it is enough (for a goal song). Otherwise it's about this very shape: Em doesn't teach you Em7. */
const chord = (c: string, body: string, standIn = false): Step =>
  ({ id: 'chord:' + c, kind: 'chords', title: `Learn ${getChord(c)?.fullName ?? c}`, body, route: ['chord', c],
    done: p => (standIn ? knows(p, c) : count(p, c) >= LEARNED_AFTER) });
const lesson = (id: string, title: string, body: string): Step =>
  ({ id: 'lesson:' + id, kind: 'lesson', title, body, route: ['lesson', id], done: p => !!p.doneOn?.['lesson:' + id] || (BASICS.has(id) && Object.values(p.learned).filter(n => n >= LEARNED_AFTER).length >= 4) });
const strum = (id: string, title: string, body: string): Step =>
  ({ id: 'strum:' + id, kind: 'strum', title, body, route: ['strum', id], done: p => !!p.doneOn?.['strum:' + id] });
const changes = (a: string, b: string, goal: number, body: string): Step =>
  ({ id: `changes:${a}-${b}`, kind: 'changes', title: `Switch ${a} ↔ ${b}`, body, route: ['changes', `${a}-${b}`], done: p => bestFor(p, a, b) >= goal });
const song = (id: string, title: string, body: string, stage: number): Step =>
  ({ id: 'song:' + id, kind: 'song', title, body, route: ['song', id], done: p => (p.songStages[id] ?? 0) >= stage || (p.songsPlayed[id] ?? 0) > 0 });

export const bestFor = (p: Progress, a: string, b: string) => Math.max(p.drillBest[`${a}-${b}`] ?? 0, p.drillBest[`${b}-${a}`] ?? 0);

/** From never having held a guitar to playing the songs you love. The first four chords cover most modern country. */
export function pathFor(goalId?: string): Unit[] {
  const goal = findSong(goalId) ?? findSong('whiskey-glasses')!;
  return [
    { title: 'Get set up', blurb: 'Five minutes, once.', steps: [
      { id: 'tune', kind: 'tune', title: 'Tune your guitar', body: 'One string at a time. I listen and tell you which way to turn.', route: ['tuner'], done: p => !!p.doneOn?.tune },
      lesson('parts', 'Meet your guitar', 'What the parts are called, and what "fret 2" means.'),
      lesson('hold', 'Hold the guitar and pick', 'Sit comfortably and hold the pick so it stays put.'),
      lesson('diagram', 'Read a chord picture', 'What the dots, numbers, O and ✕ mean.'),
    ] },
    { title: 'Your first chord', blurb: 'Two fingers, all six strings.', steps: [
      chord('Em', 'The easiest full chord there is. I check every strum.'),
      strum('down4', 'Strum four to the bar', 'One down strum on each beat, with the click.'),
      lesson('clean', 'Make it ring', 'Buzzing or dead strings? Small fixes that work straight away.'),
      lesson('press', 'How hard to press', 'Less than you think. Save your hand.'),
    ] },
    { title: 'Two fingers that never move', blurb: 'The trick behind most modern country songs.', steps: [
      chord('Em7', 'Em plus two fingers parked on fret 3. They stay there for the next chords too.'),
      chord('G', 'The big, open country sound.'),
      changes('Em7', 'G', 12, 'Reach 12 clean changes in a minute.'),
      song('parked-two', 'Play your first song', 'Two chords, nice and slow. It waits for you.', 2),
    ] },
    { title: 'The four country chords', blurb: 'G, Cadd9, D and Em7 play hundreds of songs.', steps: [
      chord('Cadd9', 'From G, just two fingers hop over one string.'),
      changes('G', 'Cadd9', 15, 'Reach 15 clean changes in a minute.'),
      chord('D', 'A small triangle on the thin strings.'),
      changes('G', 'D', 15, 'The change you will use most. Reach 15 in a minute.'),
      song('country-four', 'Four chords in a row', 'All four, in the order country songs love.', 3),
    ] },
    { title: `Your goal: ${songTitle(goal)}`, blurb: goal.artist, steps: [
      strum('down8', 'Add up strums', 'Your hand is already going up. Now let it touch the strings.'),
      strum('popular', 'The strum that fits everything', 'Down, down-up, up-down-up.'),
      ...goal.chords.filter(c => !['Em', 'Em7', 'G', 'C', 'Cadd9', 'D'].includes(c)).map(c => chord(c, `You need this one for ${songTitle(goal)}.`, true)),
      { ...song(goal.id, `Play ${songTitle(goal)}`, 'Learn it one layer at a time, then play it with the band.', 4), done: p => (p.songStages[goal.id] ?? 0) >= 4, goalSong: true },
    ] },
    { title: 'Pick some notes', blurb: 'Single strings and a famous riff.', steps: [
      song('seven-nation', 'Seven Nation Army', 'One string, seven notes, a stadium-sized sound.', 2),
      strum('country', 'Boom-chick', 'Bass note, strum, bass note, strum: the Johnny Cash sound.'),
      song('red-river', 'Red River Valley', 'An old cowboy song to use your boom-chick on.', 3),
    ] },
    { title: 'More chords, more songs', blurb: 'Each one opens up another shelf of songs.', steps: [
      chord('C', 'Cadd9 with a new shape on top.'),
      chord('Am', 'Sad and pretty. Moves from C with one finger.'),
      changes('C', 'Am', 20, 'Only one finger moves. Reach 20.'),
      lesson('capo', 'What a capo does', 'The little clamp so many of these songs use.'),
      chord('A', 'Three fingers in a row.'),
      chord('E', 'Em plus one finger.'),
      chord('Fmaj7', 'The friendly version of F.'),
      changes('C', 'Fmaj7', 15, 'Reach 15 clean changes in a minute.'),
      song('last-night', 'Last Night', 'Morgan Wallen: Fmaj7, C, Am and G.', 3),
    ] },
  ];
}

export const allSteps = (goal?: string) => pathFor(goal).flatMap(u => u.steps);

// ---------------------------------------------------------------- today's session

export interface Item { key: string; kind: Kind; title: string; sub: string; mins: number; route: string[]; keys: string[] }
export interface Day { day: string; items: Item[]; skipped: string[]; at: number | null; finished?: boolean }

const KIND_LABEL: Record<Kind, string> = { tune: 'Tune up', lesson: 'Quick lesson', chords: 'New chord', strum: 'Strumming', changes: 'Chord changes', song: 'Song' };

const tuneItem: Item = { key: 'tune', kind: 'tune', title: 'Tune up', sub: 'So everything sounds right', mins: 1, route: ['tuner'], keys: ['tune'] };
const stepItem = (s: Step): Item => ({
  key: s.id, kind: s.kind, title: s.title, sub: KIND_LABEL[s.kind], mins: s.kind === 'song' ? 4 : s.kind === 'lesson' ? 1 : 2, route: s.route, keys: [s.id],
});

/** The change that's holding them back most: the slowest pair among the chords they know, favouring pairs from their goal song. */
export function slowestPair(p: Progress, goal?: Song): [string, string] | null {
  const pairs = new Map<string, [string, string]>();
  const add = (s: Song | undefined) => s?.steps.forEach((st, i) => {
    const a = getChord(st.chord)?.name, b = getChord(s.steps[i + 1]?.chord ?? '')?.name;
    if (!a || !b || a === b || !knows(p, a) || !knows(p, b)) return;
    const k = [a, b].sort().join('-');
    if (!pairs.has(k)) pairs.set(k, [a, b]);
  });
  add(goal);
  if (!pairs.size) ['country-four', 'four-chord', 'two-chord', 'parked-two', 'last-night'].forEach(id => add(findSong(id)));
  return [...pairs.values()].sort((x, y) => bestFor(p, ...x) - bestFor(p, ...y))[0] ?? null;
}

/** About ten minutes: tune, warm up, one new thing, changes, then a song you can really play. */
export function planToday(p: Progress, profile: Profile | null, favs: string[], today = dayKey()): Item[] {
  const goal = findSong(profile?.goal);
  const todo = allSteps(profile?.goal).filter(s => !s.done(p) && s.kind !== 'tune');
  const known = Object.keys(p.learned).filter(c => getChord(c)?.name === c && count(p, c) >= LEARNED_AFTER);
  const items: Item[] = p.doneOn?.tune === today ? [] : [tuneItem];

  // Brand new: just walk the first steps of the path
  if (known.length < 2) return [...items, ...todo.filter(s => { const g = s.kind === 'song' ? findSong(s.route[1]) : undefined; return !g || !missingChords(p, g).length; }).slice(0, 4).map(stepItem)];

  const warm = dueChords(p, today).slice(0, 3);
  if (warm.length) items.push({ key: 'warmup', kind: 'chords', title: `Warm up: ${warm.join(', ')}`, sub: 'Quick check on chords you know', mins: 1, route: ['warmup', warm.join(',')], keys: warm.map(c => 'chord:' + c) });

  const next = todo.find(s => s.kind !== 'song');
  if (next) items.push(stepItem(next));

  if (next?.kind !== 'changes') {
    const pair = slowestPair(p, goal);
    if (pair) {
      const best = bestFor(p, ...pair);
      items.push({ key: 'changes', kind: 'changes', title: `Switch ${pair[0]} ↔ ${pair[1]}`, sub: best ? `Your best is ${best}. Beat it!` : 'Your first try at this change', mins: 1, route: ['changes', pair.join('-')], keys: [`changes:${pair.join('-')}`] });
    }
  }

  // A song they can play right now: the goal first, then the path, then favourites, then anything ready
  const ready = (s?: Song) => !!s && missingChords(p, s).length === 0 && (p.songStages[s.id] ?? 0) < 6;
  // the next song or riff on the path that they have the chords for
  const step = todo.find(s => s.kind === 'song' && s.route[1] !== goal?.id && (ready(findSong(s.route[1])) || !!findRiff(s.route[1])));
  const pathPick = step && (findSong(step.route[1]) ?? findRiff(step.route[1]));
  const dayNo = Math.floor(Date.parse(today) / 86400000);
  const pool = BUILTIN_SONGS.filter(s => (s.genre === 'hits' || s.genre === 'modern' || s.genre === 'country') && s !== goal && ready(s));
  const favPool = pool.filter(s => favs.includes(s.id));
  const other = pathPick ?? (favPool.length ? favPool[dayNo % favPool.length] : pool[dayNo % (pool.length || 1)]);
  // Once the goal song is going well, take turns with something new
  const goalDay = ready(goal) && ((p.songStages[goal!.id] ?? 0) < 4 || dayNo % 2 === 0 || !other);
  const pick = goalDay ? goal : other ?? ['parked-two', 'two-chord'].map(findSong).find(s => s && missingChords(p, s).length === 0); // nothing new is ready: enjoy one they know
  if (pick) items.push({ key: 'song', kind: 'song', title: songTitle(pick), sub: pick === goal ? 'Your goal song' : 'notes' in pick ? 'A riff: single notes' : pick.genre === 'practice' ? 'Practice song' : pick.artist, mins: 4, route: ['song', pick.id], keys: ['song:' + pick.id] });
  return items.slice(0, 5);
}

export const itemDone = (it: Item, p: Progress, today = dayKey()) => it.keys.every(k => p.doneOn?.[k] === today);

// The plan is fixed once per day, so it doesn't change under you while you practise.
const DAY_KEY = 'gc.today';
const dayListeners = new Set<(d: Day | null) => void>();
function loadDay(): Day | null {
  try {
    const d = JSON.parse(localStorage.getItem(DAY_KEY) ?? 'null') as Day | null;
    return d && d.day === dayKey() && Array.isArray(d.items) && d.items.length && Array.isArray(d.skipped)
      ? { ...d, at: d.at !== null && d.items[d.at] ? d.at : null } : null;
  } catch { return null; }
}
export function saveDay(d: Day | null) {
  if (d) localStorage.setItem(DAY_KEY, JSON.stringify(d)); else localStorage.removeItem(DAY_KEY);
  dayListeners.forEach(l => l(d));
}
export function useDay(): Day | null {
  const [d, setD] = useState(loadDay);
  useEffect(() => {
    dayListeners.add(setD);
    // the app can stay open overnight (or in two tabs): look again when the player comes back to it
    const again = () => { if (document.visibilityState === 'visible') setD(loadDay()); };
    const onStorage = (e: StorageEvent) => { if (e.key === DAY_KEY || e.key === null) setD(loadDay()); };
    document.addEventListener('visibilitychange', again);
    window.addEventListener('storage', onStorage);
    return () => { dayListeners.delete(setD); document.removeEventListener('visibilitychange', again); window.removeEventListener('storage', onStorage); };
  }, []);
  return d?.day === dayKey() ? d : null;
}

/** Index of the first thing not yet done or skipped, or -1 when the session is finished. */
export const nextIndex = (d: Day, p: Progress, from = 0) => {
  const open = (i: Item) => !itemDone(i, p, d.day) && !d.skipped.includes(i.key);
  const later = d.items.findIndex((it, i) => i >= from && open(it));
  return later >= 0 ? later : d.items.findIndex(open);
};

export const strumName = (id: string) => STRUM_MAP[id]?.name ?? 'Strum';
