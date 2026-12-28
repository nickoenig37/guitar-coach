import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { RecordTake } from '../components/RecordTake';
import { useWakeLock } from '../useWakeLock';
import { useFavs } from '../favs';
import { FavStar } from '../components/FavStar';
import { BUILTIN_SONGS, deleteUserSong, EASY_SWAPS, easySwap, loadUserSongs, parseChordPro, recordingCapo, saveUserSong, type Song } from '../music/songs';
import { getChord, shapeFor } from '../music/chords';
import { STRUM_MAP, swingOf } from '../music/strums';
import { ChordDiagram } from '../components/ChordDiagram';
import { BeatClock, click, getCtx, playSlot, setCapo } from '../audio/engine';
import { RhythmGame, DENSITY_LABEL, type Density } from './RhythmGame';
import { SongBuildUp } from './SongBuildUp';
import { RecordingPlayer } from '../components/RecordingPlayer';
import { COUNTRY_PICKING, RIFFS, STRING_COLORS, STRING_LABEL, type Riff } from '../music/riffs';
import { RiffPlayer } from './RiffPlayer';
import { Mascot, SpeechBubble } from '../components/Mascot';
import { useHeld, useListener } from '../audio/useListener';
import { matchesTarget } from '../audio/detect';
import { LevelMeter } from '../components/Listening';
import { useProgress } from '../progress';

