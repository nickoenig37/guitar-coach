import { useState } from 'react';
import { CHORDS, COUNTRY_G, STRING_NAMES, chordMidiNotes, getChord, shapeFor, type Chord } from '../music/chords';
import { ChordCoach } from '../components/ChordCoach';
import { Icon } from '../components/Icon';
import { back } from '../nav';
import { ChordDiagram, FingerLegend, FINGER_NAMES } from '../components/ChordDiagram';
import { getCtx, playNote } from '../audio/engine';
import { LEARNED_AFTER, useProgress } from '../progress';
import { StringCheck } from '../components/StringCheck';
import type { StringState } from '../audio/chordCheck';

const LEVEL_NAMES = { 1: 'Start here', 2: 'Next steps', 3: 'Challenge' } as const;

export function ChordsPage({ initial, onOpen }: { initial?: string; onOpen: (name: string) => void }) {
  const [progress] = useProgress();
  const chord = initial ? getChord(initial) : undefined;
  if (chord) return <ChordDetail key={chord.name} chord={chord} />;
  return (
    <div className="page">
      <button className="back" onClick={() => back('learn')}><Icon name="back" /> Back</button>
      <h1>Chords</h1>
      <p className="muted">Tap one to learn it. I'll listen and check.</p>
      {([1, 2, 3] as const).map(level => (
        <section key={level}>
          <h2>{LEVEL_NAMES[level]}</h2>
          <div className="chord-grid">
            {CHORDS.filter(c => c.level === level).map(c => {
              const n = progress.learned[c.name] ?? 0;
              return (
                <button key={c.name} className="chord-card" onClick={() => onOpen(c.name)}>
                  <ChordDiagram chord={c} width={110} showStringNames={false} />
                  <span className="cc-name">{c.fullName}</span>
                  {n >= LEARNED_AFTER && <span className="badge" role="img" aria-label="Learned"><Icon name="check" size={16} /></span>}
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

function ChordDetail({ chord: main }: { chord: Chord }) {
  const [p] = useProgress();
  // G has two common shapes. Once they've started on Em7 or Cadd9, show the one those two change to without moving the top fingers
  const [country, setCountry] = useState(() => shapeFor(main.name, Object.keys(p.learned)) === COUNTRY_G);
  const chord = main.name === 'G' && country ? COUNTRY_G : main;
  const [strings, setStrings] = useState(false);
  const [done, setDone] = useState(false);
  const [heard, setHeard] = useState<StringState[]>();
  const arpeggio = () => {
    const t = getCtx().currentTime;
    chordMidiNotes(chord).forEach((m, i) => playNote(m, t + i * 0.35, 0.5));
  };

  return (
    <div className="page">
      <button className="back" onClick={() => back('chords')}><Icon name="back" /> Back</button>
      <h1>{main.fullName}</h1>
      {main.name === 'G' && (
        <>
          <div className="tabs" role="group" aria-label="Which G">
            <button className={country ? '' : 'on'} aria-pressed={!country} onClick={() => setCountry(false)}>Three fingers</button>
            <button className={country ? 'on' : ''} aria-pressed={country} onClick={() => setCountry(true)}>Country G</button>
          </div>
          <p className="muted small">Both are a real G and I'll accept either. The country one is quickest next to Em7 and Cadd9.</p>
        </>
      )}
      <div className="detail">
        <div className="detail-diagram">
          <ChordDiagram chord={chord} width={240} title={false} heard={strings ? undefined : heard} />
          <FingerLegend />
        </div>
        <div className="detail-info">
          <p className="tip">{chord.tip}</p>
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
          <div className="card checker">
            {strings ? <StringCheck chord={chord} /> : <ChordCoach chord={chord} onDone={() => setDone(true)} onStrings={setHeard} onStringCheck={() => setStrings(true)} />}
            {done && !strings && <p className="verdict good">Learned! Play it again another day to make it stick.</p>}
            <div className="btn-row center-row">
              <button className="link-btn" onClick={() => setStrings(v => !v)}>{strings ? 'Check the whole chord' : 'Check it string by string'}</button>
              <button className="link-btn" onClick={arpeggio}>Hear each string</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
