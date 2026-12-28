// Jam along: a metronome / backing band. Pick a tempo, a beat and a chord loop; the app plays drums
// (and optionally bass and chords) while showing which chord is coming next.
import { Icon } from '../components/Icon';
import { useEffect, useRef, useState } from 'react';
import { RecordTake } from '../components/RecordTake';
import { useWakeLock } from '../useWakeLock';
import { BeatClock, drum, drumStep, getCapo, getCtx, playNote, strumChord, tick } from '../audio/engine';
import { CHORD_MAP, CHORDS, chordMidiNotes, getChord, shapeFor } from '../music/chords';
import { ChordDiagram } from '../components/ChordDiagram';
import { updateProgress } from '../progress';

type Beat = 'rock' | 'country' | 'waltz' | 'click';
const BEATS: { id: Beat; label: string; perBar: number }[] = [
  { id: 'rock', label: 'Rock', perBar: 4 },
  { id: 'country', label: 'Country train beat', perBar: 4 },
  { id: 'waltz', label: 'Waltz (3 beats)', perBar: 3 },
  { id: 'click', label: 'Just a click', perBar: 4 },
];
const LOOPS = [
  ['G', 'C', 'D', 'G'], ['G', 'D', 'Em', 'C'], ['Em', 'C', 'G', 'D'], ['C', 'G', 'Am', 'F'],
  ['D', 'G', 'A', 'D'], ['Am', 'C', 'G', 'Am'], ['E', 'A', 'B7', 'E'], ['A', 'D', 'E', 'A'],
];
// Song-idea generator: common country progressions (as scale degrees) in beginner-friendly keys
const KEYS: Record<string, string[]> = { // I, ii, iii, IV, V, vi (and V7) using open chords
  G: ['G', 'Am', 'Em', 'C', 'D', 'Em', 'D7'],
  C: ['C', 'Dm', 'Em', 'F', 'G', 'Am', 'G7'],
  D: ['D', 'Em', 'F#m', 'G', 'A', 'Bm', 'A7'],
  A: ['A', 'Bm', 'C#m', 'D', 'E', 'F#m', 'E7'],
  E: ['E', 'F#m', 'G#m', 'A', 'B7', 'C#m', 'B7'],
};
const SHAPES: { name: string; degrees: number[] }[] = [
  { name: 'Three-chord country', degrees: [0, 3, 0, 4] },
  { name: 'Honky-tonk turnaround', degrees: [0, 0, 3, 3, 0, 0, 6, 6] },
  { name: 'The modern country hit', degrees: [0, 4, 5, 3] },
  { name: '50s doo-wop', degrees: [0, 5, 3, 4] },
  { name: 'Sad ballad', degrees: [5, 3, 0, 4] },
  { name: 'Campfire singalong', degrees: [0, 3, 4, 0] },
  { name: 'Story song', degrees: [0, 3, 0, 4, 0, 3, 4, 0] },
  { name: 'Heartbreak', degrees: [3, 0, 4, 5] },
];
function surprise(level: number): { loop: string[]; label: string } {
  const keys = Object.keys(KEYS);
  for (let tries = 0; tries < 50; tries++) {
    const k = keys[Math.floor(Math.random() * keys.length)];
    const shape = SHAPES[Math.floor(Math.random() * SHAPES.length)];
    const loop = shape.degrees.map(d => KEYS[k][d]);
    if (loop.every(c => (CHORD_MAP[c]?.level ?? 9) <= level)) return { loop, label: `${shape.name} in ${k}` };
  }
  return { loop: LOOPS[0], label: 'Three-chord country in G' };
}

const PICKABLE = CHORDS.filter(c => c.level <= 2).map(c => c.name);
const SAVE = 'gc.jam';

interface Saved { bpm: number; beat: Beat; loop: string[]; bars: number; bass: boolean; strum: boolean }
function load(): Saved {
  try {
    const v: Saved = { bpm: 80, beat: 'rock', loop: LOOPS[0], bars: 1, bass: true, strum: false, ...JSON.parse(localStorage.getItem(SAVE) ?? '{}') };
    if (!Array.isArray(v.loop) || !v.loop.length || !v.loop.every(c => typeof c === 'string')) v.loop = LOOPS[0];
    if (!BEATS.some(b => b.id === v.beat)) v.beat = 'rock';
    if (!(v.bpm >= 40 && v.bpm <= 200)) v.bpm = 80;
    if (![1, 2, 4].includes(v.bars)) v.bars = 1;
    return v;
  }
  catch { return { bpm: 80, beat: 'rock', loop: LOOPS[0], bars: 1, bass: true, strum: false }; }
}

