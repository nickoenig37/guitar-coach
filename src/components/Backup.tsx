// Back up / restore everything the app saves (all "gc.*" keys in this browser) as a small file.
import { useRef, useState } from 'react';

export function Backup() {
  const [msg, setMsg] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);

  const save = () => {
    const data: Record<string, string> = {};
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)!;
      if (k.startsWith('gc.')) data[k] = localStorage.getItem(k)!;
    }
    const blob = new Blob([JSON.stringify({ app: 'guitar-coach', saved: new Date().toISOString(), data }, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `guitar-coach-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a); // Safari needs the link on the page
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    setMsg('✅ Backup saved. Keep the file somewhere safe (Files, iCloud Drive, email it to yourself).');
  };

  const restore = async (f: File) => {
    try {
      const j = JSON.parse(await f.text());
      if (j?.app !== 'guitar-coach' || !j.data || typeof j.data !== 'object') throw new Error('not a Guitar Coach backup');
      const entries = Object.entries(j.data as Record<string, unknown>).filter(([k, v]) => k.startsWith('gc.') && typeof v === 'string');
      if (!confirm(`Restore ${entries.length} saved items from ${String(j.saved ?? '').slice(0, 10)}? This replaces your current progress.`)) return;
      // replace everything: what isn't in the backup goes too (put it all back if the browser runs out of room)
      const before = Object.entries({ ...localStorage }).filter(([k]) => k.startsWith('gc.'));
      const replace = (items: [string, unknown][]) => {
        Object.keys({ ...localStorage }).forEach(k => { if (k.startsWith('gc.')) localStorage.removeItem(k); });
        items.forEach(([k, v]) => localStorage.setItem(k, v as string));
      };
      try { replace(entries); } catch (e) { replace(before); throw e; }
      location.reload();
    } catch (e) {
      setMsg(`❌ Couldn't restore: ${(e as Error).message}`);
    }
  };

  return (
    <details className="card">
      <summary>💾 Back up my progress</summary>
      <p>Your progress is saved in this browser only. Safari can clear it if you don't use the app for a few weeks (adding it to your Home Screen helps). Save a backup now and then, or to move to another device.</p>
      <div className="btn-row">
        <button className="btn btn-primary" onClick={save}>⬇ Save a backup</button>
        <button className="btn" onClick={() => file.current?.click()}>⬆ Restore from a backup</button>
        <input ref={file} type="file" accept="application/json,.json" hidden onChange={e => { const f = e.target.files?.[0]; if (f) void restore(f); e.target.value = ''; }} />
      </div>
      {msg && <p className="small">{msg}</p>}
    </details>
  );
}
