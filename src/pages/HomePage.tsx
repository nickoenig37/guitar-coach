import { CHORDS, getChord } from '../music/chords';
import { BUILTIN_SONGS } from '../music/songs';
import { COUNTRY_PICKING, RIFFS } from '../music/riffs';
import { STRUM_MAP } from '../music/strums';
import { STICKERS } from '../stickers';
import { PAIRS } from './PracticePage';
import { LEARNED_AFTER, streak, useProgress } from '../progress';
import { Mascot, SpeechBubble } from '../components/Mascot';

export type Tab = 'home' | 'chords' | 'songs' | 'strum' | 'tuner' | 'practice';

const PATH: { title: string; body: string; tab: Tab; done?: (p: ReturnType<typeof useProgress>[0]) => boolean }[] = [
  { title: 'Tune your guitar', body: 'Use the tuner so everything you play sounds right.', tab: 'tuner' },
  { title: 'Learn E minor and A minor', body: 'The two easiest chords. Let the app check you play them right.', tab: 'chords',
    done: p => (p.learned.Em ?? 0) >= LEARNED_AFTER && (p.learned.Am ?? 0) >= LEARNED_AFTER },
  { title: 'Strum on the beat', body: 'Four down strums per bar with the metronome.', tab: 'strum' },
  { title: 'Play your first song', body: '"Your First Song: Em and Am" in Wait-for-me mode.', tab: 'songs', done: p => (p.songsPlayed['two-chord'] ?? 0) > 0 },
  { title: 'Learn G, C and D', body: 'With Em, these unlock thousands of songs.', tab: 'chords',
    done: p => ['G', 'C', 'D'].every(c => (p.learned[c] ?? 0) >= LEARNED_AFTER) },
  { title: 'Chord-change drill: G ↔ C', body: 'Aim for 30 clean changes in a minute.', tab: 'practice', done: p => (p.drillBest['G-C'] ?? 0) >= 30 },
  { title: 'The Four-Chord Progression', body: 'G, D, Em, C: the backbone of pop music.', tab: 'songs', done: p => (p.songsPlayed['four-chord'] ?? 0) > 0 },
  { title: 'Your first country song', body: 'Red River Valley, step by step: learn the chords, then beat the rhythm game.', tab: 'songs',
    done: p => (p.songStages['red-river'] ?? 0) >= 3 },
  { title: 'Your first riff: Seven Nation Army', body: 'One string, seven notes, a stadium-sized sound. Play it in the Rock Band-style game!', tab: 'songs',
    done: p => (p.songStages['seven-nation'] ?? 0) >= 2 },
  { title: 'Country boom-chick strum', body: 'Bass note, strum, bass note, strum: the sound of Johnny Cash.', tab: 'strum' },
  { title: 'Amazing Grace', body: 'A real song in 3/4 time with the waltz strum.', tab: 'songs', done: p => (p.songsPlayed['amazing-grace'] ?? 0) > 0 },
];

type P = ReturnType<typeof useProgress>[0];

/** A different 10-minute routine every day, matched to what you can already play. */
function todaysPlan(p: P, learned: number) {
  const day = Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / 86400000);
  const maxLevel = learned >= 8 ? 3 : learned >= 4 ? 2 : 1;
  // chord pairs at your level, starting with ones that use a chord you haven't learned yet
  const atLevel = PAIRS.filter(pr => pr.every(c => (getChord(c)?.level ?? 3) <= maxLevel));
  const fresh = atLevel.filter(pr => pr.some(c => (p.learned[c] ?? 0) < LEARNED_AFTER));
  const pairs = fresh.length ? fresh : atLevel;
  const pair = pairs[day % pairs.length];
  const songs = [
    ...BUILTIN_SONGS.filter(s => (s.genre === 'hits' || s.genre === 'country' || s.genre === 'modern') && s.level <= maxLevel && (p.songStages[s.id] ?? 0) < 6)
      .map(s => ({ id: s.id, title: s.title.replace(/\s*\(chord chart\)/i, ''), what: 'song' })),
    ...[...RIFFS, ...COUNTRY_PICKING].filter(r => r.level <= maxLevel && (p.songStages[r.id] ?? 0) < 4)
      .map(r => ({ id: r.id, title: r.title, what: r.group ? 'picking lesson' : 'riff' })),
  ];
  const song = songs.length ? songs[(day * 7 + 3) % songs.length] : undefined;
  const strumIds = ['down8', 'popular', 'country', 'country2', 'countrywaltz', 'shuffle'].filter(id => STRUM_MAP[id]);
  const strum = STRUM_MAP[strumIds[day % strumIds.length]];
  return { pair, song, strum };
}

