// First run: from opening the app to a real chord in about three minutes.
import { useState } from 'react';
import { ChordCoach } from '../components/ChordCoach';
import { ChordDiagram } from '../components/ChordDiagram';
import { GoalPicker } from '../components/GoalPicker';
import { GuidedTuner } from '../components/GuidedTuner';
import { Icon } from '../components/Icon';
import { Mascot } from '../components/Mascot';
import { findSong, saveDay, saveProfile, songTitle, type Profile } from '../coach';
import { CHORDS, getChord } from '../music/chords';
import type { StringState } from '../audio/chordCheck';
import { navReplace } from '../nav';
import { LEARNED_AFTER, markDone, updateProgress } from '../progress';

type Screen = 'hello' | 'level' | 'known' | 'goal' | 'tune' | 'chord' | 'done';
const COMMON = ['Em', 'Em7', 'G', 'C', 'Cadd9', 'D', 'Am', 'A', 'E', 'Dm', 'Fmaj7', 'F', 'Bm'];

const EM = getChord('Em')!;

export function WelcomePage() {
  const [screen, setScreen] = useState<Screen>('hello');
  const [profile, setProfile] = useState<Profile>({ level: 'new', goal: 'whiskey-glasses' });
  const [known, setKnown] = useState<string[]>([]);
  const [won, setWon] = useState(false);
  const [heard, setHeard] = useState<StringState[]>();
  const goal = findSong(profile.goal)!;

  const order: Screen[] = profile.level === 'new' ? ['hello', 'level', 'goal', 'tune', 'chord', 'done'] : ['hello', 'level', 'known', 'goal', 'tune', 'done'];
  const at = order.indexOf(screen);
  const next = () => setScreen(order[at + 1]);
  const finish = (song = false) => {
    saveProfile(profile);
    if (known.length) updateProgress(p => ({ ...p, learned: { ...p.learned, ...Object.fromEntries(known.map(c => [c, Math.max(p.learned[c] ?? 0, LEARNED_AFTER)])) } }));
    saveDay(null);
    navReplace(song ? 'songs' : 'today');
  };

  return (
    <div className="page narrow welcome">
      <div className="welcome-top">
        {at > 0 ? <button className="back" onClick={() => setScreen(order[at - 1])}><Icon name="back" /> Back</button> : <span />}
        <button className="link-btn" onClick={() => finish()}>Skip</button>
      </div>
      <div className="dots" aria-hidden="true">{order.map((s, i) => <span key={s} className={i <= at ? 'on' : ''} />)}</div>

      {screen === 'hello' && (
        <div className="center welcome-body">
          <Mascot mood="rock" size={150} />
          <h1>Hi, I'm Picky</h1>
          <p className="lead">Let's get you playing a real song. I'll show you one small thing at a time and listen while you play.</p>
          <button className="btn btn-primary btn-wide" onClick={next}>Let's go</button>
        </div>
      )}
      {screen === 'level' && (
        <div className="welcome-body">
          <h1>Have you played before?</h1>
          <div className="choices">
            {([['new', "I'm brand new", "We'll start from the very beginning"], ['some', 'I know a few chords', "Tell me which, and we'll build on them"], ['songs', 'I can play some songs', 'Straight to the good stuff']] as const).map(([id, t, s]) => (
              <button key={id} className="choice" onClick={() => { setProfile({ ...profile, level: id }); setScreen(id === 'new' ? 'goal' : 'known'); }}><b>{t}</b><small>{s}</small></button>
            ))}
          </div>
        </div>
      )}
      {screen === 'known' && (
        <div className="welcome-body">
          <h1>Which chords do you know?</h1>
          <p className="muted">Tap the ones you can play without looking them up.</p>
          <div className="pattern-picker big-chips">
            {COMMON.filter(c => CHORDS.some(x => x.name === c)).map(c => (
              <button key={c} className={'chip-btn' + (known.includes(c) ? ' on' : '')} aria-pressed={known.includes(c)} onClick={() => setKnown(k => k.includes(c) ? k.filter(x => x !== c) : [...k, c])}>{c}</button>
            ))}
          </div>
          <button className="btn btn-primary btn-wide" onClick={next}>{known.length ? 'Next' : 'None of these yet'}</button>
        </div>
      )}
      {screen === 'goal' && (
        <div className="welcome-body">
          <h1>Pick a song to aim for</h1>
          <p className="muted">I'll teach you what it needs. You can change it any time.</p>
          <GoalPicker value={profile.goal} onPick={g => setProfile({ ...profile, goal: g })} />
          <button className="btn btn-primary btn-wide" onClick={next}>Next</button>
        </div>
      )}
      {screen === 'tune' && (
        <div className="welcome-body">
          <h1>First, tune up</h1>
          <p className="muted">I need your microphone to hear the guitar. The sound stays on this device.</p>
          <GuidedTuner onDone={() => window.setTimeout(next, 1200)} />
          <button className="link-btn" onClick={() => { markDone('tune'); next(); }}>It's already in tune</button>
          <button className="link-btn" onClick={next}>I don't have my guitar right now</button>
        </div>
      )}
      {screen === 'chord' && (
        <div className="welcome-body center">
          <h1>Your first chord: Em</h1>
          <ChordDiagram chord={EM} width={200} heard={heard} />
          <p>Middle and ring finger on the 2nd fret, on the 2nd and 3rd thickest strings. Then strum all six.</p>
          <ChordCoach chord={EM} times={1} onDone={() => setWon(true)} onStrings={setHeard} />
          {won
            ? <button className="btn btn-primary btn-wide" onClick={next}>Keep going</button>
            : <button className="link-btn" onClick={next}>Come back to this later</button>}
        </div>
      )}
      {screen === 'done' && (
        <div className="welcome-body center">
          <Mascot mood="cheer" size={140} />
          <h1>{won ? "That's a real chord!" : "You're all set"}</h1>
          <p className="lead">{won && goal.chords.some(c => c.startsWith('Em')) ? `Em is one of the chords in ${songTitle(goal)}. ` : ''}
            I'll plan about ten minutes for you each day. All you do is press Start.</p>
          <button className="btn btn-primary btn-wide" onClick={() => finish()}>See today's practice</button>
          {profile.level === 'songs' && <button className="link-btn" onClick={() => finish(true)}>Go straight to the songs</button>}
        </div>
      )}
    </div>
  );
}
