import { Icon } from '../components/Icon';
import { CHORDS } from '../music/chords';
import { back, nav } from '../nav';
import { strength } from '../coach';
import { STICKERS } from '../stickers';
import { dayKey, LEARNED_AFTER, streak, useProgress } from '../progress';

const STRENGTH = ['', 'Started', 'Learned', 'Getting solid', 'Solid'];

export function ProgressPage() {
  const [p] = useProgress();
  const learned = CHORDS.filter(c => (p.learned[c.name] ?? 0) >= LEARNED_AFTER).length;
  const mine = CHORDS.filter(c => strength(p, c.name) > 0).sort((a, b) => strength(p, b.name) - strength(p, a.name));
  const pairs = Object.entries(p.drillBest).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).slice(0, 6);
  const got = STICKERS.filter(s => s.got(p));
  return (
    <div className="page narrow">
      <button className="back" onClick={() => back('today')}><Icon name="back" /> Back</button>
      <h1>Your progress</h1>
      <div className="stats">
        <div><b>{streak(p.practiceDays)}</b><span>day streak</span></div>
        <div><b>{learned}</b><span>chords learned</span></div>
        <div><b>{Object.values(p.songsPlayed).reduce((a, b) => a + b, 0)}</b><span>songs played</span></div>
      </div>
      <PracticeCalendar days={p.practiceDays} />
      <h2>Your chords</h2>
      {mine.length ? (
        <div className="row-list">
          {mine.map(c => {
            const s = strength(p, c.name);
            return (
              <button key={c.name} className="row" onClick={() => nav('chord', c.name)}>
                <b className="row-chord">{c.name}</b><span><small>{STRENGTH[s]}</small></span>
                <span className="strength" aria-hidden="true">{[1, 2, 3, 4].map(i => <i key={i} className={i <= s ? 'on' : ''} />)}</span>
              </button>
            );
          })}
        </div>
      ) : <p className="muted">Play a chord right and it shows up here. Playing it on different days makes it solid.</p>}
      {pairs.length > 0 && <>
        <h2>Fastest changes</h2>
        <div className="row-list">
          {pairs.map(([k, n]) => <button key={k} className="row" onClick={() => nav('changes', k)}><b className="row-chord">{k.replace('-', ' ↔ ')}</b><span><small>{n} in a minute</small></span><Icon name="next" size={20} /></button>)}
        </div>
      </>}
      <h2>Stickers <span className="muted small">{got.length} of {STICKERS.length}</span></h2>
      <div className="sticker-book">
        {STICKERS.map(st => {
          const has = st.got(p);
          return (
            <div key={st.id} className={'sticker-slot' + (has ? ' got' : '')}>
              <div className="sticker">{has ? st.emoji : '?'}</div>
              <b>{st.title}</b>
              {!has && <small>{st.how}</small>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** The last 4 weeks as little boxes, filled in on days you practised. */
function PracticeCalendar({ days }: { days: string[] }) {
  const set = new Set(days);
  const today = new Date();
  const start = new Date(today);
  start.setDate(today.getDate() - 27 + (6 - (today.getDay() + 6) % 7)); // Monday-first grid ending on this week's Sunday
  const cells = Array.from({ length: 28 }, (_, i) => {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    const k = dayKey(d);
    return { key: k, on: set.has(k), today: k === dayKey(today) };
  });
  const thisWeek = cells.slice(21).filter(c => c.on).length;
  return (
    <div className="card practice-cal">
      <div className="cal-head"><b>Last four weeks</b><span className="muted small">{thisWeek} {thisWeek === 1 ? 'day' : 'days'} this week</span></div>
      <div className="cal-grid" role="img" aria-label={`Practised on ${cells.filter(c => c.on).length} of the last 28 days`}>
        {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <span key={'h' + i} className="cal-dow">{d}</span>)}
        {cells.map(c => <span key={c.key} className={'cal-day' + (c.on ? ' on' : '') + (c.today ? ' today' : '') + (c.key > dayKey(today) ? ' future' : '')} />)}
      </div>
    </div>
  );
}
