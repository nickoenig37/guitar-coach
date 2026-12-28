import { useEffect, useRef, useState } from 'react';
import { CHORDS, COUNTRY_G, STRING_NAMES, chordMidiNotes, getChord, type Chord } from '../music/chords';
import { CapoCalc } from '../components/CapoCalc';
import { ChordDiagram, FingerLegend, FINGER_NAMES } from '../components/ChordDiagram';
import { getCtx, playNote, strumChord } from '../audio/engine';
import { useHeld, useListener } from '../audio/useListener';
import { matchesTarget } from '../audio/detect';
import { LevelMeter, MicButton, NoteBars } from '../components/Listening';
import { LEARNED_AFTER, useProgress } from '../progress';
import { StringCheck } from '../components/StringCheck';

const LEVEL_NAMES = { 1: 'Start here', 2: 'Next steps', 3: 'Challenge' } as const;

export function ChordsPage({ initial }: { initial?: string }) {
  const [selected, setSelected] = useState<string | null>(initial ?? null);
  const [progress] = useProgress();
  const chord = selected ? getChord(selected) : undefined;
  if (chord) return <ChordDetail chord={chord} onBack={() => setSelected(null)} />;
  return (
    <div className="page">
      <h1>Chord library</h1>
      <p className="muted">Tap a chord to see how to play it, hear it, and let the app check you're playing it right.</p>
      {([1, 2, 3] as const).map(level => (
        <section key={level}>
          <h2>{LEVEL_NAMES[level]}</h2>
          <div className="chord-grid">
            {CHORDS.filter(c => c.level === level).map(c => {
              const n = progress.learned[c.name] ?? 0;
              return (
                <button key={c.name} className="chord-card" onClick={() => setSelected(c.name)}>
                  <ChordDiagram chord={c} width={110} showStringNames={false} />
                  <span className="cc-name">{c.fullName}</span>
                  {n >= LEARNED_AFTER && <span className="badge">✓ Learned</span>}
                </button>
              );
            })}
          </div>
        </section>
      ))}
      <CapoCalc />
    </div>
  );
}

function ChordDetail({ chord, onBack }: { chord: Chord; onBack: () => void }) {
  const [, update] = useProgress();
  const listener = useListener('chord');
  const correct = listener.listening && matchesTarget(listener.scores, chord.name, listener.notes);
  const held = useHeld(correct, 600);
  const [successes, setSuccesses] = useState(0);
  const [checkMode, setCheckMode] = useState<'chord' | 'strings'>('chord');
  const counted = useRef(false);

  useEffect(() => {
    if (held && !counted.current) {
      counted.current = true;
      setSuccesses(s => s + 1);
      update(p => ({ ...p, learned: { ...p.learned, [chord.name]: (p.learned[chord.name] ?? 0) + 1 } }));
    }
    if (!listener.scores.length) counted.current = false; // let the strings go quiet, then strum again
  }, [held, listener.scores.length, chord.name, update]);

  const arpeggio = () => {
    const t = getCtx().currentTime;
    chordMidiNotes(chord).forEach((m, i) => playNote(m, t + i * 0.35, 0.5));
  };
  const heard = listener.scores[0]?.name;

  return (
    <div className="page">
      <button className="back" onClick={onBack}>‹ All chords</button>
      <div className="detail">
        <div className="detail-diagram">
          <ChordDiagram chord={chord} width={240} />
          <FingerLegend />
        </div>
        <div className="detail-info">
          <h1>{chord.fullName}</h1>
          <p className="tip">💡 {chord.tip}</p>
          <ol className="steps">
            {chord.frets.map((f, s) => f > 0 && (!chord.barre || chord.fingers[s] !== 1 || s === chord.barre.fromString) ? (
              <li key={s}>
                <b>{FINGER_NAMES[chord.fingers[s]]} finger</b>{' '}
                {chord.barre && chord.fingers[s] === 1 ? `lies flat across fret ${f} (barre)` : `on the ${STRING_NAMES[s]} string, fret ${f}`}
              </li>
            ) : null)}
            <li>
              Strum {chord.frets[0] < 0 ? (chord.frets[1] < 0 ? 'only the 4 thinnest strings' : 'from the A string down (skip the thickest string)') : 'all 6 strings'}
            </li>
          </ol>
          <div className="btn-row">
            <button className="btn" onClick={() => strumChord(chord)}>🔊 Hear it</button>
            <button className="btn" onClick={arpeggio}>🎵 String by string</button>
          </div>
          {chord.name === 'G' && (
            <details className="card">
              <summary>🤠 Another way: the four-finger "country" G</summary>
              <div className="alt-shape">
                <ChordDiagram chord={COUNTRY_G} width={110} showStringNames={false} />
                <p className="small">{COUNTRY_G.tip} Songs with a Cadd9 show this one. Both are a G: the app accepts either.</p>
              </div>
            </details>
          )}

          <div className="card checker">
            <h3>Check me</h3>
            <div className="tabs">
              <button className={checkMode === 'chord' ? 'on' : ''} onClick={() => { listener.stop(); setCheckMode('chord'); }}>Whole chord</button>
              <button className={checkMode === 'strings' ? 'on' : ''} onClick={() => { listener.stop(); setCheckMode('strings'); }}>String by string</button>
            </div>
            {checkMode === 'strings' ? <StringCheck chord={chord} /> : <>
            <p className="muted small">Make the shape, then strum. Each string should ring clearly.</p>
            <MicButton {...listener} />
            {listener.listening && (
              <>
                <LevelMeter level={listener.level} />
                <div className={'verdict ' + (held ? 'good' : heard ? 'try' : '')}>
                  {held ? `✅ That's ${chord.name}!` : heard ? (correct ? 'Hold it…' : `I hear something like ${heard}. Keep adjusting.`) : 'Strum when ready…'}
                </div>
                <NoteBars chroma={listener.chroma} target={chord.name} />
                <p className="muted small">Outlined notes belong to {chord.name}. If one is missing, a string may be muted. Press with your fingertips, just behind the fret.</p>
                {successes > 0 && <p className="small">Played correctly {successes}× this session</p>}
              </>
            )}
            </>}
          </div>
        </div>
      </div>
    </div>
  );
}
