// One song: what to do next in one big button, the four steps, and everything else tucked away.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RecordTake } from '../components/RecordTake';
import { RecordingPlayer } from '../components/RecordingPlayer';
import type { StringState } from '../audio/chordCheck';
import { ChordCoach } from '../components/ChordCoach';
import { ChordDiagram } from '../components/ChordDiagram';
import { FavStar } from '../components/FavStar';
import { Icon } from '../components/Icon';
import { LevelMeter } from '../components/Listening';
import { knows, songTitle } from '../coach';
import { useFavs } from '../favs';
import { EASY_SWAPS, easySwap, loadUserSongs, BUILTIN_SONGS, recordingCapo, type Song } from '../music/songs';
import { getChord, shapeFor } from '../music/chords';
import { COUNTRY_PICKING, RIFFS } from '../music/riffs';
import { ROUNDS, STEPS } from '../music/stages';
import { STRUM_MAP, swingOf } from '../music/strums';
import { BeatClock, click, getCtx, playSlot, setCapo } from '../audio/engine';
import { useHeld, useListener } from '../audio/useListener';
import { matchesTarget } from '../audio/detect';
import { back, nav, navReplace, useImmersive } from '../nav';
import { useProgress } from '../progress';
import { useWakeLock } from '../useWakeLock';
import { DENSITY_LABEL, RhythmGame, type Density } from './RhythmGame';
import { RiffPlayer } from './RiffPlayer';
import { SongEditor, TEMPLATE } from './SongEditor';

export function SongPage({ id, sub }: { id: string; sub?: string }) {
  const song = [...BUILTIN_SONGS, ...loadUserSongs()].find(s => s.id === id);
  const riff = [...RIFFS, ...COUNTRY_PICKING].find(r => r.id === id);
  if (riff) return <RiffPlayer riff={riff} onBack={() => back('songs')} />;
  if (sub === 'edit') {
    const mine = !song || song.id.startsWith('user-');
    // A built-in song: edit your own copy (e.g. to add the lyrics)
    const start = mine ? { id, src: song?.source ?? TEMPLATE } : { id: 'user-' + Date.now(), src: song.source.replace(/\{title:\s*(.*?)\s*\}/, `{title: ${songTitle(song)} (my version)}`) };
    return <SongEditor initial={start} onDone={saved => (saved ? navReplace('song', saved) : mine ? navReplace('songs') : back('song', id))} />;
  }
  if (!song) return <div className="page"><p>That song isn't here any more.</p><button className="btn" onClick={() => navReplace('songs')}>All songs</button></div>;
  return <WithSetup song={song} sub={sub} />;
}

/** Applies the player's choices for this song (capo, easy chords) to every screen of it. */
function WithSetup({ song: original, sub }: { song: Song; sub?: string }) {
  const easyKey = 'gc.easy.' + original.id, capoKey = 'gc.capo.' + original.id;
  const swapped = useMemo(() => easySwap(original), [original]);
  const [easy, setEasyState] = useState(() => localStorage.getItem(easyKey) === '1');
  const setEasy = (v: boolean) => { setEasyState(v); localStorage.setItem(easyKey, v ? '1' : '0'); };
  const [capo, setCapoState] = useState(() => parseInt(localStorage.getItem(capoKey) ?? '0', 10) || 0);
  const changeCapo = useCallback((k: number) => { setCapoState(k); localStorage.setItem(capoKey, String(k)); }, [capoKey]);
  useEffect(() => { setCapo(capo); return () => setCapo(0); }, [capo]);
  useEffect(() => { // "Yes, set capo N" from the game's results
    const on = (e: Event) => changeCapo((e as CustomEvent<number>).detail);
    window.addEventListener('gc-set-capo', on);
    return () => window.removeEventListener('gc-set-capo', on);
  }, [changeCapo]);
  const song = easy && swapped ? swapped : original;
  const round = sub && /^[1-6]$/.test(sub) ? +sub - 1 : -1;
  if (round >= 0) return <PlayRound song={song} i={round} />;
  if (sub === 'sheet') return <SheetPage song={song} />;
  if (sub === 'play') return <FreePlay song={song} />;
  return <Overview song={song} original={original} capo={capo} setCapo={changeCapo} easy={swapped ? { on: easy, set: setEasy } : undefined} />;
}

