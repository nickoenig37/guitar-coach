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
const LEAVES = 12; // once in tune, it takes this much to say it isn't: a ringing string always wavers a little
const LOOK_BACK = 330; // ms of readings the needle is based on
const TURN_AFTER = 400; // ms the string has to be on the other side before the advice changes direction
type Side = 'low' | 'ok' | 'high';

export function GuidedTuner({ shift = [0, 0, 0, 0, 0, 0], onDone }: { shift?: number[]; onDone?: () => void }) {
  const [at, setAt] = useState(0);
  const target = OPEN_MIDI[at] + shift[at];
  const listener = useListener('pitch', undefined, undefined, 440 * 2 ** ((target - 69) / 12));
  const { listening, start, stop, pitch, level, error } = listener;
  const [ok, setOk] = useState<boolean[]>(() => new Array(6).fill(false));
  const [cents, setCents] = useState<number | null>(null);
  const [other, setOther] = useState<number | null>(null); // they plucked a different string
  const [side, setSide] = useState<Side | null>(null); // what the advice says
  const turning = useRef<{ to: Side; since: number } | null>(null);
  const recent = useRef<{ t: number; midi: number }[]>([]);
  const quietTimer = useRef<number | null>(null);
  const deafUntil = useRef(0);
  const all = ok.every(Boolean);
  const label = (i: number) => {
    if (!shift[i]) return STRING_NAMES[i].toUpperCase();
    const n = NOTE_NAMES[((OPEN_MIDI[i] + shift[i]) % 12 + 12) % 12];
    return FLATS[n] ?? n;
  };

  const forget = () => { setCents(null); setOther(null); setSide(null); recent.current = []; turning.current = null; };
  const go = (i: number) => { setAt(i); forget(); };

  useEffect(() => {
    const now = performance.now();
    if (!pitch || now < deafUntil.current) return;
    if (quietTimer.current) window.clearTimeout(quietTimer.current);
    quietTimer.current = window.setTimeout(forget, 1500);
    recent.current = [...recent.current.filter(r => now - r.t < LOOK_BACK), { t: now, midi: 69 + 12 * Math.log2(pitch / 440) }];
    const sorted = recent.current.map(r => r.midi).sort((x, y) => x - y);
    if (sorted.length < 3) return; // one odd reading says nothing
    const m = sorted[Math.floor(sorted.length / 2)];
    const c = Math.round((m - target) * 100);
    // Far from this string but right on another one: they picked the wrong string
    const near = OPEN_MIDI.findIndex((o, i) => i !== at && Math.abs(m - o - shift[i]) < 0.6);
    if (Math.abs(c) > 250 && near >= 0) { setOther(near); setCents(null); setSide(null); return; }
    setOther(null);
    setCents(c);
    const seen: Side = Math.abs(c) <= (side === 'ok' ? LEAVES : IN_TUNE) ? 'ok' : c < 0 ? 'low' : 'high';
    if (seen === side) turning.current = null;
    else if (side === null || seen === 'ok') { turning.current = null; setSide(seen); }
    else if (turning.current?.to !== seen) turning.current = { to: seen, since: now };
    else if (now - turning.current.since > TURN_AFTER) { turning.current = null; setSide(seen); }
    // Ticked off when nearly all of the last third of a second was right
    const right = recent.current.filter(r => Math.abs(r.midi - target) * 100 <= IN_TUNE + 1).length;
    if (now - recent.current[0].t > 220 && right >= 4 && right >= 0.8 * recent.current.length && !ok[at]) {
      const next = ok.map((v, i) => v || i === at);
      setOk(next);
      const rest = next.findIndex(v => !v);
      if (rest === -1) { markDone('tune'); stop(); onDone?.(); }
      else window.setTimeout(() => go(next.findIndex((v, i) => !v && i > at) >= 0 ? next.findIndex((v, i) => !v && i > at) : rest), 650);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pitch, listener.chroma, level]);
  useEffect(() => () => { if (quietTimer.current) window.clearTimeout(quietTimer.current); }, []);

  const hit = cents !== null && side === 'ok';
  const pos = cents === null ? 50 : 50 + Math.max(-46, Math.min(46, cents * 0.9));
  let title = `Pluck the ${WHICH[at]}`, hint = 'Let it ring.';
  if (ok[at] || hit) { title = 'In tune!'; hint = ok[at] ? '' : 'Hold it there…'; }
  else if (other !== null) { title = `That's the ${label(other)} string`; hint = `I'm waiting for the ${WHICH[at]}.`; }
  else if (cents !== null && side) {
    const far = Math.abs(cents) > 60 ? 'Quite a bit ' : Math.abs(cents) < 18 ? 'A tiny bit ' : '';
    title = side === 'low' ? 'Too low: tighten it' : 'Too high: loosen it';
    hint = `${far}${side === 'low' ? 'tighter' : 'looser'}. Turn the peg slowly while it rings.`.replace(/^./, c => c.toUpperCase());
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
