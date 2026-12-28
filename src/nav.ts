// Tiny hash router: every screen has its own address, so the browser's Back button works like in any other app.
import { useEffect, useState } from 'react';

export type Tab = 'today' | 'learn' | 'songs' | 'tuner';

const listeners = new Set<() => void>();
const depth = () => ((history.state as { i?: number } | null)?.i ?? 0);

if ('scrollRestoration' in history) history.scrollRestoration = 'manual';

function read(): string[] {
  return location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(s => { try { return decodeURIComponent(s); } catch { return s; } });
}

/** Build an address: to('chord', 'F#m') → '#/chord/F%23m' */
export const to = (...parts: string[]) => '#/' + parts.map(encodeURIComponent).join('/');

export function nav(...parts: string[]) {
  const url = to(...parts);
  if (url === location.hash) { window.scrollTo(0, 0); return; }
  history.replaceState({ i: depth(), y: window.scrollY }, '');
  history.pushState({ i: depth() + 1, y: 0 }, '', url);
  listeners.forEach(l => l());
  window.scrollTo(0, 0);
}

/** Swap the current screen for another without adding a Back step. */
export function navReplace(...parts: string[]) {
  history.replaceState({ i: depth(), y: 0 }, '', to(...parts));
  listeners.forEach(l => l());
  window.scrollTo(0, 0);
}

/** Go back to where the player came from, or to `fallback` if they opened this screen directly. */
export function back(...fallback: string[]) {
  if (depth() > 0) history.back();
  else navReplace(...fallback);
}

const onPop = () => {
  listeners.forEach(l => l());
  const y = (history.state as { y?: number } | null)?.y ?? 0;
  requestAnimationFrame(() => requestAnimationFrame(() => window.scrollTo(0, y)));
};
window.addEventListener('popstate', onPop);

export function useRoute(): string[] {
  const [r, setR] = useState(read);
  useEffect(() => {
    const l = () => setR(read());
    listeners.add(l);
    return () => { listeners.delete(l); };
  }, []);
  return r;
}

const TAB_OF: Record<string, Tab> = {
  today: 'today', progress: 'today', settings: 'today',
  learn: 'learn', chords: 'learn', chord: 'learn', strum: 'learn', changes: 'learn', tools: 'learn', lesson: 'learn', warmup: 'learn',
  songs: 'songs', song: 'songs', tuner: 'tuner',
};
export const tabOf = (route: string[]): Tab => TAB_OF[route[0]] ?? 'today';

/** While something is being played, hide the bars at the bottom so nothing covers the game. */
export function useImmersive(on: boolean) {
  useEffect(() => {
    if (!on) return;
    document.body.classList.add('immersive');
    return () => document.body.classList.remove('immersive');
  }, [on]);
}
