// Play along with the real thing: the player's own recording of the song. The app finds the beat and the chords in
// it, and slows it down or moves its key to fit the player.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../components/Icon';
import { songTitle } from '../coach';
import { chartFromRecording } from '../game/chart';
import { RockGame } from '../game/RockGame';
import type { Song } from '../music/songs';
import { back } from '../nav';
import { useProgress } from '../progress';
import { decode, listen, mapFor } from '../recording/load';
import { deleteRecording, getRecording, putRecording, type Saved } from '../recording/store';
import { Track } from '../recording/track';
import type { Density } from '../game/chart';
import { DensityPick } from '../components/DensityPick';

type State = { is: 'loading' } | { is: 'none' } | { is: 'listening' } | { is: 'ready'; saved: Saved; buf: AudioBuffer };

export function PlayRecording({ song, capo }: { song: Song; capo: number }) {
  const [state, setState] = useState<State>({ is: 'loading' });
  const [error, setError] = useState('');
  const [kept, setKept] = useState(true);
  const [p] = useProgress();
  const mastered = (p.songStages[song.id] ?? 0) >= 5;
  const [density, setDensity] = useState<Density>(mastered ? 'pattern' : 'beat');
  const picker = useRef<HTMLInputElement>(null);
  const job = useRef(0); // goes up with every new file, and when we leave

  const work = async (saved: Saved, buf?: AudioBuffer) => {
    const my = ++job.current;
    setError(''); setState({ is: 'listening' });
    try {
      const sound = buf ?? await decode(saved.blob);
      const old = saved.map && mapFor(saved.map, song);
      const map = old ?? await listen(sound, song, saved.nudge);
      if (my !== job.current) return;
      if (!map) throw new Error("I couldn't find a steady beat in that recording. Try another version of the song.");
      const next = { ...saved, map };
      if (!old) { const ok = await putRecording(song.id, next); if (my !== job.current) return; setKept(ok); }
      setState({ is: 'ready', saved: next, buf: sound });
    } catch (e) {
      if (my !== job.current) return;
      setError((e as Error).message); setState({ is: 'none' });
    }
  };
  useEffect(() => {
    let left = false;
    void getRecording(song.id).then(s => { if (left) return; if (s) void work(s); else setState({ is: 'none' }); });
    return () => { left = true; job.current++; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per song
  }, [song]);

  const map = state.is === 'ready' ? state.saved.map! : null, buf = state.is === 'ready' ? state.buf : null;
  // how far the recording is from what this guitar sounds like (-5..6 semitones): it moves, so your hands don't have to
  const off = map ? ((map.shift - capo + 17) % 12 + 12) % 12 - 5 : 0;
  const track = useMemo(() => (map && buf ? new Track(buf, map.beats, -off) : null), [map, buf, off]);
  useEffect(() => () => track?.stop(), [track]);
  const chart = useMemo(() => (map ? chartFromRecording(song, map, density) : null), [map, song, density]);
  const pick = () => picker.current?.click();
  const move = (halves: number) => { if (state.is === 'ready') void work({ ...state.saved, map: undefined, nudge: state.saved.nudge + halves }, state.buf); };

  return (
    <div className="page play-round">
      <button className="back" onClick={() => back('song', song.id)}><Icon name="back" /> {songTitle(song)}</button>
      <h1>Play with the recording</h1>
      <input ref={picker} type="file" accept="audio/*,.mp3,.m4a,.wav,.flac,.ogg,.aac" hidden aria-label="Choose a music file"
        onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void work({ name: f.name, blob: f, nudge: 0 }); }} />
      {error && <p className="error" role="alert">{error}</p>}
      {(state.is === 'loading' || state.is === 'listening') && <div className="card center" role="status"><p className="lead">{state.is === 'loading' ? 'One moment…' : 'Listening to the song…'}</p>{state.is === 'listening' && <p className="muted">Finding the beat and the chords. This takes a few seconds.</p>}</div>}
      {state.is === 'none' && (
        <div className="card rec-pick">
          <p className="lead">Got this song as a music file? Play along with the real thing.</p>
          <p className="muted">I find the beat and the chords in it, and you can slow it down.</p>
          <button className="btn btn-primary btn-wide" onClick={pick}><Icon name="plus" /> Choose a music file</button>
          <ul className="muted small">
            <li>Works: a song you bought, or an MP3, M4A or WAV. A backing track without guitar is best.</li>
            <li>Doesn't work: songs downloaded with an Apple Music or Spotify subscription. They're locked to those apps.</li>
            <li>The file stays on this device. It's never uploaded.</li>
          </ul>
        </div>
      )}
      {state.is === 'ready' && track && chart && map && (
        <>
          <div className="free-opts one"><DensityPick value={density} onChange={setDensity} /></div>
          <RockGame key={density} chart={chart} track={track} speed={mastered ? 1 : 0.8} historyId={song.id + ':recording'} />
          {map.sure < 0.3 && <p className="tip">These chords don't fit this recording very well. Is it the right song? It could also be a very different version.</p>}
          {off !== 0 && (
            <p className="tip">The recording is {Math.abs(off)} fret{Math.abs(off) === 1 ? '' : 's'} {off > 0 ? 'higher' : 'lower'} than your guitar, so I {off > 0 ? 'lowered' : 'raised'} it to match.
              {map.shift >= 1 && map.shift <= 7 && <> To hear it as recorded: <button className="chip-btn" onClick={() => window.dispatchEvent(new CustomEvent('gc-set-capo', { detail: map.shift }))}>I'll use a capo on fret {map.shift}</button></>}</p>
          )}
          {!kept && <p className="tip">This browser wouldn't save the file, so you'll have to pick it again next time.</p>}
          <details className="card">
            <summary>Something off with the recording?</summary>
            <p className="muted small">{state.saved.name} · {Math.round(map.bpm)} beats a minute</p>
            <p>If the strums come too early or too late, move them:</p>
            <div className="btn-row">
              <button className="chip-btn" onClick={() => move(-1)}>½ beat earlier</button>
              <button className="chip-btn" onClick={() => move(1)}>½ beat later</button>
              <button className="chip-btn" onClick={() => move(-2)}>1 beat earlier</button>
              <button className="chip-btn" onClick={() => move(2)}>1 beat later</button>
            </div>
            <p className="muted small">I work the chords out by ear, so now and then one can be wrong.</p>
            <div className="btn-row">
              <button className="chip-btn" onClick={pick}>Use another file</button>
              <button className="chip-btn" onClick={() => { job.current++; void deleteRecording(song.id); setState({ is: 'none' }); }}>Remove this one</button>
            </div>
          </details>
        </>
      )}
    </div>
  );
}
