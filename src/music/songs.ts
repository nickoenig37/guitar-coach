// Songs are written in ChordPro: put the chord name in [brackets] right before the word where it changes.
// Each [Chord] lasts one bar. Write [G*2] to hold a chord for two bars.
// Songs with lyrics are traditional / public domain. For modern songs we only include the chord
// progression (chords can't be copyrighted, lyrics can). You can paste the words in yourself.

export interface Segment { chord?: string; bars: number; text: string; step?: number }
export interface SongLine { segments: Segment[]; section?: string }
export interface Song {
  id: string;
  title: string;
  artist: string;
  bpm: number;
  beatsPerBar: number;
  strum: string; // suggested strum pattern id
  level: 1 | 2 | 3;
  genre: 'country' | 'folk' | 'practice' | 'mine';
  note: string;
  lines: SongLine[];
  steps: { chord: string; bars: number; line: number; seg: number }[];
  chords: string[];
  source: string;
}

export function parseChordPro(src: string, id: string): Song {
  const meta: Record<string, string> = {};
  const lines: SongLine[] = [];
  let pendingSection: string | undefined;
  for (const raw of src.split('\n')) {
    const line = raw.trimEnd();
    const dir = line.match(/^\{\s*(\w+)\s*:?\s*(.*?)\s*\}$/);
    if (dir) {
      const key = dir[1].toLowerCase();
      if (key === 'comment' || key === 'c' || key === 'section') pendingSection = dir[2];
      else meta[key] = dir[2];
      continue;
    }
    if (!line.trim()) continue;
    const parts = line.split(/\[([^\]]+)\]/);
    const segments: Segment[] = [];
    if (parts[0]) segments.push({ bars: 0, text: parts[0] });
    for (let i = 1; i < parts.length; i += 2) {
      const [name, mult] = parts[i].split('*');
      segments.push({ chord: name.trim(), bars: mult ? Math.max(1, parseInt(mult, 10) || 1) : 1, text: parts[i + 1] ?? '' });
    }
    lines.push({ segments, section: pendingSection });
    pendingSection = undefined;
  }
  const steps: Song['steps'] = [];
  lines.forEach((l, li) => l.segments.forEach((s, si) => {
    if (s.chord) { s.step = steps.length; steps.push({ chord: s.chord, bars: s.bars, line: li, seg: si }); }
  }));
  const [beats] = (meta.time ?? '4/4').split('/');
  return {
    id,
    title: meta.title ?? 'Untitled',
    artist: meta.artist ?? '',
    bpm: parseInt(meta.tempo ?? '80', 10) || 80,
    beatsPerBar: parseInt(beats, 10) || 4,
    strum: meta.strum ?? (beats === '3' ? 'waltz' : 'down8'),
    genre: (['country', 'folk', 'practice'].includes(meta.genre) ? meta.genre : 'mine') as Song['genre'],
    note: meta.note ?? '',
    level: (Math.min(3, Math.max(1, parseInt(meta.level ?? '1', 10) || 1)) as 1 | 2 | 3),
    lines,
    steps,
    chords: [...new Set(steps.map(s => s.chord))],
    source: src,
  };
}

