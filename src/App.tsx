import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Icon } from './components/Icon';
import { CapoCalc } from './components/CapoCalc';
import { back, nav, navReplace, tabOf, useRoute, type Tab } from './nav';
import { saveProfile, useDay, useProfile } from './coach';
import { useProgress } from './progress';
import { STICKERS, markSeen, seenStickers, type Sticker } from './stickers';
import { ChordsPage } from './pages/ChordsPage';
import { SongsPage } from './pages/SongsPage';
import { TunerPage } from './pages/TunerPage';
import { ChangesPage, FreeListen } from './pages/PracticePage';
import { TodayPage, SessionBar, SessionDone } from './pages/TodayPage';
import { WarmupPage } from './pages/WarmupPage';

// The first screen loads fast; the rest arrives when it's opened (and is saved for offline use in the background)
const SongPage = lazy(() => import('./pages/SongPage').then(m => ({ default: m.SongPage })));
const StrumPage = lazy(() => import('./pages/StrumPage').then(m => ({ default: m.StrumPage })));
const StrumList = lazy(() => import('./pages/StrumPage').then(m => ({ default: m.StrumList })));
const LearnPage = lazy(() => import('./pages/LearnPage').then(m => ({ default: m.LearnPage })));
const LessonPage = lazy(() => import('./pages/LessonPage').then(m => ({ default: m.LessonPage })));
const SettingsPage = lazy(() => import('./pages/SettingsPage').then(m => ({ default: m.SettingsPage })));
const WelcomePage = lazy(() => import('./pages/WelcomePage').then(m => ({ default: m.WelcomePage })));
const ProgressPage = lazy(() => import('./pages/ProgressPage').then(m => ({ default: m.ProgressPage })));
const JamTab = lazy(() => import('./pages/JamTab').then(m => ({ default: m.JamTab })));
const EarTab = lazy(() => import('./pages/EarTab').then(m => ({ default: m.EarTab })));
const NotesTab = lazy(() => import('./pages/NotesTab').then(m => ({ default: m.NotesTab })));

const TABS: { id: Tab; label: string }[] = [
  { id: 'today', label: 'Today' }, { id: 'learn', label: 'Learn' }, { id: 'songs', label: 'Songs' }, { id: 'tuner', label: 'Tuner' },
];

const TOOLS: Record<string, { title: string; el: ReactNode }> = {
  free: { title: 'What chord is this?', el: <FreeListen openSong={id => nav('song', id)} /> },
  jam: { title: 'Jam along', el: <JamTab /> },
  ear: { title: 'Ear trainer', el: <EarTab /> },
  notes: { title: 'Notes on the neck', el: <NotesTab /> },
  capo: { title: 'Capo helper', el: <CapoCalc /> },
};

export default function App() {
  const route = useRoute();
  const [p] = useProgress();
  const profile = useProfile();
  const day = useDay();
  const [page, arg] = route;
  const tab = tabOf(route);

  // Brand new here? Start with the welcome. People who already have progress go straight in.
  const beginner = !profile && !Object.keys(p.learned).length && !p.practiceDays.length;
  useEffect(() => {
    if (!profile && !beginner) saveProfile({ level: 'some' });
    if (!page) navReplace(beginner ? 'welcome' : 'today');
  }, [profile, beginner, page]);

  // New sticker pop-up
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
    const t = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(t);
  }, [toast]);

  let screen: ReactNode;
  switch (page) {
    case 'welcome': screen = <WelcomePage />; break;
    case 'learn': screen = <LearnPage profile={profile} />; break;
    case 'chords': screen = <ChordsPage onOpen={n => nav('chord', n)} />; break;
    case 'chord': screen = <ChordsPage initial={arg} onOpen={n => nav('chord', n)} />; break;
    case 'strum': screen = arg ? <StrumPage key={arg} initial={arg} /> : <StrumList />; break;
    case 'changes': screen = <ChangesPage initial={arg?.split('-')} />; break;
    case 'lesson': screen = <LessonPage id={arg} />; break;
    case 'warmup': screen = <WarmupPage names={(arg ?? '').split(',').filter(Boolean)} />; break;
    case 'tools': screen = TOOLS[arg] && (
      <div className="page narrow tools">
        <button className="back" onClick={() => back('learn')}><Icon name="back" /> Back</button>
        <h1>{TOOLS[arg].title}</h1>
        {TOOLS[arg].el}
      </div>
    ); break;
    case 'songs': screen = <SongsPage />; break;
    case 'song': screen = <SongPage key={arg} id={arg ?? ''} sub={route[2]} />; break;
    case 'tuner': screen = <TunerPage />; break;
    case 'progress': screen = <ProgressPage />; break;
    case 'settings': screen = <SettingsPage profile={profile} />; break;
    case 'today': screen = arg === 'done' ? <SessionDone /> : <TodayPage profile={profile} />; break;
  }
  screen ??= <TodayPage profile={profile} />;
  const inSession = day !== null && day.at !== null && page !== 'today' && page !== 'welcome';

  return (
    <div className="app">
      <main>
        <ErrorBoundary key={route.join('/')} onReset={() => navReplace('today')}><Suspense fallback={<div className="page loading" aria-busy="true" />}>{screen}</Suspense></ErrorBoundary>
      </main>
      {toast && (
        <button className="sticker-toast" onClick={() => setToast(null)}>
          <span className="sticker big">{toast.s.emoji}</span>
          <span><small>New sticker</small><b>{toast.s.title}</b>{toast.more > 0 && <small>and {toast.more} more</small>}</span>
        </button>
      )}
      {inSession ? <SessionBar day={day} p={p} /> : page !== 'welcome' && (
        <nav className="tabbar" aria-label="Main">
          {TABS.map(t => (
            <button key={t.id} className={tab === t.id ? 'on' : ''} aria-current={tab === t.id ? 'page' : undefined} onClick={() => nav(t.id)}>
              <Icon name={t.id} />{t.label}
            </button>
          ))}
        </nav>
      )}
    </div>
  );
}