function Overview({ song, original, capo, setCapo: changeCapo, easy }: { song: Song; original: Song; capo: number; setCapo: (k: number) => void; easy?: { on: boolean; set: (v: boolean) => void } }) {
  const [p] = useProgress();
  const favs = useFavs();
  const done = Math.min(6, p.songStages[song.id] ?? 0);
  const next = ROUNDS[done];
  const recCapo = recordingCapo(song.note);
  const swaps = original.chords.filter(c => EASY_SWAPS[c]);
  return (
    <div className="page narrow">
      <div className="player-head">
        <button className="back" onClick={() => back('songs')}><Icon name="back" /> Songs</button>
        <FavStar id={song.id} on={favs.includes(song.id)} />
      </div>
      <h1>{songTitle(song)}</h1>
      <p className="muted">{song.artist}</p>
      <div className="song-chords" aria-label="Chords in this song">
        {song.chords.map(c => (
          <button key={c} className={'chip-btn' + (knows(p, c) ? ' active' : '')} onClick={() => getChord(c) && nav('chord', getChord(c)!.name)}>
            {knows(p, c) && <Icon name="check" size={18} />}{c}
          </button>
        ))}
      </div>
      {next
        ? <button className="btn btn-primary btn-wide" onClick={() => nav('song', song.id, String(done + 1))}><Icon name="play" /> {done ? `Continue: ${next.title.toLowerCase()}` : 'Start learning'}</button>
        : <button className="btn btn-primary btn-wide" onClick={() => nav('song', song.id, 'play')}><Icon name="play" /> Play it with the band</button>}
      {!next && <p className="verdict good center">You've mastered this song!</p>}

      <ol className="plan card">
        {STEPS.map((st, i) => {
          const passed = st.rounds.filter(r => done > r).length, ok = passed === st.rounds.length, cur = st.rounds.includes(done);
          return (
            <li key={i} className={ok ? 'done' : cur ? 'cur' : ''}>
              <button onClick={() => nav('song', song.id, String((ok ? st.rounds[st.rounds.length - 1] : st.rounds[passed]) + 1))}>
                <span className="plan-dot">{ok ? <Icon name="check" size={20} /> : i + 1}</span>
                <span className="plan-text"><b>{st.title}</b><small>{ok ? 'Done. Tap to play it again' : passed ? `Round ${passed + 1} of ${st.rounds.length}` : st.sub}</small></span>
              </button>
            </li>
          );
        })}
      </ol>

      <div className="row-list">
        <button className="row" onClick={() => nav('song', song.id, 'sheet')}><Icon name="book" /><span><b>Chord sheet</b><small>Play along, or just read it</small></span><Icon name="next" size={20} /></button>
        <button className="row" onClick={() => nav('song', song.id, 'play')}><Icon name="target" /><span><b>Free play</b><small>Pick the speed and the strum</small></span><Icon name="next" size={20} /></button>
        <button className="row" onClick={() => nav('song', song.id, 'edit')}><Icon name="plus" /><span><b>{song.id.startsWith('user-') ? 'Edit this song' : 'Add the words'}</b><small>{song.id.startsWith('user-') ? 'Chords, words and speed' : 'Makes your own copy to edit'}</small></span><Icon name="next" size={20} /></button>
      </div>
      <RecordingPlayer song={song} />
      <details className="card">
        <summary>Capo and easier chords{capo ? ` · ${capo > 0 ? `capo ${capo}` : 'tuned down'}` : ''}{easy?.on ? ' · easy chords' : ''}</summary>
        <label className="slider">My capo
          <select value={capo} onChange={e => changeCapo(+e.target.value)}>
            <option value={0}>No capo</option>
            {[1, 2, 3, 4, 5, 6, 7].map(k => <option key={k} value={k}>Fret {k}</option>)}
            <option value={-1}>No capo, guitar tuned a half step down</option>
          </select>
        </label>
        {recCapo !== 0 && capo !== recCapo && <button className="link-btn" onClick={() => changeCapo(recCapo)}>Match the recording ({recCapo > 0 ? `capo on fret ${recCapo}` : 'tuned a half step down'})</button>}
        <p className="muted small">Only change this if you really put a capo on or tuned down, so I still hear your chords right.</p>
        {easy && (
          <label className="check"><input type="checkbox" checked={easy.on} onChange={e => easy.set(e.target.checked)} />
            Easier chords: {swaps.map(c => `${EASY_SWAPS[c]} instead of ${c}`).join(', ')}</label>
        )}
      </details>
      <details className="card">
        <summary>About this song</summary>
        <p>{song.beatsPerBar} beats in a bar, {song.bpm} beats a minute. Strum: {STRUM_MAP[song.strum]?.name ?? 'any'} (<button className="link-btn inline" onClick={() => nav('strum', song.strum)}>practise it</button>).</p>
        {song.note && <p className="muted">{song.note}</p>}
      </details>
    </div>
  );
}

function PlayRound({ song, i }: { song: Song; i: number }) {
  const [p, update] = useProgress();
  const r = ROUNDS[i];
  const [ok, setOk] = useState(false);
  const complete = useCallback(() => {
    setOk(true);
    update(x => ({ ...x, songStages: { ...x.songStages, [song.id]: Math.max(x.songStages[song.id] ?? 0, i + 1) } }));
  }, [i, song.id, update]);
  const step = STEPS.findIndex(s => s.rounds.includes(i));
  const goNext = () => navReplace('song', song.id, ...(i < 5 ? [String(i + 2)] : []));
  const nextLabel = i < 5 ? ROUNDS[i + 1].title === r.title ? (r.density === 'bar' ? 'Next: strum every beat' : 'Next: full speed') : `Next: ${ROUNDS[i + 1].title.toLowerCase()}` : 'Finish';
  return (
    <div className="page play-round">
      <button className="back" onClick={() => back('song', song.id)}><Icon name="back" /> {songTitle(song)}</button>
      <h1>{r.title}</h1>
      <p className="muted">Step {step + 1} of 4. {r.body}</p>
      {r.kind === 'chords' && <ChordRound song={song} onDone={complete} />}
      {r.kind === 'wait' && <WaitRound song={song} onDone={complete} />}
      {r.kind === 'game' && (
        <RhythmGame key={i} song={song} density={r.density!} speed={r.speed!} passMark={r.pass}
          nextLabel={nextLabel} onNext={goNext} onSlower={i > 2 ? () => navReplace('song', song.id, String(i)) : undefined}
          onFinish={res => {
            if (res.passed) complete();
            const k = `${song.id}:${r.density}:${r.speed}`;
            if (res.accuracy > (p.gameBest[k] ?? 0)) update(x => ({ ...x, gameBest: { ...x.gameBest, [k]: res.accuracy } }));
          }} />
      )}
      {ok && r.kind !== 'game' && <button className="btn btn-primary btn-wide" onClick={goNext}>{nextLabel} <Icon name="next" /></button>}
    </div>
  );
}

/** Step 1: each chord of the song, one clean strum each. */
function ChordRound({ song, onDone }: { song: Song; onDone: () => void }) {
  const names = useMemo(() => [...new Set(song.chords.map(c => getChord(c)?.name).filter(c => !!c))] as string[], [song]);
  const [idx, setIdx] = useState(0);
  const [passed, setPassed] = useState<string[]>([]);
  const [heard, setHeard] = useState<StringState[]>();
  const name = names[idx];
  const pass = useCallback(() => {
    const now = [...new Set([...passed, name])];
    setPassed(now);
    const next = names.findIndex(c => !now.includes(c));
    if (next === -1) onDone(); else window.setTimeout(() => setIdx(next), 900);
  }, [passed, name, names, onDone]);
  const chord = name ? shapeFor(name, song.chords) : undefined;
  if (!chord) return <p className="muted">I don't have pictures for this song's chords, so you can go straight on. <button className="link-btn" onClick={onDone}>Skip this step</button></p>;
  return (
    <>
      <div className="song-chords">
        {names.map((c, i) => <button key={c} className={'chip-btn' + (passed.includes(c) ? ' active' : i === idx ? ' on' : '')} onClick={() => setIdx(i)}>{passed.includes(c) && <Icon name="check" size={18} />}{c}</button>)}
      </div>
      {passed.length === names.length ? <p className="verdict good" role="status">You can play every chord in this song!</p> : (
        <div className="round-split">
          <div className="card center"><ChordDiagram chord={chord} width={200} heard={heard} /></div>
          <ChordCoach chord={chord} times={1} onDone={pass} onStrings={setHeard} />
        </div>
      )}
    </>
  );
}

function NowNext({ song, step, good, extra, label = 'Play' }: { song: Song; step: number; good?: boolean; extra?: React.ReactNode; label?: string }) {
  const cur = shapeFor(song.steps[step]?.chord ?? '', song.chords);
  const nextStep = song.steps.slice(step + 1).find(s => s.chord !== song.steps[step]?.chord);
  const nxt = nextStep && shapeFor(nextStep.chord, song.chords);
  return (
    <div className="stage">
      <div className={'now' + (good ? ' good' : '')}><div className="label">{label}</div>{cur ? <ChordDiagram chord={cur} width={170} /> : <div className="big-name">{song.steps[step]?.chord}</div>}{extra}</div>
      <div className="next"><div className="label">Next</div>{nxt ? <ChordDiagram chord={nxt} width={110} /> : <div className="big-name small">{nextStep?.chord ?? 'End'}</div>}</div>
    </div>
  );
}

function Sheet({ song, step, onPick }: { song: Song; step: number; onPick?: (step: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  // Text size and full-height mode (handy for an iPad on a music stand), remembered between songs
  const [size, setSize] = useState(() => +(localStorage.getItem('gc.sheet.size') ?? 1) || 1);
  const [tall, setTall] = useState(() => localStorage.getItem('gc.sheet.tall') === '1');
  const resize = (d: number) => { const n = Math.round(Math.max(0.8, Math.min(2.2, size + d)) * 10) / 10; localStorage.setItem('gc.sheet.size', String(n)); setSize(n); };
  useEffect(() => { // keep the current line in view, without moving the page itself
    const box = ref.current, el = box?.querySelector<HTMLElement>('.seg.current');
    if (box && el) box.scrollTo({ top: el.offsetTop - box.offsetTop - box.clientHeight / 2, behavior: 'smooth' });
  }, [step]);
  return (
    <>
      <div className={'sheet' + (tall ? ' tall' : '')} ref={ref} style={{ fontSize: `${size}rem` }}>
        {song.lines.map((line, li) => (
          <div key={li}>
            {line.section && <div className="section">{line.section}</div>}
            <div className="line">
              {line.segments.map((seg, si) => (
                <span key={si} className={'seg' + (seg.step === step ? ' current' : '') + (seg.step !== undefined && seg.step < step ? ' past' : '') + (seg.step !== undefined && onPick ? ' clickable' : '')}
                  onClick={() => { if (seg.step !== undefined) onPick?.(seg.step); }}>
                  <span className="seg-chord">{seg.chord ? seg.chord + (seg.bars > 1 ? ` ×${seg.bars}` : '') : ' '}</span>
                  <span className="seg-text">{seg.text || ' '}</span>
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="btn-row">
        <button className="btn btn-quiet" aria-label="Smaller text" onClick={() => resize(-0.1)}>A−</button>
        <button className="btn btn-quiet" aria-label="Bigger text" onClick={() => resize(0.1)}>A+</button>
        <button className="btn btn-quiet" onClick={() => { localStorage.setItem('gc.sheet.tall', tall ? '0' : '1'); setTall(!tall); }}>{tall ? 'Shorter' : 'Full height'}</button>
      </div>
    </>
  );
}

/** Step 2: the song waits at each chord until you play it. */
function WaitRound({ song, onDone }: { song: Song; onDone: () => void }) {
  const [step, setStep] = useState(0);
  const [finished, setFinished] = useState(false);
  const listener = useListener('chord');
  const { listening, start, stop, scores, level, error } = listener;
  const target = song.steps[step]?.chord;
  const known = !!target && !!getChord(target);
  const correct = listening && known && matchesTarget(scores, target);
  const wrong = useHeld(listening && !!scores[0] && !correct, 1500);
  useEffect(() => {
    if (!listening || finished || (known && !correct)) return;
    // Heard for a moment (timed from the start of each step): go on. Chords I have no shape for are walked past.
    const id = window.setTimeout(() => {
      let next = step + 1;
      while (next < song.steps.length && (song.steps[next].chord === target || !getChord(song.steps[next].chord))) next++;
      if (next >= song.steps.length) { stop(); setFinished(true); onDone(); } else setStep(next);
    }, known ? 400 : 0);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [correct, known, listening, finished, step]);
  if (finished) return <p className="verdict good" role="status">You played the whole song at your own pace. Now let's add the beat.</p>;
  return (
    <>
      <NowNext song={song} step={step} good={correct} />
      {listening
        ? <><p className={'verdict center' + (wrong ? ' try' : '')} aria-live="polite">{wrong ? `I hear ${scores[0].name}. Looking for ${target}.` : `Strum ${target}`}</p><LevelMeter level={level} /></>
        : <button className="btn btn-primary btn-wide" onClick={() => void start()}><Icon name="mic" /> Start</button>}
      {error && <p className="error" role="alert">{error}</p>}
      <Sheet song={song} step={step} onPick={setStep} />
      {listening && <button className="link-btn" onClick={() => setStep(s => Math.min(song.steps.length - 1, s + 1))}>Skip this chord</button>}
    </>
  );
}

const SPEEDS = [{ v: 0.6, name: 'Slow' }, { v: 0.8, name: 'Medium' }, { v: 1, name: 'Full' }];
function SpeedPick({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <div className="tabs" role="group" aria-label="Speed">
      {SPEEDS.map(s => <button key={s.v} className={value === s.v ? 'on' : ''} aria-pressed={value === s.v} onClick={() => onChange(s.v)}>{s.name}</button>)}
    </div>
  );
}

function FreePlay({ song }: { song: Song }) {
  const [p] = useProgress();
  const [speed, setSpeed] = useState((p.songStages[song.id] ?? 0) >= 5 ? 1 : 0.8);
  const [density, setDensity] = useState<Density>((p.songStages[song.id] ?? 0) >= 4 ? 'pattern' : 'beat');
  return (
    <div className="page play-round">
      <button className="back" onClick={() => back('song', song.id)}><Icon name="back" /> {songTitle(song)}</button>
      <h1>Free play</h1>
      <div className="free-opts">
        <SpeedPick value={speed} onChange={setSpeed} />
        <div className="tabs" role="group" aria-label="Strumming">
          {(Object.keys(DENSITY_LABEL) as Density[]).map(d => <button key={d} className={d === density ? 'on' : ''} aria-pressed={d === density} onClick={() => setDensity(d)}>{d === 'bar' ? '1 per bar' : d === 'beat' ? 'Every beat' : 'Real strum'}</button>)}
        </div>
      </div>
      <RhythmGame key={density + speed} song={song} density={density} speed={speed} />
    </div>
  );
}

/** The chord sheet, with an optional beat to play along to. */
function SheetPage({ song }: { song: Song }) {
  const [speed, setSpeed] = useState(0.8);
  const [playing, setPlaying] = useState(false);
  const [step, setStep] = useState(0);
  const [beat, setBeat] = useState(-1);
  const [countIn, setCountIn] = useState(0);
  const [backing, setBacking] = useState(true);
  const live = useRef(backing);
  useEffect(() => { live.current = backing; }, [backing]);
  const [, update] = useProgress();
  const clock = useRef<BeatClock | null>(null);
  useWakeLock(true);
  useImmersive(playing);
  const bpm = Math.round(song.bpm * speed);
  const pattern = STRUM_MAP[song.strum];
  const timeline = useMemo(() => song.steps.flatMap((s, i) => Array.from({ length: s.bars * song.beatsPerBar }, (_, b) => ({ step: i, beatInBar: b % song.beatsPerBar }))), [song]);

  const stop = useCallback(() => { clock.current?.stop(); clock.current = null; setPlaying(false); setBeat(-1); setCountIn(0); }, []);
  useEffect(() => () => clock.current?.stop(), []);
  useEffect(() => { if (clock.current) clock.current.opts.bpm = bpm; }, [bpm]);

  const start = () => {
    stop();
    const bpb = song.beatsPerBar, from = Math.max(0, timeline.findIndex(t => t.step === step));
    getCtx();
    clock.current = new BeatClock({
      bpm, subdivisions: 1,
      onTick: (tick, time) => {
        if (tick < bpb) { click(time, tick === 0); return; }
        const at = timeline[tick - bpb + from];
        if (!at) return;
        click(time, at.beatInBar === 0);
        const chord = getChord(song.steps[at.step].chord);
        if (!live.current || !chord || !pattern) return;
        const now = clock.current?.opts.bpm ?? bpm;
        for (let h = 0; h < 2; h++) playSlot(chord, pattern.slots[(at.beatInBar * 2 + h) % pattern.slots.length], at.beatInBar * 2 + h, time + h * (30 + 60 * swingOf(pattern.id)) / now, 0.16);
      },
      onVisual: tick => {
        if (tick < bpb) { setCountIn(bpb - tick); return; }
        setCountIn(0);
        const at = timeline[tick - bpb + from];
        if (!at) { stop(); setStep(0); update(p => ({ ...p, songsPlayed: { ...p.songsPlayed, [song.id]: (p.songsPlayed[song.id] ?? 0) + 1 } })); return; }
        setStep(at.step); setBeat(at.beatInBar);
      },
    });
    clock.current.start();
    setPlaying(true);
  };

  return (
    <div className="page">
      <button className="back" onClick={() => { stop(); back('song', song.id); }}><Icon name="back" /> {songTitle(song)}</button>
      <h1>Chord sheet</h1>
      <NowNext song={song} step={step} label={countIn ? `Ready… ${countIn}` : 'Play'} extra={
        <div className="beats">{Array.from({ length: song.beatsPerBar }, (_, i) => <span key={i} className={i === beat ? 'on' : ''}>{i + 1}</span>)}</div>} />
      <button className={'btn btn-wide' + (playing ? '' : ' btn-primary')} onClick={playing ? stop : start}><Icon name={playing ? 'stop' : 'play'} /> {playing ? 'Stop' : step ? 'Carry on from here' : 'Play along'}</button>
      <Sheet song={song} step={step} onPick={s => { stop(); setStep(s); }} />
      <SpeedPick value={speed} onChange={setSpeed} />
      <label className="check"><input type="checkbox" checked={backing} onChange={e => setBacking(e.target.checked)} /> A guitar plays along with me</label>
      <p className="muted small">Tap any chord to start from there.</p>
      <RecordTake name={songTitle(song)} />
    </div>
  );
}
