import { Icon } from './Icon';
import { NOTE_NAMES, chordMidiNotes, getChord } from '../music/chords';

/** 12 bars showing which notes the microphone hears. Notes that belong to the target chord are outlined. */
export function NoteBars({ chroma, target }: { chroma: number[]; target?: string }) {
  const chord = target ? getChord(target) : undefined;
  const want = new Set(chord ? chordMidiNotes(chord).map(m => m % 12) : []);
  // Show starting from E for guitar players
  const order = [4, 5, 6, 7, 8, 9, 10, 11, 0, 1, 2, 3];
  const max = Math.max(0.0001, ...chroma);
  return (
    <div className="note-bars" aria-label="Notes heard">
      {order.map(pc => (
        <div key={pc} className={'nb' + (want.has(pc) ? ' want' : '')}>
          <div className="nb-track"><div className="nb-fill" style={{ height: `${(chroma[pc] / max) * 100}%` }} /></div>
          <span>{NOTE_NAMES[pc]}</span>
        </div>
      ))}
    </div>
  );
}

export function LevelMeter({ level }: { level: number }) {
  return <div className="level"><div style={{ width: `${Math.round(level * 100)}%` }} /></div>;
}

export function MicButton({ listening, start, stop, error }: { listening: boolean; start: () => void; stop: () => void; error: string | null }) {
  return (
    <div className="mic-row">
      <button className={'btn btn-wide ' + (listening ? 'btn-danger' : 'btn-primary')} onClick={listening ? stop : start}>
        <Icon name={listening ? 'stop' : 'mic'} /> {listening ? 'Stop listening' : 'Listen to me play'}
      </button>
      {error && <p className="error">{error}</p>}
    </div>
  );
}
