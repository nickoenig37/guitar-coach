import { useEffect, useState } from 'react';
import { getChord } from '../music/chords';
import { ChordDiagram } from '../components/ChordDiagram';
import { useHeld, useListener } from '../audio/useListener';
import { matchesTarget } from '../audio/detect';
import { LevelMeter, MicButton, NoteBars } from '../components/Listening';
import { useProgress } from '../progress';
import { JamTab } from './JamTab';
import { EarTab } from './EarTab';
import { NotesTab } from './NotesTab';

export const PAIRS = [['Em', 'Am'], ['G', 'C'], ['C', 'D'], ['G', 'D'], ['Am', 'C'], ['D', 'A'], ['E', 'A'], ['Em', 'C'], ['C', 'Fmaj7'], ['G', 'Em'], ['G', 'Cadd9'], ['Cmaj7', 'G'], ['D', 'D7'], ['A', 'E']];
const DRILL_SECONDS = 60;

export type PracticeTab = 'drill' | 'free' | 'jam' | 'ear' | 'notes';
export function PracticePage({ initialPair, initialTab }: { initialPair?: string[]; initialTab?: PracticeTab }) {
  const [tab, setTab] = useState<PracticeTab>(initialTab ?? 'drill');
  return (
    <div className="page">
      <h1>Practice</h1>
      <div className="tabs">
        <button className={tab === 'drill' ? 'on' : ''} onClick={() => setTab('drill')}>⏱ Changes</button>
        <button className={tab === 'free' ? 'on' : ''} onClick={() => setTab('free')}>👂 What chord?</button>
        <button className={tab === 'jam' ? 'on' : ''} onClick={() => setTab('jam')}>🥁 Jam</button>
        <button className={tab === 'ear' ? 'on' : ''} onClick={() => setTab('ear')}>🎧 Ear</button>
        <button className={tab === 'notes' ? 'on' : ''} onClick={() => setTab('notes')}>🎼 Notes</button>
      </div>
      {tab === 'drill' ? <SwitchDrill initial={initialPair} /> : tab === 'free' ? <FreeListen /> : tab === 'jam' ? <JamTab /> : tab === 'ear' ? <EarTab /> : <NotesTab />}
    </div>
  );
}

function SwitchDrill({ initial }: { initial?: string[] }) {
  const [pair, setPair] = useState(initial ?? PAIRS[0]);
  const [running, setRunning] = useState(false);
  const [timeLeft, setTimeLeft] = useState(DRILL_SECONDS);
  const [count, setCount] = useState(0);
  const [progress, update] = useProgress();
  const listener = useListener('chord');
  const target = pair[count % 2];
  const correct = running && matchesTarget(listener.scores, target);
  const held = useHeld(correct, 300);
  const key = pair.join('-');
  const best = progress.drillBest[key] ?? 0;

  useEffect(() => { if (held) setCount(c => c + 1); }, [held]);

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => setTimeLeft(t => t - 1), 1000);
    return () => window.clearInterval(id);
  }, [running]);

  useEffect(() => {
    if (running && timeLeft <= 0) {
      setRunning(false);
      listener.stop();
      if (count > best) update(p => ({ ...p, drillBest: { ...p.drillBest, [key]: count } }));
    }
  }, [timeLeft, running, count, best, key, update, listener]);

  const go = async () => {
    setCount(0);
    setTimeLeft(DRILL_SECONDS);
    if (!listener.listening) await listener.start();
    setRunning(true);
  };

  const a = getChord(target)!, b = getChord(pair[(count + 1) % 2])!;
  const finished = !running && timeLeft <= 0;

  return (
    <>
      <p className="muted">
        Switching chords quickly is the #1 skill for playing songs. Play one chord, then the other, back and forth.
        The app counts every clean change it hears in {DRILL_SECONDS} seconds.
      </p>
      <div className="pattern-picker">
        {PAIRS.map(p => (
          <button key={p.join()} disabled={running} className={'chip-btn' + (p.join() === pair.join() ? ' on' : '')} onClick={() => { setPair(p); setCount(0); setTimeLeft(DRILL_SECONDS); }}>
            {p[0]} ↔ {p[1]}{progress.drillBest[p.join('-')] ? <small>best {progress.drillBest[p.join('-')]}</small> : null}
          </button>
        ))}
      </div>
      <div className="stage">
        <div className={'now' + (held ? ' good' : '')}>
          <div className="label">Play</div>
          <ChordDiagram chord={a} width={190} />
        </div>
        <div className="next">
          <div className="label">Then</div>
          <ChordDiagram chord={b} width={120} />
        </div>
      </div>
      <div className="drill-stats">
        <div><b>{count}</b><span>changes</span></div>
        <div><b>{Math.max(0, timeLeft)}</b><span>seconds</span></div>
        <div><b>{Math.max(best, finished ? count : 0)}</b><span>best</span></div>
      </div>
      {finished && <p className="verdict good">{count > best ? '🏆 New personal best!' : `Done! ${count} changes. Keep going, you'll beat ${best}.`}</p>}
      <div className="controls">
        {!running
          ? <button className="btn btn-primary" onClick={go}>▶ Start {DRILL_SECONDS}s drill</button>
          : <button className="btn btn-danger" onClick={() => { setRunning(false); listener.stop(); }}>■ Stop</button>}
        {listener.error && <p className="error">{listener.error}</p>}
        {running && <LevelMeter level={listener.level} />}
      </div>
    </>
  );
}

function FreeListen() {
  const listener = useListener('chord');
  const top = listener.scores.slice(0, 3);
  const best = top[0];
  const chord = best && best.score > 0.7 ? getChord(best.name) : undefined;
  return (
    <>
      <p className="muted">Strum any chord you know and the app will tell you what it hears.</p>
      <MicButton {...listener} />
      {listener.listening && (
        <div className="card center">
          <LevelMeter level={listener.level} />
          {chord ? <ChordDiagram chord={chord} width={200} /> : <div className="big-name">…</div>}
          <p className="small muted">{top.map(s => `${s.name} ${Math.round(s.score * 100)}%`).join(' · ')}</p>
          <NoteBars chroma={listener.chroma} target={chord?.name} />
        </div>
      )}
    </>
  );
}
