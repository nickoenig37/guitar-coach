// What the player sees after a run: one headline, one piece of advice, one button. Numbers are under "Details".
import { Icon } from '../components/Icon';
import { Mascot } from '../components/Mascot';

export interface RunResult {
  accuracy: number; perfect: number; good: number; ok: number; miss: number; wrong: number; avgOffset: number;
  total: number; passed: boolean; score: number; stars: number; best: number; shift: number;
  weak: null | { idx: number; acc: number };
  mixups: { want: string; heard?: string; times: number; of: number }[]; // most often wrong first
}

/** Where a game screen leads next. */
export interface GameActions {
  nextLabel?: string;
  onNext?: () => void; // the next step, after passing
  onSlower?: () => void; // the easier step before this one
}

interface Props extends GameActions {
  r: RunResult; pluck: boolean; tap: boolean; judged: boolean; practising: boolean; passMark: number;
  weakName?: string; sped?: { from: number; to: number } | null; goal: number; // passed below the step's speed: what's next
  history: React.ReactNode; capoHint: React.ReactNode;
  again: () => void; practiseWeak: () => void; wholeSong: () => void; fixChord: (name: string) => void; checkMic: () => void;
}

interface Advice { title: string; body: string; main: { label: string; go: () => void }; second?: { label: string; go: () => void } }

function advise(p: Props): Advice {
  const { r } = p;
  const again = { label: 'Play again', go: p.again };
  const thing = p.pluck ? 'note' : 'strum';
  const heard = r.total - r.miss;
  if (!p.judged) return { title: 'That was the demo', body: 'Now try it yourself with the microphone on.', main: again };
  if (p.tap) return { title: `Rhythm: ${r.accuracy}%`, body: "Good practice for your timing. Pick up the guitar when you want it to count.", main: again };
  if (heard < r.total * 0.4) {
    return heard === 0
      ? { title: "I couldn't hear your guitar", body: 'Check the microphone is allowed and the guitar is about an arm\'s length away.', main: { label: 'Check microphone', go: p.checkMic }, second: again }
      : { title: `I only caught ${heard} of ${r.total} ${thing}s`, body: `Strum a bit firmer and closer to the microphone. If you did play them all, check the microphone.`.replace('Strum', p.pluck ? 'Pick' : 'Strum'), main: p.onSlower ? { label: 'Try it slower', go: p.onSlower } : again, second: { label: 'Check microphone', go: p.checkMic } };
  }
  const mix = r.mixups[0];
  const mixText = mix && (p.pluck ? `Some notes were off, mostly around ${mix.want}${mix.heard ? ` (I heard ${mix.heard})` : ''}. Check the string and fret.`
    : mix.heard ? `Your ${mix.want} sounded more like ${mix.heard} ${mix.times} of ${mix.of} times.` : `Your ${mix.want} sounded muffled ${mix.times} of ${mix.of} times.`);
  const wrongFirst = r.shift === 0 && mix && r.wrong >= r.total * 0.2;
  if (p.practising) {
    if (p.sped) return { title: 'Nailed it!', body: `A little faster now: ${Math.round(p.sped.to * 100)}%.`, main: { label: 'Go', go: p.again }, second: { label: 'Back to the whole song', go: p.wholeSong } };
    if (r.accuracy >= 90) return { title: 'Nailed that part!', body: 'Now put it back into the song.', main: { label: 'Play the whole song', go: p.wholeSong }, second: again };
    return { title: `${r.accuracy}% on this part`, body: wrongFirst ? mixText! : 'Once more. It gets easier each time.', main: again, second: { label: 'Back to the whole song', go: p.wholeSong } };
  }
  if (p.sped) {
    const pc = (v: number) => `${Math.round(v * 100)}%`;
    return { title: 'Nailed it!', body: `That was at ${pc(p.sped.from)} speed. ${p.sped.to < p.goal - 0.001 ? `Now ${pc(p.sped.to)}. This step is done when you reach ${pc(p.goal)}.` : `Now ${pc(p.goal)}, which finishes this step.`}`,
      main: { label: `Play it at ${pc(p.sped.to)}`, go: p.again } };
  }
  if (r.passed) {
    return { title: r.stars >= 5 ? 'Perfect!' : r.stars >= 4 ? 'You rock!' : 'Nice one!', body: wrongFirst ? mixText! : timing(r) ?? 'That sounded good.',
      main: p.onNext ? { label: p.nextLabel ?? 'Next', go: p.onNext } : again, second: p.onNext ? again : undefined };
  }
  if (wrongFirst) return { title: 'Good try!', body: mixText! , main: p.pluck ? (p.onSlower ? { label: 'Try it slower', go: p.onSlower } : again) : { label: `Fix ${mix.want}`, go: () => p.fixChord(mix.want) }, second: again };
  if (r.weak) return { title: 'So close!'.replace('So close', r.accuracy >= p.passMark - 12 ? 'So close' : 'Good try'), body: `"${p.weakName}" is the tricky part. Let's practise just that.`, main: { label: 'Practise that part', go: p.practiseWeak }, second: again };
  return { title: r.accuracy >= p.passMark - 12 ? 'So close!' : 'Good try!', body: timing(r) ?? 'Slow it down and the hands catch up.', main: p.onSlower && r.accuracy < 50 ? { label: 'Try it slower', go: p.onSlower } : again, second: p.onSlower && r.accuracy >= 50 ? { label: 'Try it slower', go: p.onSlower } : undefined };
}

