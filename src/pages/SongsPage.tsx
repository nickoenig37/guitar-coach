import { useState } from 'react';
import { useFavs } from '../favs';
import { FavStar } from '../components/FavStar';
import { Icon } from '../components/Icon';
import { BUILTIN_SONGS, loadUserSongs, type Song } from '../music/songs';
import { COUNTRY_PICKING, RIFFS, type Riff } from '../music/riffs';
import { missingChords, songTitle } from '../coach';
import { nav } from '../nav';
import { useProgress, type Progress } from '../progress';

const ARTISTS = ['Morgan Wallen', 'Zach Bryan', 'Luke Combs', 'Dylan Gossett', 'Noah Kahan', 'Sam Barber'];
const SHELVES: { id: Song['genre']; title: string }[] = [
  { id: 'mine', title: 'My songs' }, { id: 'hits', title: 'Country hits' }, { id: 'modern', title: 'Gossett, Kahan and Barber' },
  { id: 'country', title: 'Country classics' }, { id: 'folk', title: 'Folk favourites' }, { id: 'practice', title: 'Practice songs' },
];
const LEVEL = ['', 'Easy', 'Medium', 'Harder'];

const SEEN = 'gc.songs.filter'; // come back to the same view after opening a song (this visit only)

export function SongsPage() {
  const [p] = useProgress();
  const favs = useFavs();
  const [query, setQuery] = useState('');
  const [filter, setFilterState] = useState(() => sessionStorage.getItem(SEEN) ?? 'all');
  const setFilter = (f: string) => { setFilterState(f); sessionStorage.setItem(SEEN, f); };
  const all = [...BUILTIN_SONGS, ...loadUserSongs()];
  const riffs = [...RIFFS, ...COUNTRY_PICKING];
  const q = query.trim().toLowerCase();
  const found = (s: { title: string; artist: string }, chords: string[] = []) => s.title.toLowerCase().includes(q) || s.artist.toLowerCase().includes(q) || chords.some(c => c.toLowerCase() === q);

  const real = all.filter(s => s.genre !== 'practice');
  const byLevel = (a: Song, b: Song) => a.level - b.level;
  const ready = real.filter(s => !missingChords(p, s).length).sort(byLevel);
  const almost = real.filter(s => missingChords(p, s).length === 1).sort(byLevel);

  let body;
  if (q) {
    const songs = all.filter(s => found(s, s.chords)).sort(byLevel), rs = riffs.filter(r => found(r));
    body = songs.length + rs.length
      ? <Shelf title={`${songs.length + rs.length} found`}>{songs.map(s => <SongRow key={s.id} s={s} p={p} fav={favs.includes(s.id)} />)}{rs.map(r => <RiffRow key={r.id} r={r} p={p} fav={favs.includes(r.id)} />)}</Shelf>
      : <p className="muted">Nothing here called "{query}". You can add any song yourself with the button below.</p>;
  } else if (filter === 'ready') {
    body = <>
      {ready.length > 0 && <Shelf title="You know every chord" all>{ready.map(s => <SongRow key={s.id} s={s} p={p} fav={favs.includes(s.id)} />)}</Shelf>}
      {almost.length > 0 && <Shelf title="Just one chord away" all>{almost.map(s => <SongRow key={s.id} s={s} p={p} fav={favs.includes(s.id)} />)}</Shelf>}
      {!ready.length && !almost.length && <p className="muted">This fills up as you learn chords. Most of these songs need only G, C, D and Em, so it won't take long.</p>}
    </>;
  } else if (filter === 'favs') {
    const songs = all.filter(s => favs.includes(s.id)), rs = riffs.filter(r => favs.includes(r.id));
    body = songs.length + rs.length
      ? <Shelf title="Favourites" all>{songs.map(s => <SongRow key={s.id} s={s} p={p} fav />)}{rs.map(r => <RiffRow key={r.id} r={r} p={p} fav />)}</Shelf>
      : <p className="muted">Tap the star next to a song and it shows up here.</p>;
  } else if (filter === 'riffs') {
    body = <>
      <p className="muted">No chords: you pick one string at a time.</p>
      <Shelf title="Famous riffs and tunes" all>{[...RIFFS].sort((a, b) => a.level - b.level).map(r => <RiffRow key={r.id} r={r} p={p} fav={favs.includes(r.id)} />)}</Shelf>
      <Shelf title="Country picking" all>{COUNTRY_PICKING.map(r => <RiffRow key={r.id} r={r} p={p} fav={favs.includes(r.id)} />)}</Shelf>
    </>;
  } else if (ARTISTS.includes(filter)) {
    body = <Shelf title={filter} all>{all.filter(s => s.artist.includes(filter)).sort(byLevel).map(s => <SongRow key={s.id} s={s} p={p} fav={favs.includes(s.id)} />)}</Shelf>;
  } else {
    body = <>
      {ready.length > 0 && <Shelf title="You can play these now" max={4} more={() => setFilter('ready')}>{ready.map(s => <SongRow key={s.id} s={s} p={p} fav={favs.includes(s.id)} />)}</Shelf>}
      {SHELVES.map(g => {
        const list = all.filter(s => s.genre === g.id).sort(byLevel);
        return list.length > 0 && <Shelf key={g.id} title={g.title}>{list.map(s => <SongRow key={s.id} s={s} p={p} fav={favs.includes(s.id)} />)}</Shelf>;
      })}
      <Shelf title="Riffs and picking" max={4} more={() => setFilter('riffs')}>{[...RIFFS].sort((a, b) => a.level - b.level).map(r => <RiffRow key={r.id} r={r} p={p} fav={favs.includes(r.id)} />)}</Shelf>
    </>;
  }

  const chips: [string, string][] = [['all', 'All'], ['ready', 'I can play'], ['favs', 'Favourites'], ['riffs', 'Riffs'], ...ARTISTS.map(a => [a, a] as [string, string])];
  return (
    <div className="page">
      <h1>Songs</h1>
      <label className="search"><Icon name="search" /><input type="search" aria-label="Search songs" placeholder="Song, artist or chord" value={query} onChange={e => setQuery(e.target.value)} /></label>
      {!q && <div className="chip-scroll" role="group" aria-label="Show">
        {chips.map(([id, name]) => <button key={id} className={'chip-btn' + (filter === id ? ' on' : '')} aria-pressed={filter === id} onClick={() => setFilter(id)}>{name}</button>)}
      </div>}
      {body}
      <button className="btn btn-wide" onClick={() => nav('song', 'user-' + Date.now(), 'edit')}><Icon name="plus" /> Add your own song</button>
    </div>
  );
}

/** A titled list that starts short, so the page doesn't go on forever. */
function Shelf({ title, children, max = 5, all, more }: { title: string; children: React.ReactNode; max?: number; all?: boolean; more?: () => void }) {
  const [open, setOpen] = useState(!!all);
  const rows = (Array.isArray(children) ? children.flat() : [children]).filter(Boolean);
  const hidden = open ? 0 : Math.max(0, rows.length - max);
  return (
    <section>
      <h2>{title}</h2>
      <div className="row-list songs">{hidden > 1 ? rows.slice(0, max) : rows}</div>
      {hidden > 1 && <button className="link-btn" onClick={() => (more ? more() : setOpen(true))}>Show all {rows.length}</button>}
    </section>
  );
}

function Row({ id, title, sub, right, fav }: { id: string; title: string; sub: string; right: React.ReactNode; fav: boolean }) {
  return (
    <div className="song-line">
      <button className="row" onClick={() => nav('song', id)}><span><b>{title}</b><small>{sub}</small></span>{right}</button>
      <FavStar id={id} on={fav} />
    </div>
  );
}

function Status({ n, max, fallback }: { n: number; max: number; fallback: React.ReactNode }) {
  if (n >= max) return <span className="tag good"><Icon name="trophy" size={16} /> Mastered</span>;
  if (n > 0) return <span className="mini-bar" role="img" aria-label={`${Math.round(n / max * 100)}% done`}><i style={{ width: `${n / max * 100}%` }} /></span>;
  return <>{fallback}</>;
}

function SongRow({ s, p, fav }: { s: Song; p: Progress; fav: boolean }) {
  const miss = missingChords(p, s);
  const known = s.chords.length - miss.length;
  return <Row id={s.id} title={songTitle(s)} fav={fav} sub={`${s.artist ? s.artist + ' · ' : ''}${s.chords.join(' ')}`}
    right={<Status n={p.songStages[s.id] ?? 0} max={6} fallback={!miss.length ? <span className="tag good">Ready</span> : miss.length === 1 && known > 0 ? <span className="tag">Learn {miss[0]}</span> : <span className="tag dim">{LEVEL[s.level]}</span>} />} />;
}

function RiffRow({ r, p, fav }: { r: Riff; p: Progress; fav: boolean }) {
  return <Row id={r.id} title={r.title} fav={fav} sub={r.artist} right={<Status n={p.songStages[r.id] ?? 0} max={4} fallback={<span className="tag dim">{LEVEL[r.level]}</span>} />} />;
}
