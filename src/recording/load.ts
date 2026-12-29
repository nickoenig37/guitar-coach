import { getCtx } from '../audio/engine';
import { EASY_SWAPS, type Song } from '../music/songs';
import type { RecordingMap } from './analyse';
import { factsOf } from './facts';

const MAX_MB = 80, MAX_MINUTES = 12;

/** The sound in a file the player picked. Throws a message meant for the player. */
export async function decode(file: Blob): Promise<AudioBuffer> {
  if (file.size > MAX_MB * 1e6) throw new Error("That file is very big. Try an MP3 or M4A of just this song.");
  let buf: AudioBuffer;
  try { buf = await getCtx().decodeAudioData(await file.arrayBuffer()); }
  catch { throw new Error("I can't open that file. Songs downloaded with an Apple Music or Spotify subscription are locked to their own app. A song you bought, or an MP3, M4A or WAV file, works."); }
  if (buf.duration > MAX_MINUTES * 60) throw new Error('That recording is very long. Pick a file with just this song.');
  if (buf.duration < 15) throw new Error('That recording is only a few seconds long. Pick the whole song.');
  return buf;
}

/** Find the beats and chords, off the main thread. */
export function listen(buf: AudioBuffer, song: Song, nudge: number): Promise<RecordingMap | null> {
  const a = buf.getChannelData(0), b = buf.numberOfChannels > 1 ? buf.getChannelData(1) : a, x = new Float32Array(a.length);
  for (let i = 0; i < x.length; i++) x[i] = (a[i] + b[i]) / 2;
  const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  return new Promise<RecordingMap | null>((ok, no) => {
    w.onmessage = e => ok(e.data as RecordingMap | null);
    w.onerror = () => no(new Error('Something went wrong while listening to that file.'));
    w.postMessage({ x, rate: buf.sampleRate, song: factsOf(song), nudge }, [x.buffer]);
  }).finally(() => w.terminate());
}

/** The map with the song's chords as they are now (easy versions switched on or off), or null if the song has changed. */
export function mapFor(map: RecordingMap, song: Song): RecordingMap | null {
  const has = new Set(song.steps.map(s => s.chord));
  const back = Object.fromEntries(Object.entries(EASY_SWAPS).map(([a, b]) => [b, a]));
  const chords = map.chords.map(c => (c === null || has.has(c) ? c : [EASY_SWAPS[c], back[c]].find(o => o && has.has(o))));
  return chords.every(c => c !== undefined) ? { ...map, chords: chords as (string | null)[] } : null;
}
