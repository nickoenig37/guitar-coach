import { useState } from 'react';
import { LESSONS } from '../lessons';
import { Icon } from '../components/Icon';
import { back } from '../nav';
import { markDone } from '../progress';

export function LessonPage({ id, onDone }: { id: string; onDone?: () => void }) {
  const l = LESSONS.find(x => x.id === id) ?? LESSONS[0];
  const [i, setI] = useState(0);
  const c = l.cards[i], last = i === l.cards.length - 1;
  return (
    <div className="page narrow">
      <button className="back" onClick={() => (i ? setI(i - 1) : back('learn'))}><Icon name="back" /> Back</button>
      <div className="dots" aria-label={`Card ${i + 1} of ${l.cards.length}`}>{l.cards.map((_, k) => <span key={k} className={k <= i ? 'on' : ''} />)}</div>
      <div className="card lesson" key={i}>
        {c.art && <div className="lesson-art">{c.art}</div>}
        <h2>{c.title}</h2>
        <p>{c.body}</p>
      </div>
      <button className="btn btn-primary btn-wide" onClick={() => {
        if (!last) { setI(i + 1); return; }
        markDone('lesson:' + l.id);
        if (onDone) onDone(); else back('learn');
      }}>{last ? 'Got it' : 'Next'}</button>
    </div>
  );
}
