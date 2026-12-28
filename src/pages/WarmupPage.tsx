// A quick check on a few chords you already know: one clean strum of each.
import { useCallback, useState } from 'react';
import { getChord } from '../music/chords';
import { ChordDiagram } from '../components/ChordDiagram';
import { ChordCoach } from '../components/ChordCoach';
import { Icon } from '../components/Icon';
import { back } from '../nav';

export function WarmupPage({ names, onDone }: { names: string[]; onDone?: () => void }) {
  const chords = names.map(getChord).filter(c => !!c);
  const [i, setI] = useState(0);
  const next = useCallback(() => window.setTimeout(() => {
    if (i < chords.length - 1) setI(i + 1); else if (onDone) onDone(); else back('today');
  }, 900), [i, chords.length, onDone]);
  const c = chords[i];
  if (!c) return <div className="page narrow"><p>No chords to warm up yet.</p></div>;
  return (
    <div className="page narrow">
      <button className="back" onClick={() => back('today')}><Icon name="back" /> Back</button>
      <h1>Warm up</h1>
      <div className="dots">{chords.map((_, k) => <span key={k} className={k <= i ? 'on' : ''} />)}</div>
      <div className="card center"><ChordDiagram chord={c} width={210} /></div>
      <ChordCoach chord={c} times={1} onDone={next} />
    </div>
  );
}
