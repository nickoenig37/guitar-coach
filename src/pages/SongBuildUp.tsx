import { useEffect, useRef, useState } from 'react';
import type { Song } from '../music/songs';
import { COUNTRY_G, getChord, shapeFor } from '../music/chords';
import { STRUM_MAP } from '../music/strums';
import { ChordDiagram } from '../components/ChordDiagram';
import { strumChord } from '../audio/engine';
import { useHeld, useListener } from '../audio/useListener';
import { matchesTarget } from '../audio/detect';
import { LevelMeter, MicButton, NoteBars } from '../components/Listening';
import { useProgress } from '../progress';
import { RhythmGame, type Density } from './RhythmGame';

interface Stage {
  title: string;
  body: string;
  kind: 'chords' | 'wait' | 'game';
  density?: Density;
  speed?: number;
}

export function stagesFor(song: Song): Stage[] {
  const pattern = STRUM_MAP[song.strum];
  return [
    { title: 'Meet the chords', body: `Play each chord in the song (${song.chords.join(', ')}) until the app hears it clearly.`, kind: 'chords' },
    { title: 'Learn the changes', body: 'Walk through the whole song at your own pace. It moves on each time you play the right chord.', kind: 'wait' },
    { title: 'Find the beat', body: 'Rhythm game, slow: one down strum at the start of every bar.', kind: 'game', density: 'bar', speed: 0.6 },
    { title: 'Strum every beat', body: 'Rhythm game: a down strum on every beat, a bit faster.', kind: 'game', density: 'beat', speed: 0.75 },
    { title: 'The real strum pattern', body: `Rhythm game with the song's pattern (${pattern?.name ?? 'strum'}), slightly slow.`, kind: 'game', density: 'pattern', speed: 0.85 },
    { title: 'Full speed!', body: 'The whole song at the real tempo, with the real pattern. Pass this and you know the song.', kind: 'game', density: 'pattern', speed: 1 },
  ];
}

export function SongBuildUp({ song, onWaitMode }: { song: Song; onWaitMode: () => void }) {
  const [progress, update] = useProgress();
  const done = progress.songStages[song.id] ?? 0;
  const [open, setOpen] = useState<number | null>(null);
  const stages = stagesFor(song);
  const complete = (i: number) =>
    update(p => ({ ...p, songStages: { ...p.songStages, [song.id]: Math.max(p.songStages[song.id] ?? 0, i + 1) } }));

  if (open !== null) {
    const st = stages[open];
    return (
      <div>
        <button className="back" onClick={() => setOpen(null)}>‹ All steps</button>
        <h2>Step {open + 1}: {st.title}</h2>
        <p className="muted small">{st.body}</p>
        {st.kind === 'chords' && <ChordQuiz key={song.chords.join()} chords={[...new Set(song.chords.map(c => getChord(c)?.name).filter((c): c is string => !!c))]} onComplete={() => { complete(open); }} />}
        {st.kind === 'game' && (
          <RhythmGame key={`${open} ${song.chords.join()}`} song={song} density={st.density!} speed={st.speed!} passMark={open === 5 ? 75 : 70}
            onFinish={(r) => {
              if (r.passed) complete(open);
              update(p => {
                const k = `${song.id}:${st.density}:${st.speed}`;
                return { ...p, gameBest: { ...p.gameBest, [k]: Math.max(p.gameBest[k] ?? 0, r.accuracy) } };
              });
            }} />
        )}
        {(open < stages.length - 1 && done > open) && (
          <button className="btn btn-primary" onClick={() => setOpen(open + 1)}>Next step: {stages[open + 1].title} ›</button>
        )}
      </div>
    );
  }

  return (
    <div>
      <p className="muted small">Learn this song one layer at a time. Each step unlocks when you pass the one before it (you can try any step whenever you like).</p>
      {done >= stages.length && <p className="verdict good">🏆 You've mastered this song!</p>}
      <ol className="path">
        {stages.map((st, i) => {
          const passed = done > i;
          const best = st.kind === 'game' ? progress.gameBest[`${song.id}:${st.density}:${st.speed}`] : undefined;
          return (
            <li key={i} className={passed ? 'done' : i === done ? 'current' : 'locked'}
              onClick={() => (st.kind === 'wait' ? onWaitMode() : setOpen(i))}>
              <span className="dot">{passed ? '✓' : i > done ? '🔒' : i + 1}</span>
              <div>
                <b>{st.title}</b>
                {st.speed && <span className="chip">{Math.round(st.speed * 100)}% speed</span>}
                <p>{st.body}{best !== undefined ? ` Best: ${best}%.` : ''}</p>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function ChordQuiz({ chords, onComplete }: { chords: string[]; onComplete: () => void }) {
  const [, update] = useProgress();
  const [idx, setIdx] = useState(0);
  const [passed, setPassed] = useState<string[]>([]);
  const listener = useListener('chord');
  const target = chords[idx];
  const correct = listener.listening && !!target && matchesTarget(listener.scores, target, listener.notes);
  const held = useHeld(correct, 600);
  const doneRef = useRef(false);

  useEffect(() => {
    if (!held || !target || passed.includes(target)) return;
    const np = [...passed, target];
    setPassed(np);
    update(p => ({ ...p, learned: { ...p.learned, [target]: (p.learned[target] ?? 0) + 1 } }));
    const nextIdx = chords.findIndex(c => !np.includes(c));
    if (nextIdx === -1) {
      if (!doneRef.current) { doneRef.current = true; onComplete(); }
      listener.stop();
    } else window.setTimeout(() => setIdx(nextIdx), 700);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [held]);

  const chord = target ? shapeFor(target, chords) : undefined;
  const allDone = passed.length === chords.length;
  return (
    <div className="card">
      <div className="pattern-picker">
        {chords.map((c, i) => (
          <button key={c} className={'chip-btn' + (i === idx ? ' on' : '') + (passed.includes(c) ? ' active' : '')} onClick={() => setIdx(i)}>
            {passed.includes(c) ? '✓ ' : ''}{c}
          </button>
        ))}
      </div>
      {allDone ? <p className="verdict good">✅ All {chords.length} chords played correctly. On to the next step!</p> : (
        <div className="center">
          {chord ? <ChordDiagram chord={chord} width={200} /> : <div className="big-name">{target}</div>}
          {chord === COUNTRY_G && <p className="small muted">🤠 {chord.tip} The three-finger G you know counts too.</p>}
          <div className="btn-row">
            {chord && <button className="btn" onClick={() => strumChord(chord)}>🔊 Hear it</button>}
            <MicButton {...listener} />
          </div>
          {listener.listening && (
            <>
              <LevelMeter level={listener.level} />
              <div className={'verdict ' + (held ? 'good' : '')}>
                {held ? `✅ That's ${target}!` : listener.scores[0] ? (correct ? 'Hold it…' : `Hearing ${listener.scores[0].name}. Keep adjusting.`) : `Strum ${target}…`}
              </div>
              <NoteBars chroma={listener.chroma} target={target} />
            </>
          )}
        </div>
      )}
    </div>
  );
}
