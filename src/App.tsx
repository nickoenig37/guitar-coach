import { useState } from 'react';
import { HomePage, type Tab } from './pages/HomePage';
import { ChordsPage } from './pages/ChordsPage';
import { SongsPage } from './pages/SongsPage';
import { StrumPage } from './pages/StrumPage';
import { TunerPage } from './pages/TunerPage';
import { PracticePage } from './pages/PracticePage';

const TABS: { id: Tab; icon: string; label: string }[] = [
  { id: 'home', icon: '🏠', label: 'Home' },
  { id: 'chords', icon: '✋', label: 'Chords' },
  { id: 'songs', icon: '🎵', label: 'Songs' },
  { id: 'strum', icon: '↕️', label: 'Strum' },
  { id: 'practice', icon: '🎯', label: 'Practice' },
  { id: 'tuner', icon: '🎚️', label: 'Tuner' },
];

export default function App() {
  const [tab, setTab] = useState<Tab>('home');
  const [chordToOpen, setChordToOpen] = useState<string | undefined>();
  const go = (t: Tab) => { setTab(t); setChordToOpen(undefined); window.scrollTo(0, 0); };

  return (
    <div className="app">
      <main>
        {tab === 'home' && <HomePage go={go} />}
        {tab === 'chords' && <ChordsPage key={chordToOpen ?? 'list'} initial={chordToOpen} />}
        {tab === 'songs' && <SongsPage onOpenChord={n => { setChordToOpen(n); setTab('chords'); }} />}
        {tab === 'strum' && <StrumPage />}
        {tab === 'practice' && <PracticePage />}
        {tab === 'tuner' && <TunerPage />}
      </main>
      <nav className="tabbar">
        {TABS.map(t => (
          <button key={t.id} className={tab === t.id ? 'on' : ''} onClick={() => go(t.id)}>
            <span>{t.icon}</span>{t.label}
          </button>
        ))}
      </nav>
    </div>
  );
}