const RAW: Record<string, string> = {
  'two-chord': `{genre: practice}
{title: Your First Song: Em and Am}
{artist: Practice progression}
{tempo: 60}
{level: 1}
{strum: down4}
{comment: Just two chords. Strum once per beat.}
[Em*2]  [Am*2]
[Em*2]  [Am*2]
[Em]  [Am]  [Em]  [Am]
[Em*2]  [Em*2]`,

  'four-chord': `{genre: practice}
{title: The Four-Chord Progression}
{artist: Practice progression (used in hundreds of pop songs)}
{tempo: 70}
{level: 1}
{strum: down8}
{comment: G - D - Em - C, two bars each}
[G*2]  [D*2]  [Em*2]  [C*2]
[G*2]  [D*2]  [Em*2]  [C*2]
{comment: Now one bar each: faster changes!}
[G]  [D]  [Em]  [C]  [G]  [D]  [Em]  [C]
[G*2]`,

  'amazing-grace': `{genre: folk}
{title: Amazing Grace}
{artist: Traditional}
{time: 3/4}
{tempo: 80}
{level: 1}
{strum: waltz}
A[G]mazing [G]grace, how [C]sweet the [G]sound, that
[G]saved a [G]wretch like [D*2]me. I
[G]once was [G]lost, but [C]now am [G]found, was
[G]blind, but [D]now I [G*2]see.`,

  'saints': `{genre: folk}
{title: When the Saints Go Marching In}
{artist: Traditional}
{tempo: 100}
{level: 2}
{strum: popular}
Oh when the [G*2]saints go marching [G*2]in,
Oh when the [G*2]saints go marching [D*2]in,
Oh Lord I [G]want to [G7]be in that [C*2]number,
When the [G]saints go [D]marching [G*2]in.`,

  'clementine': `{genre: folk}
{title: Oh My Darling, Clementine}
{artist: Traditional}
{time: 3/4}
{tempo: 100}
{level: 2}
{strum: waltz}
{comment: Verse}
In a [G*2]cavern, in a canyon, [G*2]excavating for a [D*2]mine,
Dwelt a [D*2]miner, forty-[G*2]niner, and his [D*2]daughter, Clemen[G*2]tine.
{comment: Chorus}
Oh my [G*2]darling, oh my darling, [G*2]oh my darling, Clemen[D*2]tine,
You are [D*2]lost and gone for[G*2]ever, dreadful [D*2]sorry, Clemen[G*2]tine.`,

  // ---------------- Country ----------------
  'coming-round': `{genre: country}
{title: She'll Be Coming 'Round the Mountain}
{artist: Traditional}
{tempo: 100}
{level: 1}
{strum: country}
{note: A great first country song. Mostly G, so you can focus on the boom-chick strum.}
She'll be coming 'round the [G*2]mountain when she [G*2]comes,
She'll be coming 'round the [G*2]mountain when she [D*2]comes,
She'll be coming 'round the [G]mountain, [G7]she'll be [C*2]coming 'round the mountain,
She'll be [G]coming 'round the [D]mountain when she [G*2]comes.`,

  'red-river': `{genre: country}
{title: Red River Valley}
{artist: Traditional cowboy song}
{tempo: 90}
{level: 1}
{strum: country}
{note: A slow cowboy classic. Just G, C and D.}
{comment: Verse}
From this [G*2]valley they say you are [G*2]going,
We will [G*2]miss your bright eyes and sweet [D*2]smile,
For they [G*2]say you are taking the [C*2]sunshine
That has [G*2]brightened our [D]pathway a [G]while.
{comment: Chorus}
Come and [G*2]sit by my side if you [G*2]love me,
Do not [G*2]hasten to bid me a[D*2]dieu,
But re[G*2]member the Red River [C*2]Valley
And the [G*2]cowboy who [D]loved you so [G]true.`,

  'home-range': `{genre: country}
{title: Home on the Range}
{artist: Traditional cowboy song}
{time: 3/4}
{tempo: 100}
{level: 1}
{strum: countrywaltz}
{note: A cowboy waltz in 3/4 time: count "1 2 3, 1 2 3".}
{comment: Verse}
Oh, give [G*2]me a home where the [C*2]buffalo roam,
Where the [G*2]deer and the antelope [D*2]play,
Where [G*2]seldom is heard a dis[C*2]couraging word,
And the [G]skies are [D]not cloudy all [G*2]day.
{comment: Chorus}
[G*2]Home, [D]home on the [G*2]range,
Where the [G*2]deer and the antelope [D*2]play,
Where [G*2]seldom is heard a dis[C*2]couraging word,
And the [G]skies are [D]not cloudy all [G*2]day.`,

  'circle': `{genre: country}
{title: Will the Circle Be Unbroken}
{artist: Traditional (1907 hymn), a country and bluegrass standard}
{tempo: 100}
{level: 1}
{strum: country2}
{note: Played at nearly every country jam. G, C and D.}
{comment: Verse}
There are [G*2]loved ones in the glory, whose dear [C*2]forms you often [G*2]miss;
When you [G*2]close your earthly story, will you [D*2]join them in their [G*2]bliss?
{comment: Chorus}
Will the [G*2]circle be unbroken, by and [C*2]by, Lord, by and [G*2]by?
There's a [G*2]better home a-waiting, in the [D*2]sky, Lord, in the [G*2]sky.`,

  'achy-breaky': `{genre: country}
{title: Achy Breaky Heart (chord chart)}
{artist: Billy Ray Cyrus}
{tempo: 120}
{level: 1}
{strum: down8}
{note: Chords only. The lyrics are copyrighted, so they aren't included. Just two chords, A and E, the whole way through.}
{comment: Verse}
[A*3]  [E]
[E*3]  [A]
[A*3]  [E]
[E*3]  [A]
{comment: Chorus}
[A*3]  [E]
[E*3]  [A]`,

  'jambalaya': `{genre: country}
{title: Jambalaya (chord chart)}
{artist: Hank Williams}
{tempo: 100}
{level: 2}
{strum: country2}
{note: Chords only. The lyrics are copyrighted, so they aren't included. Simplified to two chords, G and D7.}
{comment: Verse & chorus (same chords)}
[G*2]  [D7*2]
[D7*2]  [G*2]
[G*2]  [D7*2]
[D7*2]  [G*2]`,

  'country-roads': `{genre: country}
{title: Take Me Home, Country Roads (chord chart)}
{artist: John Denver}
{tempo: 82}
{level: 2}
{strum: popular}
{note: Chords only. The lyrics are copyrighted, so they aren't included. To match the recording, put a capo on fret 2. The bridge (which uses F) is left out.}
{comment: Verse}
[G]  [Em]  [D]  [C]  [G*2]
[G]  [Em]  [D]  [C]  [G*2]
{comment: Chorus}
[G]  [D]  [Em]  [C]
[G]  [D]  [C]  [G]`,

  'wagon-wheel': `{genre: country}
{title: Wagon Wheel (chord chart)}
{artist: Old Crow Medicine Show / Darius Rucker}
{tempo: 80}
{level: 2}
{strum: popular}
{note: Chords only. The lyrics are copyrighted, so they aren't included. The same 4 chords repeat for the whole song. Capo on fret 2 matches the recording.}
{comment: Verse}
[G]  [D]  [Em]  [C]
[G]  [D]  [C*2]
{comment: Chorus}
[G]  [D]  [Em]  [C]
[G]  [D]  [C*2]`,

  'folsom': `{genre: country}
{title: Folsom Prison Blues (chord chart)}
{artist: Johnny Cash}
{tempo: 105}
{level: 2}
{strum: country}
{note: Chords only. The lyrics are copyrighted, so they aren't included. The classic Johnny Cash boom-chick in E.}
{comment: Verse}
[E*4]
[E*2]  [E7*2]
[A*2]  [E*2]
[B7*2]  [E*2]`,

  'tennessee-whiskey': `{genre: country}
{title: Tennessee Whiskey (chord chart)}
{artist: Chris Stapleton}
{tempo: 55}
{level: 3}
{strum: down8}
{note: Chords only. The lyrics are copyrighted, so they aren't included. Just A and B minor, but B minor is a barre chord, so it's a good goal song.}
[A*2]  [Bm*2]
[A*2]  [Bm*2]
[A*2]  [Bm*2]
[A*2]  [Bm*2]`,

  'blues-e': `{genre: practice}
{title: 12-Bar Blues in E}
{artist: Practice progression}
{tempo: 90}
{level: 2}
{strum: shuffle}
{comment: The most famous chord progression in rock and blues}
[E7]  [E7]  [E7]  [E7]
[A7]  [A7]  [E7]  [E7]
[B7]  [A7]  [E7]  [B7]`,
};

export const BUILTIN_SONGS: Song[] = Object.entries(RAW).map(([id, src]) => parseChordPro(src, id));

const USER_KEY = 'gc.userSongs';
export function loadUserSongs(): Song[] {
  try {
    const list = JSON.parse(localStorage.getItem(USER_KEY) ?? '[]') as { id: string; src: string }[];
    return list.map(s => parseChordPro(s.src, s.id));
  } catch { return []; }
}
export function saveUserSong(id: string, src: string) {
  const list = JSON.parse(localStorage.getItem(USER_KEY) ?? '[]') as { id: string; src: string }[];
  const i = list.findIndex(s => s.id === id);
  if (i >= 0) list[i].src = src; else list.push({ id, src });
  localStorage.setItem(USER_KEY, JSON.stringify(list));
}
export function deleteUserSong(id: string) {
  const list = JSON.parse(localStorage.getItem(USER_KEY) ?? '[]') as { id: string; src: string }[];
  localStorage.setItem(USER_KEY, JSON.stringify(list.filter(s => s.id !== id)));
}
