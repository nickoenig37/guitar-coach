import { useEffect, useMemo, useRef, useState } from 'react';
import { parseChordPro } from '../music/songs';
import { RhythmGame } from './RhythmGame';
import { STRUMS, countLabels, swingOf } from '../music/strums';
import { CHORDS, getChord } from '../music/chords';
import { BeatClock, click, playSlot } from '../audio/engine';

export function StrumPage({ initial }: { initial?: string }) {
  const [patternId, setPatternId] = useState(initial ?? 'down4');
  const [chordName, setChordName] = useState('G');
  const [bpm, setBpm] = useState(60);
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
      onVisual: (tick) => setSlot(tick % live.current.pattern.slots.length),
    });
    clockRef.current = clock;
    clock.start();
    setPlaying(true);
  };
  useEffect(() => () => clockRef.current?.stop(), []);
  useEffect(() => { if (clockRef.current) clockRef.current.opts.bpm = bpm; }, [bpm]);
  useEffect(() => { if (playing) start(); /* restart cleanly when the pattern changes */ // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [patternId]);

  const labels = countLabels(pattern.beatsPerBar);

  return (
    <div className="page">
      <h1>Strumming</h1>
      <p className="muted">Keep your strumming hand moving down and up like a pendulum, all the time. On the gaps, just miss the strings.</p>

      <div className="pattern-picker">
        {STRUMS.map(p => (
          <button key={p.id} className={'chip-btn' + (p.id === patternId ? ' on' : '')} onClick={() => setPatternId(p.id)}>
            {p.name}
          </button>
        ))}
      </div>

      <div className="strum-display">
        {pattern.slots.split('').map((c, i) => (
          <div key={i} className={'strum-slot' + (i === slot ? ' on' : '') + (c === '-' ? ' miss' : '')}>
            <div className={'arrow' + (c === 'B' ? ' bass' : '')}>{c === 'D' ? '↓' : c === 'U' ? '↑' : c === 'B' ? '●' : '·'}</div>
            <div className="count">{labels[i]}</div>
          </div>
        ))}
      </div>
      <p className="tip">💡 {pattern.tip}</p>

      <div className="tabs">
        <button className={!test ? 'on' : ''} onClick={() => setTest(false)}>👂 Watch &amp; listen</button>
        <button className={test ? 'on' : ''} onClick={() => { stop(); setTest(true); }}>🎮 Test my strumming</button>
      </div>
      {test && (
        <>
          <div className="controls">
            <label className="slider">Tempo {bpm} BPM
              <input type="range" min={40} max={140} value={bpm} onChange={e => setBpm(+e.target.value)} />
            </label>
            <label className="slider">Chord
              <select value={chordName} onChange={e => setChordName(e.target.value)}>
                {CHORDS.map(c => <option key={c.name} value={c.name}>{c.fullName}</option>)}
              </select>
            </label>
            <label className="slider">Switch every bar with
              <select value={chord2} onChange={e => setChord2(e.target.value)}>
                <option value="">(no switching)</option>
                {CHORDS.filter(c => c.name !== chordName).map(c => <option key={c.name} value={c.name}>{c.fullName}</option>)}
              </select>
            </label>
          </div>
          <RhythmGame key={testSong.source} song={testSong} density="pattern" speed={1} />
        </>
      )}
      {!test && <div className="controls">
        <button className={'btn ' + (playing ? 'btn-danger' : 'btn-primary')} onClick={playing ? stop : start}>
          {playing ? '■ Stop' : '▶ Start'}
        </button>
        <label className="slider">Tempo {bpm} BPM
          <input type="range" min={40} max={140} value={bpm} onChange={e => setBpm(+e.target.value)} />
        </label>
        <label className="check"><input type="checkbox" checked={guitar} onChange={e => setGuitar(e.target.checked)} /> Hear the strums</label>
        <label className="slider">Chord
          <select value={chordName} onChange={e => setChordName(e.target.value)}>
            {CHORDS.map(c => <option key={c.name} value={c.name}>{c.fullName}</option>)}
          </select>
        </label>
      </div>}
      <div className="card">
        <h3>How to practise</h3>
        <ol>
          <li>Start slow, at 50–60 BPM. Speed comes later.</li>
          <li>First, strum with no chord (mute the strings with your other hand) to learn the rhythm.</li>
          <li>Then add one chord. Then switch chords at the start of each bar.</li>
          <li>Down strums hit all the strings; up strums only need the thinner 3–4 strings.</li>
          <li><b>●</b> means pick just the bass note: the thickest string the chord uses (for G that's the low E string at fret 3). In country, alternate it with the next string over every other time.</li>
        </ol>
      </div>
    </div>
  );
}
