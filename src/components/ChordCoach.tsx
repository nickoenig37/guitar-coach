// Listens to one chord at a time and says, in plain words, what to fix. Used everywhere a chord is checked.
import { useEffect, useRef, useState } from 'react';
import type { Chord } from '../music/chords';
import { getCtx, strumChord } from '../audio/engine';
import { useListener } from '../audio/useListener';
import { diagnose, type StringState } from '../audio/chordCheck';
import { LEARNED_AFTER, updateProgress } from '../progress';
import { adviceFor } from './advice';
import { Icon } from './Icon';
import { LevelMeter } from './Listening';
import { StringCheck } from './StringCheck';

let micUsed = false; // once the mic has been on, the next screens start listening by themselves
const EXAMPLE_LASTS = 2.8; // seconds the "Hear it" chord can be heard for

interface Props {
  chord: Chord;
  times?: number;
  onDone?: () => void;
  /** What each string did in the last strum (undefined: nothing to show), for colouring the picture. */
  onStrings?: (s: StringState[] | undefined) => void;
  /** Opens the string-by-string check somewhere else. Without it, it opens in place. */
  onStringCheck?: () => void;
}

export function ChordCoach({ chord, times = LEARNED_AFTER, onDone, onStrings, onStringCheck }: Props) {
  const { listening, start, stop, strum, level, error } = useListener('chord');
  const deafUntil = useRef(0); // (audio clock) don't judge the app's own example sound
  // (kept together with the chord, so one chord's strums can never count for the next)
  const [tally, setTally] = useState({ chord: chord.name, n: 0 });
  const hits = tally.chord === chord.name ? tally.n : 0;
  const finished = useRef(false);
  const [say, setSay] = useState<{ tone: '' | 'good' | 'try'; text: string; pick?: boolean }>({ tone: '', text: '' });
  const [tries, setTries] = useState(0); // strums in a row that weren't right
  const [picking, setPicking] = useState(false);
  const judged = useRef<unknown>(null);

  useEffect(() => { if (micUsed) void start(); }, [start]);
  useEffect(() => { if (listening) micUsed = true; }, [listening]);
  useEffect(() => {
    finished.current = false;
    setSay({ tone: '', text: '' }); setTries(0); onStrings?.(undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chord]);

  // One verdict per strum
  useEffect(() => {
    if (!strum || judged.current === strum) return;
    judged.current = strum;
    if (strum.at < deafUntil.current) return;
    const d = diagnose(strum, chord), advice = adviceFor(d, chord);
    if (!advice) return;
    const sure = d.heard === 'right' || d.heard === 'close';
    onStrings?.(sure ? d.strings : undefined);
    if (d.heard === 'right') {
      setTries(0);
      setTally(t => ({ chord: chord.name, n: t.chord === chord.name ? t.n + 1 : 1 }));
      updateProgress(p => ({ ...p, learned: { ...p.learned, [chord.name]: (p.learned[chord.name] ?? 0) + 1 } }));
      setSay({ tone: 'good', text: advice.text });
    } else {
      if (d.heard !== 'unclear') setTries(n => n + 1); // (someone talking is "unclear" too: that isn't a failed try)
      setSay({ tone: 'try', ...advice });
    }
  }, [strum, chord, onStrings]);
  useEffect(() => {
    if (hits >= times && !finished.current) { finished.current = true; onDone?.(); }
  }, [hits, times, onDone]);

  const checkStrings = () => {
    if (onStringCheck) { onStringCheck(); return; }
    stop(); onStrings?.(undefined); setPicking(true);
  };
  if (picking) return (
    <div className="coach">
      <StringCheck chord={chord} />
      <button className="btn" onClick={() => { setPicking(false); setTries(0); setSay({ tone: '', text: '' }); void start(); }}>Back to strumming {chord.name}</button>
    </div>
  );

  const stuck = tries >= 2;
  const text = say.tone === 'good' ? hits >= times ? `You've got ${chord.name}!` : `${say.text} Let it fade, then strum again.` : say.text;
  return (
    <div className="coach">
      {times > 1 && <div className="hits" aria-label={`${Math.min(hits, times)} of ${times} clean strums`}>
        {Array.from({ length: times }, (_, i) => <span key={i} className={i < hits ? 'on' : ''}>{i < hits && <Icon name="check" size={18} />}</span>)}
      </div>}
      <p className={'verdict ' + say.tone} aria-live="polite">
        {!listening ? times === 1 ? `Strum ${chord.name} and I'll check it.` : `Strum ${chord.name} ${times} times and I'll check it.` : text || `Listening… strum ${chord.name}.`}
      </p>
      {listening && <LevelMeter level={level} />}
      {listening && (stuck || say.pick) && say.tone === 'try' && (
        <button className={'btn' + (stuck ? ' btn-primary' : '')} onClick={checkStrings}>Pick the strings one at a time</button>
      )}
      <div className="btn-row center-row">
        {!listening && <button className="btn btn-primary" onClick={() => void start()}><Icon name="mic" /> Turn on microphone</button>}
        <button className="btn" onClick={() => { deafUntil.current = getCtx().currentTime + EXAMPLE_LASTS; strumChord(chord); }}><Icon name="speaker" /> Hear it</button>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  );
}
