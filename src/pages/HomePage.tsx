import { useState } from 'react';
import { Backup } from '../components/Backup';
import { CHORDS, getChord } from '../music/chords';
import { useFavs } from '../favs';
import type { PracticeTab } from './PracticePage';
import { BUILTIN_SONGS } from '../music/songs';
import { COUNTRY_PICKING, RIFFS } from '../music/riffs';
import { STRUM_MAP } from '../music/strums';
import { STICKERS } from '../stickers';
import { PAIRS } from './PracticePage';
import { dayKey, LEARNED_AFTER, streak, useProgress } from '../progress';
import { Mascot, SpeechBubble } from '../components/Mascot';

export type Tab = 'home' | 'chords' | 'songs' | 'strum' | 'tuner' | 'practice';

// Each step can jump straight to a song, a chord-change drill or a strum pattern.
const PATH: { title: string; body: string; tab: Tab; song?: string; pair?: string[]; strum?: string; done?: (p: ReturnType<typeof useProgress>[0]) => boolean }[] = [
  { title: 'Tune your guitar', body: 'Use the tuner so everything you play sounds right.', tab: 'tuner' },
  { title: 'Learn E minor and A minor', body: 'The two easiest chords. Let the app check you play them right.', tab: 'chords',
    done: p => (p.learned.Em ?? 0) >= LEARNED_AFTER && (p.learned.Am ?? 0) >= LEARNED_AFTER },
  { title: 'Strum on the beat', body: 'Four down strums per bar with the metronome.', tab: 'strum', strum: 'down4' },
  { title: 'Play your first song', body: '"Your First Song: Em and Am" in Wait-for-me mode.', tab: 'songs', song: 'two-chord', done: p => (p.songsPlayed['two-chord'] ?? 0) > 0 },
  { title: 'Learn G, C and D', body: 'With Em, these unlock thousands of songs.', tab: 'chords',
    done: p => ['G', 'C', 'D'].every(c => (p.learned[c] ?? 0) >= LEARNED_AFTER) },
  { title: 'Chord-change drill: G ↔ C', body: 'Aim for 30 clean changes in a minute.', tab: 'practice', pair: ['G', 'C'], done: p => (p.drillBest['G-C'] ?? 0) >= 30 },
  { title: 'The Four-Chord Progression', body: 'G, D, Em, C: the backbone of pop music.', tab: 'songs', song: 'four-chord', done: p => (p.songsPlayed['four-chord'] ?? 0) > 0 },
  { title: 'Your first country song', body: 'Red River Valley, step by step: learn the chords, then beat the rhythm game.', tab: 'songs', song: 'red-river',
    done: p => (p.songStages['red-river'] ?? 0) >= 3 },
  { title: 'Your first riff: Seven Nation Army', body: 'One string, seven notes, a stadium-sized sound. Play it in the Rock Band-style game!', tab: 'songs', song: 'seven-nation',
    done: p => (p.songStages['seven-nation'] ?? 0) >= 2 },
  { title: 'Country boom-chick strum', body: 'Bass note, strum, bass note, strum: the sound of Johnny Cash.', tab: 'strum', strum: 'country' },
  { title: 'Amazing Grace', body: 'A real song in 3/4 time with the waltz strum.', tab: 'songs', song: 'amazing-grace', done: p => (p.songsPlayed['amazing-grace'] ?? 0) > 0 },
];

type P = ReturnType<typeof useProgress>[0];

/** A different 10-minute routine every day, matched to what you can already play. */
function todaysPlan(p: P, learned: number, favs: string[]) {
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
  // every other day, pick one of your favourites (if you've starred any you haven't mastered)
  const favSongs = songs.filter(s => favs.includes(s.id));
  const song = favSongs.length && day % 2 === 0 ? { ...favSongs[(day / 2) % favSongs.length], what: 'favourite' }
    : songs.length ? songs[(day * 7 + 3) % songs.length] : undefined;
  const strumIds = ['down8', 'popular', 'country', 'country2', 'countrywaltz', 'shuffle'].filter(id => STRUM_MAP[id]);
  const strum = STRUM_MAP[strumIds[day % strumIds.length]];
  return { pair, song, strum };
}