export function HomePage({ go, openSong, openDrill, openStrum }: { go: (t: Tab) => void; openSong: (id: string) => void; openDrill: (pair: string[]) => void; openStrum: (id: string) => void }) {
  const [p] = useProgress();
  const learned = CHORDS.filter(c => (p.learned[c.name] ?? 0) >= LEARNED_AFTER).length;
  const plan = todaysPlan(p, learned);
  const got = STICKERS.filter(s => s.got(p));
  const firstOpen = PATH.findIndex(s => !s.done?.(p));
  return (
    <div className="page">
      <h1>🎸 Guitar Coach</h1>
      <div className="hero">
        <Mascot mood="happy" size={86} />
        <SpeechBubble>
          {firstOpen >= 0 ? <>Hey rockstar! Next up: <b>{PATH[firstOpen].title}</b>. Tap it below and let's go! 🤘</> : <>You finished the whole path! Go rock out in the Songs tab. 🤘</>}
        </SpeechBubble>
      </div>
      <div className="stats">
        <div><b>{streak(p.practiceDays)}</b><span>day streak</span></div>
        <div><b>{learned}/{CHORDS.length}</b><span>chords learned</span></div>
        <div><b>{Object.values(p.songsPlayed).reduce((a, b) => a + b, 0)}</b><span>songs played</span></div>
      </div>

      <h2>📅 Today's 10-minute workout</h2>
      <div className="card workout">
        <button onClick={() => go('tuner')}><span className="w-icon">🎚️</span><div><b>Tune up</b><small>1 min</small></div></button>
        <button onClick={() => openDrill(plan.pair)}><span className="w-icon">🔁</span><div><b>Chord changes: {plan.pair.join(' ↔ ')}</b><small>2 min · as many clean changes as you can</small></div></button>
        <button onClick={() => plan.strum && openStrum(plan.strum.id)}><span className="w-icon">↕️</span><div><b>Strum: {plan.strum?.name}</b><small>2 min · with the metronome</small></div></button>
        {plan.song && <button onClick={() => openSong(plan.song!.id)}><span className="w-icon">🎸</span><div><b>{plan.song.title}</b><small>5 min · today's {plan.song.what}</small></div></button>}
      </div>

      <h2>Your path</h2>
      <ol className="path">
        {PATH.map((s, i) => {
          const done = s.done?.(p);
          return (
            <li key={i} className={done ? 'done' : i === firstOpen ? 'current' : ''} onClick={() => go(s.tab)}>
              <span className="dot">{done ? '✓' : i + 1}</span>
              <div><b>{s.title}</b><p>{s.body}</p></div>
            </li>
          );
        })}
      </ol>

      <h2>🏅 Sticker book <span className="muted small">{got.length}/{STICKERS.length}</span></h2>
      <div className="sticker-book">
        {STICKERS.map(st => {
          const has = st.got(p);
          return (
            <div key={st.id} className={'sticker-slot' + (has ? ' got' : '')} title={st.how}>
              <div className="sticker">{has ? st.emoji : '?'}</div>
              <b>{st.title}</b>
              {!has && <small>{st.how}</small>}
            </div>
          );
        })}
      </div>

      <h2>Beginner basics</h2>
      <details className="card"><summary>How to hold the guitar</summary>
        <p>Sit up straight with the guitar's body resting on your right leg. The neck points to your left, angled slightly up.
          Your strumming (right) arm rests over the top of the body; your left hand holds the neck with the thumb behind it, roughly behind your middle finger.</p>
      </details>
      <details className="card"><summary>Reading the chord diagrams</summary>
        <p>Imagine the guitar standing up and facing you. The six vertical lines are the strings, thickest (low E) on the <b>left</b>.
          The thick line at the top is the nut; horizontal lines are the frets. Coloured dots show where each finger goes,
          ○ means play the string open, ✕ means don't play it.</p>
      </details>
      <details className="card"><summary>Making chords sound clean</summary>
        <ul>
          <li>Press with the <b>tips</b> of your fingers, standing them up so they don't touch other strings.</li>
          <li>Put your finger just <b>behind</b> the fret wire, not on top of it.</li>
          <li>Press only as hard as you need to. Sore fingertips are normal for the first 2–3 weeks.</li>
          <li>Pick each string one at a time to find which one is buzzing or muted.</li>
        </ul>
      </details>
      <details className="card"><summary>How much to practise</summary>
        <p>15–20 minutes every day beats 2 hours once a week. A good routine: tune (1 min), chord drill (5 min), strumming (5 min), a song (5–10 min).</p>
      </details>
    </div>
  );
}
