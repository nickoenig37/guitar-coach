// Strum patterns. Each slot is an eighth note: "1 & 2 & 3 & 4 &".
// D = down strum, U = up strum, B = pick the bass note (the chord's lowest string),
// - = miss (keep your hand moving, but don't hit the strings).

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
    tip: 'A loose, swinging feel: long-short, long-short, so every "&" comes a little late. Lean on beats 2 and 4.' },
  { id: 'country', name: 'Country boom-chick', slots: 'B-D-B-D-', beatsPerBar: 4, level: 1,
    tip: 'The classic country sound. Pick the bass note on 1 ("boom"), strum on 2 ("chick"), pick the next bass string on 3, strum on 4. Johnny Cash built a career on this.' },
  { id: 'country2', name: 'Country boom-chick-a', slots: 'B-DUB-DU', beatsPerBar: 4, level: 2,
    tip: 'Boom-chick with a quick up strum after each "chick". Bouncy, train-like feel.' },
  { id: 'countrywaltz', name: 'Country waltz (3/4)', slots: 'B-D-D-', beatsPerBar: 3, level: 1,
    tip: 'Boom-chick-chick: bass note on 1, strums on 2 and 3. For 3/4 songs like Home on the Range.' },
  { id: 'rock', name: 'Driving rock', slots: 'DDDDDDDD', beatsPerBar: 4, level: 2,
    tip: 'All down strums, eighth notes. Keep your wrist loose. Great with power chords later.' },
];

export const STRUM_MAP: Record<string, StrumPattern> = Object.fromEntries(STRUMS.map(s => [s.id, s]));

/** How late the "&"s are played, in beats. In a shuffle the beat splits 2/3 + 1/3 instead of half and half. */
export const swingOf = (strumId: string) => (strumId === 'shuffle' ? 1 / 6 : 0);

export function countLabels(beatsPerBar: number): string[] {
  const out: string[] = [];
  for (let b = 1; b <= beatsPerBar; b++) out.push(String(b), '&');
  return out;
}
