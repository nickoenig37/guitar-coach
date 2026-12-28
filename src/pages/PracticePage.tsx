import { useEffect, useRef, useState } from 'react';
import { BUILTIN_SONGS, EASY_SWAPS } from '../music/songs';
import { getChord, shapeFor, type Chord } from '../music/chords';
import { bestFor, findSong, slowestPair, useProfile } from '../coach';
import { ChordDiagram, FINGER_NAMES } from '../components/ChordDiagram';
import { useHeld, useListener } from '../audio/useListener';
import { matchesTarget, plainChord } from '../audio/detect';
import { LevelMeter, MicButton, NoteBars } from '../components/Listening';
import { markDone, useProgress } from '../progress';
import { Icon } from '../components/Icon';
import { back } from '../nav';

const PAIRS = [['Em7', 'G'], ['Em', 'Am'], ['G', 'C'], ['C', 'D'], ['G', 'D'], ['Am', 'C'], ['D', 'A'], ['E', 'A'], ['Em', 'C'], ['C', 'Fmaj7'], ['G', 'Em'], ['G', 'Cadd9'], ['Cmaj7', 'G'], ['D', 'D7'], ['A', 'E']];
const DRILL_SECONDS = 60;

/** One-minute chord-change drill. */
export function ChangesPage({ initial }: { initial?: string[] }) {
  return (
    <div className="page narrow">
      <button className="back" onClick={() => back('learn')}><Icon name="back" /> Back</button>
      <h1>Chord changes</h1>
      <SwitchDrill initial={initial} />
    </div>
  );
}

/** Fingers that don't move between two chords: the secret to quick changes. */
function anchors(a: Chord, b: Chord): string {
  const stay = [1, 2, 3, 4].filter(f => a.fingers.some((x, s) => x === f && b.fingers[s] === f && a.frets[s] === b.frets[s]));
  if (!stay.length) return '';
  const names = stay.map(f => FINGER_NAMES[f].toLowerCase());
  return `Keep your ${names.length > 1 ? names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1] : names[0]} finger${names.length > 1 ? 's' : ''} down the whole time. Only the others move.`;
}

function SwitchDrill({ initial }: { initial?: string[] }) {
  const [progress, update] = useProgress();
  const profile = useProfile();
  // No pair asked for? Start with the change that holds them back most
  const [pair, setPair] = useState<string[]>(() => initial?.length === 2 && initial.every(c => getChord(c)) ? initial : slowestPair(progress, findSong(profile?.goal)) ?? ['Em7', 'G']);
  const [phase, setPhase] = useState<'ready' | 'starting' | 'running' | 'done'>('ready');
  const [timeLeft, setTimeLeft] = useState(DRILL_SECONDS);
  const [count, setCount] = useState(0);
  const before = useRef(0); // the best before this go
  const listener = useListener('chord');
  const { listening, start, stop, scores, notes, level, error } = listener;
  const running = phase === 'running';
  const key = pair.join('-');
  const best = bestFor(progress, pair[0], pair[1]);
  const target = pair[count % 2];
  const held = useHeld(running && matchesTarget(scores, target, notes), 250);

  useEffect(() => { if (held && running) setCount(c => c + 1); }, [held, running]);
  useEffect(() => {
    if (!running) return;
    const end = performance.now() + DRILL_SECONDS * 1000;
    const id = window.setInterval(() => setTimeLeft(Math.max(0, Math.ceil((end - performance.now()) / 1000))), 200);
    return () => window.clearInterval(id);
  }, [running]);
  // The first chord doesn't count as a change
  const made = Math.max(0, count - 1);
  useEffect(() => {
    if (!running || timeLeft > 0) return;
    setPhase('done');
    stop();
    if (!made) return;
    markDone('changes:' + key);
    if (made > before.current) update(p => ({ ...p, drillBest: { ...p.drillBest, [key]: made } }));
  }, [timeLeft, running, made, key, update, stop]);
  // The microphone was switched off or lost part-way
  useEffect(() => { if (running && !listening) setPhase('ready'); }, [running, listening]);

  const go = async () => {
    if (phase === 'starting') return;
    before.current = best;
    setPhase('starting');
    setCount(0);
    setTimeLeft(DRILL_SECONDS);
    setPhase(await start() ? 'running' : 'ready');
  };
  const choose = (p: string[]) => { stop(); setPair(p); setCount(0); setTimeLeft(DRILL_SECONDS); setPhase('ready'); };

  const a = shapeFor(target, pair)!, b = shapeFor(pair[(count + 1) % 2], pair)!;
  const tip = anchors(a, b);
  return (
    <>
      {!running && phase !== 'done' && <p className="muted">Strum {pair[0]}, then {pair[1]}, back and forth for a minute. I count every clean change.</p>}
      {phase === 'done' && (
        <div className="card center" role="status">
          <h2>{!made ? "I didn't catch any changes" : made > before.current && before.current > 0 ? `New best: ${made} changes!` : `${made} clean ${made === 1 ? 'change' : 'changes'}`}</h2>
          <p className="muted">{!made ? 'Move closer to the microphone, strum firmly, and let each chord ring for a moment.'
            : made >= 30 ? 'That is song speed. Time for a new pair.' : before.current >= made ? `Your best is ${before.current}. Slow and clean wins: speed comes by itself.` : 'Slow and clean wins: speed comes by itself.'}</p>
        </div>
      )}
      <div className="stage">
        <div className={'now' + (held ? ' good' : '')}><div className="label">Play</div><ChordDiagram chord={a} width={190} /></div>
        <div className="next"><div className="label">Then</div><ChordDiagram chord={b} width={120} /></div>
      </div>
      {tip && <p className="tip">{tip}</p>}
      {running ? (
        <>
          <div className="drill-stats two">
            <div><b>{made}</b><span>changes</span></div>
            <div><b>{timeLeft}</b><span>seconds left</span></div>
          </div>
          <LevelMeter level={level} />
          <button className="btn btn-wide" onClick={() => { setPhase('ready'); stop(); }}><Icon name="stop" /> Stop</button>
        </>
      ) : (
        <>
          <button className="btn btn-primary btn-wide" disabled={phase === 'starting'} onClick={go}><Icon name="play" /> {phase === 'done' ? 'Go again' : 'Start'}</button>
          {best > 0 && phase !== 'done' && <p className="muted center">Your best: {best} in a minute</p>}
          {error && <p className="error" role="alert">{error}</p>}
          <details className="card">
            <summary>Choose other chords</summary>
            <div className="pattern-picker">
              {PAIRS.map(p => {
                const n = bestFor(progress, p[0], p[1]);
                return (
                  <button key={p.join()} className={'chip-btn' + (p.join() === pair.join() ? ' on' : '')} onClick={() => choose(p)}>
                    {p[0]} ↔ {p[1]}{n ? <small>best {n}</small> : null}
                  </button>
                );
              })}
            </div>
          </details>
        </>
      )}
    </>
  );
}

export function FreeListen({ openSong }: { openSong?: (id: string) => void }) {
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
