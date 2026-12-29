// The rhythm game for strummed songs and single-note riffs (Rock Band-style). The engine lives in ../game.
import { useMemo } from 'react';
import type { Song } from '../music/songs';
import type { Riff } from '../music/riffs';
import { RockGame, type GameActions, type GameResult } from '../game/RockGame';
import { chartFromRiff, chartFromSong, type Density } from '../game/chart';

export { DENSITY_LABEL, type Density } from '../game/chart';
export type { GameResult } from '../game/RockGame';

// `speed` is what the step asks for (1 = the record). The player can go slower or faster on the game screen.
interface SongProps extends GameActions { song: Song; density: Density; speed: number; passMark?: number; onFinish?: (r: GameResult) => void }
export function RhythmGame({ song, density, speed, passMark, onFinish, ...actions }: SongProps) {
  const chart = useMemo(() => chartFromSong(song, density, song.bpm), [song, density]);
  return <RockGame chart={chart} speed={speed} passMark={passMark} onFinish={onFinish} historyId={song.id} {...actions} />;
}

interface RiffProps extends GameActions { riff: Riff; speed: number; passMark?: number; onFinish?: (r: GameResult) => void }
export function RiffGame({ riff, speed, passMark, onFinish, ...actions }: RiffProps) {
  const chart = useMemo(() => chartFromRiff(riff, riff.bpm), [riff]);
  return <RockGame chart={chart} speed={speed} passMark={passMark} onFinish={onFinish} historyId={riff.id} {...actions} />;
}