export function SongsPage({ onOpenChord, initial }: { onOpenChord: (name: string) => void; initial?: string }) {
  const [userSongs, setUserSongs] = useState(loadUserSongs);
  const [openId, setOpenId] = useState<string | null>(initial ?? null);
  const [editing, setEditing] = useState<{ id: string; src: string } | null>(null);
  const all = [...BUILTIN_SONGS, ...userSongs];
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'easy' | 'mine'>('all');
  const [prog] = useProgress();
  const favs = useFavs();
  const knows = (c: string) => (prog.learned[getChord(c)?.name ?? c] ?? 0) >= 3;
  const q = query.trim().toLowerCase();
  const show = (title: string, artist: string, level: number, chords: string[]) =>
    (!q || title.toLowerCase().includes(q) || artist.toLowerCase().includes(q) || chords.some(c => c.toLowerCase() === q)) &&
    (filter !== 'easy' || level === 1) &&
    (filter !== 'mine' || chords.every(knows));
  const song = all.find(s => s.id === openId);
  const riff = [...RIFFS, ...COUNTRY_PICKING].find(r => r.id === openId);

  if (editing) {
    return <SongEditor initial={editing} onDone={(saved) => {
      setEditing(null);
      setUserSongs(loadUserSongs());
      if (saved) setOpenId(saved);
    }} />;
  }
  if (riff) return <RiffPlayer key={riff.id} riff={riff} onBack={() => setOpenId(null)} />;
  if (song) {
    const isUser = userSongs.some(s => s.id === song.id);
    return <EasySongPlayer key={song.id} song={song} onBack={() => setOpenId(null)} onOpenChord={onOpenChord}
      isUser={isUser}
      onEdit={() => setEditing(isUser
        ? { id: song.id, src: song.source }
        // built-in song: edit your own copy (e.g. to add the lyrics)
        : { id: 'user-' + Date.now(), src: song.source.replace(/\{title:\s*(.*?)\s*\}/, (_m, t: string) => `{title: ${t.replace(/\s*\(chord chart\)/i, '')} (my version)}`) })} />;
  }
  return (
    <div className="page">
      <h1>Songs</h1>
      <div className="hero">
        <Mascot mood="rock" size={78} />
        <SpeechBubble>Pick a song and let's jam! Every song has a <b>step-by-step</b> path and a <b>🎮 Rock Band-style</b> game that listens to you play.</SpeechBubble>
      </div>
      <div className="song-search">
        <input type="search" placeholder="🔎 Search songs, artists or a chord (e.g. G)" value={query} onChange={e => setQuery(e.target.value)} />
        <div className="tabs filter-tabs">
          <button className={filter === 'all' ? 'on' : ''} onClick={() => setFilter('all')}>All</button>
          <button className={filter === 'easy' ? 'on' : ''} onClick={() => setFilter('easy')}>● Easy</button>
          <button className={filter === 'mine' ? 'on' : ''} onClick={() => setFilter('mine')} title="Only songs whose chords you've already learned in the Chord library">✅ Chords I know</button>
        </div>
      </div>
      <div className="tabs filter-tabs artist-chips">
        {ARTISTS.map(a => (
          <button key={a} className={q === a.toLowerCase() ? 'on' : ''} onClick={() => setQuery(q === a.toLowerCase() ? '' : a)}>{a}</button>
        ))}
      </div>
      {favs.length > 0 && (() => {
        const favSongs = all.filter(s => favs.includes(s.id) && show(s.title, s.artist, s.level, s.chords));
        const favRiffs = [...RIFFS, ...COUNTRY_PICKING].filter(r => favs.includes(r.id) && show(r.title, r.artist, r.level, []));
        if (!favSongs.length && !favRiffs.length) return null;
        return (
          <section>
            <h2>⭐ My favourites</h2>
            {favSongs.length > 0 && <div className="song-list">{favSongs.map(s => <SongRow key={s.id} s={s} open={setOpenId} fav />)}</div>}
            {favRiffs.length > 0 && <RiffList title="" blurb="" riffs={favRiffs} open={setOpenId} favs={favs} />}
          </section>
        );
      })()}
      {filter !== 'mine' && <RiffList title="🎸 Pick the notes: famous riffs & melodies"
        blurb="No chords: you pick one string at a time. The game has one lane per string, with the fret number on each gem."
        riffs={RIFFS.filter(r => show(r.title, r.artist, r.level, []))} open={setOpenId} favs={favs} />}
      {(['hits', 'country', 'modern', 'folk', 'practice', 'mine'] as const).map(g => {
        // easiest first (the sort is stable, so songs of the same level keep their order)
        const list = all.filter(s => s.genre === g && show(s.title, s.artist, s.level, s.chords)).sort((a, b) => a.level - b.level);
        const picks = g === 'country' && filter !== 'mine' ? COUNTRY_PICKING.filter(r => show(r.title, r.artist, r.level, [])) : [];
        if (!list.length && !picks.length) return null;
        return (
      <Fragment key={g}>
      {list.length > 0 && <section>
      <h2>{GENRE_LABEL[g]}</h2>
      <div className="song-list">
        {list.map(s => <SongRow key={s.id} s={s} open={setOpenId} fav={favs.includes(s.id)} />)}
      </div>
      </section>}
      <RiffList title="🤠 Country picking lessons"
        blurb="Bass notes, bass walks and fingerpicking: the sounds that make it country. Same Rock Band-style game, one lane per string."
        riffs={picks} open={setOpenId} favs={favs} />
      </Fragment>
        );
      })}
      {filter === 'mine' && !all.some(s => show(s.title, s.artist, s.level, s.chords)) && (
        <p className="muted">No songs yet where you know every chord. Learn chords in the 🖐 Chords tab (get each one right 3 times) and this list fills up!</p>
      )}
      <button className="btn" onClick={() => setEditing({ id: 'user-' + Date.now(), src: TEMPLATE })}>＋ Add your own song</button>
    </div>
  );
}

// quick picks under the search box (tap again to clear)
const ARTISTS = ['Morgan Wallen', 'Zach Bryan', 'Dylan Gossett', 'Luke Combs', 'Noah Kahan', 'Sam Barber'];

const GENRE_LABEL = { hits: '🔥 Country hits', country: '🤠 Country classics & cowboy songs', modern: '🎸 Sam Barber, Noah Kahan & Dylan Gossett', folk: '🪕 Folk & traditional', practice: '🎯 Practice progressions', mine: '✏️ My songs' };

