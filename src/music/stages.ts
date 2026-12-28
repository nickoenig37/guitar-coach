// How a song is learned: four plain steps, some with two rounds. Progress is stored as rounds passed (0–6).
import type { Density } from '../game/chart';

export interface Round { title: string; body: string; kind: 'chords' | 'wait' | 'game'; density?: Density; speed?: number; pass?: number }
export const ROUNDS: Round[] = [
  { title: 'Learn the chords', body: 'Play each chord once, cleanly.', kind: 'chords' },
  { title: 'Change in your own time', body: 'Walk through the song. It waits until you play each chord.', kind: 'wait' },
  { title: 'Play it slowly', body: 'One strum at the start of each bar.', kind: 'game', density: 'bar', speed: 0.6, pass: 70 },
  { title: 'Play it slowly', body: 'A down strum on every beat.', kind: 'game', density: 'beat', speed: 0.75, pass: 70 },
  { title: 'Play it for real', body: 'The real strum pattern, a touch slower.', kind: 'game', density: 'pattern', speed: 0.85, pass: 70 },
  { title: 'Play it for real', body: 'The real strum pattern at full speed.', kind: 'game', density: 'pattern', speed: 1, pass: 75 },
];
/** The steps shown to the player, each with the rounds (indexes into ROUNDS) it contains. */
export const STEPS: { title: string; sub: string; rounds: number[] }[] = [
  { title: 'Learn the chords', sub: 'One at a time', rounds: [0] },
  { title: 'Change in your own time', sub: 'The song waits for you', rounds: [1] },
  { title: 'Play it slowly', sub: 'With the beat, easy strums', rounds: [2, 3] },
  { title: 'Play it for real', sub: 'The real strum, up to full speed', rounds: [4, 5] },
];
