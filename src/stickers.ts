// Sticker book: little achievements to collect.
import { CHORDS } from './music/chords';
import { BUILTIN_SONGS } from './music/songs';
import { COUNTRY_PICKING, RIFFS } from './music/riffs';
import { LEARNED_AFTER, streak, type Progress } from './progress';

export interface Sticker { id: string; emoji: string; title: string; how: string; got: (p: Progress) => boolean }

const learnedCount = (p: Progress) => CHORDS.filter(c => (p.learned[c.name] ?? 0) >= LEARNED_AFTER).length;
const stage = (p: Progress, ids: string[], min: number) => ids.some(id => (p.songStages[id] ?? 0) >= min);
const ids = (genre: string) => BUILTIN_SONGS.filter(s => s.genre === genre).map(s => s.id);

export const STICKERS: Sticker[] = [
  { id: 'first-chord', emoji: '✋', title: 'First Chord', how: 'Play any chord right 3 times in the Chord library', got: p => learnedCount(p) >= 1 },
  { id: 'five-chords', emoji: '🖐️', title: 'Chord Collector', how: 'Learn 5 chords', got: p => learnedCount(p) >= 5 },
  { id: 'twelve-chords', emoji: '🧠', title: 'Chord Brain', how: 'Learn 12 chords', got: p => learnedCount(p) >= 12 },
  { id: 'first-song', emoji: '🎤', title: 'First Song', how: 'Play a whole song', got: p => Object.values(p.songsPlayed).some(n => n > 0) },
  { id: 'cowpoke', emoji: '🤠', title: 'Cowpoke', how: 'Reach step 3 of a country classic', got: p => stage(p, ids('country'), 3) },
  { id: 'hitmaker', emoji: '🔥', title: 'Hitmaker', how: 'Reach step 3 of a country hit', got: p => stage(p, ids('hits'), 3) },
  { id: 'riff', emoji: '🎸', title: 'Riff Rookie', how: 'Pass step 2 of any riff', got: p => stage(p, RIFFS.map(r => r.id), 2) },
  { id: 'picker', emoji: '🪕', title: 'Picker', how: 'Pass step 2 of a country picking lesson', got: p => stage(p, COUNTRY_PICKING.map(r => r.id), 2) },
  { id: 'travis', emoji: '🎩', title: 'Fingerstyle', how: 'Master the Travis picking lesson', got: p => stage(p, ['travis'], 4) },
  { id: 'mastered', emoji: '🏆', title: 'Mastered!', how: 'Finish every step of a song', got: p => BUILTIN_SONGS.some(s => (p.songStages[s.id] ?? 0) >= 6) || [...RIFFS, ...COUNTRY_PICKING].some(r => (p.songStages[r.id] ?? 0) >= 4) },
  { id: 'streak25', emoji: '⚡', title: 'On Fire', how: 'Hit a 25-note streak in the game', got: p => (p.bestStreak ?? 0) >= 25 },
  { id: 'streak100', emoji: '💯', title: 'Unstoppable', how: 'Hit a 100-note streak', got: p => (p.bestStreak ?? 0) >= 100 },
  { id: 'five-stars', emoji: '⭐', title: 'Five Stars', how: 'Get 5 stars in the game (95%+)', got: p => (p.fiveStars ?? 0) >= 1 },
  { id: 'ears', emoji: '🎧', title: 'Golden Ears', how: 'Get a streak of 10 in the ear trainer', got: p => (p.earBest ?? 0) >= 10 },
  { id: 'jam', emoji: '🥁', title: 'Jam Session', how: 'Jam along (Practice tab) for 2 minutes', got: p => (p.jams ?? 0) >= 1 },
  { id: 'notes', emoji: '🎼', title: 'Note Ninja', how: 'Get a streak of 10 in the fretboard notes trainer', got: p => (p.notesBest ?? 0) >= 10 },
  { id: 'studio', emoji: '🎙️', title: 'Studio Time', how: 'Record yourself playing', got: p => (p.takes ?? 0) >= 1 },
  { id: 'switch', emoji: '🔁', title: 'Quick Hands', how: '30 chord changes in one minute', got: p => Object.values(p.drillBest).some(n => n >= 30) },
  { id: 'days3', emoji: '📅', title: '3-Day Streak', how: 'Practise 3 days in a row', got: p => streak(p.practiceDays) >= 3 },
  { id: 'days7', emoji: '🗓️', title: 'Week Warrior', how: 'Practise 7 days in a row', got: p => streak(p.practiceDays) >= 7 },
  { id: 'days30', emoji: '🌟', title: 'Dedicated', how: 'Practise on 30 different days', got: p => p.practiceDays.length >= 30 },
];

const SEEN = 'gc.stickers.seen';
export function seenStickers(): string[] {
  try { const v: unknown = JSON.parse(localStorage.getItem(SEEN) ?? '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
}
export function markSeen(ids: string[]) { localStorage.setItem(SEEN, JSON.stringify([...new Set([...seenStickers(), ...ids])])); }