function SongRow({ s, open, fav }: { s: Song; open: (id: string) => void; fav: boolean }) {
  return (
    <button className="song-row" onClick={() => open(s.id)}>
      <FavStar id={s.id} on={fav} />
      <div>
        <b>{s.title.replace(/\s*\(chord chart\)/i, '')}</b>
        <span className="muted small">{s.artist}</span>
      </div>
      <div className="song-chords">{s.chords.map(c => <span key={c} className="chip">{c}</span>)}</div>
      <span className="stars" title="Difficulty">{'●'.repeat(s.level)}{'○'.repeat(3 - s.level)}</span>
      <StageBadge id={s.id} />
    </button>
  );
}

function RiffList({ title, blurb, riffs, open, favs }: { title: string; blurb: string; riffs: Riff[]; open: (id: string) => void; favs: string[] }) {
  if (!riffs.length) return null;
  return (
    <section>
      {title && <h2>{title}</h2>}
      {blurb && <p className="muted small">{blurb}</p>}
      <div className="song-list">
        {riffs.map(r => (
          <button key={r.id} className="song-row riff-row" onClick={() => open(r.id)}>
            <FavStar id={r.id} on={favs.includes(r.id)} />
            <div>
              <b>{r.title}</b>
              <span className="muted small">{r.artist}</span>
            </div>
            <div className="song-chords">{[...new Set(r.notes.map(n => n.string))].sort((a, b) => b - a).map(s => <span key={s} className="chip string-chip" style={{ background: STRING_COLORS[s] }}>{STRING_LABEL[s]}</span>)}</div>
            <span className="stars" title="Difficulty">{'●'.repeat(r.level)}{'○'.repeat(3 - r.level)}</span>
            <StageBadge id={r.id} max={4} />
          </button>
        ))}
      </div>
    </section>
  );
}

function StageBadge({ id, max = 6 }: { id: string; max?: number }) {
  const [p] = useProgress();
  const n = p.songStages[id] ?? 0;
  if (!n) return null;
  return <span className="chip">{n >= max ? '🏆 Mastered' : `Step ${n}/${max}`}</span>;
}

const TEMPLATE = `{genre: mine}
{title: My Song}
{artist: }
{tempo: 80}
{time: 4/4}
{comment: Verse}
[G]Put each chord in [C]brackets right [G]before the word
Where it [D]changes. Use [G*2]G*2 to hold for two bars.`;

function SongEditor({ initial, onDone }: { initial: { id: string; src: string }; onDone: (savedId?: string) => void }) {
  const [src, setSrc] = useState(initial.src);
  const parsed = useMemo(() => parseChordPro(src, initial.id), [src, initial.id]);
  const unknown = parsed.chords.filter(c => !getChord(c));
  return (
    <div className="page">
      <button className="back" onClick={() => onDone()}>‹ Songs</button>
      <h1>Song editor</h1>
      <p className="muted small">
        <b>Easiest:</b> copy a whole song from a chord website (chords on the line above the lyrics) and paste it here. The app converts it for you.
        Or write it in ChordPro: put each chord in brackets right before the word where it changes, e.g. <code>[G]words sung over G [D]words over D</code>.
        Each chord lasts one bar; write [G*2] to hold it for two. Add a tip that shows above the song with <code>{'{note: Capo on fret 2}'}</code>.
        Songs you add are saved only in this browser, for your personal practice.
      </p>
      <textarea className="editor" value={src} onChange={e => setSrc(e.target.value)} spellCheck={false} />
      {unknown.length > 0 && <p className="error">The app doesn't have diagrams for: {unknown.join(', ')} yet (they'll still show as names).</p>}
      <p className="small">{parsed.title}: {parsed.steps.length} chord changes, chords {parsed.chords.join(' ')}</p>
      <div className="btn-row">
        <button className="btn btn-primary" onClick={() => { saveUserSong(initial.id, src); onDone(initial.id); }}>Save</button>
        <button className="btn btn-danger" onClick={() => { deleteUserSong(initial.id); onDone(); }}>Delete</button>
      </div>
    </div>
  );
}

