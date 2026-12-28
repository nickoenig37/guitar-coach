// Installing, updating and working offline. Uses its own little web server, to deploy versions and to break things.
import { cpSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import type { Page } from '@playwright/test';
import { writeServiceWorker } from '../../scripts/service-worker';
import { expect, KNOWN_PLAYER, test as base } from './helpers';

const DIST = join(import.meta.dirname, '../../dist');
const LEGACY_SW = join(import.meta.dirname, '../fixtures/legacy-sw.js');
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
type Mode = 'ok' | '503' | 'page only' | 'down';

/** A copy of the build that says which version it is. Like a real build, changed code gets a new file name. */
function makeVersion(dir: string, name: string, legacy = false) {
  cpSync(DIST, dir, { recursive: true });
  const page = join(dir, 'index.html'), html = readFileSync(page, 'utf8');
  const entry = html.match(/assets\/index-[\w-]+\.js/)![0], renamed = `assets/index-${name}.js`;
  renameSync(join(dir, entry), join(dir, renamed));
  writeFileSync(join(dir, renamed), readFileSync(join(dir, renamed), 'utf8') + `\ndocument.documentElement.dataset.version='${name}';`);
  writeFileSync(page, html.replace(entry, renamed));
  writeFileSync(join(dir, 'favicon.svg'), `<svg xmlns="http://www.w3.org/2000/svg"><!-- ${name} --></svg>`);
  if (legacy) cpSync(LEGACY_SW, join(dir, 'sw.js')); else writeServiceWorker(dir);
}

const test = base.extend<{ site: { url: string; dir: (v: string) => string; deploy: (v: string) => void; mode: (m: Mode) => void } }>({
  // eslint-disable-next-line no-empty-pattern
  site: async ({}, use) => {
    const root = mkdtempSync(join(tmpdir(), 'gc-')), dir = (v: string) => join(root, v);
    makeVersion(dir('v0'), 'v0', true);
    for (const v of ['v1', 'v2', 'v3']) makeVersion(dir(v), v);
    let live = 'v1', mode: Mode = 'ok';
    const server: Server = createServer((req, res) => {
      let path = new URL(req.url!, 'http://x').pathname;
      if (path.endsWith('/')) path += 'index.html';
      if (mode === '503') { res.writeHead(503, { 'content-type': 'text/html' }).end('<h1>503 try later</h1>'); return; }
      if (mode === 'down' || (mode === 'page only' && !/index\.html$|sw\.js$/.test(path))) { req.socket.destroy(); return; }
      try {
        const body = readFileSync(join(dir(live), path));
        res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream', 'cache-control': 'no-cache' }).end(body);
      } catch { res.writeHead(404).end('not found'); }
    });
    await new Promise<void>(r => { server.listen(0, r); });
    await use({ url: `http://localhost:${(server.address() as AddressInfo).port}/`, dir, deploy: v => { live = v; }, mode: m => { mode = m; } });
    server.closeAllConnections(); server.close();
    rmSync(root, { recursive: true, force: true });
  },
});
test.use({ serviceWorkers: 'allow' });
test.beforeEach(({ page }) => page.addInitScript(p => localStorage.setItem('gc.profile', p), JSON.stringify(KNOWN_PLAYER['gc.profile'])));

const version = (p: Page) => expect.poll(() => p.evaluate(() => document.querySelector('nav') ? document.documentElement.dataset.version : 'blank').catch(() => 'loading'), { timeout: 10_000 });
const caches = (p: Page) => p.evaluate(async () => Object.fromEntries(await Promise.all((await window.caches.keys()).map(async k => [k, (await (await window.caches.open(k)).keys()).map(r => new URL(r.url).pathname)] as const))));
const saved = (p: Page, v: string) => expect.poll(async () => Object.values(await caches(p).catch(() => ({}))).flat().filter(f => f === `/assets/index-${v}.js`).length, { timeout: 10_000 }).toBeGreaterThan(0);
const controlled = (p: Page) => p.waitForFunction(() => navigator.serviceWorker.controller !== null);
const reload = (p: Page) => p.reload().catch(() => null);

test('works offline after the first visit', async ({ page, site }) => {
  await page.goto(site.url);
  await controlled(page);
  site.mode('down');
  await reload(page);
  await version(page).toBe('v1');
});

test('an online visit gets the new version by itself, and old versions are cleaned up', async ({ page, site }) => {
  await page.goto(site.url);
  await controlled(page);
  for (const v of ['v2', 'v3']) {
    site.deploy(v);
    await reload(page);
    await version(page).toBe(v); // no tap needed
  }
  const all = await caches(page);
  expect(Object.keys(all).filter(k => k.startsWith('gc-app-')).length).toBeLessThanOrEqual(2);
  expect(Object.values(all).flat()).not.toContain('/assets/index-v1.js');
  expect(await page.evaluate(async () => (await fetch('./favicon.svg')).text())).toContain('v3'); // files with fixed names too
  site.mode('down');
  await reload(page);
  await version(page).toBe('v3');
});

test('asks first when you are already busy', async ({ page, site }) => {
  await page.goto(site.url);
  await controlled(page);
  site.deploy('v2');
  await page.locator('nav button').nth(1).click();
  await page.evaluate(async () => { await (await navigator.serviceWorker.ready).update(); });
  await expect(page.getByText('A new version is ready')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.dataset.version)).toBe('v1');
  await page.getByRole('button', { name: 'Update' }).click();
  await version(page).toBe('v2');
});

for (const mode of ['503', 'page only', 'down'] as const) {
  test(`an update that goes wrong (${mode}) leaves the old version working`, async ({ page, site }) => {
    await page.goto(site.url);
    await controlled(page);
    site.deploy('v2');
    site.mode(mode);
    await reload(page);
    await version(page).toBe('v1');
    await page.waitForTimeout(700); // let the update try
    site.mode('down');
    await reload(page);
    await version(page).toBe('v1');
    site.mode('ok');
    await reload(page);
    await version(page).toBe('v2');
  });
}

test('people with the first service worker move over, and keep their band sounds', async ({ page, site }) => {
  site.deploy('v0');
  await page.goto(site.url);
  await controlled(page);
  await page.evaluate(async () => { await (await fetch('./band/bass/C2.mp3')).arrayBuffer(); });
  await expect.poll(async () => (await caches(page))['guitar-coach-v1']).toContain('/band/bass/C2.mp3');
  site.deploy('v1');
  await reload(page);
  await version(page).toBe('v1');
  await saved(page, 'v1');
  await expect.poll(async () => Object.keys(await caches(page)).join()).not.toContain('guitar-coach-v1');
  site.mode('down');
  await reload(page);
  await version(page).toBe('v1');
  expect(await page.evaluate(async () => (await fetch('./band/bass/C2.mp3')).ok)).toBe(true);
});
