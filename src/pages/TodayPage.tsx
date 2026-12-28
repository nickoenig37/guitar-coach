import { useMemo } from 'react';
import { Icon } from '../components/Icon';
import { Mascot, SpeechBubble } from '../components/Mascot';
import { findSong, itemDone, knows, missingChords, nextIndex, planToday, saveDay, songTitle, useDay, type Day, type Item, type Profile } from '../coach';
import { useFavs } from '../favs';
import { nav } from '../nav';
import { dayKey, streak, useProgress, type Progress } from '../progress';

const KIND_ICON: Record<string, string> = { tune: 'tuner', lesson: 'book', chords: 'chord', strum: 'strum', changes: 'swap', song: 'songs' };

function greeting() {
  const h = new Date().getHours();
  return h < 5 ? 'Late-night session' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

/** One friendly, true sentence about how it's going. */
function pickySays(p: Progress, day: Day, left: Item[]): string {
  const today = dayKey();
  const before = p.practiceDays.filter(d => d !== today);
  if (!left.length) return 'Done for today. Nice work! Play something just for fun, or put your feet up.';
  if (day.items.some(i => itemDone(i, p))) return `Good start. Next: ${left[0].title}.`;
  if (!before.length) return "Let's get you making music. Five minutes, one small step at a time.";
  const gap = Math.round((Date.parse(today) - Date.parse(before[before.length - 1])) / 86400000);
  if (gap >= 4) return "Welcome back! We'll start easy.";
  const pair = Object.entries(p.drillBest).sort((a, b) => b[1] - a[1])[0];
  if (pair && pair[1] >= 10) return `You've hit ${pair[1]} ${pair[0].replace('-', ' ↔ ')} changes in a minute. Let's keep that going.`;
  return "Ten minutes is plenty. I'll take you through it.";
}

export function startSession(day: Day, p: Progress) {
  const i = nextIndex(day, p);
  if (i < 0) return;
  saveDay({ ...day, at: i, finished: false });
  nav(...day.items[i].route);
}

export function TodayPage({ profile }: { profile: Profile | null }) {
  const [p] = useProgress();
  const favs = useFavs();
  const saved = useDay();
  // Until they press Start the plan can still change; after that it's fixed for the day
  const today = dayKey();
  const fresh = useMemo<Day>(() => ({ day: today, items: planToday(p, profile, favs, today), skipped: [], at: null }), [p, profile, favs, today]);
  const day = saved ?? fresh;
  const left = day.items.filter(i => !itemDone(i, p) && !day.skipped.includes(i.key));
  const started = day.items.length > left.length;
  const mins = left.reduce((n, i) => n + i.mins, 0);
  const goal = findSong(profile?.goal);
  const days = streak(p.practiceDays);
  const goalChords = goal?.chords.filter(c => knows(p, c)).length ?? 0;

  return (
    <div className="page narrow today">
      <header className="today-head">
        <h1>{greeting()}</h1>
        <button className="pill" onClick={() => nav('progress')} aria-label={`Your progress. ${days} day streak`}><Icon name="flame" size={20} /> {days}</button>
        <button className="icon-btn" onClick={() => nav('settings')} aria-label="Settings"><Icon name="settings" /></button>
      </header>
      <div className="hero">
        <Mascot mood={left.length ? 'happy' : 'cheer'} size={72} />
        <SpeechBubble>{pickySays(p, day, left)}</SpeechBubble>
      </div>

      <section className="card card-hero" aria-label="Today's practice">
        <div className="cal-head">
          <h2>{left.length ? 'Today' : 'Done for today'}</h2>
          {left.length > 0 && <span className="muted">about {mins} min{started ? ' left' : ''}</span>}
        </div>
        <ol className="plan">
          {day.items.map((it, i) => {
            const done = itemDone(it, p), skip = day.skipped.includes(it.key), cur = it === left[0];
            return (
              <li key={it.key} className={done ? 'done' : skip ? 'skip' : cur ? 'cur' : ''}>
                <button onClick={() => { saveDay({ ...day, at: i, finished: false, skipped: day.skipped.filter(k => k !== it.key) }); nav(...it.route); }}>
                  <span className="plan-dot"><Icon name={done ? 'check' : KIND_ICON[it.kind]} size={20} /></span>
                  <span className="plan-text"><b>{it.title}</b><small>{done ? 'Done' : skip ? 'Skipped' : it.sub}</small></span>
                </button>
              </li>
            );
          })}
        </ol>
        {left.length > 0
          ? <button className="btn btn-primary btn-wide" onClick={() => startSession(day, p)}><Icon name="play" /> {started ? 'Carry on' : 'Start practice'}</button>
          : <button className="btn btn-primary btn-wide" onClick={() => nav('songs')}><Icon name="songs" /> Play a song</button>}
        {!left.length && <button className="link-btn" onClick={() => { const items = planToday(p, profile, favs).filter(i => !itemDone(i, p)); if (items.length) saveDay({ day: dayKey(), items, skipped: [], at: null }); else nav('learn'); }}>I want to do a bit more</button>}
      </section>

      {goal ? (
        <button className="card goal" onClick={() => nav('song', goal.id)}>
          <span className="goal-text">
            <small className="muted">Your goal song</small>
            <b>{songTitle(goal)}</b>
            <small>{goalChords === goal.chords.length ? 'You know every chord. Go play it!' : `You know ${goalChords} of its ${goal.chords.length} chords. Still to learn: ${missingChords(p, goal).join(', ')}`}</small>
            <span className="bar" aria-hidden="true"><i style={{ width: `${Math.max(4, goalChords / goal.chords.length * 100)}%` }} /></span>
          </span>
          <Icon name="next" />
        </button>
      ) : (
        <button className="card goal" onClick={() => nav('settings')}>
          <span className="goal-text"><b>Pick a goal song</b><small>I'll teach you the chords it needs, one at a time.</small></span><Icon name="next" />
        </button>
      )}
    </div>
  );
}

/** Replaces the tab bar while a guided session is running. */
export function SessionBar({ day, p }: { day: Day; p: Progress }) {
  if (day.at === null) return null;
  const it = day.items[day.at];
  const done = itemDone(it, p);
  const step = () => {
    const d: Day = done || day.skipped.includes(it.key) ? day : { ...day, skipped: [...day.skipped, it.key] };
    const n = nextIndex(d, p, day.at! + 1);
    if (n < 0) { saveDay({ ...d, at: null, finished: true }); nav('today', 'done'); }
    else { saveDay({ ...d, at: n }); nav(...d.items[n].route); }
  };
  return (
    <div className="session-bar">
      <button className="icon-btn" aria-label="Pause practice" onClick={() => { saveDay({ ...day, at: null }); nav('today'); }}><Icon name="close" /></button>
      <div className="session-info">
        <span className="session-dots" aria-hidden="true">{day.items.map((x, i) => <i key={x.key} className={itemDone(x, p) ? 'done' : i === day.at ? 'cur' : ''} />)}</span>
        <b>{it.title}</b>
      </div>
      <button className={'btn' + (done ? ' btn-primary' : ' btn-quiet')} onClick={step}>{done ? 'Next' : 'Skip'} <Icon name="next" size={20} /></button>
    </div>
  );
}

export function SessionDone() {
  const [p] = useProgress();
  const day = useDay();
  const did = day?.items.filter(i => itemDone(i, p)) ?? [];
  const days = streak(p.practiceDays);
  return (
    <div className="page narrow center session-done">
      <Mascot mood={did.length ? 'cheer' : 'happy'} size={130} />
      <h1>{did.length ? "That's today done!" : 'See you next time'}</h1>
      {did.length > 0 ? (
        <ul className="done-list">{did.map(i => <li key={i.key}><Icon name="check" size={20} /> {i.title}</li>)}</ul>
      ) : <p>Even a minute with the guitar in your hands counts.</p>}
      {days > 1 && <p className="muted">{days} days in a row.</p>}
      <button className="btn btn-primary btn-wide" onClick={() => nav('songs')}><Icon name="songs" /> Play something for fun</button>
      <button className="link-btn" onClick={() => nav('today')}>Back to Today</button>
    </div>
  );
}
