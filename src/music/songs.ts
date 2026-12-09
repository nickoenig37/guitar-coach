// Songs are written in ChordPro: put the chord name in [brackets] right before the word where it changes.
// Each [Chord] lasts one bar. Write [G*2] to hold a chord for two bars.
// All built-in songs are traditional / public domain.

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
    level: (Math.min(3, Math.max(1, parseInt(meta.level ?? '1', 10) || 1)) as 1 | 2 | 3),
    lines,
    steps,
    chords: [...new Set(steps.map(s => s.chord))],
    source: src,
  };
}

const RAW: Record<string, string> = {
  'two-chord': `{title: Your First Song: Em and Am}
{artist: Practice progression}
{tempo: 60}
{level: 1}
{strum: down4}
{comment: Just two chords. Strum once per beat.}
[Em*2]  [Am*2]
[Em*2]  [Am*2]
[Em]  [Am]  [Em]  [Am]
[Em*2]  [Em*2]`,

  'four-chord': `{title: The Four-Chord Progression}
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

  'amazing-grace': `{title: Amazing Grace}
{artist: Traditional}
{time: 3/4}
{tempo: 80}
{level: 1}
{strum: waltz}
A[G]mazing [G]grace, how [C]sweet the [G]sound, that
[G]saved a [G]wretch like [D*2]me. I
[G]once was [G]lost, but [C]now am [G]found, was
[G]blind, but [D]now I [G*2]see.`,

  'saints': `{title: When the Saints Go Marching In}
{artist: Traditional}
{tempo: 100}
{level: 2}
{strum: popular}
Oh when the [G*2]saints go marching [G*2]in,
Oh when the [G*2]saints go marching [D*2]in,
Oh Lord I [G]want to [G7]be in that [C*2]number,
When the [G]saints go [D]marching [G*2]in.`,

  'clementine': `{title: Oh My Darling, Clementine}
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

  'blues-e': `{title: 12-Bar Blues in E}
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
