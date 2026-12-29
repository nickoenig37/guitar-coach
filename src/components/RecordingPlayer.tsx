import { useEffect, useRef, useState } from 'react';
import type { Song } from '../music/songs';

// Minimal typing for the YouTube IFrame API
interface YTPlayer { setPlaybackRate(r: number): void; seekTo(s: number, allow: boolean): void; playVideo(): void; destroy(): void }
declare global {
  interface Window {
    YT?: { Player: new (el: HTMLElement, opts: object) => YTPlayer };
    onYouTubeIframeAPIReady?: () => void;
  }
}

let apiPromise: Promise<void> | null = null;
function loadYouTubeApi(): Promise<void> {
  if (window.YT?.Player) return Promise.resolve();
  if (!apiPromise) {
    apiPromise = new Promise((resolve, reject) => {
      window.onYouTubeIframeAPIReady = () => resolve();
      const s = document.createElement('script');
      s.src = 'https://www.youtube.com/iframe_api';
      s.onerror = () => { s.remove(); apiPromise = null; reject(new Error('YouTube unreachable')); }; // try again next time
      document.head.appendChild(s);
    });
  }
  return apiPromise;
}

export function parseYouTubeId(input: string): string | null {
  const s = input.trim();
  if (/^[\w-]{11}$/.test(s)) return s;
  const m = s.match(/(?:v=|youtu\.be\/|shorts\/|embed\/|live\/)([\w-]{11})/);
  return m ? m[1] : null;
}

const key = (id: string) => 'gc.yt.' + id;

/** The original recording from YouTube, with slow-down buttons, for learning by ear and playing along. */
export function RecordingPlayer({ song }: { song: Pick<Song, 'id' | 'title' | 'artist' | 'note' | 'youtube'> }) {
  const [videoId, setVideoId] = useState<string | null>(() => localStorage.getItem(key(song.id)) || song.youtube || null);
  const [link, setLink] = useState('');
  const [rate, setRate] = useState(1);
  const [bad, setBad] = useState(false);
  const [offline, setOffline] = useState(false);
  const [open, setOpen] = useState(false);
  const holder = useRef<HTMLDivElement>(null);
  const player = useRef<YTPlayer | null>(null);

  useEffect(() => {
    if (!open || !videoId || !holder.current) return;
    let cancelled = false;
    setOffline(false);
    const el = document.createElement('div');
    holder.current.innerHTML = '';
    holder.current.appendChild(el);
    void loadYouTubeApi().then(() => {
      if (cancelled || !window.YT) return;
      player.current = new window.YT.Player(el, {
        videoId,
        width: '100%',
        height: '100%',
        host: 'https://www.youtube-nocookie.com',
        playerVars: { playsinline: 1, rel: 0, modestbranding: 1 },
        events: { onError: () => setBad(true) },
      });
    }, () => { if (!cancelled) setOffline(true); });
    return () => { cancelled = true; player.current?.destroy(); player.current = null; };
  }, [videoId, open]);

  const cleanTitle = song.title.replace(/\s*\(chord chart\)\s*/i, '');
  const search = `https://www.youtube.com/results?search_query=${encodeURIComponent(`${song.artist} ${cleanTitle} official audio`)}`;
  const noGuitar = `https://www.youtube.com/results?search_query=${encodeURIComponent(`${song.artist} ${cleanTitle} backing track no guitar`)}`;
  const save = () => {
    const id = parseYouTubeId(link);
    if (!id) { setBad(true); return; }
    localStorage.setItem(key(song.id), id);
    setBad(false); setLink(''); setRate(1); setVideoId(id);
  };
  const speed = (r: number) => { setRate(r); player.current?.setPlaybackRate(r); };

  return (
    <details className="card recording" onToggle={e => setOpen((e.currentTarget as HTMLDetailsElement).open)}>
      <summary>Play along with YouTube</summary>
      {videoId && (
        <>
          <div className="yt-frame" ref={holder} />
          <div className="btn-row">
            {[0.5, 0.75, 1].map(r => (
              <button key={r} className={'chip-btn' + (rate === r ? ' on' : '')} onClick={() => speed(r)}>{r === 1 ? 'Normal speed' : `${r * 100}% speed`}</button>
            ))}
            <button className="chip-btn" onClick={() => { player.current?.seekTo(0, true); player.current?.playVideo(); }}>⟲ From the start</button>
          </div>
          {song.note.toLowerCase().includes('capo') && <p className="small muted">To play along with the recording, put your capo where the note above says.</p>}
          <p className="small muted">Using a microphone mode at the same time? Wear headphones, so the app hears your guitar and not the recording.</p>
        </>
      )}
      {offline && <p className="error small">Couldn't reach YouTube. Are you offline? Close this box and open it again to retry.</p>}
      {bad && <p className="error small">That video couldn't be played here (some uploads block embedding) or the link wasn't recognised. Try another upload.</p>}
      <div className="yt-pick">
        <a className="btn" href={search} target="_blank" rel="noreferrer">Find the song</a>
        <a className="btn" href={noGuitar} target="_blank" rel="noreferrer">Find one without guitar</a>
        <input placeholder={videoId ? 'Paste a different YouTube link…' : 'Paste a YouTube link…'} value={link}
          onChange={e => setLink(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') save(); }} />
        <button className="btn btn-primary" onClick={save} disabled={!link.trim()}>Use this video</button>
      </div>
    </details>
  );
}
