// A quick check on a few chords you already know: one clean strum of each.
import { useCallback, useEffect, useRef, useState } from 'react';
import { shapeFor } from '../music/chords';
import { ChordDiagram } from '../components/ChordDiagram';
import { ChordCoach } from '../components/ChordCoach';
import { Icon } from '../components/Icon';
import type { StringState } from '../audio/chordCheck';
import { back } from '../nav';
import { useProgress } from '../progress';

export function WarmupPage({ names, onDone }: { names: string[]; onDone?: () => void }) {
  const [p] = useProgress();
  const chords = names.map(n => shapeFor(n, [...names, ...Object.keys(p.learned)])).filter(c => !!c);
  const [i, setI] = useState(0);
  const [heard, setHeard] = useState<StringState[]>();
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []); // left already: don't go back a second time
  const next = useCallback(() => { timer.current = window.setTimeout(() => {
    if (i < chords.length - 1) setI(i + 1); else if (onDone) onDone(); else back('today');
  }, 900); }, [i, chords.length, onDone]);
  const c = chords[i];
  if (!c) return <div className="page narrow"><p>No chords to warm up yet.</p></div>;
  return (
    <div className="page narrow">
      <button className="back" onClick={() => back('today')}><Icon name="back" /> Back</button>
      <h1>Warm up</h1>
      <div className="dots">{chords.map((_, k) => <span key={k} className={k <= i ? 'on' : ''} />)}</div>
      <div className="card center"><ChordDiagram chord={c} width={210} heard={heard} /></div>
      <ChordCoach chord={c} times={1} onDone={next} onStrings={setHeard} />
    </div>
  );
}
