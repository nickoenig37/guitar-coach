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
}

const KEY = 'gc.progress';
const empty: Progress = { learned: {}, drillBest: {}, songsPlayed: {}, songStages: {}, gameBest: {}, practiceDays: [] };

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** Load saved progress, repairing anything damaged so one bad value can't break the app. */
function load(): Progress {
  let raw: unknown;
  try { raw = JSON.parse(localStorage.getItem(KEY) ?? '{}'); } catch { return empty; }
  if (!isObj(raw)) return empty;
  const p = { ...empty, ...raw } as Progress;
  for (const k of ['learned', 'drillBest', 'songsPlayed', 'songStages', 'gameBest'] as const) if (!isObj(p[k])) p[k] = {};
  if (!Array.isArray(p.practiceDays)) p.practiceDays = [];
  p.practiceDays = p.practiceDays.filter(d => typeof d === 'string');
  if (p.history !== undefined && !isObj(p.history)) p.history = undefined;
  return p;
}

/** YYYY-MM-DD in the player's own time zone (so an evening session counts for today). */
export function dayKey(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

let current = load();
const listeners = new Set<(p: Progress) => void>();

export function updateProgress(fn: (p: Progress) => Progress) {
  const today = dayKey();
  current = fn(current);
  if (!current.practiceDays.includes(today)) current = { ...current, practiceDays: [...current.practiceDays, today].slice(-400) };
  localStorage.setItem(KEY, JSON.stringify(current));
  listeners.forEach(l => l(current));
}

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