function timing(r: RunResult): string | null {
  const ms = Math.round(r.avgOffset * 1000);
  if (Math.abs(ms) < 35) return null;
  return ms < 0 ? 'You were a little ahead of the beat. Relax and let each one come to you.' : 'You were a little behind the beat. Get your hand moving a touch sooner.';
}

export function Results(p: Props) {
  const { r } = p;
  const a = advise(p);
  const ms = Math.round(r.avgOffset * 1000);
  return (
    <div className="card results" role="status">
      <Mascot mood={r.passed ? 'rock' : 'happy'} size={90} />
      {p.judged && !p.tap && r.miss < r.total && <div className="stars-big" role="img" aria-label={`${r.stars} of 5 stars`}>{'★'.repeat(r.stars)}<span className="dim">{'★'.repeat(5 - r.stars)}</span></div>}
      <h2 className="results-title">{a.title}</h2>
      <p className="lead">{a.body}</p>
      {p.capoHint}
      <button className="btn btn-primary btn-wide" onClick={a.main.go}>{a.main.label}</button>
      {a.second && <button className="link-btn" onClick={a.second.go}>{a.second.label}</button>}
      {p.judged && (
        <details>
          <summary><Icon name="target" size={18} /> Details: {r.accuracy}% · {r.score.toLocaleString()} points</summary>
          {p.history}
          {!p.practising && !p.tap && !r.passed && <p className="muted">{p.passMark}% passes this step.</p>}
          <div className="result-grid">
            <span>Right on the beat</span><b>{r.perfect}</b>
            <span>Good</span><b>{r.good}</b>
            <span>A bit off</span><b>{r.ok}</b>
            <span>Missed</span><b>{r.miss}</b>
            <span>Wrong {p.pluck ? 'note' : 'chord'}</span><b>{r.wrong}</b>
            <span>Longest streak</span><b>{r.best}</b>
            {r.miss < r.total && <><span>Average timing</span><b>{Math.abs(ms) < 10 ? 'spot on' : `${Math.abs(ms)} ms ${ms < 0 ? 'early' : 'late'}`}</b></>}
          </div>
          {r.mixups.length > 0 && !p.pluck && <p className="muted small">{r.mixups.slice(0, 4).map(m => `${m.want}: ${m.times} of ${m.of} ${m.heard ? `sounded like ${m.heard}` : 'were unclear'}`).join('. ')}.</p>}
          {r.weak && !a.main.label.startsWith('Practise') && <button className="link-btn" onClick={p.practiseWeak}>Practise the trickiest part: {p.weakName} ({r.weak.acc}%)</button>}
        </details>
      )}
    </div>
  );
}
