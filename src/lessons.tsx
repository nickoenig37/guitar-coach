// Short illustrated lessons: one idea per card, about half a minute each. The pictures live in components/art.
import type { ReactNode } from 'react';
import { BoomArt, StrumArt, TapArt, TravisArt } from './components/art/BeatArt';
import { CapoFretArt, CapoOnArt, CapoPlaceArt, TellAppArt } from './components/art/CapoArt';
import { FingersArt, GapArt, OpenMutedArt, UprightArt } from './components/art/DiagramArt';
import { CloseToFretArt, DeadStringArt, HushArt, PressArt, ShakeArt, SoreArt, TipsArt } from './components/art/FingerArt';
import { PickArt, SitArt, ThumbArt } from './components/art/HoldArt';
import { FretsArt, PartsArt, StringNamesArt } from './components/art/PartsArt';
import { HammerArt, HammerCArt, MuteAmountArt, PalmArt } from './components/art/TouchArt';

export interface Lesson { id: string; title: string; mins: number; group: 'basics' | 'country'; cards: { title: string; body: ReactNode; art?: ReactNode }[] }

export const LESSONS: Lesson[] = [
  { id: 'parts', title: 'Meet your guitar', mins: 1, group: 'basics', cards: [
    { title: 'What\'s what', body: 'One hand presses strings on the neck. The other plays them over the body.', art: <PartsArt /> },
    { title: 'What "fret 2" means', body: 'The metal strips across the neck are called frets. "Fret 2" means: press in the second space from the head, close to the second strip.', art: <FretsArt /> },
    { title: 'Six strings, thick to thin', body: 'The thickest is nearest your chin when you play. Tap to hear them.', art: <StringNamesArt /> },
  ] },
  { id: 'hold', title: 'Hold the guitar and pick', mins: 1, group: 'basics', cards: [
    { title: 'Guitar on your right leg', body: 'Sit up tall. The neck points to your left and slightly up. Your right arm rests over the top of the body.', art: <SitArt /> },
    { title: 'Thumb behind the neck', body: 'Put your left thumb on the back of the neck, roughly behind your middle finger. Leave a little air between your palm and the neck.', art: <ThumbArt /> },
    { title: 'Pinch the pick', body: 'Only the pointy end sticks out, aimed at the strings. Hold it just firmly enough not to drop it, and keep your wrist loose.', art: <PickArt /> },
  ] },
  { id: 'diagram', title: 'Read a chord picture', mins: 1, group: 'basics', cards: [
    { title: 'The guitar, standing up', body: 'A chord is a few notes played together. Its picture shows the neck facing you: lines down are strings, lines across are the metal strips.', art: <UprightArt /> },
    { title: 'Numbers are your fingers', body: 'Each dot is a fingertip. The number and colour tell you which one. Your thumb stays behind the neck.', art: <FingersArt /> },
    { title: 'Dots show where to press', body: 'Put that finger in the same space, on the same string. Press close to the metal strip, not on top of it.', art: <GapArt /> },
    { title: 'O means play, ✕ means don\'t', body: 'Green O: let that string ring with no finger on it. Red ✕: miss that string when you strum.', art: <OpenMutedArt /> },
  ] },
  { id: 'clean', title: 'Make it ring', mins: 1, group: 'basics', cards: [
    { title: 'Use the tips of your fingers', body: 'Curl your fingers and stand them on their tips, so they don\'t lean on the string next door.', art: <TipsArt /> },
    { title: 'Close to the metal', body: 'Slide each finger towards the body until it almost touches the metal strip. The closer you are, the less you have to press.', art: <CloseToFretArt /> },
    { title: 'Find the dead string', body: 'Play the strings one at a time. If one buzzes or goes thud, fix just that finger. Try it here:', art: <DeadStringArt /> },
    { title: 'Sore fingertips are normal', body: 'They toughen up in a few weeks. A few minutes every day beats one long session. Stop if it really hurts.', art: <SoreArt /> },
  ] },
  { id: 'press', title: 'How hard to press', mins: 1, group: 'basics', cards: [
    { title: 'Just enough to ring', body: 'Press a little harder until the thud turns into a note. Then stop: squeezing more doesn\'t sound better.', art: <PressArt /> },
    { title: 'Tired hand? Let go', body: 'Squeezing is a habit every beginner has. When your hand aches, drop your arm, shake it loose, and start again more gently.', art: <ShakeArt /> },
    { title: 'A light touch hushes a string', body: 'Handy for a ✕ string. On C, let the tip of finger 3 just touch the thick E, so it stays quiet if you hit it.', art: <HushArt /> },
  ] },
  { id: 'count', title: 'Count 1, 2, 3, 4', mins: 1, group: 'basics', cards: [
    { title: 'Most songs count in fours', body: 'Tap your foot and say "1, 2, 3, 4" over and over. Each group of four is called a bar.', art: <TapArt /> },
    { title: 'Down on the numbers', body: 'Strum down each time you say a number. Most chord changes happen on the 1.', art: <StrumArt /> },
    { title: 'Up on the "and"', body: 'Say "1 and 2 and 3 and 4 and". Your hand comes back up on every "and", even when it misses the strings.', art: <StrumArt ups /> },
  ] },
  { id: 'capo', title: 'What a capo does', mins: 1, group: 'basics', cards: [
    { title: 'A clamp for all six strings', body: 'Say "KAY-po". It shortens the strings, so everything sounds higher while you play the same easy shapes.', art: <CapoOnArt /> },
    { title: 'Right next to the metal', body: 'Clamp it straight across, close to the strip on the body side. Then play each string once: if one buzzes, nudge the capo and try again.', art: <CapoPlaceArt /> },
    { title: '"Capo 2" means fret 2', body: 'It helps a song fit the singer\'s voice. No capo? You can still play every song here; it just won\'t match the recording.', art: <CapoFretArt /> },
    { title: 'Tell the app', body: 'On a song\'s page, open "Capo and easier chords" and set "My capo" to the fret you used. Then I still hear your chords correctly.', art: <TellAppArt /> },
  ] },
  { id: 'boom-chick', title: 'Boom-chick', mins: 1, group: 'country', cards: [
    { title: 'Bass note, then strum', body: 'Pick one thick string: boom. Then brush the thin strings: chick. That\'s the train-track sound of old country songs.', art: <BoomArt /> },
    { title: 'Swap the bass note', body: 'For extra bounce, use a different thick string on beat 3. On a G chord: the thickest string first, then the one next to it.', art: <BoomArt swap /> },
  ] },
  { id: 'palm-mute', title: 'Palm muting', mins: 1, group: 'country', cards: [
    { title: 'Rest your hand at the bridge', body: 'Lay the soft edge of your strumming hand on the strings, right beside the bridge. You get a tight "chug" instead of a ring.', art: <PalmArt /> },
    { title: 'Lighter or heavier', body: 'Press less for more ring, more for more thump. Great for building up to a loud chorus.', art: <MuteAmountArt /> },
  ] },
  { id: 'hammer', title: 'Hammer-ons', mins: 1, group: 'country', cards: [
    { title: 'One pick, two notes', body: 'Play a string with no finger on it. While it rings, drop a finger firmly, close to the metal strip. The note jumps up by itself.', art: <HammerArt /> },
    { title: 'Try it on a C chord', body: 'Hold C and lift finger 2. Strum, then hammer it back down. Instant country sparkle.', art: <HammerCArt /> },
  ] },
  { id: 'travis', title: 'Travis picking', mins: 1, group: 'country', cards: [
    { title: 'Your thumb keeps time', body: 'Put the pick down for this one. Hold a G chord. Your thumb swaps between two thick strings, one on every beat, and never stops.', art: <TravisArt /> },
    { title: 'Fingers fill the gaps', body: 'Your index and middle fingers pluck thinner strings on the "ands". Start very slowly; it clicks after a few days.', art: <TravisArt fingers /> },
  ] },
];
