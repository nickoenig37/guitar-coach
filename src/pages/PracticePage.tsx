import { useEffect, useRef, useState } from 'react';
import { BUILTIN_SONGS, EASY_SWAPS } from '../music/songs';
import { getChord, shapeFor } from '../music/chords';
import { ChordDiagram } from '../components/ChordDiagram';
import { useHeld, useListener } from '../audio/useListener';
import { matchesTarget, plainChord } from '../audio/detect';
import { LevelMeter, MicButton, NoteBars } from '../components/Listening';
import { useProgress } from '../progress';
import { JamTab } from './JamTab';
import { EarTab } from './EarTab';
import { NotesTab } from './NotesTab';

export const PAIRS = [['Em', 'Am'], ['G', 'C'], ['C', 'D'], ['G', 'D'], ['Am', 'C'], ['D', 'A'], ['E', 'A'], ['Em', 'C'], ['C', 'Fmaj7'], ['G', 'Em'], ['G', 'Cadd9'], ['Cmaj7', 'G'], ['D', 'D7'], ['A', 'E']];
const DRILL_SECONDS = 60;

export type PracticeTab = 'drill' | 'free' | 'jam' | 'ear' | 'notes';
export function PracticePage({ initialPair, initialTab, openSong }: { initialPair?: string[]; initialTab?: PracticeTab; openSong?: (id: string) => void }) {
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
      {tab === 'drill' ? <SwitchDrill initial={initialPair} /> : tab === 'free' ? <FreeListen openSong={openSong} /> : tab === 'jam' ? <JamTab /> : tab === 'ear' ? <EarTab /> : <NotesTab />}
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
  const correct = running && matchesTarget(listener.scores, target, listener.notes);
  const held = useHeld(correct, 300);
  const key = pair.join('-');
  const best = progress.drillBest[key] ?? 0;
  const [bestBefore, setBestBefore] = useState(0); // the record when this run started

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
    setBestBefore(best);
    if (await listener.start()) setRunning(true);
  };

  const a = shapeFor(target, pair)!, b = shapeFor(pair[(count + 1) % 2], pair)!;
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
      {finished && <p className="verdict good">{count > bestBefore ? '🏆 New personal best!' : `Done! ${count} changes. Keep going, you'll beat ${bestBefore}.`}</p>}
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

function FreeListen({ openSong }: { openSong?: (id: string) => void }) {
  const listener = useListener('chord');
  const top = listener.scores.slice(0, 3);
  const best = top[0];
  const chord = best && best.score > 0.7 ? getChord(best.name) : undefined;
  // Remember chords heard clearly for over half a second, then suggest songs that use only those
  const [played, setPlayed] = useState<string[]>([]);
  const seen = useRef<{ name: string; since: number } | null>(null);
  const name = best && best.score > 0.8 ? best.name : null;
  useEffect(() => {
    if (!name) { seen.current = null; return; }
    if (seen.current?.name !== name) { seen.current = { name, since: performance.now() }; return; }
    if (performance.now() - seen.current.since > 600) setPlayed(p => p.includes(name) ? p : [...p, name]);
  }, [name, listener.scores]);
  const have = new Set(played.flatMap(c => [c, plainChord(c)]));
  const playable = played.length >= 2 ? BUILTIN_SONGS.filter(s => s.genre !== 'practice' && s.chords.every(c => have.has(c) || have.has(plainChord(c)) || (EASY_SWAPS[c] && have.has(EASY_SWAPS[c])))) : [];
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
      {played.length > 0 && (
        <div className="card">
          <b>Chords you've played:</b>{' '}
          <span className="played-chips">{played.map(c => <span key={c} className="chip">{c}</span>)}</span>{' '}
          <button className="chip-btn" onClick={() => setPlayed([])}>Clear</button>
          {played.length < 2 ? <p className="muted small">Play a few more chords and I'll find songs you can already play!</p>
            : playable.length ? (
              <>
                <p className="small"><b>🎉 Songs you can play with just these chords:</b></p>
                <div className="part-chips">
                  {playable.slice(0, 12).map(s => <button key={s.id} className="chip-btn" onClick={() => openSong?.(s.id)}>{s.title.replace(/\s*\(chord chart\)/i, '')}</button>)}
                </div>
              </>
            ) : <p className="muted small">No songs use only these chords yet. Try adding G, C, D or Em.</p>}
        </div>
      )}
    </>
  );
}
