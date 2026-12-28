// The rhythm game for strummed songs and single-note riffs (Rock Band-style). The engine lives in ../game.
import { useMemo } from 'react';
import type { Song } from '../music/songs';
import type { Riff } from '../music/riffs';
import { RockGame, type GameActions, type GameResult } from '../game/RockGame';
import { chartFromRiff, chartFromSong, type Density } from '../game/chart';

export { DENSITY_LABEL, type Density } from '../game/chart';
export type { GameResult } from '../game/RockGame';

interface SongProps extends GameActions { song: Song; density: Density; speed: number; passMark?: number; onFinish?: (r: GameResult) => void }
export function RhythmGame({ song, density, speed, passMark, onFinish, ...actions }: SongProps) {
  const bpm = Math.round(song.bpm * speed);
  const chart = useMemo(() => chartFromSong(song, density, bpm), [song, density, bpm]);
  return <RockGame chart={chart} passMark={passMark} onFinish={onFinish} historyId={song.id} {...actions} />;
}

interface RiffProps extends GameActions { riff: Riff; speed: number; passMark?: number; onFinish?: (r: GameResult) => void }
export function RiffGame({ riff, speed, passMark, onFinish, ...actions }: RiffProps) {
  const bpm = Math.round(riff.bpm * speed);
  const chart = useMemo(() => chartFromRiff(riff, bpm), [riff, bpm]);
  return <RockGame chart={chart} passMark={passMark} onFinish={onFinish} historyId={riff.id} {...actions} />;
}
