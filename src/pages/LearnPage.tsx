import { Icon } from '../components/Icon';
import { pathFor, type Profile } from '../coach';
import { LESSONS } from '../lessons';
import { nav } from '../nav';
import { useProgress } from '../progress';

const KIND_ICON: Record<string, string> = { tune: 'tuner', lesson: 'book', chords: 'chord', strum: 'strum', changes: 'swap', song: 'songs' };

export function LearnPage({ profile }: { profile: Profile | null }) {
  const [p] = useProgress();
  const units = pathFor(profile?.goal);
  const nextId = units.flatMap(u => u.steps).find(s => !s.done(p))?.id;
  const currentUnit = units.findIndex(u => u.steps.some(s => s.id === nextId));
  return (
    <div className="page">
      <h1>Learn</h1>
      <div className="learn-links">
        <button className="tile" onClick={() => nav('chords')}><Icon name="chord" size={28} /><b>Chords</b></button>
        <button className="tile" onClick={() => nav('strum')}><Icon name="strum" size={28} /><b>Strumming</b></button>
        <button className="tile" onClick={() => nav('changes')}><Icon name="swap" size={28} /><b>Chord changes</b></button>
      </div>

      <h2>Your path</h2>
      <div className="units">
        {units.map((u, i) => {
          const done = u.steps.filter(s => s.done(p)).length;
          return (
            <details key={u.title} className={'card unit' + (done === u.steps.length ? ' done' : '')} open={i === currentUnit}>
              <summary>
                <span className="unit-no">{done === u.steps.length ? <Icon name="check" size={20} /> : i + 1}</span>
                <span className="unit-text"><b>{u.title}</b><small>{u.blurb}</small></span>
                <span className="muted small">{done}/{u.steps.length}</span>
              </summary>
              <ol className="plan">
                {u.steps.map(s => {
                  const ok = s.done(p);
                  return (
                    <li key={s.id} className={ok ? 'done' : s.id === nextId ? 'cur' : ''}>
                      <button onClick={() => nav(...s.route)}>
                        <span className="plan-dot"><Icon name={ok ? 'check' : KIND_ICON[s.kind]} size={20} /></span>
                        <span className="plan-text"><b>{s.title}</b><small>{s.body}</small></span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            </details>
          );
        })}
      </div>

      <h2>Quick lessons</h2>
      <div className="row-list">
        {LESSONS.map(l => (
          <button key={l.id} className="row" onClick={() => nav('lesson', l.id)}>
            <Icon name={p.doneOn?.['lesson:' + l.id] ? 'check' : 'book'} /><span>{l.title}</span><Icon name="next" size={20} />
          </button>
        ))}
      </div>

      <details className="card">
        <summary>More tools</summary>
        <div className="row-list">
          {([['free', 'ear', 'What chord is this?', 'Play anything and I name it'], ['jam', 'drum', 'Jam along', 'Drums and bass for any chords'], ['ear', 'speaker', 'Ear trainer', 'Guess the chord by sound'],
            ['notes', 'fretboard', 'Notes on the neck', 'Learn where the notes are'], ['capo', 'capo', 'Capo helper', 'Turn hard chords into easy ones']] as const).map(([id, icon, name, sub]) => (
            <button key={id} className="row" onClick={() => nav('tools', id)}><Icon name={icon} /><span><b>{name}</b><small>{sub}</small></span><Icon name="next" size={20} /></button>
          ))}
        </div>
      </details>
    </div>
  );
}
