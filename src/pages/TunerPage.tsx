import { useEffect, useRef, useState } from 'react';
import { useListener } from '../audio/useListener';
import { NOTE_NAMES, OPEN_MIDI, STRING_NAMES, midiToFreq } from '../music/chords';
import { getCtx, playNote } from '../audio/engine';
import { MicButton } from '../components/Listening';

const TUNINGS = [
  { id: 'std', name: 'Standard (E A D G B E)', shift: [0, 0, 0, 0, 0, 0], tip: '' },
  { id: 'half', name: 'Half step down (Eb Ab Db Gb Bb Eb)', shift: [-1, -1, -1, -1, -1, -1], tip: 'Used by Morgan Wallen ("Whiskey Glasses"), Hendrix and lots of rock. Every string one fret lower. Set it back to standard for the other songs!' },
  { id: 'dropd', name: 'Drop D (D A D G B E)', shift: [-2, 0, 0, 0, 0, 0], tip: 'Only the thick string goes down, to D. Big, heavy power chords with one finger.' },
];
const NOTE_LABEL = (m: number) => NOTE_NAMES[((m % 12) + 12) % 12].replace('C#', 'Db').replace('D#', 'Eb').replace('F#', 'Gb').replace('G#', 'Ab').replace('A#', 'Bb');

export function TunerPage() {
  const listener = useListener('pitch');
  const history = useRef<number[]>([]);
  const [shown, setShown] = useState<number | null>(null);
  const [locked, setLocked] = useState<number | null>(null); // string index chosen by the user, or auto
  const [tuningId, setTuningId] = useState('std');
  const tuning = TUNINGS.find(t => t.id === tuningId)!;
  const OPEN = OPEN_MIDI.map((m, i) => m + tuning.shift[i]);

  useEffect(() => {
    if (listener.pitch) {
      history.current = [...history.current.slice(-4), listener.pitch];
      const sorted = [...history.current].sort((a, b) => a - b);
      setShown(sorted[Math.floor(sorted.length / 2)]);
      return;
    }
    // Quiet: keep the reading up for a moment, then clear it, so an old "In tune!" isn't left standing
    const clear = () => { history.current = []; setShown(null); };
    if (!listener.listening) { clear(); return; }
    const id = window.setTimeout(clear, 1500);
    return () => window.clearTimeout(id);
  }, [listener.pitch, listener.listening]);

  const midiFloat = shown ? 69 + 12 * Math.log2(shown / 440) : null;
  // Which string are they tuning? Either the chosen one, or the closest open string.
  const stringIdx = locked ?? (midiFloat === null ? null :
    OPEN.reduce((best, m, i) => Math.abs(m - midiFloat) < Math.abs(OPEN[best] - midiFloat) ? i : best, 0));
  const targetMidi = stringIdx !== null ? OPEN[stringIdx] : null;
  const cents = midiFloat !== null && targetMidi !== null ? Math.round((midiFloat - targetMidi) * 100) : null;
  const inTune = cents !== null && Math.abs(cents) <= 5;
  const clamped = cents === null ? 0 : Math.max(-50, Math.min(50, cents));
  const nearestName = midiFloat !== null ? NOTE_NAMES[((Math.round(midiFloat) % 12) + 12) % 12] : '–';

  let advice = 'Pluck one string and let it ring.';
  if (cents !== null) {
    if (Math.abs(cents) > 300) advice = `That's a ${nearestName}, far from ${NOTE_LABEL(OPEN[stringIdx!])}. Are you on the right string?`;
    else if (inTune) advice = 'In tune! 🎉 Move on to the next string.';
    else if (cents < 0) advice = 'Too low (flat): tighten the string a little.';
    else advice = 'Too high (sharp): loosen the string a little.';
  }

  return (
    <div className="page">
      <h1>Tuner</h1>
      <p className="muted">Always tune before you practise. Chords sound wrong on an out-of-tune guitar, even when your fingers are right.</p>
      <MicButton {...listener} />

      <div className={'tuner' + (inTune ? ' good' : '')}>
        <div className="tuner-note">{targetMidi !== null && cents !== null ? (tuning.shift[stringIdx!] ? NOTE_LABEL(targetMidi) : STRING_NAMES[stringIdx!].toUpperCase()) : '–'}</div>
        <svg viewBox="0 0 300 160" className="gauge">
          <path d="M30 150 A120 120 0 0 1 270 150" fill="none" stroke="currentColor" strokeOpacity={0.2} strokeWidth={14} strokeLinecap="round" />
          <path d="M140 32 A120 120 0 0 1 160 32" fill="none" stroke="#22c55e" strokeWidth={14} />
          {[-50, -25, 0, 25, 50].map(c => {
            const a = (c / 50) * (Math.PI / 2.4);
            return <line key={c} x1={150 + Math.sin(a) * 100} y1={150 - Math.cos(a) * 100} x2={150 + Math.sin(a) * 110} y2={150 - Math.cos(a) * 110} stroke="currentColor" strokeOpacity={0.5} />;
          })}
          <g style={{ transform: `rotate(${(clamped / 50) * 75}deg)`, transformOrigin: '150px 150px', transition: 'transform 0.15s' }}>
            <line x1={150} y1={150} x2={150} y2={40} stroke={inTune ? '#22c55e' : cents === null ? '#888' : '#f59e0b'} strokeWidth={4} strokeLinecap="round" />
          </g>
          <circle cx={150} cy={150} r={8} fill="currentColor" />
          <text x={22} y={140} className="cd-small">flat</text>
          <text x={258} y={140} className="cd-small">sharp</text>
        </svg>
        <div className="tuner-advice">{listener.listening ? advice : 'Tap "Listen" and allow the microphone.'}</div>
        {shown && <div className="small muted">{shown.toFixed(1)} Hz · heard {nearestName} · {cents! > 0 ? '+' : ''}{cents} cents</div>}
      </div>

      <div className="capo-bar">
        <span>🎛 Tuning</span>
        <select value={tuningId} onChange={e => { setTuningId(e.target.value); setLocked(null); }}>
          {TUNINGS.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        {tuning.tip && <span className="muted small">{tuning.tip}</span>}
      </div>
      <h3>Strings</h3>
      <p className="muted small">Tap a string to hear its correct note, and lock the tuner to it. Tap again for automatic.</p>
      <div className="string-buttons">
        {['low E', 'A', 'D', 'G', 'B', 'high E'].map((l, i) => (
          <button key={i} className={'chip-btn' + (locked === i ? ' on' : '') + (stringIdx === i && cents !== null ? ' active' : '')}
            onClick={() => { getCtx(); playNote(OPEN[i], 0, 0.6); setLocked(locked === i ? null : i); }}>
            {`${6 - i} · ${tuning.shift[i] ? NOTE_LABEL(OPEN[i]) : l}`}<small>{midiToFreq(OPEN[i]).toFixed(0)} Hz</small>
          </button>
        ))}
      </div>
      <p className="muted small">Memory trick for the strings, thickest to thinnest: <b>E</b>ddie <b>A</b>te <b>D</b>ynamite, <b>G</b>ood <b>B</b>ye <b>E</b>ddie.</p>
    </div>
  );
}
