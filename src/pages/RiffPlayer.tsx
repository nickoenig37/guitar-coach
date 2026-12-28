import { useEffect, useRef, useState } from 'react';
import { Icon } from '../components/Icon';
import { FavStar } from '../components/FavStar';
import { useFavs } from '../favs';
import type { Riff } from '../music/riffs';
import { STRING_LABEL, STRING_COLORS } from '../music/riffs';
import { getCtx, playNote } from '../audio/engine';
import { useListener } from '../audio/useListener';
import { LevelMeter } from '../components/Listening';
import { RecordingPlayer } from '../components/RecordingPlayer';
import { Mascot } from '../components/Mascot';
import { NoteNeck } from '../game/RockGame';
import { RiffGame } from './RhythmGame';
import { useProgress } from '../progress';

const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

const STAGES = [
  { title: 'Note by note', body: 'In your own time. It waits until you play each note.', speed: 0 },
  { title: 'Play it slowly', body: 'With the beat, nice and slow.', speed: 0.6 },
  { title: 'A bit faster', body: 'Nearly there.', speed: 0.8 },
  { title: 'Full speed', body: 'The real speed. Pass this and the riff is yours.', speed: 1 },
];

export function RiffPlayer({ riff, onBack }: { riff: Riff; onBack: () => void }) {
  const favs = useFavs();
  const [stage, setStage] = useState<number | null>(null);
  const [progress, update] = useProgress();
  const done = Math.min(STAGES.length, progress.songStages[riff.id] ?? 0);
  const complete = (i: number) => update(p => ({ ...p, songStages: { ...p.songStages, [riff.id]: Math.max(p.songStages[riff.id] ?? 0, i + 1) } }));
  const open = (i: number | null) => { setStage(i); window.scrollTo(0, 0); };

  if (stage !== null) {
    const st = STAGES[stage], last = stage === STAGES.length - 1;
    const next = () => open(last ? null : stage + 1);
    return (
      <div className="page play-round">
        <button className="back" onClick={() => open(null)}><Icon name="back" /> {riff.title}</button>
        <h1>{st.title}</h1>
        <p className="muted">Step {stage + 1} of 4. {st.body}</p>
        {stage === 0
          ? <><RiffTab riff={riff} learnMode onComplete={() => complete(0)} />{done > 0 && <button className="btn btn-primary btn-wide" onClick={next}>Next: {STAGES[1].title.toLowerCase()} <Icon name="next" /></button>}</>
          : <RiffGame key={stage} riff={riff} speed={st.speed} passMark={last ? 75 : 70} onFinish={r => { if (r.passed) complete(stage); }}
              nextLabel={last ? 'Finish' : `Next: ${STAGES[stage + 1].title.toLowerCase()}`} onNext={next} onSlower={() => open(stage - 1)} />}
      </div>
    );
  }
  return (
    <div className="page narrow player">
      <div className="player-head">
        <button className="back" onClick={onBack}><Icon name="back" /> Songs</button>
        <FavStar id={riff.id} on={favs.includes(riff.id)} />
      </div>
      <h1>{riff.title}</h1>
      <p className="muted">{riff.artist}</p>
      <button className="btn btn-primary btn-wide" onClick={() => open(Math.min(done, STAGES.length - 1))}><Icon name="play" /> {done >= STAGES.length ? 'Play it again' : done ? `Continue: ${STAGES[done].title.toLowerCase()}` : 'Start learning'}</button>
      {done >= STAGES.length && <p className="verdict good center">You own this riff!</p>}
      <ol className="plan card">
        {STAGES.map((st, i) => (
          <li key={i} className={done > i ? 'done' : i === done ? 'cur' : ''}>
            <button onClick={() => open(i)}>
              <span className="plan-dot">{done > i ? <Icon name="check" size={20} /> : i + 1}</span>
              <span className="plan-text"><b>{st.title}</b><small>{st.body}</small></span>
            </button>
          </li>
        ))}
      </ol>
      <details className="card"><summary>Hear it and see the tab</summary><RiffTab riff={riff} /></details>
      <RecordingPlayer song={{ ...riff, note: riff.note }} />
      {riff.note && <details className="card"><summary>Tips</summary><p>{riff.note}</p></details>}
    </div>
  );
}

