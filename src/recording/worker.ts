import { analyse, type SongFacts } from './analyse';

self.onmessage = (e: MessageEvent<{ x: Float32Array; rate: number; song: SongFacts; nudge: number }>) => {
  const { x, rate, song, nudge } = e.data;
  self.postMessage(analyse(x, rate, song, nudge));
};
