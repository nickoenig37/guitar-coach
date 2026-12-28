// Record yourself playing, then listen back. Takes stay in memory only (download one to keep it).
import { useEffect, useRef, useState } from 'react';
import { micSessionClose, micSessionOpen } from '../audio/engine';
import { updateProgress } from '../progress';

interface Take { url: string; secs: number; ext: string; n: number }

export function RecordTake({ name }: { name: string }) {
  const [rec, setRec] = useState<MediaRecorder | null>(null);
  const [secs, setSecs] = useState(0);
  const [takes, setTakes] = useState<Take[]>([]);
  const [error, setError] = useState<string | null>(null);
  const count = useRef(0);
  const started = useRef(0);
  const urls = useRef<string[]>([]);
  const gone = useRef(false); // the page was left
  const [opening, setOpening] = useState(false);

  useEffect(() => {
    if (!rec) return;
    const id = window.setInterval(() => setSecs(Math.floor((performance.now() - started.current) / 1000)), 250);
    return () => window.clearInterval(id);
  }, [rec]);
  // stop recording and free the takes when leaving the page
  const recRef = useRef(rec);
  recRef.current = rec;
  useEffect(() => { gone.current = false; return () => {
    gone.current = true;
    if (recRef.current?.state === 'recording') recRef.current.stop();
    urls.current.forEach(u => URL.revokeObjectURL(u));
  }; }, []);

  const start = async () => {
    setError(null);
    if (typeof MediaRecorder === 'undefined') { setError("This browser can't record audio."); return; }
    setOpening(true);
    micSessionOpen();
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    } catch {
      micSessionClose();
      setError('Allow the microphone to record yourself.');
      return;
    } finally { setOpening(false); }
    if (gone.current) { stream.getTracks().forEach(t => t.stop()); micSessionClose(); return; }
    const type = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find(t => MediaRecorder.isTypeSupported(t));
    const r = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
    const chunks: Blob[] = [];
    r.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
    r.onstop = () => {
      stream.getTracks().forEach(t => t.stop());
      micSessionClose();
      const blob = new Blob(chunks, { type: r.mimeType || type || 'audio/webm' });
      const url = URL.createObjectURL(blob);
      urls.current.push(url);
      const secsTaken = Math.round((performance.now() - started.current) / 1000);
      count.current++;
      if (secsTaken >= 5) updateProgress(p => ({ ...p, takes: (p.takes ?? 0) + 1 }));
      setTakes(t => [{ url, secs: secsTaken, ext: blob.type.includes('mp4') ? 'm4a' : 'webm', n: count.current }, ...t].slice(0, 5));
      setRec(null);
    };
    started.current = performance.now();
    setSecs(0);
    r.start();
    setRec(r);
  };

  return (
    <details className="card record-take">
      <summary>🎙 Record yourself {takes.length > 0 && <span className="muted small">({takes.length} take{takes.length > 1 ? 's' : ''})</span>}</summary>
      <p className="muted small">Record a take, then listen back. You'll hear things you can't notice while playing: rushing, buzzing strings, missed changes.</p>
      <div className="btn-row">
        {rec
          ? <button className="btn btn-danger" onClick={() => rec.stop()}>■ Stop recording ({Math.floor(secs / 60)}:{String(secs % 60).padStart(2, '0')})</button>
          : <button className="btn btn-primary" onClick={start} disabled={opening}>● Record</button>}
        {rec && <span className="rec-dot" aria-hidden>●</span>}
      </div>
      {error && <p className="error">{error}</p>}
      {takes.map(t => (
        <div key={t.url} className="take">
          <b>Take {t.n}</b> <span className="muted small">{t.secs}s</span>
          <audio controls src={t.url} preload="metadata" />
          <a className="chip-btn" href={t.url} download={`${name} - take ${t.n}.${t.ext}`}>⬇ Save</a>
        </div>
      ))}
      {takes.length > 0 && <p className="muted small">Takes disappear when you leave this page. Tap ⬇ Save to keep one.</p>}
    </details>
  );
}