/** Guitar tab for the riff. Can play it back, or (learn mode) wait for you to play each note. */
function RiffTab({ riff, learnMode = false, onComplete }: { riff: Riff; learnMode?: boolean; onComplete?: () => void }) {
  const [cur, setCur] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(0.75);
  const [msg, setMsg] = useState('');
  const [finished, setFinished] = useState(false);
  const timers = useRef<number[]>([]);
  const silence = useRef<(() => void)[]>([]); // stops each note we've scheduled
  const scroller = useRef<HTMLDivElement>(null);
  const onsetAt = useRef(0);
  const listener = useListener('pitch', undefined, () => { onsetAt.current = performance.now(); });
  const notes = riff.notes;
  const PX = 46; // pixels per beat
  const target = notes[cur];

  const stopPlay = () => { timers.current.forEach(t => window.clearTimeout(t)); timers.current = []; silence.current.forEach(f => f()); silence.current = []; setPlaying(false); };
  useEffect(() => () => stopPlay(), []);

  const play = () => {
    stopPlay();
    const ac = getCtx();
    const beat = 60 / (riff.bpm * speed);
    const from = notes[cur]?.beat ?? 0;
    const t0 = ac.currentTime + 0.15;
    notes.forEach((n, i) => {
      if (n.beat < from) return;
      const when = t0 + (n.beat - from) * beat;
      silence.current.push(playNote(n.midi, when, 0.55));
      timers.current.push(window.setTimeout(() => setCur(i), (when - ac.currentTime) * 1000));
    });
    const last = notes[notes.length - 1];
    timers.current.push(window.setTimeout(() => { setPlaying(false); setCur(0); }, ((last.beat - from + last.beats) * beat + 0.4) * 1000));
    setPlaying(true);
  };

  // learn mode: advance when the right note is heard after a fresh pluck
  useEffect(() => {
    if (!learnMode || !listener.listening || !listener.pitch || !target || finished) return;
    const m = 69 + 12 * Math.log2(listener.pitch / 440);
    const d = m - target.midi;
    const d12 = ((d % 12) + 18) % 12 - 6;
    const fresh = performance.now() - onsetAt.current < 600;
    const prev = notes[cur - 1];
    const differsFromPrev = !prev || Math.abs((((m - prev.midi) % 12) + 18) % 12 - 6) > 0.5;
    if (Math.abs(d12) < 0.5 && (fresh || differsFromPrev)) {
      onsetAt.current = 0;
      setMsg('Yes!');
      if (cur + 1 >= notes.length) { setFinished(true); listener.stop(); onComplete?.(); }
      else setCur(cur + 1);
    } else if (fresh && Math.abs(d12) >= 0.5 && performance.now() - onsetAt.current > 250) {
      setMsg(`Heard ${NAMES[((Math.round(m) % 12) + 12) % 12]}. Look for ${STRING_LABEL[target.string]} string, ${target.fret === 0 ? 'open' : `fret ${target.fret}`}.`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listener.pitch]);

  // keep the current note in view
  useEffect(() => {
    const el = scroller.current;
    if (el && target) el.scrollTo({ left: Math.max(0, target.beat * PX - el.clientWidth / 3), behavior: 'smooth' });
  }, [cur, target]);

  const width = riff.totalBeats * PX + 60;
  const rowY = (s: number) => 22 + (s - 1) * 22;
  const sectionStarts = riff.sections.map((name, i) => ({ name, beat: riff.sectionBeats[i] }));

  return (
    <div className="card">
      {target && <NoteNeck string={target.string} fret={target.fret} next={notes[cur + 1] ? { string: notes[cur + 1].string, fret: notes[cur + 1].fret } : undefined} />}
      <div className="tab-scroll" ref={scroller}>
        <svg width={width} height={170} className="tab-svg">
          {[1, 2, 3, 4, 5, 6].map(s => (
            <g key={s}>
              <line x1={30} x2={width} y1={rowY(s)} y2={rowY(s)} className="tab-line" />
              <text x={8} y={rowY(s) + 5} className="tab-name" fill={STRING_COLORS[s]}>{STRING_LABEL[s]}</text>
            </g>
          ))}
          {Array.from({ length: Math.ceil(riff.totalBeats / riff.beatsPerBar) + 1 }, (_, b) => (
            <line key={b} x1={40 + b * riff.beatsPerBar * PX} x2={40 + b * riff.beatsPerBar * PX} y1={rowY(1)} y2={rowY(6)} className="tab-bar" />
          ))}
          {sectionStarts.map((s, i) => <text key={i} x={44 + s.beat * PX} y={158} className="tab-section">{s.name}</text>)}
          {notes.map((n, i) => {
            const x = 50 + n.beat * PX, y = rowY(n.string);
            const isCur = i === cur;
            return (
              <g key={i} onClick={() => { setCur(i); playNote(n.midi, 0, 0.55); }} style={{ cursor: 'pointer' }}>
                <rect x={x - 12} y={y - 11} width={24} height={22} rx={8} className={'tab-note' + (isCur ? ' cur' : '') + (i < cur ? ' past' : '')}
                  style={isCur ? { fill: STRING_COLORS[n.string] } : undefined} />
                <text x={x} y={y + 5} textAnchor="middle" className="tab-fret">{n.fret}</text>
              </g>
            );
          })}
        </svg>
      </div>

      {learnMode ? (
        <>
          {finished ? <div className="center"><Mascot mood="rock" size={90} /><p className="verdict good">You played every note! On to the next step.</p></div> : (
            <>
              <p className="verdict">{msg || `Play: ${STRING_LABEL[target.string]} string, ${target.fret === 0 ? 'open' : `fret ${target.fret}`}`}</p>
              <div className="btn-row">
                <button className={'btn ' + (listener.listening ? 'btn-danger' : 'btn-primary')} onClick={() => listener.listening ? listener.stop() : void listener.start()}>
                  <Icon name={listener.listening ? 'stop' : 'mic'} /> {listener.listening ? 'Stop listening' : 'Start listening'}
                </button>
                <button className="btn" onClick={() => playNote(target.midi, 0, 0.6)}><Icon name="speaker" /> Hear this note</button>
                <button className="btn" onClick={() => { setCur(0); setMsg(''); }}>⟲ Restart</button>
              </div>
              {listener.listening && <LevelMeter level={listener.level} />}
              {listener.error && <p className="error">{listener.error}</p>}
              <p className="muted small">Note {cur + 1} of {notes.length}. Take your time: there's no beat in this step.</p>
            </>
          )}
        </>
      ) : (
        <div className="controls">
          <button className={'btn ' + (playing ? 'btn-danger' : 'btn-primary')} onClick={playing ? stopPlay : play}>{playing ? '■ Stop' : cur > 0 ? '▶ Play from here' : '▶ Play it for me'}</button>
          <button className="btn" onClick={() => { stopPlay(); setCur(0); }}>⟲ Start</button>
          <label className="slider">Speed {Math.round(speed * 100)}%
            <input type="range" min={0.4} max={1.2} step={0.05} value={speed} onChange={e => setSpeed(+e.target.value)} />
          </label>
          <p className="muted small">Tab: each line is a string (thin high e on top, like looking down at your guitar). The numbers are frets; 0 = open string. Tap a note to hear it.</p>
        </div>
      )}
    </div>
  );
}
