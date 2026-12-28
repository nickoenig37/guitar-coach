// Ear trainer: the app strums a chord, you guess which one. No microphone needed.
import { Icon } from '../components/Icon';
import { useState } from 'react';
import { strumChord, getCtx } from '../audio/engine';
import { getChord } from '../music/chords';
import { updateProgress } from '../progress';

interface Level { id: string; title: string; blurb: string; choices: string[]; answer?: (chord: string) => string }
const LEVELS: Level[] = [
  { id: 'mm', title: 'Happy or sad?', blurb: 'Major chords sound happy, minor chords sound sad. Which is it?',
    choices: ['G', 'C', 'D', 'A', 'E', 'Em', 'Am', 'Dm'], answer: c => (c.endsWith('m') ? 'Minor (sad)' : 'Major (happy)') },
  { id: 'gcd', title: 'G, C or D', blurb: 'The three chords of a thousand country songs.', choices: ['G', 'C', 'D'] },
  { id: 'em-am', title: 'Em, Am, G or C', blurb: 'Mixing happy and sad chords.', choices: ['Em', 'Am', 'G', 'C'] },
  { id: 'dae', title: 'D, A or E', blurb: 'The bright, twangy chords of 90s country.', choices: ['D', 'A', 'E'] },
  { id: 'sev', title: 'Plain or 7th?', blurb: 'A 7th chord sounds bluesy, like it wants to go somewhere. G or G7? D or D7?',
    choices: ['G', 'G7', 'D', 'D7', 'A', 'A7', 'E', 'E7'], answer: c => (c.endsWith('7') ? '7th (bluesy)' : 'Plain') },
];
const BEST = 'gc.ear.best';

function readBest(): Record<string, number> {
  try { return JSON.parse(localStorage.getItem(BEST) ?? '{}'); } catch { return {}; }
}

export function EarTab() {
  const [lv, setLv] = useState(LEVELS[0]);
  const [chord, setChord] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [score, setScore] = useState({ right: 0, total: 0, streak: 0 });
  const [best, setBest] = useState(readBest);
  const usable = lv.choices.filter(c => getChord(c));
  const options = lv.answer ? [...new Set(usable.map(lv.answer))] : usable;
  const correct = chord ? (lv.answer ? lv.answer(chord) : chord) : null;

  const play = (name: string) => {
    getCtx();
    const c = getChord(name);
    if (!c) return;
    const t = getCtx().currentTime + 0.05;
    strumChord(c, 'down', t, 0.4, 0.035);
    strumChord(c, 'down', t + 0.9, 0.3, 0.02);
  };
  const next = () => {
    let n = chord;
    while (n === chord) n = usable[Math.floor(Math.random() * usable.length)];
    setChord(n);
    setPicked(null);
    play(n!);
  };
  const guess = (o: string) => {
    if (!chord || picked) return;
    setPicked(o);
    const ok = o === correct;
    const streak = ok ? score.streak + 1 : 0;
    setScore(s => ({ right: s.right + (ok ? 1 : 0), total: s.total + 1, streak }));
    if (streak > (best[lv.id] ?? 0)) {
      const b = { ...best, [lv.id]: streak };
      setBest(b);
      localStorage.setItem(BEST, JSON.stringify(b));
      updateProgress(p => ({ ...p, earBest: Math.max(p.earBest ?? 0, streak) }));
    }
  };
  const pickLevel = (l: Level) => { setLv(l); setChord(null); setPicked(null); setScore({ right: 0, total: 0, streak: 0 }); };

  return (
    <div className="ear">
      <div className="part-chips">
        {LEVELS.map(l => <button key={l.id} className={'chip-btn' + (lv.id === l.id ? ' on' : '')} onClick={() => pickLevel(l)}>{l.title}</button>)}
      </div>
      <div className="card ear-card">
        <p className="muted">{lv.blurb}</p>
        <div className="ear-score">
          <span>{score.right} of {score.total} right</span>
          <span>Streak {score.streak}</span>
          <span>Best {best[lv.id] ?? 0}</span>
        </div>
        {!chord ? (
          <button className="btn btn-primary btn-big" onClick={next}><Icon name="ear" /> Play a mystery chord</button>
        ) : (
          <>
            <div className="btn-row center-row">
              <button className="btn" onClick={() => play(chord)}><Icon name="refresh" /> Hear it again</button>
            </div>
            <div className="ear-options">
              {options.map(o => (
                <button key={o} className={'ear-opt' + (picked && o === correct ? ' right' : '') + (picked === o && o !== correct ? ' wrong' : '')} onClick={() => guess(o)}>{o}</button>
              ))}
            </div>
            {picked && (
              <div className="ear-result">
                <p className="big">{picked === correct ? 'Yes!' : `Not quite. It was ${chord}.`}</p>
                {picked !== correct && !lv.answer && <button className="btn" onClick={() => play(picked)}>Hear {picked} to compare</button>}
                {picked !== correct && lv.answer && <p className="muted small">That was {chord}: {correct}.</p>}
                <button className="btn btn-primary" onClick={next}>Next ▶</button>
              </div>
            )}
          </>
        )}
      </div>
      <p className="muted small">Why bother? Recognising chords by ear is how people figure out songs without looking them up. Get a streak of 10 and you've really got it.</p>
    </div>
  );
}
