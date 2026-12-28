// Work offline after the first visit, and move to new versions safely (only in the built app, not while developing).

export function registerServiceWorker() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  let used = false; // has the player started doing something?
  const onUse = () => { used = true; };
  window.addEventListener('pointerdown', onUse, { once: true, capture: true });
  window.addEventListener('keydown', onUse, { once: true, capture: true });

  // The service worker tells us when it has saved a new version completely
  navigator.serviceWorker.addEventListener('message', e => {
    const entry = (e.data as { gcVersionReady?: unknown } | null)?.gcVersionReady;
    if (typeof entry !== 'string' || document.querySelector(`script[src$="${CSS.escape(entry)}"]`)) return; // that's this one
    // Just opened, nothing touched yet: switch straight away (once, whatever happens). Otherwise ask first.
    if (!used && sessionStorage.getItem('gc.updated') !== entry) {
      sessionStorage.setItem('gc.updated', entry);
      location.reload();
    } else showUpdateBar();
  });

  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then(reg => {
      // An app on the Home Screen can stay open for weeks: look for a new version when it's opened again
      let checked = Date.now();
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState !== 'visible' || Date.now() - checked < 3600_000) return;
        checked = Date.now();
        reg.update().catch(() => {});
      });
    }).catch(() => {});
  });
}

function showUpdateBar() {
  if (document.querySelector('.update-bar')) return;
  const bar = document.createElement('div');
  bar.className = 'update-bar';
  bar.setAttribute('role', 'status');
  bar.append('✨ A new version is ready');
  const button = (label: string, cls: string, onClick: () => void) => {
    const b = document.createElement('button');
    b.className = cls; b.textContent = label; b.onclick = onClick;
    bar.append(b);
  };
  button('Update', 'btn btn-primary btn-small', () => location.reload());
  button('Later', 'btn btn-small', () => bar.remove());
  document.body.append(bar);
}
