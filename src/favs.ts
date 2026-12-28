// Favourite songs and riffs ("⭐ My favourites" at the top of the Songs tab), saved in this browser.
import { useEffect, useState } from 'react';

const KEY = 'gc.favs';
const listeners = new Set<(f: string[]) => void>();
function load(): string[] {
  try { const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(v) ? v.filter(x => typeof x === 'string') : []; } catch { return []; }
}

export function toggleFav(id: string) {
  const cur = load();
  const next = cur.includes(id) ? cur.filter(x => x !== id) : [...cur, id];
  localStorage.setItem(KEY, JSON.stringify(next));
  listeners.forEach(l => l(next));
}

export function useFavs(): string[] {
  const [f, setF] = useState(load);
  useEffect(() => {
    listeners.add(setF);
    const onStorage = (e: StorageEvent) => { if (e.key === KEY || e.key === null) setF(load()); }; // changed in another tab
    window.addEventListener('storage', onStorage);
    return () => { listeners.delete(setF); window.removeEventListener('storage', onStorage); };
  }, []);
  return f;
}