/** "Train beat": the snare on every eighth note with accents on 2 and 4, kick on 1 and 3. */
function trainStep(sixteenth: number, when: number, vol: number) {
  const pos = sixteenth % 16;
  if (pos % 2) return;
  if (pos === 0 || pos === 8) drum('kick', when, vol);
  drum('snare', when, vol * (pos === 4 || pos === 12 ? 0.75 : 0.3));
}

export function JamTab() {
  const [s, setS] = useState<Saved>(load);
  const [playing, setPlaying] = useState(false);
  useWakeLock(playing);
  const [pos, setPos] = useState({ beat: 0, chord: 0 });
  const [editing, setEditing] = useState(false);
  const [idea, setIdea] = useState<string | null>(null);
  const [hard, setHard] = useState(false);
  const clock = useRef<BeatClock | null>(null);
  const live = useRef(s);
  live.current = s;
  const taps = useRef<number[]>([]);
  const startedAt = useRef(0);
  const perBar = BEATS.find(b => b.id === s.beat)!.perBar;

  useEffect(() => { localStorage.setItem(SAVE, JSON.stringify(s)); }, [s]);
  useEffect(() => { if (clock.current) clock.current.opts.bpm = s.bpm; }, [s.bpm]);
  // a jam of two minutes or more counts, also when you leave without pressing Stop
  const countJam = () => { if (performance.now() - startedAt.current >= 120_000) updateProgress(p => ({ ...p, jams: (p.jams ?? 0) + 1 })); };
  useEffect(() => () => { if (clock.current) { clock.current.stop(); clock.current = null; countJam(); } }, []);
  const set = (p: Partial<Saved>) => setS(v => ({ ...v, ...p }));

  const start = () => {
    getCtx();
    clock.current?.stop();
    const c = new BeatClock({
      bpm: s.bpm, subdivisions: 4,
      onTick: (t, when) => {
        const cur = live.current;
        const pb = BEATS.find(b => b.id === cur.beat)!.perBar;
        const countIn = pb * 4; // one bar of clicks first
        if (t < countIn) { if (t % 4 === 0) tick(when, t === 0, 0.4); return; }
        const k = t - countIn;
        const beatNo = Math.floor(k / 4);
        const barNo = Math.floor(beatNo / pb);
        const chord = getChord(cur.loop[Math.floor(barNo / cur.bars) % cur.loop.length]);
        if (cur.beat === 'click') { if (k % 4 === 0) tick(when, beatNo % pb === 0, 0.35); }
        else if (cur.beat === 'country') trainStep(k, when, 0.45);
        else drumStep(k, pb, when, 0.45);
        if (!chord) return;
        const onBeat = k % 4 === 0, beatInBar = beatNo % pb;
        if (cur.bass && onBeat && (beatInBar === 0 || (pb === 4 && beatInBar === 2))) {
          const notes = chordMidiNotes(chord).map(m => m + getCapo());
          // root on 1, the next string's note on 3: a simple boom-chick bass line
          playNote(beatInBar === 0 ? notes[0] : (notes[1] ?? notes[0]), when, 0.55);
        }
        if (cur.strum && onBeat && beatInBar === 0) strumChord(chord, 'down', when, 0.18);
      },
      onVisual: t => {
        const cur = live.current;
        const pb = BEATS.find(b => b.id === cur.beat)!.perBar;
        const countIn = pb * 4;
        if (t % 4) return;
        if (t < countIn) { setPos({ beat: -(pb - t / 4), chord: 0 }); return; }
        const beatNo = (t - countIn) / 4;
        setPos({ beat: beatNo % pb, chord: Math.floor(Math.floor(beatNo / pb) / cur.bars) % cur.loop.length });
      },
    });
    clock.current = c;
    c.start(0.15);
    startedAt.current = performance.now();
    setPlaying(true);
  };
  const stop = () => {
    clock.current?.stop(); clock.current = null; setPlaying(false); setPos({ beat: 0, chord: 0 });
    countJam();
  };

  const tap = () => {
    const now = performance.now();
    taps.current = [...taps.current.filter(x => now - x < 3000), now].slice(-6);
    if (taps.current.length >= 3) {
      const d = taps.current.slice(1).map((x, i) => x - taps.current[i]);
      const bpm = Math.round(60000 / (d.reduce((a, b) => a + b, 0) / d.length));
      set({ bpm: Math.max(40, Math.min(200, bpm)) });
    }
  };

  const counting = playing && pos.beat < 0;
  const cur = shapeFor(s.loop[pos.chord], s.loop);
  const next = shapeFor(s.loop[(pos.chord + 1) % s.loop.length], s.loop);

  return (
    <div className="jam">
      <div className="card jam-stage">
        <div className="jam-now">
          <span className="label">{counting ? `Get ready… ${-pos.beat}` : playing ? 'Play now' : 'First chord'}</span>
          {cur && <ChordDiagram chord={cur} width={150} />}
        </div>
        <div className="jam-next">
          <span className="label">Next</span>
          {next && <ChordDiagram chord={next} width={95} showStringNames={false} />}
        </div>
      </div>
      <div className="beats center-row">
        {Array.from({ length: perBar }, (_, i) => <span key={i} className={playing && !counting && pos.beat === i ? 'on' : ''}>{i + 1}</span>)}
      </div>
      <div className="jam-loop">
        {s.loop.map((c, i) => <span key={i} className={'chip' + (playing && !counting && pos.chord === i ? ' on' : '')}>{c}</span>)}
      </div>

      <div className="controls">
        {playing
          ? <button className="btn btn-wide" onClick={stop}><Icon name="stop" /> Stop</button>
          : <button className="btn btn-primary btn-wide" onClick={start}><Icon name="play" /> Start the band</button>}
      </div>

      <details className="card">
        <summary>Speed and beat</summary>
        <label className="slider">Speed: {s.bpm} beats a minute
          <input type="range" min={40} max={200} step={1} value={s.bpm} onChange={e => set({ bpm: +e.target.value })} />
        </label>
        <div className="btn-row">
          <button className="btn" onClick={() => set({ bpm: Math.max(40, s.bpm - 5) })}>−5</button>
          <button className="btn" onClick={() => set({ bpm: Math.min(200, s.bpm + 5) })}>+5</button>
          <button className="btn" onClick={tap}>Tap the speed</button>
        </div>
        <div className="part-chips">
          {BEATS.map(b => <button key={b.id} className={'chip-btn' + (s.beat === b.id ? ' on' : '')} onClick={() => { set({ beat: b.id }); if (playing) stop(); }}>{b.label}</button>)}
        </div>
        <label className="check"><input type="checkbox" checked={s.bass} onChange={e => set({ bass: e.target.checked })} /> Bass notes</label>
        <label className="check"><input type="checkbox" checked={s.strum} onChange={e => set({ strum: e.target.checked })} /> App strums the chord on beat 1</label>
        <div className="part-loops">
          Each chord lasts
          {[1, 2, 4].map(n => <button key={n} className={'chip-btn' + (s.bars === n ? ' on' : '')} onClick={() => set({ bars: n })}>{n} bar{n > 1 ? 's' : ''}</button>)}
        </div>
      </details>

      <div className="card">
        <h2>Pick some chords</h2>
        <div className="part-chips">
          {LOOPS.map(l => (
            <button key={l.join()} className={'chip-btn' + (l.join() === s.loop.join() ? ' on' : '')} onClick={() => set({ loop: l })}>{l.join(' → ')}</button>
          ))}
          <button className={'chip-btn' + (editing ? ' on' : '')} onClick={() => setEditing(v => !v)}>Make my own</button>
        </div>
        <div className="btn-row">
          <button className="btn" onClick={() => { const r = surprise(hard ? 3 : 2); set({ loop: r.loop }); setIdea(r.label); }}>Surprise me</button>
          <label className="check small"><input type="checkbox" checked={hard} onChange={e => setHard(e.target.checked)} /> Allow barre chords</label>
        </div>
        {idea && <p className="muted small"><b>{idea}</b>: {s.loop.join(' → ')}. Hum a melody over it and you're writing a song!</p>}
        {editing && (
          <div className="jam-edit">
            <p className="muted small">Tap chords to add them to the loop (up to 8). Tap one in the loop to remove it.</p>
            <div className="jam-loop">
              {s.loop.map((c, i) => <button key={i} className="chip-btn on" onClick={() => s.loop.length > 1 && set({ loop: s.loop.filter((_, j) => j !== i) })}>{c} ✕</button>)}
            </div>
            <div className="part-chips">
              {PICKABLE.map(n => <button key={n} className="chip-btn" disabled={s.loop.length >= 8} onClick={() => set({ loop: [...s.loop, n] })}>+ {n}</button>)}
            </div>
          </div>
        )}
      </div>
      <RecordTake name={`Jam ${s.loop.join('-')} ${s.bpm}bpm`} />
      <p className="muted small">Go slowly enough that you never stop strumming, even if a chord isn't perfect.</p>
    </div>
  );
}
