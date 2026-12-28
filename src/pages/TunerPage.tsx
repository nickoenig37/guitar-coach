import { useState } from 'react';
import { GuidedTuner } from '../components/GuidedTuner';
import { markDone } from '../progress';

const TUNINGS = [
  { id: 'std', name: 'Standard', shift: [0, 0, 0, 0, 0, 0], tip: 'The normal tuning. Use this one unless a song says otherwise.' },
  { id: 'half', name: 'Half step down', shift: [-1, -1, -1, -1, -1, -1], tip: 'Every string slightly lower. Matches the recording of "Whiskey Glasses". Go back to Standard for other songs.' },
  { id: 'dropd', name: 'Drop D', shift: [-2, 0, 0, 0, 0, 0], tip: 'Only the thickest string goes down, to D. For big, heavy sounds.' },
];

export function TunerPage({ onDone }: { onDone?: () => void }) {
  const [id, setId] = useState('std');
  const t = TUNINGS.find(x => x.id === id)!;
  return (
    <div className="page narrow">
      <h1>Tuner</h1>
      <GuidedTuner key={id} shift={t.shift} onDone={onDone} />
      <button className="link-btn" onClick={() => { markDone('tune'); onDone?.(); }}>My guitar is already in tune</button>
      <details className="card">
        <summary>Other tunings</summary>
        <div className="pattern-picker">
          {TUNINGS.map(x => <button key={x.id} className={'chip-btn' + (x.id === id ? ' on' : '')} aria-pressed={x.id === id} onClick={() => setId(x.id)}>{x.name}</button>)}
        </div>
        <p className="muted">{t.tip}</p>
      </details>
      <details className="card">
        <summary>Remember the string names</summary>
        <p>Thickest to thinnest: <b>E</b>ddie <b>A</b>te <b>D</b>ynamite, <b>G</b>ood <b>B</b>ye <b>E</b>ddie.</p>
      </details>
    </div>
  );
}
