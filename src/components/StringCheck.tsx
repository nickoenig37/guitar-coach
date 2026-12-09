import { useEffect, useRef, useState } from 'react';
import { NOTE_NAMES, OPEN_MIDI, STRING_NAMES, type Chord } from '../music/chords';
import { useListener } from '../audio/useListener';
import { getCtx, playNote } from '../audio/engine';
import { LevelMeter, MicButton } from './Listening';

type Verdict = 'ok' | 'open' | 'fret' | 'wrong' | 'muted';
const STRING_FULL = ['6th (low E)', '5th (A)', '4th (D)', '3rd (G)', '2nd (B)', '1st (high e)'];

/**
 * Pick the strings of a chord one at a time; the app listens to each note and says whether it's right,
 * and if not, what probably went wrong (finger not pressing, wrong fret, muted string).
 */
export function StringCheck({ chord }: { chord: Chord }) {
  const strings = chord.frets.map((f, i) => (f >= 0 ? i : -1)).filter(i => i >= 0);
  const [pos, setPos] = useState(0);
  const [results, setResults] = useState<Record<number, Verdict>>({});
  const [message, setMessage] = useState('');
  const listener = useListener('pitch');
  const hist = useRef<number[]>([]);
  const prevMidi = useRef<number | null>(null);
  const loudSince = useRef<number | null>(null);
  const settleUntil = useRef(0);
  const s = strings[pos];
  const expected = s !== undefined ? OPEN_MIDI[s] + chord.frets[s] : 0;

  const accept = (v: Verdict, msg: string) => {
    setResults(r => ({ ...r, [s]: v }));
    setMessage(msg);
    if (v === 'ok') {
      prevMidi.current = expected;
      settleUntil.current = performance.now() + 500;
      hist.current = [];
      if (pos < strings.length - 1) window.setTimeout(() => setPos(p => p + 1), 500);
    }
  };

  useEffect(() => {
    if (!listener.listening || s === undefined || performance.now() < settleUntil.current) return;
    const now = performance.now();
    // loud but no clear pitch for a while → muted / buzzing
    if (listener.level > 0.15 && !listener.pitch) {
      if (loudSince.current === null) loudSince.current = now;
      else if (now - loudSince.current > 600 && results[s] !== 'ok') {
        loudSince.current = null;
        accept('muted', `The ${STRING_FULL[s]} string sounds muted or buzzy. Press closer to the fret, and make sure no other finger is touching it.`);
      }
    } else loudSince.current = null;
    if (!listener.pitch) return;
    const midi = 69 + 12 * Math.log2(listener.pitch / 440);
    // ignore the previous string still ringing
    if (prevMidi.current !== null && Math.abs(midi - prevMidi.current) < 0.4) return;
    hist.current = [...hist.current.slice(-3), midi];
    if (hist.current.length < 3) return;
    const spread = Math.max(...hist.current) - Math.min(...hist.current);
    if (spread > 0.4) return; // not stable yet
    const m = hist.current.reduce((a, b) => a + b, 0) / hist.current.length;
    hist.current = [];
    const diff = m - expected;
    const heard = NOTE_NAMES[((Math.round(m) % 12) + 12) % 12];
    if (Math.abs(diff) < 0.5 || Math.abs(Math.abs(diff) - 12) < 0.5) {
      accept('ok', `✅ ${STRING_FULL[s]} string rings clearly.`);
    } else if (chord.frets[s] > 0 && Math.abs(m - OPEN_MIDI[s]) < 0.5) {
      accept('open', `That's the open string. Your finger isn't pressing the ${STRING_FULL[s]} string at fret ${chord.frets[s]} hard enough.`);
    } else if (Math.abs(diff) < 3.5) {
      const fret = chord.frets[s] + Math.round(diff);
      accept('fret', `Heard ${heard}: that sounds like fret ${fret} instead of fret ${chord.frets[s]} on the ${STRING_FULL[s]} string.`);
    } else {
      accept('wrong', `Heard ${heard}, expected ${NOTE_NAMES[expected % 12]}. Make sure you're picking the ${STRING_FULL[s]} string.`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listener.pitch, listener.level]);

  const restart = () => { setPos(0); setResults({}); setMessage(''); prevMidi.current = null; hist.current = []; };
  const allOk = strings.every(i => results[i] === 'ok');

  return (
    <div>
      <p className="muted small">Hold the chord shape and pick <b>one string at a time</b>, starting from the highlighted one. The app tells you which strings ring clearly and which don't.</p>
      <div className="string-row">
        {STRING_NAMES.map((n, i) => {
          const f = chord.frets[i];
          const r = results[i];
          return (
            <button key={i} disabled={f < 0}
              className={'string-cell' + (i === s ? ' cur' : '') + (r ? ' ' + (r === 'ok' ? 'ok' : 'bad') : '') + (f < 0 ? ' skip' : '')}
              onClick={() => { if (f >= 0) { setPos(strings.indexOf(i)); prevMidi.current = null; playNote(OPEN_MIDI[i] + f, getCtx().currentTime, 0.6); } }}>
              <b>{n}</b>
              <small>{f < 0 ? 'skip' : f === 0 ? 'open' : `fret ${f}`}</small>
              <span>{r === 'ok' ? '✓' : r ? '✗' : f < 0 ? '✕' : '·'}</span>
            </button>
          );
        })}
      </div>
      <MicButton {...listener} />
      {listener.listening && <LevelMeter level={listener.level} />}
      {listener.listening && !message && s !== undefined && <p className="verdict">Pick the {STRING_FULL[s]} string…</p>}
      {message && <p className={'verdict ' + (message.startsWith('✅') ? 'good' : 'try')}>{message}</p>}
      {allOk && <p className="verdict good">🎉 Every string rings clean!</p>}
      <div className="btn-row"><button className="btn" onClick={restart}>⟲ Start over</button></div>
      <p className="muted small">Tap a string above to hear how it should sound and to check that string again.</p>
    </div>
  );
}
