// Vite plugin: after a build, write dist/sw.js with the list of files to save for offline use and a version made
// from their contents. See sw-template.js for what the service worker does with them.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import type { Plugin } from 'vite';

const TEMPLATE = join(import.meta.dirname, 'sw-template.js');

function listFiles(dir: string, root = dir): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(f => {
    const path = join(dir, f.name);
    return f.isDirectory() ? listFiles(path, root) : [relative(root, path).split(sep).join('/')];
  }).sort();
}

function hashOf(outDir: string, files: string[], extra = ''): string {
  const h = createHash('sha256').update(extra);
  for (const f of files) h.update(f).update(readFileSync(join(outDir, f)));
  return h.digest('hex').slice(0, 12);
}

/** Write sw.js for the finished build in outDir. */
export function writeServiceWorker(outDir: string) {
  const template = readFileSync(TEMPLATE, 'utf8');
  const all = listFiles(outDir).filter(f => f !== 'sw.js' && !f.endsWith('.map'));
  const band = all.filter(f => f.startsWith('band/'));
  const files = all.filter(f => !f.startsWith('band/'));
  const entry = readFileSync(join(outDir, 'index.html'), 'utf8').match(/<script[^>]*src="(?:\.\/)?(assets\/[^"]+\.js)"/)?.[1];
  if (!entry) throw new Error('service worker: no main script found in index.html');
  const values: Record<string, unknown> = {
    VERSION: hashOf(outDir, files, template), FILES: files, ENTRY: entry, BAND_VERSION: hashOf(outDir, band),
  };
  const out = template.replace(/\/\*__(\w+)__\*\/ (?:'[^']*'|\[\])/g, (_m, name: string) => {
    if (!(name in values)) throw new Error('service worker: unknown value ' + name);
    return JSON.stringify(values[name]);
  });
  writeFileSync(join(outDir, 'sw.js'), out);
}

export function serviceWorker(): Plugin {
  let outDir = 'dist';
  return {
    name: 'guitar-coach-service-worker',
    apply: 'build',
    configResolved(c) { outDir = join(c.root, c.build.outDir); },
    closeBundle: { order: 'post', sequential: true, handler() { writeServiceWorker(outDir); } },
  };
}
