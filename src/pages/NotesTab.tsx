// Fretboard notes trainer: learn the note names on the low strings (the key to barre chords and bass walks).
import { Icon } from '../components/Icon';
import { useEffect, useRef, useState } from 'react';
import { NOTE_NAMES, OPEN_MIDI, STRING_NAMES } from '../music/chords';
import { getCtx, playNote } from '../audio/engine';
import { useHeld, useListener } from '../audio/useListener';
import { LevelMeter, MicButton } from '../components/Listening';
import { updateProgress } from '../progress';

const FRETS = 12;
const NICE = ['C', 'C#/Db', 'D', 'D#/Eb', 'E', 'F', 'F#/Gb', 'G', 'G#/Ab', 'A', 'A#/Bb', 'B'];
const NATURAL = [0, 2, 4, 5, 7, 9, 11];
type Set_ = 'E' | 'EA' | 'all';
const SETS: Record<Set_, { label: string; strings: number[] }> = {
  E: { label: 'Low E string', strings: [0] },
  EA: { label: 'E + A strings', strings: [0, 1] },
  all: { label: 'All strings', strings: [0, 1, 2, 3, 4, 5] },
};
const BEST = 'gc.notes.best';

interface Q { string: number; fret: number }
const midiOf = (q: Q) => OPEN_MIDI[q.string] + q.fret;
const pc = (q: Q) => midiOf(q) % 12;

function newQ(set: Set_, naturalsOnly: boolean, prev?: Q): Q {
  for (;;) {
    const strings = SETS[set].strings;
    const q = { string: strings[Math.floor(Math.random() * strings.length)], fret: Math.floor(Math.random() * (FRETS + 1)) };
    if (naturalsOnly && !NATURAL.includes(pc(q))) continue;
    if (prev && prev.string === q.string && prev.fret === q.fret) continue;
    return q;
  }
}

function Fretboard({ q, reveal }: { q: Q | null; reveal: boolean }) {
  const W = 640, H = 170, left = 34, right = 10, top = 16, gap = (H - top - 26) / 5;
  const fx = (f: number) => left + ((W - left - right) * f) / FRETS;
  const sy = (s: number) => top + (5 - s) * gap; // low E at the bottom, like looking down at the guitar
  return (
    <svg className="fretboard" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Guitar fretboard">
      <rect x={left} y={top - 6} width={W - left - right} height={gap * 5 + 12} rx={6} fill="#6b3f1d" />
      {[3, 5, 7, 9].map(f => <circle key={f} cx={(fx(f - 1) + fx(f)) / 2} cy={sy(2.5)} r={6} fill="#e9d6b0" opacity={0.7} />)}
      <circle cx={(fx(11) + fx(12)) / 2} cy={sy(1.5)} r={6} fill="#e9d6b0" opacity={0.7} />
      <circle cx={(fx(11) + fx(12)) / 2} cy={sy(3.5)} r={6} fill="#e9d6b0" opacity={0.7} />
      {Array.from({ length: FRETS + 1 }, (_, f) => (
        <g key={f}>
          <line x1={fx(f)} y1={top - 6} x2={fx(f)} y2={top + gap * 5 + 6} stroke={f === 0 ? '#fff8ec' : '#c9c9c9'} strokeWidth={f === 0 ? 6 : 2} />
          {f > 0 && <text x={(fx(f - 1) + fx(f)) / 2} y={H - 4} fontSize={12} textAnchor="middle" fill="#c9b8f0" fontWeight={700}>{f}</text>}
        </g>
      ))}
      {STRING_NAMES.map((n, s) => (
        <g key={s}>
          <line x1={left} y1={sy(s)} x2={W - right} y2={sy(s)} stroke="#f1e3c4" strokeWidth={3.2 - s * 0.4} />
          <text x={12} y={sy(s) + 4} fontSize={13} textAnchor="middle" fill="#fff8ec" fontWeight={800}>{n}</text>
        </g>
      ))}
      {q && (
        <g>
          <circle cx={q.fret === 0 ? left - 10 : (fx(q.fret - 1) + fx(q.fret)) / 2} cy={sy(q.string)} r={13} fill={reveal ? '#5cff8a' : '#ffd23f'} stroke="#160b33" strokeWidth={3} />
          <text x={q.fret === 0 ? left - 10 : (fx(q.fret - 1) + fx(q.fret)) / 2} y={sy(q.string) + 5} fontSize={13} textAnchor="middle" fontWeight={800} fill="#160b33">
            {reveal ? NOTE_NAMES[pc(q)] : '?'}
          </text>
        </g>
      )}
    </svg>
  );
}

