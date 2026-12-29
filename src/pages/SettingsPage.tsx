import { useState } from 'react';
import { Backup } from '../components/Backup';
import { GoalPicker } from '../components/GoalPicker';
import { Icon } from '../components/Icon';
import { LevelMeter } from '../components/Listening';
import { useHeld, useListener } from '../audio/useListener';
import { Calibration } from '../game/RockGame';
import { saveProfile, type Profile } from '../coach';
import { back, nav } from '../nav';

export function SettingsPage({ profile }: { profile: Profile | null }) {
  const [cal, setCal] = useState(false);
  return (
    <div className="page narrow">
      <button className="back" onClick={() => back('today')}><Icon name="back" /> Back</button>
      <h1>Settings</h1>
      <section className="card">
        <h2>Your goal song</h2>
        <GoalPicker value={profile?.goal} onPick={goal => saveProfile({ level: 'some', ...profile, goal })} />
      </section>
      <section className="card">
        <h2>Microphone check</h2>
        <MicCheck />
      </section>
      <section className="card">
        <h2>Timing</h2>
        <p className="muted">If the game always says you're early or late, let it measure the delay. Bluetooth headphones add a lot.</p>
        {cal ? <Calibration onDone={() => {}} /> : <button className="btn" onClick={() => setCal(true)}><Icon name="clock" /> Measure the delay</button>}
      </section>
      <h2>Help</h2>
      <details className="card"><summary>There's no sound</summary>
        <p>Turn the volume up. On an older iPhone or iPad, also switch off silent mode: it mutes web apps too.</p>
      </details>
      <details className="card"><summary>It can't hear my guitar</summary>
        <p>Put the phone or tablet about an arm's length away, facing the guitar, and strum firmly. On iPhone and iPad, check Settings → Apps → Safari → Microphone. If you use a capo, set it in the song's options.</p>
      </details>
      <details className="card"><summary>Playing with the band</summary>
        <p>Wear headphones. Otherwise the microphone hears the band as well as you, and the app turns the band off so the score stays fair.</p>
      </details>
      <Backup />
      <details className="card"><summary>About</summary>
        <p>Guitar Coach listens to your guitar on this device. The sound isn't recorded or sent anywhere, unless you use "Record myself", which stays on this device too. Your progress is saved in this browser.</p>
        <p className="muted small">Band sounds: FluidR3 GM by Frank Wen, CC BY 3.0. Font: Fredoka.</p>
        <p className="muted small">The chord listener learned from: GuitarSet by Q. Xi, R. Bittner, J. Pauwels, X. Ye and J. P. Bello; NSynth by J. Engel and others, and Speech Commands by P. Warden (Google), both CC BY 4.0; and tonejs-instruments by N. Brosowsky, CC BY 3.0.</p>
        <button className="link-btn" onClick={() => nav('welcome')}>See the welcome again</button>
      </details>
    </div>
  );
}

function MicCheck() {
  const l = useListener('chord');
  const heard = useHeld(l.listening && l.level > 0.15, 200);
  const [ok, setOk] = useState(false);
  if (heard && !ok) setOk(true);
  return (
    <>
      <p className="muted" aria-live="polite">{!l.listening ? 'See if I can hear your guitar.' : ok ? 'I can hear you. All good!' : 'Strum your guitar…'}</p>
      {l.listening && <LevelMeter level={l.level} />}
      <button className="btn" onClick={() => { if (l.listening) l.stop(); else { setOk(false); void l.start(); } }}><Icon name="mic" /> {l.listening ? 'Stop' : 'Test microphone'}</button>
      {l.error && <p className="error" role="alert">{l.error}</p>}
    </>
  );
}
