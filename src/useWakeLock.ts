// Keep the screen on while you're playing (phones and tablets dim and lock otherwise).
import { useEffect } from 'react';

interface Sentinel { release(): Promise<void> }
type WakeNav = Navigator & { wakeLock?: { request(type: 'screen'): Promise<Sentinel> } };

export function useWakeLock(active: boolean) {
  useEffect(() => {
    const nav = navigator as WakeNav;
    if (!active || !nav.wakeLock) return;
    let lock: Sentinel | null = null;
    let cancelled = false;
    const get = () => {
      nav.wakeLock!.request('screen').then(l => { if (cancelled) void l.release(); else lock = l; }).catch(() => {});
    };
    get();
    // The lock is dropped when the app goes to the background; take it again on return
    const onVis = () => { if (document.visibilityState === 'visible') get(); };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVis);
      void lock?.release().catch(() => {});
    };
  }, [active]);
}
