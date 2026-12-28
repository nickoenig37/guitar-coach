// Practice progress, saved in this browser.
import { useCallback, useEffect, useState } from 'react';

export interface Progress {
  learned: Record<string, number>; // chord name → times played correctly (detected by the mic)
  drillBest: Record<string, number>; // "G-C" → best number of changes in 60s
  songsPlayed: Record<string, number>;
  songStages: Record<string, number>; // song id → number of build-up stages completed
  gameBest: Record<string, number>; // `${songId}:${density}` → best accuracy %
  practiceDays: string[]; // YYYY-MM-DD
  bestStreak?: number; // longest note streak in the game
  fiveStars?: number; // how many 5-star game runs
  history?: Record<string, { d: string; a: number }[]>; // game runs per song: date + accuracy %
  earBest?: number; // longest streak in the ear trainer
  jams?: number; // jam-along sessions of 2+ minutes
  notesBest?: number; // longest streak in the fretboard notes trainer
  takes?: number; // recordings made
  chordDays?: Record<string, string[]>; // chord name → days it was played correctly (for spaced review)
  doneOn?: Record<string, string>; // activity ("tune", "chord:G", "changes:G-C", "strum:down4", "lesson:hold", "song:<id>") → last day done
  sessions?: number; // guided sessions finished
}

const KEY = 'gc.progress';
const empty: Progress = { learned: {}, drillBest: {}, songsPlayed: {}, songStages: {}, gameBest: {}, practiceDays: [] };

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** Only the entries that are real numbers. */
const numbers = (v: unknown): Record<string, number> =>
  isObj(v) ? Object.fromEntries(Object.entries(v).filter((e): e is [string, number] => Number.isFinite(e[1]))) : {};

/** Load saved progress, repairing anything damaged so one bad value can't break the app. */
function load(): Progress {
  let raw: unknown;
  try { raw = JSON.parse(localStorage.getItem(KEY) ?? '{}'); } catch { return empty; }
  if (!isObj(raw)) return empty;
  const p = { ...empty, ...raw } as Progress;
  for (const k of ['learned', 'drillBest', 'songsPlayed', 'songStages', 'gameBest'] as const) p[k] = numbers(p[k]);
  for (const k of ['bestStreak', 'fiveStars', 'earBest', 'jams', 'notesBest', 'takes'] as const) if (!Number.isFinite(p[k])) delete p[k];
  if (!Array.isArray(p.practiceDays)) p.practiceDays = [];
  p.practiceDays = p.practiceDays.filter(d => typeof d === 'string');
  if (p.history !== undefined) {
    p.history = Object.fromEntries(Object.entries(isObj(p.history) ? p.history : {}).filter(e => Array.isArray(e[1]))
      .map(([id, runs]) => [id, (runs as unknown[]).filter((r): r is { d: string; a: number } => isObj(r) && typeof r.d === 'string' && Number.isFinite(r.a))]));
  }
  // days a chord was played right, and when each activity was last done
  if (p.chordDays !== undefined) p.chordDays = Object.fromEntries(Object.entries(isObj(p.chordDays) ? p.chordDays : {}).filter(e => Array.isArray(e[1]))
    .map(([c, days]) => [c, (days as unknown[]).filter(d => typeof d === 'string')]));
  if (p.doneOn !== undefined) p.doneOn = Object.fromEntries(Object.entries(isObj(p.doneOn) ? p.doneOn : {}).filter(e => typeof e[1] === 'string'));
  return p;
}

/** YYYY-MM-DD in the player's own time zone (so an evening session counts for today). */
export function dayKey(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

let current = load();
const saved = () => { try { return localStorage.getItem(KEY) !== null; } catch { return false; } };
let unsaved = false; // the last save failed, so what's in memory is newer
const listeners = new Set<(p: Progress) => void>();

/** Work out what was just done by comparing before and after, so every screen feeds the daily plan without extra code. */
function noteActivity(was: Progress, now: Progress, today: string): Progress {
  if (was === now) return now;
  const did: string[] = [];
  let chordDays = now.chordDays;
  for (const [c, n] of Object.entries(now.learned)) {
    if (n <= (was.learned[c] ?? 0)) continue;
    if (n >= LEARNED_AFTER) did.push('chord:' + c); // ("Learn G" is done after three clean strums, not one)
    const days = chordDays?.[c] ?? [];
    if (!days.includes(today)) chordDays = { ...chordDays, [c]: [...days, today].slice(-20) };
  }
  for (const k of ['songsPlayed', 'songStages'] as const)
    for (const [id, n] of Object.entries(now[k])) if (n > (was[k][id] ?? 0)) did.push('song:' + id);
  for (const [id, h] of Object.entries(now.history ?? {})) if (h !== was.history?.[id]) did.push('song:' + id);
  if (!did.length) return now;
  return { ...now, chordDays, doneOn: { ...now.doneOn, ...Object.fromEntries(did.map(k => [k, today])) } };
}

/** Tick off something that has no score of its own: tuning, a lesson, a strum pattern, a chord-change drill. */
export function markDone(key: string) {
  updateProgress(p => ({ ...p, doneOn: { ...p.doneOn, [key]: dayKey() } }));
}

export function updateProgress(fn: (p: Progress) => Progress) {
  const today = dayKey();
  // Start from what's saved: the app may be open in another tab too, and must not undo what was learned there
  const was = unsaved || !saved() ? current : load();
  current = noteActivity(was, fn(was), today);
  if (!current.practiceDays.includes(today)) current = { ...current, practiceDays: [...current.practiceDays, today].slice(-400) };
  try { localStorage.setItem(KEY, JSON.stringify(current)); unsaved = false; } catch { unsaved = true; } // storage full or blocked
  listeners.forEach(l => l(current));
}

// Another tab saved something: show it here too
if (typeof window !== 'undefined') window.addEventListener('storage', e => {
  if (e.key !== KEY && e.key !== null) return;
  current = load();
  listeners.forEach(l => l(current));
});

export function useProgress(): [Progress, typeof updateProgress] {
  const [p, setP] = useState(current);
  useEffect(() => { listeners.add(setP); return () => { listeners.delete(setP); }; }, []);
  const upd = useCallback(updateProgress, []);
  return [p, upd];
}

export function streak(days: string[]): number {
  const set = new Set(days);
  let n = 0;
  const d = new Date();
  if (!set.has(dayKey(d))) d.setDate(d.getDate() - 1);
  while (set.has(dayKey(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

export const LEARNED_AFTER = 3; // play a chord correctly 3 times to mark it learned