export function NotesTab() {
  const [mode, setMode] = useState<'name' | 'find'>('name');
  const [set, setSet] = useState<Set_>('E');
  const [naturals, setNaturals] = useState(true);
  const [q, setQ] = useState<Q>(() => newQ('E', true));
  const [picked, setPicked] = useState<number | null>(null);
  const [score, setScore] = useState({ right: 0, total: 0, streak: 0 });
  const [best, setBest] = useState(() => +(localStorage.getItem(BEST) ?? 0));
  const listener = useListener('pitch');
  const heardMidi = listener.pitch ? Math.round(69 + 12 * Math.log2(listener.pitch / 440)) : null;
  // "Find it" mode: the exact note (right octave = right place on that string, or the same note elsewhere)
  const found = mode === 'find' && picked === null && heardMidi === midiOf(q);
  const held = useHeld(found, 250);
  const handled = useRef(false);

  const next = (s = set, n = naturals) => { setQ(prev => newQ(s, n, prev)); setPicked(null); handled.current = false; };
  const record = (ok: boolean) => {
    const streak = ok ? score.streak + 1 : 0;
    setScore(v => ({ right: v.right + (ok ? 1 : 0), total: v.total + 1, streak }));
    if (streak > best) { setBest(streak); localStorage.setItem(BEST, String(streak)); }
    if (ok && (streak % 5 === 0 || streak === 10)) updateProgress(p => ({ ...p, notesBest: Math.max(p.notesBest ?? 0, streak) })); // also counts as a practice day
  };
  const answer = (n: number) => {
    if (picked !== null) return;
    setPicked(n);
    record(n === pc(q));
    getCtx();
    playNote(midiOf(q), 0, 0.6);
  };
  useEffect(() => {
    if (held && !handled.current) {
      handled.current = true;
      setPicked(pc(q));
      record(true);
      const id = window.setTimeout(() => next(), 900);
      return () => window.clearTimeout(id);
    }
  }, [held]); // eslint-disable-line react-hooks/exhaustive-deps

  const choices = naturals ? NATURAL : NATURAL.concat([1, 3, 6, 8, 10]).sort((a, b) => a - b);
  const ok = picked !== null && picked === pc(q);

  return (
    <div className="notes-trainer">
      <div className="tabs filter-tabs">
        <button className={mode === 'name' ? 'on' : ''} onClick={() => { setMode('name'); next(); }}>Name the note</button>
        <button className={mode === 'find' ? 'on' : ''} onClick={() => { setMode('find'); next(); }}>Find and play it</button>
      </div>
      <div className="part-chips">
        {(Object.keys(SETS) as Set_[]).map(k => <button key={k} className={'chip-btn' + (set === k ? ' on' : '')} onClick={() => { setSet(k); next(k); }}>{SETS[k].label}</button>)}
        <label className="check small"><input type="checkbox" checked={!naturals} onChange={e => { setNaturals(!e.target.checked); next(set, !e.target.checked); }} /> Include sharps/flats</label>
      </div>
      <div className="ear-score">
        <span>{score.right} of {score.total} right</span><span>Streak {score.streak}</span><span>Best {best}</span>
      </div>

      {mode === 'name' ? (
        <div className="card">
          <p className="center-text">What note is the <b className="hl">?</b> ({STRING_NAMES[q.string]} string, {q.fret === 0 ? 'open' : `fret ${q.fret}`})</p>
          <Fretboard q={q} reveal={picked !== null} />
          <div className="note-choices">
            {choices.map(n => (
              <button key={n} className={'ear-opt' + (picked !== null && n === pc(q) ? ' right' : '') + (picked === n && n !== pc(q) ? ' wrong' : '')} onClick={() => answer(n)}>{NICE[n]}</button>
            ))}
          </div>
          {picked !== null && (
            <div className="ear-result">
              <p className="big">{ok ? 'Yes!' : `It's ${NICE[pc(q)]}.`}</p>
              <button className="btn btn-primary" onClick={() => next()}>Next ▶</button>
            </div>
          )}
        </div>
      ) : (
        <div className="card">
          <p className="center-text big-note">Play <b className="hl">{NICE[pc(q)]}</b> on the <b>{STRING_NAMES[q.string]}</b> string</p>
          <Fretboard q={picked !== null ? q : null} reveal={picked !== null} />
          <MicButton listening={listener.listening} start={listener.start} stop={listener.stop} error={listener.error} />
          {listener.listening && (
            <div className="center-text">
              <LevelMeter level={listener.level} />
              <p className="muted">{heardMidi !== null ? `Hearing ${NOTE_NAMES[((heardMidi % 12) + 12) % 12]}${heardMidi % 12 === pc(q) && heardMidi !== midiOf(q) ? ' (right note, wrong place: stay on the ' + STRING_NAMES[q.string] + ' string, frets 0–12)' : ''}` : 'Listening…'}</p>
            </div>
          )}
          {picked !== null && <p className="big center-text">{picked === -1 ? `It's at ${q.fret === 0 ? 'the open string' : 'fret ' + q.fret}. Try the next one!` : `Found it! (fret ${q.fret})`}</p>}
          <div className="btn-row center-row">
            <button className="btn" onClick={() => { getCtx(); playNote(midiOf(q), 0, 0.6); }}><Icon name="speaker" /> Hear it</button>
            <button className="btn" disabled={picked !== null} onClick={() => { setPicked(-1); record(false); }}>Show me</button>
            <button className="btn" onClick={() => next()}>Skip ▶</button>
          </div>
        </div>
      )}
      <div className="card tip-card">
        <b>The trick:</b> learn the <b>natural notes</b> first: E F G A B C D E. Every pair is 2 frets apart, except <b>E→F</b> and <b>B→C</b>, which sit right next to each other. A sharp (#) is one fret up, a flat (b) one fret down. At fret 12 everything starts over.
      </div>
    </div>
  );
}
