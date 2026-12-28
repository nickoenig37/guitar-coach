import { useState } from 'react';
import { ARTIST_GOALS, findSong, songTitle } from '../coach';
import { BUILTIN_SONGS } from '../music/songs';

/** Choose the song everything builds towards. */
export function GoalPicker({ value, onPick }: { value?: string; onPick: (id: string) => void }) {
  const [all, setAll] = useState(false);
  const songs = BUILTIN_SONGS.filter(s => s.genre !== 'practice').sort((a, b) => songTitle(a).localeCompare(songTitle(b)));
  const custom = value && !ARTIST_GOALS.some(g => g.song === value) ? findSong(value) : undefined;
  return (
    <div className="choices">
      {ARTIST_GOALS.map(g => (
        <button key={g.song} className={'choice' + (value === g.song ? ' on' : '')} aria-pressed={value === g.song} onClick={() => onPick(g.song)}>
          <b>{songTitle(findSong(g.song)!)}</b><small>{g.artist}</small>
        </button>
      ))}
      {custom && <button className="choice on" aria-pressed><b>{songTitle(custom)}</b><small>{custom.artist}</small></button>}
      {all ? (
        <label className="slider">Any song in the app
          <select value={value ?? ''} onChange={e => e.target.value && onPick(e.target.value)}>
            <option value="">Choose…</option>
            {songs.map(s => <option key={s.id} value={s.id}>{songTitle(s)}{s.level === 3 ? ' (harder)' : ''}</option>)}
          </select>
        </label>
      ) : <button className="link-btn" onClick={() => setAll(true)}>Choose a different song</button>}
    </div>
  );
}
