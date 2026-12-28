// One set of line icons for the whole interface (24 px grid, round 2.25 px strokes).
import type { ReactNode } from 'react';

const P: Record<string, ReactNode> = {
  today: <><path d="M3.5 11 12 4l8.5 7" /><path d="M6 9.5V20h12V9.5" /><path d="M10 20v-5.5h4V20" /></>,
  learn: <><path d="M12 6.5C10 5 7 4.5 3.5 5v13.5c3.5-.5 6.5 0 8.5 1.5 2-1.5 5-2 8.5-1.5V5C17 4.5 14 5 12 6.5Z" /><path d="M12 6.5V20" /></>,
  songs: <><path d="M9 18V6l11-2v12" /><circle cx="6.5" cy="18" r="2.5" /><circle cx="17.5" cy="16" r="2.5" /></>,
  tuner: <><path d="M8 3v7a4 4 0 0 0 8 0V3" /><path d="M12 14v7" /></>,
  settings: <><path d="M4 7h9M17 7h3M4 17h3M11 17h9" /><circle cx="15" cy="7" r="2.25" /><circle cx="9" cy="17" r="2.25" /></>,
  back: <path d="M15 5l-7 7 7 7" />,
  next: <path d="M9 5l7 7-7 7" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  check: <path d="M5 12.5 10 17.5 19.5 7" />,
  play: <path d="M8 5.5v13l10.5-6.5z" fill="currentColor" />,
  pause: <path d="M8.5 6v12M15.5 6v12" />,
  stop: <rect x="6.5" y="6.5" width="11" height="11" rx="2" fill="currentColor" />,
  mic: <><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" /></>,
  speaker: <><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" /><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11" /></>,
  search: <><circle cx="11" cy="11" r="6" /><path d="m15.5 15.5 4.5 4.5" /></>,
  more: <><circle cx="5.5" cy="12" r="1" fill="currentColor" /><circle cx="12" cy="12" r="1" fill="currentColor" /><circle cx="18.5" cy="12" r="1" fill="currentColor" /></>,
  star: <path d="m12 4 2.45 5 5.55.8-4 3.9.95 5.5L12 16.6 7.05 19.2 8 13.7 4 9.8 9.55 9z" />,
  flame: <path d="M12 3c.5 3.5 5.5 5.5 5.5 11a5.5 5.5 0 0 1-11 0c0-2.5 1.5-4 2.5-5 .3 1.7 1 2.5 2 3 0-3-.5-6 1-9Z" />,
  clock: <><circle cx="12" cy="12" r="8" /><path d="M12 7.5V12l3 2" /></>,
  chord: <><path d="M5 5h14M5 5v14M9.7 5v14M14.3 5v14M19 5v14M5 12h14M5 19h14" /><circle cx="9.7" cy="8.5" r="2" fill="currentColor" /></>,
  strum: <path d="M8 4v15m0 0-3.5-3.5M8 19l3.5-3.5M16 20V5m0 0-3.5 3.5M16 5l3.5 3.5" />,
  swap: <path d="M4 8.5h14m0 0L14.5 5M18 8.5 14.5 12M20 15.5H6m0 0L9.5 12M6 15.5 9.5 19" />,
  target: <><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="3.5" /></>,
  drum: <><ellipse cx="12" cy="9" rx="8" ry="3.5" /><path d="M4 9v7c0 2 3.5 3.5 8 3.5s8-1.5 8-3.5V9M15 3l-3 5" /></>,
  ear: <path d="M7.5 10a4.75 4.75 0 1 1 9.5 0c0 3.5-3.5 4-3.5 7a3 3 0 0 1-5.5 1.5M10 10.5a2.25 2.25 0 1 1 4 1.5" />,
  fretboard: <><rect x="3" y="7" width="18" height="10" rx="1.5" /><path d="M8 7v10M13 7v10M18 7v10M3 12h18" /></>,
  capo: <><path d="M4 8h16M4 12h16M4 16h16" strokeWidth="1.5" /><rect x="10" y="4" width="4" height="16" rx="2" fill="currentColor" /></>,
  trophy: <><path d="M8 4h8v5a4 4 0 0 1-8 0zM8 5.5H4.5c0 3 1.5 4.5 3.5 4.5M16 5.5h3.5c0 3-1.5 4.5-3.5 4.5M12 13v4M8.5 20h7M9.5 17h5" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  refresh: <path d="M19 12a7 7 0 1 1-2-5l2 2M19 4v5h-5" />,
  book: <><path d="M6 4h12v16H6z" /><path d="M9.5 8h5M9.5 12h5" /></>,
};

export function Icon({ name, size = 24 }: { name: string; size?: number }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={2.25}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{P[name]}</svg>
  );
}
