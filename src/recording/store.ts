// The player's own recordings, one per song. They stay on this device (IndexedDB) and are never uploaded.
import type { RecordingMap } from './analyse';

export interface Saved { name: string; blob: Blob; map?: RecordingMap; nudge: number }

let db: Promise<IDBDatabase> | null = null;
function open(): Promise<IDBDatabase> {
  return db ??= new Promise<IDBDatabase>((ok, no) => {
    const r = indexedDB.open('gc-recordings', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('songs');
    r.onsuccess = () => { r.result.onclose = () => { db = null; }; ok(r.result); };
    r.onerror = () => no(r.error);
  }).catch(e => { db = null; throw e; });
}
async function run<T>(mode: IDBTransactionMode, go: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await open();
  return new Promise((ok, no) => {
    const t = d.transaction('songs', mode), r = go(t.objectStore('songs'));
    t.oncomplete = () => ok(r.result);
    t.onerror = t.onabort = () => no(t.error ?? r.error);
  });
}
export const getRecording = (id: string) => run<Saved | undefined>('readonly', s => s.get(id) as IDBRequest<Saved | undefined>).catch(() => undefined);
/** False if this device won't keep it (private window, or no space left). */
export async function putRecording(id: string, r: Saved): Promise<boolean> {
  void navigator.storage?.persist?.().catch(() => false); // ask the browser not to clear it when space runs low
  return run('readwrite', s => s.put(r, id)).then(() => true, () => false);
}
export const deleteRecording = (id: string) => run('readwrite', s => s.delete(id)).then(() => true, () => false);
