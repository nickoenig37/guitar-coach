// Listens to one chord at a time and says, in plain words, what to fix. Used everywhere a chord is checked.
import { useEffect, useRef, useState } from 'react';
import type { Chord } from '../music/chords';
import { strumChord } from '../audio/engine';
import { useHeld, useListener } from '../audio/useListener';
import { matchesTarget } from '../audio/detect';
import { LEARNED_AFTER, updateProgress } from '../progress';
import { Icon } from './Icon';
import { LevelMeter } from './Listening';

let micUsed = false; // once the mic has been on, the next screens start listening by themselves

export function ChordCoach({ chord, times = LEARNED_AFTER, onDone }: { chord: Chord; times?: number; onDone?: () => void }) {
  const listener = useListener('chord');
  const { listening, start, scores, notes, level, error } = listener;
  const deafUntil = useRef(0); // don't score the app's own example sound
  const deaf = performance.now() < deafUntil.current;
  const correct = listening && !deaf && matchesTarget(scores, chord.name, notes);
  const held = useHeld(correct, 500);
  // (kept together with the chord, so one chord's strums can never count for the next)
  const [tally, setTally] = useState({ chord: chord.name, n: 0 });
  const hits = tally.chord === chord.name ? tally.n : 0;
  const counted = useRef(false);
  const finished = useRef(false);

  useEffect(() => { counted.current = true; finished.current = false; }, [chord.name]);
  useEffect(() => { if (micUsed) void start(); }, [start]);
  useEffect(() => { if (listening) micUsed = true; }, [listening]);

  // One success per strum: the strings have to go quiet (or be strummed again) before the next one counts
  const quiet = level < 0.08;
  const armed = useRef(0);
  useEffect(() => {
    if (quiet) counted.current = false;
    if (level > armed.current * 1.6 && level > 0.15) counted.current = false; // a fresh strum over the ringing one
    armed.current = level;
  }, [quiet, level]);
  useEffect(() => {
    if (!held || counted.current) return;
    counted.current = true;
    setTally(t => ({ chord: chord.name, n: t.chord === chord.name ? t.n + 1 : 1 }));
    updateProgress(p => ({ ...p, learned: { ...p.learned, [chord.name]: (p.learned[chord.name] ?? 0) + 1 } }));
  }, [held, level, chord.name]);
  useEffect(() => {
    if (hits >= times && !finished.current) { finished.current = true; onDone?.(); }
  }, [hits, times, onDone]);

  const muffled = useHeld(listening && !deaf && !scores.length && level > 0.2, 450);
  const heard = scores[0]?.name;
  const wrong = useHeld(listening && !deaf && !!heard && !correct, 700);
  // Keep the last advice on screen for a moment after the strings go quiet, so there's time to read it
  const [say, setSay] = useState<{ tone: '' | 'good' | 'try'; text: string }>({ tone: '', text: '' });
  useEffect(() => {
    if (held) setSay({ tone: 'good', text: hits >= times ? `You've got ${chord.name}!` : `Yes, that's ${chord.name}! Let it fade, then strum again.` });
    else if (wrong) setSay({ tone: 'try', text: `That sounded more like ${heard}. Check each finger against the picture, then strum again.` });
    else if (muffled) setSay({ tone: 'try', text: 'I heard you, but the strings sound muffled. Press with your fingertips, close to the fret.' });
  }, [held, wrong, muffled, heard, hits, times, chord.name]);
  useEffect(() => { setSay({ tone: '', text: '' }); }, [chord.name]);

  return (
    <div className="coach">
      {times > 1 && <div className="hits" aria-label={`${Math.min(hits, times)} of ${times} clean strums`}>
        {Array.from({ length: times }, (_, i) => <span key={i} className={i < hits ? 'on' : ''}>{i < hits && <Icon name="check" size={18} />}</span>)}
      </div>}
      <p className={'verdict ' + say.tone} aria-live="polite">
        {!listening ? times === 1 ? `Strum ${chord.name} and I'll check it.` : `Strum ${chord.name} ${times} times and I'll check it.` : say.text || `Listening… strum ${chord.name}.`}
      </p>
      {listening && <LevelMeter level={level} />}
      <div className="btn-row center-row">
        {!listening && <button className="btn btn-primary" onClick={() => void start()}><Icon name="mic" /> Turn on microphone</button>}
        <button className="btn" onClick={() => { deafUntil.current = performance.now() + 2600; strumChord(chord); }}><Icon name="speaker" /> Hear it</button>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  );
}
