import { useMemo, useState } from 'react';
import { Icon } from '../components/Icon';
import { deleteUserSong, parseChordPro, saveUserSong } from '../music/songs';
import { getChord } from '../music/chords';

export const TEMPLATE = `{genre: mine}
{title: My Song}
{artist: }
{tempo: 80}
{time: 4/4}
{comment: Verse}
[G]Put each chord in [C]brackets right [G]before the word
Where it [D]changes. Use [G*2]G*2 to hold for two bars.`;

export function SongEditor({ initial, onDone }: { initial: { id: string; src: string }; onDone: (savedId?: string) => void }) {
  const [src, setSrc] = useState(initial.src);
  const parsed = useMemo(() => parseChordPro(src, initial.id), [src, initial.id]);
  const unknown = parsed.chords.filter(c => !getChord(c));
  return (
    <div className="page">
      <button className="back" onClick={() => onDone()}><Icon name="back" /> Back</button>
      <h1>Your song</h1>
      <p className="muted">
        <b>Easiest:</b> copy a whole song from a chord website (chords on the line above the lyrics) and paste it here. The app converts it for you.
      </p>
      <details className="card"><summary>Writing it yourself</summary><p className="muted">
        Put each chord in brackets right before the word where it changes, e.g. <code>[G]words sung over G [D]words over D</code>.
        Each chord lasts one bar; write [G*2] to hold it for two. Add a tip that shows above the song with <code>{'{note: Capo on fret 2}'}</code>.
        Songs you add are saved only in this browser, for your personal practice.
      </p></details>
      <textarea className="editor" value={src} onChange={e => setSrc(e.target.value)} spellCheck={false} />
      {unknown.length > 0 && <p className="error">The app doesn't have diagrams for: {unknown.join(', ')} yet (they'll still show as names).</p>}
      <p className="small">{parsed.title}: {parsed.steps.length} chord changes, chords {parsed.chords.join(' ')}</p>
      <div className="btn-row">
        <button className="btn btn-primary" onClick={() => { saveUserSong(initial.id, src); onDone(initial.id); }}>Save</button>
        <button className="btn btn-quiet" onClick={() => { if (confirm('Delete this song?')) { deleteUserSong(initial.id); onDone(); } }}>Delete</button>
      </div>
    </div>
  );
}

