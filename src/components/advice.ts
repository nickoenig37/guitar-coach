// Turns what the listener heard in a strum into one short, plain-words thing to do. Only says what was measured: a string
// is named only when the evidence for that string is good (see bench/README.md for how often that's right).
import type { ChordDiagnosis } from '../audio/chordCheck';
import type { Chord } from '../music/chords';

const STRINGS = ['low E', 'A', 'D', 'G', 'B', 'high E'];
const FINGERS = ['', 'index finger', 'middle finger', 'ring finger', 'pinky'];

export interface Advice {
  text: string;
  pick?: boolean; // suggest picking the strings one at a time: that check can tell which string it is
}

export function adviceFor(d: ChordDiagnosis, chord: Chord): Advice | null {
  switch (d.heard) {
    case 'nothing': return null;
    case 'right': return { text: `Yes, that's ${chord.name}!` };
    case 'muffled': return { text: 'I heard a short thud, not ringing strings. Press with your fingertips, close to the fret, and strum again.' };
    case 'unclear': return { text: `I couldn't make out a chord there. Strum all the strings of ${chord.name} once and let them ring.`, pick: true };
    case 'other-chord': return { text: `That sounded more like ${d.other}. Check each finger against the picture, then strum again.` };
  }
  // Close. One fix at a time: a string playing a wrong note first, then one that should be pressed down, then an open one
  const find = (state: string, pressed: boolean) => d.strings.findIndex((s, i) => s === state && chord.frets[i] > 0 === pressed);
  const s = [find('wrong', true), find('wrong', false), find('missing', true), find('missing', false)].find(i => i >= 0);
  if (s === undefined) return { text: 'Almost! One string isn\'t ringing clearly. Pick the strings one at a time to find the quiet one.', pick: true };
  const name = `${STRINGS[s]} string`, finger = FINGERS[chord.fingers[s]] || 'finger';
  if (d.strings[s] === 'wrong') return { text: chord.frets[s] > 0
    ? `Almost! The ${name} played a different note. Is your ${finger} pressing it down at fret ${chord.frets[s]}?`
    : `Almost! The ${name} played a different note. It should ring open, with no finger on it.` };
  if (chord.frets[s] > 0) return { text: `Almost! The ${name} didn't ring. Check your ${finger}.` };
  return { text: s === chord.frets.findIndex(f => f >= 0)
    ? `Almost! I didn't hear the ${name}. Start your strum from there.`
    : `Almost! The ${name} didn't ring. Make sure no finger is touching it.` };
}
