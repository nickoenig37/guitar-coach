import { useEffect, useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { useProgress } from './progress';
import { STICKERS, markSeen, seenStickers, type Sticker } from './stickers';
import { Mascot } from './components/Mascot';
import { HomePage, type Tab } from './pages/HomePage';
import { ChordsPage } from './pages/ChordsPage';
import { SongsPage } from './pages/SongsPage';
import { StrumPage } from './pages/StrumPage';
import { TunerPage } from './pages/TunerPage';
import { PracticePage, type PracticeTab } from './pages/PracticePage';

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
  const [songToOpen, setSongToOpen] = useState<string | undefined>();
  const [drillPair, setDrillPair] = useState<string[] | undefined>();
  const [strumToOpen, setStrumToOpen] = useState<string | undefined>();
  const [practiceTab, setPracticeTab] = useState<PracticeTab | undefined>();
  const go = (t: Tab) => { setTab(t); setChordToOpen(undefined); setSongToOpen(undefined); setDrillPair(undefined); setStrumToOpen(undefined); setPracticeTab(undefined); window.scrollTo(0, 0); };

  // New sticker pop-up
  const [p] = useProgress();
  const [toast, setToast] = useState<{ s: Sticker; more: number } | null>(null);
  const gotIds = STICKERS.filter(s => s.got(p)).map(s => s.id).join(',');
  useEffect(() => {
    const got = gotIds ? gotIds.split(',') : [];
    const fresh = got.filter(id => !seenStickers().includes(id));
    if (!fresh.length) return;
    markSeen(got);
    setToast({ s: STICKERS.find(s => s.id === fresh[0])!, more: fresh.length - 1 });
  }, [gotIds]);
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 4500);
    return () => window.clearTimeout(t);
  }, [toast]);

  return (
    <div className="app">
      <main>
        <ErrorBoundary key={tab} onReset={() => go('home')}>
        {tab === 'home' && <HomePage go={go}
          openSong={id => { go('songs'); setSongToOpen(id); }}
          openDrill={pair => { go('practice'); setDrillPair(pair); }}
          openStrum={id => { go('strum'); setStrumToOpen(id); }}
          openPractice={t => { go('practice'); setPracticeTab(t); }} />}
        {tab === 'chords' && <ChordsPage key={chordToOpen ?? 'list'} initial={chordToOpen} />}
        {tab === 'songs' && <SongsPage key={songToOpen ?? 'list'} initial={songToOpen} onOpenChord={n => { setChordToOpen(n); setTab('chords'); }} />}
        {tab === 'strum' && <StrumPage key={strumToOpen ?? 's'} initial={strumToOpen} />}
        {tab === 'practice' && <PracticePage key={(drillPair?.join('-') ?? 'p') + (practiceTab ?? '')} initialPair={drillPair} initialTab={practiceTab} openSong={id => { go('songs'); setSongToOpen(id); }} />}
        {tab === 'tuner' && <TunerPage />}
        </ErrorBoundary>
      </main>
      {toast && (
        <div className="sticker-toast" onClick={() => setToast(null)}>
          <Mascot mood="cheer" size={54} />
          <div className="sticker big">{toast.s.emoji}</div>
          <div><small>New sticker!</small><b>{toast.s.title}</b>{toast.more > 0 && <small>+{toast.more} more in your sticker book</small>}</div>
        </div>
      )}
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
