import { Icon } from '../components/Icon';
import { back, nav } from '../nav';
import { markDone, useProgress } from '../progress';
import { useEffect, useMemo, useRef, useState } from 'react';
import { parseChordPro } from '../music/songs';
import { RhythmGame } from './RhythmGame';
import { STRUMS, countLabels, swingOf } from '../music/strums';
import { CHORDS, getChord } from '../music/chords';
import { BeatClock, click, playSlot } from '../audio/engine';

const GOAL_BARS = 8;

export function StrumPage({ initial }: { initial: string }) {
  const patternId = STRUMS.some(s => s.id === initial) ? initial : 'down4';
  const [bars, setBars] = useState(0);
  const [chordName, setChordName] = useState('G');
  const [bpm, setBpm] = useState(50);
  const [playing, setPlaying] = useState(false);
  const [slot, setSlot] = useState(-1);
  const [guitar, setGuitar] = useState(true);
  const [test, setTest] = useState(false);
  const [chord2, setChord2] = useState('');
  // The strum test is a tiny song: your chord (or two, swapping every bar) for 8 bars in the chosen pattern
  const testSong = useMemo(() => {
    const p = STRUMS.find(x => x.id === patternId)!;
    const bars = Array.from({ length: 8 }, (_, i) => `[${chord2 && i % 2 ? chord2 : chordName}]`).join(' ');
    return parseChordPro(`{title: Strum test}\n{tempo: ${bpm}}\n{time: ${p.beatsPerBar}/4}\n{strum: ${patternId}}\n{comment: Strum test}\n${bars}`, `strum-test`);
  }, [patternId, chordName, chord2, bpm]);
  const pattern = STRUMS.find(p => p.id === patternId)!;
  const clockRef = useRef<BeatClock | null>(null);
  const live = useRef({ pattern, chordName, guitar });
  live.current = { pattern, chordName, guitar };

  const stop = () => { clockRef.current?.stop(); clockRef.current = null; setPlaying(false); setSlot(-1); };
  const start = () => {
    stop();
    const clock = new BeatClock({
      bpm, subdivisions: 2,
      onTick: (tick, time) => {
        const { pattern: p, chordName: cn, guitar: g } = live.current;
        const s = tick % p.slots.length;
        if (s % 2 === 0) click(time, s === 0);
        const c = p.slots[s];
        const chord = getChord(cn);
        const late = s % 2 ? swingOf(p.id) * (60 / clock.opts.bpm) : 0;
        if (g && chord) playSlot(chord, c, s, time + late, s === 0 ? 0.3 : 0.22);
      },
      onVisual: (tick) => {
        const n = live.current.pattern.slots.length;
        setSlot(tick % n);
        const full = Math.floor(tick / n);
        setBars(b => Math.max(b, full));
        if (tick === GOAL_BARS * n) markDone('strum:' + live.current.pattern.id);
      },
    });
    clockRef.current = clock;
    clock.start();
    setPlaying(true);
  };
  useEffect(() => () => clockRef.current?.stop(), []);
  useEffect(() => { if (clockRef.current) clockRef.current.opts.bpm = bpm; }, [bpm]);

  const labels = countLabels(pattern.beatsPerBar);
  const learned = bars >= GOAL_BARS;

  return (
    <div className="page narrow">
      <button className="back" onClick={() => { stop(); back('strum'); }}><Icon name="back" /> Back</button>
      <h1>{pattern.name}</h1>
      <div className="strum-display" role="img" aria-label={pattern.slots.split('').map((c, i) => c === '-' ? '' : `${labels[i]} ${c === 'D' ? 'down' : c === 'U' ? 'up' : 'bass'}`).filter(Boolean).join(', ')}>
        {pattern.slots.split('').map((c, i) => (
          <div key={i} className={'strum-slot' + (i === slot ? ' on' : '') + (c === '-' ? ' miss' : '')}>
            <div className={'arrow' + (c === 'B' ? ' bass' : '')}>{c === 'D' ? '↓' : c === 'U' ? '↑' : c === 'B' ? '●' : '·'}</div>
            <div className="count">{labels[i]}</div>
          </div>
        ))}
      </div>
      <p className="tip">{pattern.tip}</p>
      {!test ? (
        <>
          <p className="center verdict" aria-live="polite">{learned ? "You've got the feel of it!" : playing ? `Strum along with me. Bar ${Math.min(GOAL_BARS, bars + 1)} of ${GOAL_BARS}` : 'Watch a bar or two, then join in.'}</p>
          {learned && !playing && <button className="btn btn-primary btn-wide" onClick={() => { stop(); setTest(true); }}><Icon name="mic" /> Now check my strumming</button>}
          <button className={'btn btn-wide' + (playing || learned ? '' : ' btn-primary')} onClick={playing ? stop : start}><Icon name={playing ? 'stop' : 'play'} /> {playing ? 'Stop' : learned ? 'Keep going' : 'Start'}</button>
          {!learned && <button className="link-btn" onClick={() => { stop(); setTest(true); }}>Skip to the check</button>}
        </>
      ) : (
        <>
          <RhythmGame key={testSong.source} song={testSong} density="pattern" speed={1} onFinish={r => { if (r.passed) markDone('strum:' + pattern.id); }} onNext={() => back('strum')} nextLabel="Done" />
          <button className="link-btn" onClick={() => setTest(false)}>Back to playing along</button>
        </>
      )}
      <div className="tabs" role="group" aria-label="Speed">
        {[{ v: 50, n: 'Slow' }, { v: 70, n: 'Medium' }, { v: 95, n: 'Fast' }].map(x => <button key={x.v} className={bpm === x.v ? 'on' : ''} aria-pressed={bpm === x.v} onClick={() => setBpm(x.v)}>{x.n}</button>)}
      </div>
      <details className="card">
        <summary>Options</summary>
        <label className="slider">Chord
          <select value={chordName} onChange={e => setChordName(e.target.value)}>{CHORDS.map(c => <option key={c.name} value={c.name}>{c.fullName}</option>)}</select>
        </label>
        <label className="slider">Swap every bar with
          <select value={chord2} onChange={e => setChord2(e.target.value)}>
            <option value="">No swapping</option>
            {CHORDS.filter(c => c.name !== chordName).map(c => <option key={c.name} value={c.name}>{c.fullName}</option>)}
          </select>
        </label>
        <label className="slider">Speed: {bpm} beats a minute
          <input type="range" min={40} max={140} value={bpm} onChange={e => setBpm(+e.target.value)} />
        </label>
        <label className="check"><input type="checkbox" checked={guitar} onChange={e => setGuitar(e.target.checked)} /> Play the guitar sound</label>
      </details>
    </div>
  );
}

/** All the strum patterns, easiest first. */
export function StrumList() {
  const [p] = useProgress();
  return (
    <div className="page narrow">
      <button className="back" onClick={() => back('learn')}><Icon name="back" /> Back</button>
      <h1>Strumming</h1>
      <p className="muted">Keep your hand swinging down and up the whole time, like a pendulum. On the gaps, just miss the strings.</p>
      {([1, 2] as const).map(level => (
        <section key={level}>
          <h2>{level === 1 ? 'Start here' : 'Next'}</h2>
          <div className="row-list">
            {STRUMS.filter(s => level === 1 ? s.level === 1 : s.level > 1).map(s => (
              <button key={s.id} className="row" onClick={() => nav('strum', s.id)}>
                <Icon name={p.doneOn?.['strum:' + s.id] ? 'check' : 'strum'} />
                <span><b>{s.name}</b><small className="mini-strum">{s.slots.split('').map(c => c === 'D' ? '↓' : c === 'U' ? '↑' : c === 'B' ? '●' : '·').join(' ')}</small></span>
                <Icon name="next" size={20} />
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
