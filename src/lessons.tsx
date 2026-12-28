// Short illustrated lessons: one idea per card, about half a minute each.
import type { ReactNode } from 'react';
import { ChordDiagram, FingerLegend } from './components/ChordDiagram';
import { getChord } from './music/chords';

export interface Lesson { id: string; title: string; mins: number; group: 'basics' | 'country'; cards: { title: string; body: ReactNode; art?: ReactNode }[] }

export const LESSONS: Lesson[] = [
  { id: 'hold', title: 'Hold the guitar and pick', mins: 1, group: 'basics', cards: [
    { title: 'Sit up, guitar on your right leg', body: 'The neck points to your left and slightly up. Your right arm rests over the top of the body.' },
    { title: 'Thumb behind the neck', body: 'Your left thumb sits on the back of the neck, roughly behind your middle finger. Leave a little air between your palm and the neck.' },
    { title: 'Pinch the pick', body: 'Lay it on the side of your index finger and put your thumb on top. Only the small pointy end sticks out. Hold it firmly enough not to drop, but keep your wrist loose.' },
  ] },
  { id: 'diagram', title: 'Read a chord picture', mins: 1, group: 'basics', cards: [
    { title: 'The guitar, standing up, facing you', body: 'The six up-and-down lines are the strings. The thickest one is on the left.', art: <ChordDiagram chord={getChord('Em')!} width={180} /> },
    { title: 'Dots are your fingers', body: 'The number says which finger. The gap between two lines across is one fret. Press just behind the metal, not on top of it.', art: <><ChordDiagram chord={getChord('C')!} width={180} /><FingerLegend /></> },
    { title: 'O means play it, ✕ means don\'t', body: 'A green O above a string: let it ring with no finger on it. A red ✕: miss that string when you strum.', art: <ChordDiagram chord={getChord('D')!} width={180} /> },
  ] },
  { id: 'clean', title: 'Make it ring', mins: 1, group: 'basics', cards: [
    { title: 'Tips of your fingers', body: 'Stand your fingers up on their tips, so they don\'t lean on the string next door.' },
    { title: 'Close to the fret', body: 'Slide each finger right up behind the metal fret. The closer you are, the less you have to press.' },
    { title: 'Find the dead string', body: 'Pick the strings one at a time. If one buzzes or goes thud, fix just that finger.' },
    { title: 'Sore fingertips are normal', body: 'They toughen up in two or three weeks. Short sessions every day work better than one long one. Stop if it really hurts.' },
  ] },
  { id: 'count', title: 'Count 1, 2, 3, 4', mins: 1, group: 'basics', cards: [
    { title: 'Songs move in groups of four', body: 'Tap your foot and say "1, 2, 3, 4" over and over. Each group of four is called a bar.' },
    { title: 'Down on the numbers', body: 'Strum down each time you say a number. Most chord changes happen on the 1.' },
    { title: 'Up on the "and"', body: 'Say "1 and 2 and 3 and 4 and". Your hand comes back up on every "and", even when it doesn\'t touch the strings.' },
  ] },
  { id: 'capo', title: 'What a capo does', mins: 1, group: 'basics', cards: [
    { title: 'A clamp for all six strings', body: 'Put it just behind a fret and squeeze. Everything sounds higher, but you play the same easy shapes.' },
    { title: '"Capo 2" means fret 2', body: 'Songs use it to match the singer. Without one you can still play every song here; it just won\'t match the recording.' },
    { title: 'Tell the app', body: 'On a song, open Options and set your capo, so I still hear your chords correctly.' },
  ] },
  { id: 'boom-chick', title: 'Boom-chick', mins: 1, group: 'country', cards: [
    { title: 'Bass note, then strum', body: 'Pick one thick string (boom), then brush the thin strings (chick). Boom on 1 and 3, chick on 2 and 4.' },
    { title: 'Swap the bass note', body: 'For extra bounce, use a different thick string on beat 3. On G: the thickest string first, then the one next to it.' },
  ] },
  { id: 'palm-mute', title: 'Palm muting', mins: 1, group: 'country', cards: [
    { title: 'Rest your hand at the bridge', body: 'Lay the soft edge of your strumming hand on the strings, right where they meet the body. Strum: you get a tight "chug" instead of a ring.' },
    { title: 'Lighter or heavier', body: 'Press less for more ring, more for more thump. Great for building up to a loud chorus.' },
  ] },
  { id: 'hammer', title: 'Hammer-ons', mins: 1, group: 'country', cards: [
    { title: 'One pick, two notes', body: 'Play a string open, then drop a finger firmly onto a fret without picking again. The note changes by itself.' },
    { title: 'Try it on C', body: 'Hold C and lift your middle finger. Strum, then hammer it back down. Instant country sparkle.' },
  ] },
  { id: 'travis', title: 'Travis picking', mins: 1, group: 'country', cards: [
    { title: 'Your thumb keeps time', body: 'It swaps between two thick strings, one on every beat, and never stops.' },
    { title: 'Fingers fill the gaps', body: 'Your index and middle fingers pick the thin strings in between. Start very slowly; it clicks after a few days.' },
  ] },
];