export function HomePage({ go, openSong, openDrill, openStrum, openPractice }: { go: (t: Tab) => void; openSong: (id: string) => void; openDrill: (pair: string[]) => void; openStrum: (id: string) => void; openPractice: (t: PracticeTab) => void }) {
  const [p] = useProgress();
  const learned = CHORDS.filter(c => (p.learned[c.name] ?? 0) >= LEARNED_AFTER).length;
  const favs = useFavs();
  const plan = todaysPlan(p, learned, favs);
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
      <WhatsNew openPractice={openPractice} go={go} />
      <div className="stats">
        <div><b>{streak(p.practiceDays)}</b><span>day streak</span></div>
        <div><b>{learned}/{CHORDS.length}</b><span>chords learned</span></div>
        <div><b>{Object.values(p.songsPlayed).reduce((a, b) => a + b, 0)}</b><span>songs played</span></div>
      </div>
      <PracticeCalendar days={p.practiceDays} />

      <h2>📅 Today's 10-minute workout</h2>
      <div className="card workout">
        <button onClick={() => go('tuner')}><span className="w-icon">🎚️</span><div><b>Tune up</b><small>1 min</small></div></button>
        <button onClick={() => openDrill(plan.pair)}><span className="w-icon">🔁</span><div><b>Chord changes: {plan.pair.join(' ↔ ')}</b><small>2 min · as many clean changes as you can</small></div></button>
        <button onClick={() => plan.strum && openStrum(plan.strum.id)}><span className="w-icon">↕️</span><div><b>Strum: {plan.strum?.name}</b><small>2 min · with the metronome</small></div></button>
        {plan.song && <button onClick={() => openSong(plan.song!.id)}><span className="w-icon">🎸</span><div><b>{plan.song.title}</b><small>5 min · today's {plan.song.what}</small></div></button>}
      </div>

      <h2>🧰 Handy tools</h2>
      <div className="tool-grid">
        <button onClick={() => openPractice('jam')}><span>🥁</span><b>Jam along</b><small>Drums + bass backing for any chords</small></button>
        <button onClick={() => openPractice('ear')}><span>🎧</span><b>Ear trainer</b><small>Guess the chord by ear</small></button>
        <button onClick={() => openPractice('notes')}><span>🎼</span><b>Fretboard notes</b><small>Learn where the notes are</small></button>
        <button onClick={() => { go('chords'); window.setTimeout(() => document.querySelector('.capo-calc')?.scrollIntoView({ behavior: 'smooth' }), 80); }}><span>🔑</span><b>Capo calculator</b><small>Turn scary chords into easy ones</small></button>
      </div>

      <h2>Your path</h2>
      <ol className="path">
        {PATH.map((s, i) => {
          const done = s.done?.(p);
          return (
            <li key={i} className={done ? 'done' : i === firstOpen ? 'current' : ''} onClick={() => s.song ? openSong(s.song) : s.pair ? openDrill(s.pair) : s.strum ? openStrum(s.strum) : go(s.tab)}>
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
      <h2>🤠 Country guitar tricks</h2>
      <details className="card"><summary>What's a capo (and why so many songs use one)?</summary>
        <p>A capo is a clamp that presses all six strings down at one fret, like a movable nut. You keep playing the same easy chord shapes
          (G, C, D, Em…), but everything sounds higher, so it matches the singer's key. "Capo 2" means clamp it just behind the 2nd fret.</p>
        <p>In each song, set <b>🎚 My capo</b> to the fret you used, so the app still hears your chords correctly.</p>
      </details>
      <details className="card"><summary>Boom-chick: the country strum</summary>
        <p>Pick a bass note (the <b>boom</b>), then brush the thinner strings (the <b>chick</b>). Boom on beats 1 and 3, chick on 2 and 4.
          Swap between two bass notes for extra bounce: for G, the 6th string then the 4th. Try the <b>Boom-Chick</b> picking lesson in Songs.</p>
      </details>
      <details className="card"><summary>Bass walks</summary>
        <p>Connect two chords by walking through the bass notes in between: G → A → B → C on your way from G to C.
          It's the Johnny Cash / Hank Williams sound, and it makes even simple songs sound pro. See the <b>Bass Walks</b> lesson.</p>
      </details>
      <details className="card"><summary>Palm muting (Zach Bryan's choruses)</summary>
        <p>Rest the fleshy edge of your strumming hand lightly on the strings right where they meet the bridge, then strum.
          You get a tight, chunky "chug" instead of a big ring. Press lighter for more ring, harder for more thump.</p>
      </details>
      <details className="card"><summary>Hammer-ons for country sparkle</summary>
        <p>Play a string open, then slam a finger down on a fret without picking again: the note changes by itself.
          Classic move: hold C, lift your middle finger off the D string, strum, then hammer it back down onto fret 2.</p>
      </details>
      <details className="card"><summary>Travis picking (fingerstyle)</summary>
        <p>Your thumb plays a steady "boom, boom" between two bass strings on every beat, while your index and middle fingers
          pick the G and B strings in between. Start painfully slow; it suddenly clicks after a few days. The <b>Travis Picking</b> lesson walks you through it.</p>
      </details>

      <h2>Practice habits</h2>
      <details className="card"><summary>How much to practise</summary>
        <p>15–20 minutes every day beats 2 hours once a week. A good routine: tune (1 min), chord drill (5 min), strumming (5 min), a song (5–10 min).</p>
      </details>
      <Backup />
      <details className="card"><summary>Trouble? No sound, or the app can't hear me</summary>
        <p><b>No sound on iPhone/iPad?</b> Turn the volume up. On older iOS versions the silent switch mutes web apps too, so flip it off.</p>
        <p><b>The app doesn't hear my chords?</b> Allow the microphone when asked (or in Settings → Safari → Microphone). Hold the phone or iPad about an arm's length from the guitar, away from the speaker, and strum firmly.</p>
        <p><b>The game says I'm early or late all the time?</b> Run <b>⚙ Timing calibration</b> under the game (Bluetooth headphones add a delay).</p>
        <p><b>Using a capo?</b> Set <b>🎚 My capo</b> on the song page so the app hears your chords right.</p>
      </details>
    </div>
  );
}

/** The last 4 weeks as little boxes, filled in on days you practised. */
function PracticeCalendar({ days }: { days: string[] }) {
  const set = new Set(days);
  const today = new Date();
  const cells: { key: string; on: boolean; today: boolean; label: string }[] = [];
  const start = new Date(today);
  start.setDate(today.getDate() - 27 + (6 - (today.getDay() + 6) % 7)); // Monday-first grid ending on this week's Sunday
  for (let i = 0; i < 28; i++) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    const k = dayKey(d);
    cells.push({ key: k, on: set.has(k), today: k === dayKey(today), label: d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }) });
  }
  const thisWeek = cells.slice(21).filter(c => c.on).length;
  return (
    <div className="card practice-cal">
      <div className="cal-head"><b>Practice days</b><span className="muted small">{thisWeek}/7 this week{thisWeek >= 5 ? ' 🔥' : ''}</span></div>
      <div className="cal-grid">
        {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <span key={'h' + i} className="cal-dow">{d}</span>)}
        {cells.map(c => <span key={c.key} title={c.label} className={'cal-day' + (c.on ? ' on' : '') + (c.today ? ' today' : '') + (c.key > dayKey(today) ? ' future' : '')} />)}
      </div>
    </div>
  );
}

const NEW_KEY = 'gc.whatsnew.3';
/** A dismissible card pointing at recently added features. */
function WhatsNew({ openPractice, go }: { openPractice: (t: PracticeTab) => void; go: (t: Tab) => void }) {
  const [hidden, setHidden] = useState(() => localStorage.getItem(NEW_KEY) === '1');
  if (hidden) return null;
  const close = () => { localStorage.setItem(NEW_KEY, '1'); setHidden(true); };
  return (
    <div className="card whats-new">
      <button className="wn-close" onClick={close} aria-label="Dismiss">✕</button>
      <h3>✨ New in Guitar Coach</h3>
      <ul>
        <li>🎸 <b>A backing band in the game</b>: drums, bass, piano, strings and steel guitar play the song with you. Wear headphones so the mic only hears your guitar.</li>
        <li>👂 <b>Stricter listening</b>: the game now checks you're really strumming a chord. Singing, humming or noises don't count any more.</li>
        <li><button onClick={() => go('songs')}>🤠 <b>More Morgan Wallen, Zach Bryan and Dylan Gossett</b></button>, with artist buttons on the Songs page. Tap ☆ to make favourites.</li>
        <li><button onClick={() => openPractice('jam')}>🥁 <b>Jam along</b></button>: drums + bass backing for any chords, plus a song-idea generator.</li>
        <li><button onClick={() => openPractice('ear')}>🎧 <b>Ear trainer</b></button> and <button onClick={() => openPractice('notes')}>🎼 <b>Fretboard notes</b></button>.</li>
        <li><button onClick={() => openPractice('free')}>👂 <b>What chord?</b></button> now finds songs you can already play.</li>
        <li>🎮 In the game: <b>speed trainer</b> for one part, <b>trickiest part</b> tips, and <b>tap mode</b> when your guitar isn't handy.</li>
        <li>🪶 <b>Easy chords</b> switch on songs with F or Bm, 🎙 <b>record yourself</b>, and a 🔑 <b>capo calculator</b> on the Chords tab.</li>
      </ul>
      <button className="btn btn-small" onClick={close}>Got it!</button>
    </div>
  );
}
