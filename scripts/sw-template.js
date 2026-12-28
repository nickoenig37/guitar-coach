// Offline support. This file is a template: scripts/service-worker.ts fills in the /*__…__*/ values on every build.
//
// Each build gets its own complete saved copy of the app (page, code, styles, fonts, icons). A new version is saved
// in full before it replaces the old one, and the page always comes from the saved copy. So the page and its code
// always belong together: a bad connection or a server error during an update leaves the old version working.
// The band's instrument samples are big, so they are saved separately, the first time they're played.
const VERSION = /*__VERSION__*/ 'dev';
const FILES = /*__FILES__*/ [];
const ENTRY = /*__ENTRY__*/ ''; // the main script's file name: tells versions of the page apart
const BAND_VERSION = /*__BAND_VERSION__*/ 'dev';

const APP = 'gc-app-' + VERSION;
const BAND = 'gc-band-' + BAND_VERSION;
const LEGACY = 'guitar-coach-v1'; // the one cache of the first service worker
const SCOPE = self.registration.scope;
const PAGE = new URL('index.html', SCOPE).href;
const isBand = (url) => url.startsWith(new URL('band/', SCOPE).href);

async function download(cache, file) {
  const url = new URL(file, SCOPE).href;
  // files in assets/ have a new name whenever they change, so a copy saved by the last version is still right
  const saved = file.startsWith('assets/') && (await caches.match(url, { ignoreVary: true }));
  if (saved) return cache.put(url, saved);
  const res = await fetch(url, { cache: file.startsWith('assets/') ? 'default' : 'no-cache' });
  if (!res.ok) throw new Error(`${file}: ${res.status}`);
  // just after a deploy a server can still send the previous page: don't mix versions, try again later
  if (url === PAGE && !(await res.clone().text()).includes(ENTRY)) throw new Error('index.html is from another version');
  return cache.put(url, res);
}

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    try {
      const cache = await caches.open(APP);
      await Promise.all(FILES.map((f) => download(cache, f)));
    } catch (err) {
      await caches.delete(APP);
      throw err; // the version that's running now stays; the browser tries again on the next visit
    }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    // coming from the first service worker: keep the band samples it had saved
    if (await caches.has(LEGACY)) {
      const from = await caches.open(LEGACY), to = await caches.open(BAND);
      for (const req of await from.keys()) if (isBand(req.url)) await to.put(req.url, await from.match(req));
    }
    // keep one older version: another tab may still be opening it
    const older = (await caches.keys()).filter((k) => k.startsWith('gc-app-') && k !== APP).pop();
    for (const key of await caches.keys()) if (![APP, BAND, older].includes(key)) await caches.delete(key);
    await self.clients.claim();
    for (const c of await self.clients.matchAll({ type: 'window' })) c.postMessage({ gcVersionReady: ENTRY });
  })());
});

/** This version's saved copy; else (a file of the version before) any saved copy; else the network. */
async function fromSaved(key, req) {
  const how = { ignoreVary: true, ignoreSearch: true };
  return (await (await caches.open(APP)).match(key, how)) || (await caches.match(key, how)) || fetch(req);
}

self.addEventListener('fetch', (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || !req.url.startsWith(SCOPE)) return;
  const path = url.origin + url.pathname;
  if (req.mode === 'navigate') {
    if (path === SCOPE || path === PAGE) e.respondWith(fromSaved(PAGE, req));
    return;
  }
  if (isBand(path)) {
    e.respondWith((async () => {
      const cache = await caches.open(BAND);
      const hit = await cache.match(path, { ignoreVary: true });
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) e.waitUntil(cache.put(path, res.clone()).catch(() => {}));
      return res;
    })());
    return;
  }
  e.respondWith(fromSaved(path, req));
});
