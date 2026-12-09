// Strum patterns. Each slot is an eighth note: "1 & 2 & 3 & 4 &".
// D = down strum, U = up strum, - = miss (keep your hand moving, but don't hit the strings).

export interface StrumPattern {
  id: string;
  name: string;
  slots: string; // length = beatsPerBar * 2
  beatsPerBar: number;
  level: 1 | 2 | 3;
  tip: string;
}

export const STRUMS: StrumPattern[] = [
  { id: 'down4', name: 'Quarter notes (all down)', slots: 'D-D-D-D-', beatsPerBar: 4, level: 1,
    tip: 'One down strum on every beat. Focus on clean chord changes, not rhythm.' },
  { id: 'down8', name: 'Eighth notes (down-up)', slots: 'DUDUDUDU', beatsPerBar: 4, level: 1,
    tip: 'Your hand goes down on the numbers and up on the "&"s. Like a pendulum.' },
  { id: 'popular', name: 'The pop strum', slots: 'D-DU-UDU', beatsPerBar: 4, level: 2,
    tip: 'Down, down-up, up-down-up. Keep your hand moving even on the missed strums. This one pattern fits thousands of songs.' },
  { id: 'waltz', name: 'Waltz (3/4 time)', slots: 'D-DUDU', beatsPerBar: 3, level: 1,
    tip: 'Counted "1 2 3". Strong down strum on 1. For songs like Amazing Grace.' },
  { id: 'shuffle', name: 'Blues shuffle', slots: 'D-DUD-DU', beatsPerBar: 4, level: 2,
    tip: 'A loose, swinging feel. Hit beats 1 and 3 a little harder.' },
  { id: 'rock', name: 'Driving rock', slots: 'DDDDDDDD', beatsPerBar: 4, level: 2,
    tip: 'All down strums, eighth notes. Keep your wrist loose. Great with power chords later.' },
];

export const STRUM_MAP: Record<string, StrumPattern> = Object.fromEntries(STRUMS.map(s => [s.id, s]));

export function countLabels(beatsPerBar: number): string[] {
  const out: string[] = [];
  for (let b = 1; b <= beatsPerBar; b++) out.push(String(b), '&');
  return out;
}
