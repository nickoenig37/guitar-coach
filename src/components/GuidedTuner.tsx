// Tunes the guitar one string at a time, thickest first, and ticks each one off.
import { useEffect, useRef, useState } from 'react';
import { useListener } from '../audio/useListener';
import { NOTE_NAMES, OPEN_MIDI, STRING_NAMES } from '../music/chords';
import { playNote } from '../audio/engine';
import { markDone } from '../progress';
import { Icon } from './Icon';

const WHICH = ['thickest string', '2nd thickest string', '3rd thickest string', '3rd thinnest string', '2nd thinnest string', 'thinnest string'];
const FLATS: Record<string, string> = { 'C#': 'Db', 'D#': 'Eb', 'F#': 'Gb', 'G#': 'Ab', 'A#': 'Bb' };
const IN_TUNE = 7; // cents: closer than most ears can tell

export function GuidedTuner({ shift = [0, 0, 0, 0, 0, 0], onDone }: { shift?: number[]; onDone?: () => void }) {
  const listener = useListener('pitch');
  const { listening, start, stop, pitch, level, error } = listener;
  const [at, setAt] = useState(0);
  const [ok, setOk] = useState<boolean[]>(() => new Array(6).fill(false));
  const [cents, setCents] = useState<number | null>(null);
  const [other, setOther] = useState<number | null>(null); // they plucked a different string
  const recent = useRef<number[]>([]);
  const good = useRef(0);
  const quietTimer = useRef<number | null>(null);
  const deafUntil = useRef(0);
  const target = OPEN_MIDI[at] + shift[at];
  const all = ok.every(Boolean);
  const label = (i: number) => {
    if (!shift[i]) return STRING_NAMES[i].toUpperCase();
    const n = NOTE_NAMES[((OPEN_MIDI[i] + shift[i]) % 12 + 12) % 12];
    return FLATS[n] ?? n;
  };

  const go = (i: number) => { setAt(i); setCents(null); setOther(null); recent.current = []; good.current = 0; };

  useEffect(() => {
    if (!pitch || performance.now() < deafUntil.current) return;
    if (quietTimer.current) window.clearTimeout(quietTimer.current);
    quietTimer.current = window.setTimeout(() => { setCents(null); setOther(null); recent.current = []; }, 1500);
    const midi = 69 + 12 * Math.log2(pitch / 440);
    recent.current = [...recent.current.slice(-4), midi];
    const sorted = [...recent.current].sort((a, b) => a - b);
    const m = sorted[Math.floor(sorted.length / 2)];
    const c = Math.round((m - target) * 100);
    // Far from this string but right on another one: they picked the wrong string
    const near = OPEN_MIDI.findIndex((o, i) => i !== at && Math.abs(m - o - shift[i]) < 0.6);
    if (Math.abs(c) > 250 && near >= 0) { setOther(near); setCents(null); good.current = 0; return; }
    setOther(null);
    setCents(c);
    good.current = Math.abs(c) <= IN_TUNE ? good.current + 1 : 0;
    if (good.current >= 8 && !ok[at]) {
      const next = ok.map((v, i) => v || i === at);
      setOk(next);
      const rest = next.findIndex(v => !v);
      if (rest === -1) { markDone('tune'); stop(); onDone?.(); }
      else window.setTimeout(() => go(next.findIndex((v, i) => !v && i > at) >= 0 ? next.findIndex((v, i) => !v && i > at) : rest), 650);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pitch, listener.chroma, level]);
  useEffect(() => () => { if (quietTimer.current) window.clearTimeout(quietTimer.current); }, []);

  const hit = cents !== null && Math.abs(cents) <= IN_TUNE;
  const pos = cents === null ? 50 : 50 + Math.max(-46, Math.min(46, cents * 0.9));
  let title = `Pluck the ${WHICH[at]}`, hint = 'Let it ring.';
  if (ok[at] || hit) { title = 'In tune!'; hint = ok[at] ? '' : 'Hold it there…'; }
  else if (other !== null) { title = `That's the ${label(other)} string`; hint = `I'm waiting for the ${WHICH[at]}.`; }
  else if (cents !== null) {
    const far = Math.abs(cents) > 60 ? 'Quite a bit ' : Math.abs(cents) < 18 ? 'A tiny bit ' : '';
    title = cents < 0 ? 'Too low: tighten it' : 'Too high: loosen it';
    hint = `${far}${cents < 0 ? 'tighter' : 'looser'}. Turn the peg slowly while it rings.`.replace(/^./, c => c.toUpperCase());
  }

  if (all) {
    return (
      <div className="card tuner good">
        <Icon name="check" size={56} />
        <h2>All six strings are in tune</h2>
        <button className="btn" onClick={() => { setOk(new Array(6).fill(false)); go(0); void start(); }}><Icon name="refresh" /> Check again</button>
      </div>
    );
  }
  return (
    <div>
      <div className="string-ticks" role="group" aria-label="Strings">
        {OPEN_MIDI.map((_, i) => (
          <button key={i} className={(i === at ? 'cur ' : '') + (ok[i] ? 'ok' : '')} aria-label={`${WHICH[i]}, ${label(i)}${ok[i] ? ', in tune' : ''}`} aria-current={i === at} onClick={() => go(i)}>
            {ok[i] ? <Icon name="check" size={20} /> : label(i)}
          </button>
        ))}
      </div>
      <div className={'card tuner' + (hit || ok[at] ? ' good' : '')}>
        <div className="tuner-note">{label(at)}</div>
        <div className="tune-bar" aria-hidden="true">
          <span className="zone" />
          <span className={'needle' + (cents === null ? ' off' : '')} style={{ left: `${pos}%` }} />
        </div>
        <div className="tune-ends" aria-hidden="true"><span>too low</span><span>too high</span></div>
        <p className="tuner-advice" aria-live="polite">{listening ? title : 'Ready when you are'}</p>
        <p className="muted">{listening ? hint : `I'll listen to one string at a time, starting with the ${WHICH[at]}.`}</p>
        <div className="btn-row center-row">
          {!listening && <button className="btn btn-primary" onClick={() => void start()}><Icon name="mic" /> Start tuning</button>}
          <button className="btn" onClick={() => { deafUntil.current = performance.now() + 2500; setCents(null); playNote(OPEN_MIDI[at] + shift[at], 0, 0.6); }}><Icon name="speaker" /> Hear this string</button>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
      </div>
    </div>
  );
}