type Mode = 'build' | 'game' | 'along' | 'wait';

type PlayerProps = { song: Song; onBack: () => void; onOpenChord: (n: string) => void; onEdit: () => void; isUser: boolean };

/** Wraps the player with the "easy chords" switch (Fmaj7 for F, Bm7 for Bm), remembered per song. */
function EasySongPlayer(props: PlayerProps) {
  const key = 'gc.easy.' + props.song.id;
  const [easy, setEasy] = useState(() => localStorage.getItem(key) === '1');
  const swapped = useMemo(() => easySwap(props.song), [props.song]);
  const toggle = (on: boolean) => { setEasy(on); localStorage.setItem(key, on ? '1' : '0'); };
  return <SongPlayer {...props} song={easy && swapped ? swapped : props.song}
    easy={swapped ? { on: easy, set: toggle, swaps: props.song.chords.filter(c => EASY_SWAPS[c]) } : undefined} />;
}

function SongPlayer({ song, onBack, onOpenChord, onEdit, isUser, easy }: PlayerProps & { easy?: { on: boolean; set: (on: boolean) => void; swaps: string[] } }) {
  const [mode, setMode] = useState<Mode>('build');
  const favs = useFavs();
  const [density, setDensity] = useState<Density>('beat');
  const [gameSpeed, setGameSpeed] = useState(0.75);
  const [speed, setSpeed] = useState(0.75);
  const [playing, setPlaying] = useState(false);
  const [step, setStep] = useState(0);
  const [beat, setBeat] = useState(-1); // beat within the bar
  const [countIn, setCountIn] = useState(0);
  const [backing, setBacking] = useState(true);
  const [clickOn, setClickOn] = useState(true);
  const [done, setDone] = useState(false);
  const live = useRef({ backing, clickOn });
  live.current = { backing, clickOn };
  const [, update] = useProgress();
  const clockRef = useRef<BeatClock | null>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  // Sheet text size and full-height mode (handy for an iPad on a music stand), remembered between songs
  const [sheetSize, setSheetSize] = useState(() => +(localStorage.getItem('gc.sheet.size') ?? 1) || 1);
  const [tall, setTall] = useState(() => localStorage.getItem('gc.sheet.tall') === '1');
  const resize = (d: number) => setSheetSize(v => { const n = Math.round(Math.max(0.8, Math.min(2.2, v + d)) * 10) / 10; localStorage.setItem('gc.sheet.size', String(n)); return n; });
  const toggleTall = () => setTall(v => { localStorage.setItem('gc.sheet.tall', v ? '0' : '1'); return !v; });
  const bpm = Math.round(song.bpm * speed);
  const pattern = STRUM_MAP[song.strum];
  const recCapo = recordingCapo(song.note);
  const [capo, setCapoState] = useState(() => parseInt(localStorage.getItem('gc.capo.' + song.id) ?? '0', 10) || 0);
  useEffect(() => { setCapo(capo); return () => setCapo(0); }, [capo]);
  const changeCapo = (k: number) => { setCapoState(k); localStorage.setItem('gc.capo.' + song.id, String(k)); };
  useEffect(() => { // "Yes, set capo N" from the game's results card
    const on = (e: Event) => { const k = (e as CustomEvent<number>).detail; setCapoState(k); localStorage.setItem('gc.capo.' + song.id, String(k)); };
    window.addEventListener('gc-set-capo', on);
    return () => window.removeEventListener('gc-set-capo', on);
  }, [song.id]);

  // ---- Play-along mode: a beat clock walks through the song ----
  const timeline = useMemo(() => {
    const t: { step: number; beatInBar: number }[] = [];
    song.steps.forEach((s, i) => { for (let b = 0; b < s.bars * song.beatsPerBar; b++) t.push({ step: i, beatInBar: b % song.beatsPerBar }); });
    return t;
  }, [song]);

  const stop = () => { clockRef.current?.stop(); clockRef.current = null; setPlaying(false); setBeat(-1); setCountIn(0); };

  const startAlong = (fromStep = 0) => {
    stop();
    const firstBeat = timeline.findIndex(t => t.step === fromStep);
    const bpb = song.beatsPerBar;
    const clock = new BeatClock({
      bpm, subdivisions: 1,
      onTick: (tick, time) => {
        const i = tick - bpb + firstBeat;
        if (tick < bpb) { click(time, tick === 0); return; }
        if (i >= timeline.length) return;
        const { step: s, beatInBar } = timeline[i];
        if (live.current.clickOn) click(time, beatInBar === 0);
        const chord = getChord(song.steps[s].chord);
        if (live.current.backing && chord && pattern) {
          // play the suggested strum pattern quietly
          const slots = pattern.slots;
          for (let h = 0; h < 2; h++) {
            const c = slots[(beatInBar * 2 + h) % slots.length];
            playSlot(chord, c, beatInBar * 2 + h, time + h * (30 + 60 * swingOf(pattern.id)) / bpm, 0.16);
          }
        }
      },
      onVisual: (tick) => {
        if (tick < bpb) { setCountIn(bpb - tick); return; }
        setCountIn(0);
        const i = tick - bpb + firstBeat;
        if (i >= timeline.length) {
          stop();
          update(p => ({ ...p, songsPlayed: { ...p.songsPlayed, [song.id]: (p.songsPlayed[song.id] ?? 0) + 1 } }));
          return;
        }
        setStep(timeline[i].step);
        setBeat(timeline[i].beatInBar);
      },
    });
    clockRef.current = clock;
    getCtx();
    clock.start();
    setPlaying(true);
  };

  useEffect(() => () => clockRef.current?.stop(), []);
  useEffect(() => stop, [song]); // switched to or from the easy chords: stop playing the old ones
  useEffect(() => { if (clockRef.current) clockRef.current.opts.bpm = bpm; }, [bpm]);

  // ---- Wait-for-me mode: the mic listens and moves on when you play the right chord ----
  const listener = useListener('chord');
  useWakeLock(playing);
  const target = song.steps[step]?.chord;
  // chords the app has no shape for can't be checked, so they pass automatically
  const correct = mode === 'wait' && listener.listening && !!target && (!getChord(target) || matchesTarget(listener.scores, target, listener.notes));
  const held = useHeld(correct, 450);
  useEffect(() => {
    if (mode !== 'wait' || !held) return;
    let next = step + 1;
    // (chords the app has no shape for can't be heard, so walk past them)
    while (next < song.steps.length && (song.steps[next].chord === song.steps[step].chord || !getChord(song.steps[next].chord))) next++;
    if (next >= song.steps.length) {
      update(p => ({
        ...p,
        songsPlayed: { ...p.songsPlayed, [song.id]: (p.songsPlayed[song.id] ?? 0) + 1 },
        songStages: { ...p.songStages, [song.id]: Math.max(p.songStages[song.id] ?? 0, 2) },
      }));
      listener.stop();
      setStep(0);
      setDone(true);
    } else setStep(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [held]);
  const switchMode = (m: Mode) => { stop(); listener.stop(); setMode(m); setDone(false); };

  // keep the current line in view
  useEffect(() => {
    const el = sheetRef.current?.querySelector('.seg.current');
    el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [step]);

  const cur = shapeFor(song.steps[step]?.chord ?? '', song.chords);
  const nextStep = song.steps.slice(step + 1).find(s => s.chord !== song.steps[step]?.chord);
  const nxt = nextStep ? shapeFor(nextStep.chord, song.chords) : undefined;

  return (
    <div className="page player">
      <div className="player-head">
        <button className="back" onClick={() => { stop(); onBack(); }}>‹ Songs</button>
        <button className="back" onClick={onEdit}>{isUser ? '✎ Edit' : /chord chart/i.test(song.title) ? '✎ Add lyrics' : '✎ Make my own copy'}</button>
        <FavStar id={song.id} on={favs.includes(song.id)} />
      </div>
      <h1>{song.title}</h1>
      <p className="muted small">{song.artist} · {song.beatsPerBar}/4 time · {song.bpm} BPM · strum: {pattern?.name ?? 'any'}</p>
      {song.note && <p className="tip small">{song.note}</p>}
      <div className="capo-bar">
        <span>🎚 My capo</span>
        <select value={capo} onChange={e => changeCapo(+e.target.value)}>
          <option value={-1}>No capo, tuned ½ step down</option>
          <option value={0}>No capo</option>
          {[1, 2, 3, 4, 5, 6, 7].map(k => <option key={k} value={k}>Fret {k}</option>)}
        </select>
        {recCapo !== 0 && capo !== recCapo && <button className="chip-btn" onClick={() => changeCapo(recCapo)}>Match the recording ({recCapo > 0 ? `fret ${recCapo}` : '½ step down'})</button>}
        <span className="muted small">{capo > 0 ? `Same chord shapes; the app listens and plays ${capo} fret${capo > 1 ? 's' : ''} higher.` : capo < 0 ? 'Same chord shapes; the app listens and plays a half step lower.' : 'Set this if you put a capo on, so the app still hears your chords right.'}</span>
      </div>
      {easy && (
        <label className="check easy-swap">
          <input type="checkbox" checked={easy.on} onChange={e => easy.set(e.target.checked)} />
          🪶 Easy chords: {easy.swaps.map(c => `${EASY_SWAPS[c]} instead of ${c}`).join(', ')} (no barre!)
        </label>
      )}
      <RecordingPlayer song={song} />

      <div className="tabs tabs4">
        <button className={mode === 'build' ? 'on' : ''} onClick={() => switchMode('build')}>🪜 Step by step</button>
        <button className={mode === 'game' ? 'on' : ''} onClick={() => switchMode('game')}>🎮 Rhythm game</button>
        <button className={mode === 'along' ? 'on' : ''} onClick={() => switchMode('along')}>▶ Play along</button>
        <button className={mode === 'wait' ? 'on' : ''} onClick={() => switchMode('wait')}>🎤 Wait for me</button>
      </div>

      {mode === 'build' && <SongBuildUp song={song} onWaitMode={() => switchMode('wait')} />}

      {mode === 'game' && (
        <>
          <div className="pattern-picker">
            {(Object.keys(DENSITY_LABEL) as Density[]).map(d => (
              <button key={d} className={'chip-btn' + (d === density ? ' on' : '')} onClick={() => setDensity(d)}>{DENSITY_LABEL[d]}</button>
            ))}
          </div>
          <label className="slider">Speed {Math.round(gameSpeed * 100)}% ({Math.round(song.bpm * gameSpeed)} BPM)
            <input type="range" min={0.4} max={1.2} step={0.05} value={gameSpeed} onChange={e => setGameSpeed(+e.target.value)} />
          </label>
          <RhythmGame key={density + gameSpeed + song.chords.join()} song={song} density={density} speed={gameSpeed} />
        </>
      )}

      {(mode === 'along' || mode === 'wait') && <>

      <div className="stage">
        <div className={'now' + (held ? ' good' : '')}>
          <div className="label">{countIn ? `Get ready… ${countIn}` : 'Play now'}</div>
          {cur ? <ChordDiagram chord={cur} width={190} /> : <div className="big-name">{song.steps[step]?.chord}</div>}
          {mode === 'along' && (
            <div className="beats">
              {Array.from({ length: song.beatsPerBar }, (_, i) => <span key={i} className={i === beat ? 'on' : ''}>{i + 1}</span>)}
            </div>
          )}
        </div>
        <div className="next">
          <div className="label">Next</div>
          {nxt ? <ChordDiagram chord={nxt} width={120} /> : <div className="big-name small">{nextStep?.chord ?? 'End'}</div>}
        </div>
      </div>

      {mode === 'along' ? (
        <div className="controls">
          <button className={'btn ' + (playing ? 'btn-danger' : 'btn-primary')} onClick={() => playing ? stop() : startAlong(step)}>
            {playing ? '■ Stop' : step > 0 ? '▶ Resume' : '▶ Start'}
          </button>
          <button className="btn" onClick={() => { stop(); setStep(0); }}>⟲ Restart</button>
          <label className="slider">Speed {Math.round(speed * 100)}% ({bpm} BPM)
            <input type="range" min={0.4} max={1.2} step={0.05} value={speed} onChange={e => setSpeed(+e.target.value)} />
          </label>
          <label className="check"><input type="checkbox" checked={backing} onChange={e => setBacking(e.target.checked)} /> Guitar plays along</label>
          <label className="check"><input type="checkbox" checked={clickOn} onChange={e => setClickOn(e.target.checked)} /> Metronome click</label>
        </div>
      ) : (
        <div className="controls">
          <button className={'btn ' + (listener.listening ? 'btn-danger' : 'btn-primary')}
            onClick={() => { setDone(false); if (listener.listening) listener.stop(); else void listener.start(); }}>
            {listener.listening ? '■ Stop listening' : '🎤 Start listening'}
          </button>
          <button className="btn" onClick={() => { setStep(0); setDone(false); }}>⟲ Restart</button>
          {listener.error && <p className="error">{listener.error}</p>}
          {listener.listening && <LevelMeter level={listener.level} />}
          <p className="small muted">
            {done ? '🎉 You finished the song!' : listener.listening
              ? (held ? '✅ Nice!' : listener.scores[0] ? `Hearing: ${listener.scores[0].name}` : `Strum ${target} when ready`)
              : 'The song moves on each time you play the right chord. No rush.'}
          </p>
        </div>
      )}

      <div className="sheet-tools">
        <button className="chip-btn" onClick={() => resize(-0.15)} aria-label="Smaller text">A−</button>
        <button className="chip-btn" onClick={() => resize(0.15)} aria-label="Bigger text">A+</button>
        <button className={'chip-btn' + (tall ? ' on' : '')} onClick={toggleTall}>{tall ? '↕ Shorter sheet' : '↕ Full-height sheet'}</button>
      </div>
      <div className={'sheet' + (tall ? ' tall' : '')} ref={sheetRef} style={{ fontSize: `${sheetSize}rem` }}>
        {song.lines.map((line, li) => (
          <div key={li}>
            {line.section && <div className="section">{line.section}</div>}
            <div className="line">
              {line.segments.map((seg, si) => (
                <span key={si}
                  className={'seg' + (seg.step === step ? ' current' : '') + (seg.step !== undefined ? ' clickable' : '') + (seg.step !== undefined && seg.step < step ? ' past' : '')}
                  onClick={() => { if (seg.step !== undefined) { stop(); setStep(seg.step); } }}>
                  <span className="seg-chord" onDoubleClick={() => seg.chord && onOpenChord(seg.chord)}>
                    {seg.chord ? seg.chord + (seg.bars > 1 ? ` ×${seg.bars}` : '') : ' '}
                  </span>
                  <span className="seg-text">{seg.text || ' '}</span>
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
      <p className="muted small">Tap any chord in the sheet to jump there. Double-tap to open its diagram.</p>
      <RecordTake name={song.title.replace(/\s*\(chord chart\)/i, '')} />
      </>}
    </div>
  );
}
