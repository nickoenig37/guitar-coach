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
  genre: 'hits' | 'country' | 'modern' | 'folk' | 'practice' | 'mine';
  note: string;
  youtube: string; // a YouTube video id of the original recording
  lines: SongLine[];
  steps: { chord: string; bars: number; line: number; seg: number }[];
  chords: string[];
  source: string;
}

// ---- Pasting from chord websites ----
// Most sites write chords on their own line above the lyrics, plus headers like [Verse 1].
// This turns that layout into ChordPro so it can be pasted straight in.
const CHORD_TOKEN = /^\(?[A-G][#b]?(m|maj|min|dim|aug|sus|add|M)?\d*(sus\d|add\d+|maj\d*|b\d|#\d)*(\/[A-G][#b]?)?\)?$/;
const SECTION = /^\s*\[?\s*(intro|verse|pre-?chorus|chorus|bridge|outro|instrumental|interlude|solo|hook|refrain|tag|post-?chorus)[^\]]*\]?\s*:?\s*$/i;
const SECTION_TAG = /^\s*\[\s*((?:intro|verse|pre-?chorus|chorus|bridge|outro|instrumental|interlude|solo|hook|refrain|tag|post-?chorus)\b[^\]]*)\]\s*:?/i;

function isChordLine(line: string): boolean {
  const toks = line.trim().split(/\s+/).filter(t => t && t !== '|' && t !== '-' && !/^x\d+$/i.test(t));
  return toks.length > 0 && toks.every(t => CHORD_TOKEN.test(t));
}

export function chordsOverLyricsToChordPro(src: string): string {
  const lines = src.replace(/\r/g, '').replace(/\t/g, '    ').split('\n');
  // Already ChordPro? (chords in brackets inside lyric lines)
  if (lines.some(l => /\[[A-G][^\]]*\]\S/.test(l) || /\S\[[A-G][^\]]*\]/.test(l))) return src;
  if (!lines.some(l => isChordLine(l) && !/\[/.test(l))) return src;
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const sec = line.match(SECTION);
    if (sec && !isChordLine(line)) { out.push(`{comment: ${line.trim().replace(/^\[|\]$|:$/g, '').trim()}}`); continue; }
    if (isChordLine(line) && !/^\s*\{/.test(line)) {
      const chords: { col: number; name: string }[] = [];
      const re = /\S+/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(line))) if (CHORD_TOKEN.test(m[0])) chords.push({ col: m.index, name: m[0].replace(/[()]/g, '') });
      const next = lines[i + 1];
      if (next !== undefined && next.trim() && !isChordLine(next) && !SECTION.test(next) && !/^\s*\{/.test(next)) {
        // merge chords into the lyric line at their column positions (right to left)
        let lyric = next.padEnd(Math.max(...chords.map(c => c.col)), ' ');
        for (const c of [...chords].reverse()) lyric = lyric.slice(0, c.col) + `[${c.name}]` + lyric.slice(c.col);
        out.push(lyric.trimEnd());
        i++;
      } else out.push(chords.map(c => `[${c.name}]`).join('  '));
      continue;
    }
    out.push(line);
  }
  return out.join('\n');
}

/** The capo the recording uses, from the song's note: "Capo on fret 2 …" is 2, "tuned a half step down" is -1, else 0. */
export function recordingCapo(note: string): number {
  if (/half step down/i.test(note)) return -1;
  return parseInt(note.match(/capo on (?:the )?(?:fret )?(\d)/i)?.[1] ?? '0', 10);
}

/** Barre chords and the easy chords that can stand in for them. */
export const EASY_SWAPS: Record<string, string> = { F: 'Fmaj7', Bm: 'Bm7' };
/** The song with its barre chords swapped for easier ones, or null if it has none. */
export function easySwap(song: Song): Song | null {
  if (!song.chords.some(c => EASY_SWAPS[c])) return null;
  // (a song pasted as chords-over-lyrics has no [brackets] until it's converted)
  const src = chordsOverLyricsToChordPro(song.source).replace(/\[(F|Bm)(?=[\]*\s])/g, (_m, c: string) => '[' + EASY_SWAPS[c]);
  return parseChordPro(src, song.id);
}

export function parseChordPro(rawSrc: string, id: string): Song {
  const src = chordsOverLyricsToChordPro(rawSrc);
  const meta: Record<string, string> = {};
  const lines: SongLine[] = [];
  let pendingSection: string | undefined;
  for (const raw of src.split('\n')) {
    let line = raw.trimEnd();
    const dir = line.match(/^\{\s*(\w+)\s*:?\s*(.*?)\s*\}$/);
    if (dir) {
      const key = dir[1].toLowerCase();
      if (key === 'comment' || key === 'c' || key === 'section') pendingSection = dir[2];
      else meta[key] = dir[2];
      continue;
    }
    // "[Verse 1]" in ChordPro text is a heading, not a chord
    const head = line.match(SECTION_TAG);
    if (head) { pendingSection = head[1].trim(); line = line.slice(head[0].length).trimStart(); }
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
    genre: (['hits', 'country', 'modern', 'folk', 'practice'].includes(meta.genre) ? meta.genre : 'mine') as Song['genre'],
    note: meta.note ?? '',
    youtube: meta.youtube ?? '',
    level: (Math.min(3, Math.max(1, parseInt(meta.level ?? '1', 10) || 1)) as 1 | 2 | 3),
    lines,
    steps,
    chords: [...new Set(steps.map(s => s.chord))],
    source: rawSrc,
  };
}

const RAW: Record<string, string> = {
  'parked-two': `{genre: practice}
{title: Your First Song: Em7 and G}
{artist: Practice song}
{tempo: 60}
{level: 1}
{strum: down4}
{note: Keep your ring finger and pinky parked on fret 3 the whole time. Only the other two fingers move.}
{comment: Two bars each}
[Em7*2]  [G*2]
[Em7*2]  [G*2]
{comment: One bar each}
[Em7]  [G]  [Em7]  [G]
[Em7*2]  [G*2]`,

  'country-four': `{genre: practice}
{title: The Four Country Chords}
{artist: Practice song}
{tempo: 70}
{level: 1}
{strum: down4}
{note: G, D, Em7 and Cadd9. Learn this loop and you can play a huge part of modern country.}
{comment: Two bars each}
[G*2]  [D*2]  [Em7*2]  [Cadd9*2]
[G*2]  [D*2]  [Em7*2]  [Cadd9*2]
{comment: One bar each}
[G]  [D]  [Em7]  [Cadd9]
[G]  [D]  [Em7]  [Cadd9]
[G*2]`,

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

  // ---------------- More country: cowboy songs with words (public domain) ----------------
  'oh-susanna': `{genre: country}
{title: Oh! Susanna}
{artist: Stephen Foster (1848)}
{tempo: 110}
{level: 1}
{strum: country}
{note: A bouncy campfire classic with just G, C and D. Words included: it's public domain.}
{comment: Verse}
I [G*2]come from Alabama with my [D]banjo on my knee, I'm
[G*2]going to Louisiana, my [D]true love for to [G]see.
{comment: Chorus}
Oh, Su[C*2]sanna, oh [G]don't you cry for [D]me, for I
[G*2]come from Alabama with my [D]banjo on my [G]knee.`,

  'take-it-easy': `{genre: country}
{title: Take It Easy (chord chart)}
{artist: Eagles}
{tempo: 138}
{level: 2}
{strum: popular}
{note: No capo, key of G: G, C, D, Em and Am. The country-rock classic; the record has a few fancier chords, simplified here. Chords only (the lyrics are copyrighted). Based on fan transcriptions, simplified for beginners, so check it against the recording. The tempo is approximate; use the speed slider.}
{comment: Verse}
[G*2]  [D]  [C]
[G*2]  [C]  [G]
[G*2]  [D]  [C]
[G*2]  [C]  [G]
{comment: Chorus}
[Em]  [C]  [G*2]
[Am]  [C]  [Em*2]
[C]  [G]  [C]  [G]
[C]  [D]  [G*2]`,

  'rocky-top': `{genre: country}
{title: Rocky Top (chord chart)}
{artist: Osborne Brothers}
{tempo: 132}
{level: 3}
{strum: country2}
{note: The bluegrass anthem, played here in G with G, C, Em and D, plus F in the chorus (use the Easy chords switch for Fmaj7). The record is in a higher key: put a capo on fret 2 for something closer. Chords only (the lyrics are copyrighted). Based on fan transcriptions, simplified for beginners, so check it against the recording. The tempo is approximate; use the speed slider.}
{comment: Verse}
[G]  [C]  [G*2]
[Em]  [D]  [G*2]
[G]  [C]  [G*2]
[Em]  [D]  [G*2]
{comment: Chorus}
[Em]  [D]  [F]  [C]
[G*2]  [F]  [G]
[F]  [G*2]`,

  'cheatin-heart': `{genre: country}
{title: Your Cheatin' Heart (chord chart)}
{artist: Hank Williams}
{tempo: 90}
{level: 2}
{strum: country}
{note: A heartbreak classic in C: C, C7, F, G7 and D7. Hank sang it in C, so no capo needed. Chords only (the lyrics are copyrighted). Based on fan transcriptions, simplified for beginners, so check it against the recording. The tempo is approximate; use the speed slider.}
{comment: Verse}
[C*2]  [C7]  [F]
[G7]  [G7]  [C*2]
[C*2]  [C7]  [F]
[G7]  [G7]  [C*2]
{comment: Bridge}
[F*2]  [C*2]
[D7*2]  [G7*2]`,

  'saw-the-light': `{genre: country}
{title: I Saw the Light (chord chart)}
{artist: Hank Williams}
{tempo: 118}
{level: 1}
{strum: country}
{note: A joyful country-gospel singalong in G: G, G7, C and D. Great with the boom-chick strum. Chords only (the lyrics are copyrighted). Based on fan transcriptions, simplified for beginners, so check it against the recording. The tempo is approximate; use the speed slider.}
{comment: Verse}
[G*2]  [G7]  [C]
[G*2]  [D*2]
[G*2]  [G7]  [C]
[G]  [D]  [G*2]
{comment: Chorus}
[G*2]  [G7]  [C]
[G*2]  [D*2]
[G*2]  [G7]  [C]
[G]  [D]  [G*2]`,

  'tom-dooley': `{genre: country}
{title: Tom Dooley}
{artist: Traditional (North Carolina, 1860s)}
{tempo: 100}
{level: 1}
{strum: country}
{note: Just two chords, G and D! An old Appalachian murder ballad that became a huge folk hit. Words included: it's traditional.}
{comment: Chorus}
Hang down your [G*2]head, Tom Dooley, hang down your head and [D*2]cry,
hang down your [D*2]head, Tom Dooley, poor boy, you're bound to [G*2]die.
{comment: Verse}
I met her [G*2]on the mountain, and there I took her [D*2]life,
met her [D*2]on the mountain, stabbed her with my [G*2]knife.
{comment: Chorus}
Hang down your [G*2]head, Tom Dooley, hang down your head and [D*2]cry,
hang down your [D*2]head, Tom Dooley, poor boy, you're bound to [G*2]die.`,

  'buffalo-gals': `{genre: country}
{title: Buffalo Gals}
{artist: Traditional (1844)}
{tempo: 112}
{level: 1}
{strum: country}
{note: A barn-dance song with G and D. Words included: it's public domain.}
{comment: Verse}
As [G]I was walking down the street, down the street, [D]down the street, a
[G]handsome gal I chanced to meet, oh, [D]she was fair to [G]view.
{comment: Chorus}
[G]Buffalo gals, won't you come out tonight, [D]come out tonight, [G]come out tonight,
[G]Buffalo gals, won't you come out tonight, and [D]dance by the light of the [G]moon.`,

  'shenandoah': `{genre: country}
{title: Shenandoah}
{artist: Traditional river song}
{tempo: 72}
{level: 1}
{strum: down8}
{note: A slow, beautiful old river song with D, G and A. Let every chord ring. Words included: it's traditional.}
{comment: Verse}
Oh [D]Shenandoah, I [G]long to [D]see you, a[G]way, you rolling [D]river.
Oh [D]Shenandoah, I [G]long to [D]see you, a[A]way, I'm bound a[G]way, 'cross the [D]wide Mis[A]sou[D]ri.
{comment: Verse}
Oh [D]Shenandoah, I [G]love your [D]daughter, a[G]way, you rolling [D]river.
For [D]her I'd cross your [G]roaming [D]waters, a[A]way, I'm bound a[G]way, 'cross the [D]wide Mis[A]sou[D]ri.`,

  'wayfaring-stranger': `{genre: country}
{title: Wayfaring Stranger}
{artist: Traditional (1800s)}
{tempo: 76}
{level: 3}
{strum: down8}
{note: A haunting minor-key folk song: Am, Dm, E, C and F (swap F for Fmaj7 if the barre is hard; the app accepts it). Words included: it's traditional.}
{comment: Verse}
I [Am]am a poor wayfaring [Dm]stranger, [Am]while traveling through this world of [E]woe,
yet [Am]there's no sickness, toil or [Dm]danger in [Am]that bright [E]world to which I [Am]go.
{comment: Chorus}
I'm [F]going there to see my [C]father, I'm [F]going there no more to [E]roam,
I'm [Am]only going over [Dm]Jordan, I'm [Am]only [E]going over [Am]home.`,

  'streets-laredo': `{genre: country}
{title: The Streets of Laredo}
{artist: Traditional cowboy ballad}
{time: 3/4}
{tempo: 100}
{level: 1}
{strum: countrywaltz}
{note: A slow cowboy waltz: count "1 2 3". Only G and D7, so it's a great song for your first chord change.}
As I [G*2]walked out in the [D7*2]streets of La[G*2]redo,
As I [G*2]walked out in La[D7*2]redo one [G*2]day,
I [G*2]spied a young [D7*2]cowboy all [G*2]wrapped in white linen,
[G*2]Wrapped in white [D7*2]linen as cold as the [G*2]clay.`,

  'down-valley': `{genre: country}
{title: Down in the Valley}
{artist: Traditional}
{time: 3/4}
{tempo: 90}
{level: 1}
{strum: countrywaltz}
{note: The gentlest two-chord waltz there is: G and D7.}
Down in the [G*2]valley, the valley so [D7*2]low,
Hang your head [D7*2]over, hear the wind [G*2]blow.
Hear the wind [G*2]blow, dear, hear the wind [D7*2]blow,
Hang your head [D7*2]over, hear the wind [G*2]blow.`,

  'sunny-side': `{genre: country}
{title: Keep on the Sunny Side}
{artist: Traditional (1899), made famous by the Carter Family}
{tempo: 100}
{level: 1}
{strum: country2}
{note: An old-time country favourite (it's in "O Brother, Where Art Thou?"). G, C and D with the boom-chick strum.}
{comment: Verse}
There's a [G*2]dark and a troubled side of [C]life, there's a [G*2]bright and a sunny side [D*2]too;
Though we [G*2]meet with the darkness and [C]strife, the [G]sunny side [D]we also may [G*2]view.
{comment: Chorus}
Keep on the [G*2]sunny side, always on the [C]sunny [G]side,
Keep on the [G*2]sunny side of [D*2]life.
It will [G*2]help us every day, it will [C]brighten [G]all the way,
If we'll [G]keep on the [D]sunny side of [G*2]life.`,

  // ---------------- More country: classics (chord charts) ----------------
  'ring-of-fire': `{genre: country}
{title: Ring of Fire (chord chart)}
{artist: Johnny Cash}
{tempo: 110}
{level: 1}
{strum: country}
{note: Three chords: G, C and D. The verse goes G-C-G, then G-D-G; the chorus flips it to D-C-G. Chords only (the lyrics are copyrighted). Based on fan transcriptions, simplified for beginners, so check it against the recording. The tempo is approximate; use the speed slider.}
{comment: Verse}
[G]  [C]  [G*2]
[G]  [D]  [G*2]
[G]  [C]  [G*2]
[G]  [D]  [G*2]
{comment: Chorus}
[D]  [C]  [G*2]
[D]  [C]  [G*2]
[G]  [D]  [G*2]
[G]  [D]  [G*2]`,

  'mama-tried': `{genre: country}
{title: Mama Tried (chord chart)}
{artist: Merle Haggard}
{tempo: 110}
{level: 2}
{strum: country2}
{note: Classic Bakersfield country in the key of D, no capo. D, G and A7. Chords only (the lyrics are copyrighted). Based on fan transcriptions, simplified for beginners, so check it against the recording. The tempo is approximate; use the speed slider.}
{comment: Verse}
[D*2]  [G*2]  [D*2]  [A7*2]
[D*2]  [G*2]  [A7*2]  [D*2]
{comment: Chorus}
[G*2]  [D*2]  [G*2]  [A7*2]
[D*2]  [G*2]  [A7]  [D*3]`,

  'hey-good-lookin': `{genre: country}
{title: Hey, Good Lookin' (chord chart)}
{artist: Hank Williams}
{tempo: 120}
{level: 2}
{strum: shuffle}
{note: A swingy Hank Williams tune with seventh chords. The middle part has F: play the easy Fmaj7 until you can barre. Chords only (the lyrics are copyrighted). Based on fan transcriptions, simplified for beginners, so check it against the recording. The tempo is approximate; use the speed slider.}
{comment: Verse}
[C*2]  [D7*2]  [G7*2]  [C]  [G7]
[C*2]  [D7*2]  [G7*2]  [C*2]
{comment: Bridge}
[C]  [C7]  [Fmaj7]  [C]
[C]  [C7]  [Fmaj7]  [C]
[D7*2]  [G7*2]`,

  'margaritaville': `{genre: country}
{title: Margaritaville (chord chart)}
{artist: Jimmy Buffett}
{tempo: 125}
{level: 2}
{strum: popular}
{note: Laid-back beach country in D. Verses sit on D and A7, the chorus walks G-A-D. Chords only (the lyrics are copyrighted). Based on fan transcriptions, simplified for beginners, so check it against the recording. The tempo is approximate; use the speed slider.}
{comment: Verse}
[D*2]  [D*2]  [A7*2]  [A7*2]
[A7*2]  [A7*2]  [D*2]  [D*2]
{comment: Chorus}
[G]  [A]  [D*2]
[G]  [A]  [D]  [A7]
[G]  [A]  [D]  [A7]  [G]  [A]  [D*2]`,

  'amarillo': `{genre: country}
{title: Amarillo by Morning (chord chart)}
{artist: George Strait}
{tempo: 122}
{level: 3}
{strum: country}
{note: A George Strait classic in D, with the boom-chick strum. It uses F#m, a barre chord, so it's a goal song. The last verses of the record move up to E; this chart stays in D. Chords only (the lyrics are copyrighted). Based on fan transcriptions, simplified for beginners, so check it against the recording. The tempo is approximate; use the speed slider.}
{comment: Verse}
[D]  [F#m]  [G]  [A]
[D]  [F#m]  [G]  [A]
{comment: Chorus}
[G]  [A]  [D]  [Bm]
[G]  [A]  [D*2]`,

  'friends-low-places': `{genre: country}
{title: Friends in Low Places (chord chart)}
{artist: Garth Brooks}
{tempo: 105}
{level: 2}
{strum: popular}
{note: Capo on fret 2 to match the recording (it sounds in A). The ultimate bar sing-along. Chords only (the lyrics are copyrighted). Based on fan transcriptions, simplified for beginners, so check it against the recording. The tempo is approximate; use the speed slider.}
{comment: Verse}
[G*2]  [Am*2]  [D*2]  [G*2]
[G*2]  [Am*2]  [D*2]  [D*2]
{comment: Chorus}
[G*2]  [D*2]
[Am*2]  [D*2]
[D*2]  [G*2]`,

  // ---------------- Country hits a 20-something knows (chord charts) ----------------
  'fast-car': `{genre: hits}
{title: Fast Car (chord chart)}
{artist: Luke Combs (originally Tracy Chapman)}
{tempo: 100}
{level: 1}
{strum: popular}
{note: Capo on fret 1 for Luke Combs (fret 2 for Tracy Chapman's original). The famous loop is Cmaj7, G, Em, D, and it never changes. Cmaj7 is just C with your index finger lifted! Chords only (the lyrics are copyrighted). Based on fan transcriptions, simplified for beginners, so check it against the recording. The tempo is approximate; use the speed slider.}
{comment: Intro}
[Cmaj7]  [G]  [Em]  [D]
{comment: Verse}
[Cmaj7]  [G]  [Em]  [D]
[Cmaj7]  [G]  [Em]  [D]
{comment: Chorus}
[Cmaj7]  [G]  [Em]  [D]
[Cmaj7]  [G]  [Em]  [D]`,

  'something-orange': `{genre: hits}
{title: Something in the Orange (chord chart)}
{artist: Zach Bryan}
{tempo: 78}
{level: 1}
{strum: popular}
{note: No capo. Four chords, Em, Cadd9, G and D, and your ring and pinky fingers can stay put on fret 3 for Cadd9 and G. Strum it slow and let it ring. Chords only (the lyrics are copyrighted). Based on fan transcriptions, simplified for beginners, so check it against the recording. The tempo is approximate; use the speed slider.}
{comment: Verse}
[Em]  [Cadd9]  [G]  [D]
[Em]  [Cadd9]  [G]  [D]
{comment: Chorus}
[Cadd9]  [G]  [D]  [Em]
[Cadd9]  [G]  [D*2]`,

  'whiskey-glasses': `{genre: hits}
{title: Whiskey Glasses (chord chart)}
{artist: Morgan Wallen}
{tempo: 75}
{level: 1}
{strum: popular}
{note: The record is tuned a half step down (Tuner → Other tunings → Half step down, then tap "Match the recording" under "Capo and easier chords"). In normal tuning it's a little higher but works fine. The chorus loops G, D, Em7 and Cadd9. Chords only (the lyrics are copyrighted). Based on fan transcriptions, simplified for beginners, so check it against the recording. The tempo is approximate; use the speed slider.}
{comment: Verse}
[G]  [D]  [Em7]  [Cadd9]
[G]  [D]  [Em7]  [Cadd9]
{comment: Chorus}
[G]  [D]  [Em7]  [Cadd9]
[G]  [D]  [Em7]  [Cadd9]`,

  'last-night': `{genre: hits}
{title: Last Night (chord chart)}
{artist: Morgan Wallen}
{tempo: 102}
{level: 2}
{strum: popular}
{note: Capo on fret 6 so you can use easy shapes (the record is in F#). Fmaj7 stands in for F. The same loop runs the whole song. Chords only (the lyrics are copyrighted). Based on fan transcriptions, simplified for beginners, so check it against the recording. The tempo is approximate; use the speed slider.}
{comment: Verse & chorus}
[Fmaj7]  [C]  [Am]  [G]
[Fmaj7]  [C]  [Am]  [G]
[Fmaj7]  [C]  [Am]  [G]`,

  'beautiful-crazy': `{genre: hits}
{title: Beautiful Crazy (chord chart)}
{artist: Luke Combs}
{tempo: 72}
{level: 2}
{strum: down8}
{note: Capo on fret 4 to match the recording. A slow love song with G, D, Em7, C and Am7. Chords only (the lyrics are copyrighted). Based on fan transcriptions, simplified for beginners, so check it against the recording. The tempo is approximate; use the speed slider.}
{comment: Verse}
[G]  [D]  [Em7]  [C]
[G]  [D]  [Em7]  [C]
{comment: Chorus}
[C]  [G]  [D]  [Em7]
[C]  [G]  [Am7]  [D]`,

  'chicken-fried': `{genre: hits}
{title: Chicken Fried (chord chart)}
{artist: Zac Brown Band}
{tempo: 85}
{level: 1}
{strum: country2}
{note: A feel-good three-chord song: G, C and D, no capo. Chords only (the lyrics are copyrighted). Based on fan transcriptions, simplified for beginners, so check it against the recording. The tempo is approximate; use the speed slider.}
{comment: Verse}
[G*2]  [C*2]  [G*2]  [D*2]
[G*2]  [C*2]  [D*2]  [G*2]
{comment: Chorus}
[G]  [C]  [G]  [D]
[G]  [C]  [D]  [G]`,

  'burn-burn-burn': `{genre: hits}
{title: Burn, Burn, Burn (chord chart)}
{artist: Zach Bryan}
{tempo: 115}
{level: 2}
{strum: popular}
{note: Capo on fret 3 to match the recording. C, Am, G and F (play Fmaj7 until you can barre). Chords only (the lyrics are copyrighted). Based on fan transcriptions, simplified for beginners, so check it against the recording. The tempo is approximate; use the speed slider.}
{comment: Intro}
[C*2]  [Am]  [G]  [C*2]
{comment: Verse}
[C*2]  [Am]  [G]  [C*2]
[C*2]  [Am]  [G]  [C*2]
{comment: Chorus}
[Fmaj7]  [C]  [G]  [C]
[Fmaj7]  [C]  [G]  [C]`,

  'heading-south': `{genre: hits}
{title: Heading South (chord chart)}
{artist: Zach Bryan}
{tempo: 110}
{level: 2}
{strum: popular}
{note: Capo on fret 4 to match the recording. The whole song is one loop: C, G, Am, F (play Fmaj7 until you can barre). Zach palm-mutes the choruses: rest the edge of your strumming hand lightly on the strings by the bridge. Chords only (the lyrics are copyrighted). Based on fan transcriptions, simplified for beginners, so check it against the recording. The tempo is approximate; use the speed slider.}
{comment: Intro}
[C]  [G]  [Am]  [Fmaj7]
{comment: Verse}
[C]  [G]  [Am]  [Fmaj7]
[C]  [G]  [Am]  [Fmaj7]
{comment: Chorus}
[C]  [G]  [Am]  [Fmaj7]
[C]  [G]  [Am]  [Fmaj7]`,

  'oklahoma-smokeshow': `{genre: hits}
{title: Oklahoma Smokeshow (chord chart)}
{artist: Zach Bryan}
{tempo: 90}
{level: 1}
{strum: popular}
{note: Capo on fret 1 to match the recording. Easy open shapes: G, C, D and Em. Chords only (the lyrics are copyrighted). Based on fan transcriptions, simplified for beginners, so check it against the recording. The tempo is approximate; use the speed slider.}
{comment: Verse}
[G]  [C]  [G]  [D]
[G]  [C]  [G]  [D]
{comment: Chorus}
[Em]  [C]  [G]  [D]
[Em]  [C]  [G]  [D]`,

  'hurricane': `{genre: hits}
{title: Hurricane (chord chart)}
{artist: Luke Combs}
{tempo: 82}
{level: 2}
{strum: popular}
{note: Capo on fret 3 to match the recording. The acoustic way: Em7, Cadd9, G and Dsus4, with your ring and pinky fingers parked on fret 3 of the B and high E strings the WHOLE song. Only your other fingers move! Chords only (the lyrics are copyrighted). Based on fan transcriptions, simplified for beginners, so check it against the recording. The tempo is approximate; use the speed slider.}
{comment: Verse}
[Em7]  [Cadd9]  [G]  [Dsus4]
[Em7]  [Cadd9]  [G]  [Dsus4]
{comment: Chorus}
[Cadd9]  [G]  [Dsus4]  [Em7]
[Cadd9]  [G]  [Dsus4*2]`,

  'tennessee-orange': `{genre: hits}
{title: Tennessee Orange (chord chart)}
{artist: Megan Moroney}
{tempo: 76}
{level: 1}
{strum: down8}
{note: Capo on fret 2 to match the recording. A beginner-friendly ballad with simple open chords. Chords only (the lyrics are copyrighted). Based on fan transcriptions, simplified for beginners, so check it against the recording. The tempo is approximate; use the speed slider.}
{comment: Verse}
[G]  [C]  [G]  [D]
[G]  [C]  [G]  [D]
{comment: Chorus}
[C]  [G]  [D]  [Em]
[C]  [G]  [D*2]`,

  'bar-song': `{genre: hits}
{title: A Bar Song (Tipsy) (chord chart)}
{artist: Shaboozey}
{tempo: 81}
{level: 1}
{strum: popular}
{note: Capo on fret 2 to match the recording. One loop the whole way: Em, G, C, G, D. Good fun with friends. Chords only (the lyrics are copyrighted). Based on fan transcriptions, simplified for beginners, so check it against the recording. The tempo is approximate; use the speed slider.}
{comment: Verse}
[Em]  [G]  [C]  [G]  [D]
[Em]  [G]  [C]  [G]  [D]
{comment: Chorus}
[Em]  [G]  [C]  [G]  [D]
[Em]  [G]  [C]  [G]  [D]`,

  'had-some-help': `{genre: hits}
{title: I Had Some Help (chord chart)}
{artist: Post Malone & Morgan Wallen}
{tempo: 128}
{level: 3}
{strum: popular}
{note: No capo, key of C. One loop: F, C, Am, G. F is a barre chord; swap in Fmaj7 (on the Chords page) until your F is ready, and the app will still accept it. Chords only (the lyrics are copyrighted). Based on fan transcriptions, simplified for beginners, so check it against the recording. The tempo is approximate; use the speed slider.}
{comment: Verse}
[F]  [C]  [Am]  [G]
[F]  [C]  [Am]  [G]
{comment: Chorus}
[F]  [C]  [Am]  [G]
[F]  [C]  [Am]  [G]`,

  'starting-over': `{genre: hits}
{title: Starting Over (chord chart)}
{artist: Chris Stapleton}
{tempo: 104}
{level: 2}
{strum: popular}
{note: Capo on fret 3 to match the recording. G, Cadd9, D and Em: keep your ring finger on fret 3 of the B string for G and Cadd9. Chords only (the lyrics are copyrighted). Based on fan transcriptions, simplified for beginners, so check it against the recording. The tempo is approximate; use the speed slider.}
{comment: Verse}
[G]  [Cadd9]  [G]  [Cadd9]
[G]  [Cadd9]  [D*2]
{comment: Chorus}
[Em]  [Cadd9]  [G]  [D]
[Em]  [Cadd9]  [G]  [D]`,

  'all-yourn': `{genre: hits}
{title: All Your'n (chord chart)}
{artist: Tyler Childers}
{tempo: 74}
{level: 2}
{strum: down8}
{note: Capo on fret 4 to match the recording. Uses G, Am and C shapes (the record also has a Bm, left out here to keep it beginner-friendly). Slow and soulful. Chords only (the lyrics are copyrighted). Based on fan transcriptions, simplified for beginners, so check it against the recording. The tempo is approximate; use the speed slider.}
{comment: Verse}
[G*2]  [Am*2]  [C*2]  [G*2]
[G*2]  [Am*2]  [C*2]  [G*2]
{comment: Chorus}
[C*2]  [G*2]  [Am*2]  [C*2]
[C*2]  [G*2]  [Am]  [C]  [G*2]`,

  'pink-skies': `{genre: hits}
{title: Pink Skies (chord chart)}
{artist: Zach Bryan}
{tempo: 140}
{level: 2}
{strum: popular}
{note: Capo on fret 5 to match the recording. G, Cadd9, Em7 and D: park your ring and pinky on fret 3 of the B and high E strings and most changes are easy. Chords only (the lyrics are copyrighted). Based on fan transcriptions, simplified for beginners, so check it against the recording. The tempo is approximate; use the speed slider.}
{comment: Verse}
[G]  [Cadd9]  [Em7]  [D]
[G]  [Cadd9]  [Em7]  [D]
{comment: Chorus}
[Cadd9]  [G]  [D]  [Em7]
[Cadd9]  [G]  [D*2]`,

  'forever-after-all': `{genre: hits}
{title: Forever After All (chord chart)}
{artist: Luke Combs}
{tempo: 76}
{level: 2}
{strum: popular}
{note: Capo on fret 5 to match the recording (some players use fret 6). Cadd9, G, D and Em7: a love song that's all about smooth, ringing changes. Chords only (the lyrics are copyrighted). Based on fan transcriptions, simplified for beginners, so check it against the recording. The tempo is approximate; use the speed slider.}
{comment: Verse}
[Cadd9]  [G]  [D]  [Em7]
[Cadd9]  [G]  [D*2]
{comment: Chorus}
[Cadd9]  [G]  [D]  [Em7]
[Cadd9]  [G]  [D]  [G]`,

  'watermelon-moonshine': `{genre: hits}
{title: Watermelon Moonshine (chord chart)}
{artist: Lainey Wilson}
{tempo: 74}
{level: 3}
{strum: down8}
{note: Capo on fret 1 to match the recording. C, Am, Dm and G, plus F in the chorus (swap in Fmaj7 until your F barre is ready; the app accepts it). The record also has a few fancier chords, left out here. Chords only (the lyrics are copyrighted). Based on fan transcriptions, simplified for beginners, so check it against the recording. The tempo is approximate; use the speed slider.}
{comment: Verse}
[C]  [Am]  [Dm]  [G]
[C]  [Am]  [Dm]  [G]
{comment: Chorus}
[F]  [C]  [G]  [Am]
[F]  [C]  [G*2]`,

  'save-me': `{genre: hits}
{title: Save Me (chord chart)}
{artist: Jelly Roll}
{tempo: 70}
{level: 3}
{strum: down8}
{note: No capo, key of C: C, Em, Am, F and G. Swap F for Fmaj7 if the barre is hard; the app accepts it. Slow and heavy: let the chords ring. Chords only (the lyrics are copyrighted). Based on fan transcriptions, simplified for beginners, so check it against the recording. The tempo is approximate; use the speed slider.}
{comment: Verse}
[C]  [Em]  [Am]  [F]
[C]  [Em]  [Am]  [F]
{comment: Chorus}
[F]  [G]  [C]  [Am]
[F]  [G]  [C*2]`,

  'cruise': `{genre: hits}
{title: Cruise (chord chart)}
{artist: Florida Georgia Line}
{tempo: 126}
{level: 2}
{strum: popular}
{note: Capo on fret 3 to match the recording. The same four chords the whole way: G, D, Em7, C. Windows-down summer song. Chords only (the lyrics are copyrighted). Based on fan transcriptions, simplified for beginners, so check it against the recording. The tempo is approximate; use the speed slider.}
{comment: Verse}
[G]  [D]  [Em7]  [C]
[G]  [D]  [Em7]  [C]
{comment: Chorus}
[G]  [D]  [Em7]  [C]
[G]  [D]  [Em7]  [C]`,

  'die-happy-man': `{genre: hits}
{title: Die a Happy Man (chord chart)}
{artist: Thomas Rhett}
{tempo: 70}
{level: 3}
{strum: down8}
{note: No capo, key of D: D, Bm, G, plus Em and A. Bm is a barre chord, so this is a goal song (or play Bm as just the top four strings: x-x-4-4-3-2). A slow wedding-dance favourite. Chords only (the lyrics are copyrighted). Based on fan transcriptions, simplified for beginners, so check it against the recording. The tempo is approximate; use the speed slider.}
{comment: Verse}
[D]  [Bm]  [G]  [D]
[D]  [Bm]  [G]  [D]
{comment: Chorus}
[G]  [A]  [D]  [Bm]
[G]  [A]  [D*2]`,

  'chasin-you': `{genre: hits}
{title: Chasin' You (chord chart)}
{artist: Morgan Wallen}
{tempo: 70}
{level: 1}
{strum: popular}
{note: No capo. One loop, Em, D, C and G, runs the whole song, so once you have it you have the song. Chords only (the lyrics are copyrighted). Based on fan transcriptions, simplified for beginners, so check it against the recording. The tempo is approximate; use the speed slider.}
{comment: Verse}
[Em]  [D]  [C]  [G]
[Em]  [D]  [C]  [G]
{comment: Chorus}
[Em]  [D]  [C]  [G]
[Em]  [D]  [C]  [G]`,

  'more-than-my-hometown': `{genre: hits}
{title: More Than My Hometown (chord chart)}
{artist: Morgan Wallen}
{tempo: 126}
{level: 1}
{strum: popular}
{note: The record is tuned a half step down (Tuner → Other tunings → Half step down, then tap "Match the recording" under "Capo and easier chords"). In normal tuning it's a little higher but works fine. Four chords, G, Am, Em and C, all the way through. Chords only (the lyrics are copyrighted). Based on fan transcriptions, simplified for beginners, so check it against the recording. The tempo is approximate; use the speed slider.}
{comment: Verse}
[G]  [Am]  [Em]  [C]
[G]  [Am]  [Em]  [C]
{comment: Chorus}
[G]  [Am]  [Em]  [C]
[G]  [Am]  [Em]  [C]`,

  'wasted-on-you': `{genre: hits}
{title: Wasted on You (chord chart)}
{artist: Morgan Wallen}
{tempo: 98}
{level: 2}
{strum: popular}
{note: No capo. A moody Bm, G, D, A loop. Easy chords mode turns Bm into the easier Bm7. Chords only (the lyrics are copyrighted). Based on fan transcriptions, simplified for beginners, so check it against the recording. The tempo is approximate; use the speed slider.}
{comment: Verse}
[Bm]  [G]  [D]  [A]
[Bm]  [G]  [D]  [A]
{comment: Chorus}
[G]  [D]  [A]  [Bm]
[G]  [D]  [A*2]`,

  'sand-in-my-boots': `{genre: hits}
{title: Sand in My Boots (chord chart)}
{artist: Morgan Wallen}
{tempo: 72}
{level: 2}
{strum: popular}
{note: Capo on fret 3 to match the recording. C, F, G and Am; Easy chords mode swaps F for Fmaj7. Chords only (the lyrics are copyrighted). Based on fan transcriptions, simplified for beginners, so check it against the recording. The tempo is approximate; use the speed slider.}
{comment: Verse}
[C]  [F]  [C]  [G]
[C]  [F]  [C]  [G]
{comment: Chorus}
[F]  [C]  [G]  [Am]
[F]  [C]  [G*2]`,

  'you-proof': `{genre: hits}
{title: You Proof (chord chart)}
{artist: Morgan Wallen}
{tempo: 120}
{level: 1}
{strum: popular}
{note: Capo on fret 2 to match the recording. Three easy shapes, C, Em and G, with a D to turn the chorus around. Chords only (the lyrics are copyrighted). Based on fan transcriptions, simplified for beginners, so check it against the recording. The tempo is approximate; use the speed slider.}
{comment: Verse}
[C]  [Em]  [G]  [G]
[C]  [Em]  [G]  [G]
{comment: Chorus}
[C]  [Em]  [G]  [D]
[C]  [Em]  [G*2]`,

  'thought-you-should-know': `{genre: hits}
{title: Thought You Should Know (chord chart)}
{artist: Morgan Wallen}
{tempo: 70}
{level: 2}
{strum: popular}
{note: The record is tuned a half step down (Tuner → Other tunings → Half step down, then tap "Match the recording" under "Capo and easier chords"). In normal tuning it's a little higher but works fine. G, D and Am7 carry it, with Cadd9 in the chorus. Chords only (the lyrics are copyrighted). Based on fan transcriptions, simplified for beginners, so check it against the recording. The tempo is approximate; use the speed slider.}
{comment: Verse}
[G]  [D]  [Am7]  [Am7]
[G]  [D]  [Am7]  [Am7]
{comment: Chorus}
[Cadd9]  [G]  [D]  [Am7]
[Cadd9]  [G]  [D*2]`,

  'seven-summers': `{genre: hits}
{title: 7 Summers (chord chart)}
{artist: Morgan Wallen}
{tempo: 100}
{level: 2}
{strum: popular}
{note: No capo. The verses rock between Cmaj7 and Fmaj7 (your ring and middle fingers keep the same shape and just move over one string, then your index finger joins in); the chorus adds G and Am7. Dm stands in for Dm7. Chords only (the lyrics are copyrighted). Based on fan transcriptions, simplified for beginners, so check it against the recording. The tempo is approximate; use the speed slider.}
{comment: Verse}
[Cmaj7]  [Fmaj7]  [Cmaj7]  [Fmaj7]
[Cmaj7]  [Fmaj7]  [Cmaj7]  [Fmaj7]
{comment: Chorus}
[C]  [F]  [G]  [Am7]
[Dm]  [F]  [G*2]`,

  'revival': `{genre: hits}
{title: Revival (chord chart)}
{artist: Zach Bryan}
{tempo: 76}
{level: 1}
{strum: popular}
{note: No capo. A sing-along on G, C, Em and D. Keep it loose and loud. Chords only (the lyrics are copyrighted). Based on fan transcriptions, simplified for beginners, so check it against the recording. The tempo is approximate; use the speed slider.}
{comment: Verse}
[G]  [C]  [G]  [D]
[G]  [C]  [G]  [D]
{comment: Chorus}
[C]  [G]  [Em]  [D]
[C]  [G]  [D*2]`,

  'i-remember-everything': `{genre: hits}
{title: I Remember Everything (chord chart)}
{artist: Zach Bryan & Kacey Musgraves}
{tempo: 68}
{level: 2}
{strum: popular}
{note: No capo. Am, C, G and F; Easy chords mode swaps F for Fmaj7. A slow, sad duet, so take your time. Chords only (the lyrics are copyrighted). Based on fan transcriptions, simplified for beginners, so check it against the recording. The tempo is approximate; use the speed slider.}
{comment: Verse}
[Am]  [C]  [G]  [F]
[Am]  [C]  [G]  [F]
{comment: Chorus}
[F]  [C]  [G]  [Am]
[F]  [C]  [G*2]`,

  'sun-to-me': `{genre: hits}
{title: Sun to Me (chord chart)}
{artist: Zach Bryan}
{tempo: 130}
{level: 2}
{strum: popular}
{note: No capo. A quick, happy strum on Am, G, C and F; Easy chords mode swaps F for Fmaj7. Chords only (the lyrics are copyrighted). Based on fan transcriptions, simplified for beginners, so check it against the recording. The tempo is approximate; use the speed slider.}
{comment: Verse}
[Am]  [G]  [C]  [F]
[Am]  [G]  [C]  [F]
{comment: Chorus}
[C]  [G]  [Am]  [F]
[C]  [G]  [Am]  [F]`,

  'quittin-time': `{genre: hits}
{title: Quittin' Time (chord chart)}
{artist: Zach Bryan}
{tempo: 140}
{level: 2}
{strum: popular}
{note: Capo on fret 3 to match the recording. Am, C, G and F (the recording slides through C/B on the way to C; skip it for now). It's fast, so start with the speed slider down. Chords only (the lyrics are copyrighted). Based on fan transcriptions, simplified for beginners, so check it against the recording. The tempo is approximate; use the speed slider.}
{comment: Verse}
[Am]  [C]  [G]  [F]
[Am]  [C]  [G]  [F]
{comment: Chorus}
[C]  [G]  [Am]  [F]
[C]  [G]  [F*2]`,

  'dawns': `{genre: hits}
{title: Dawns (chord chart)}
{artist: Zach Bryan & Maggie Rogers}
{tempo: 72}
{level: 2}
{strum: popular}
{note: No capo. The intro loop is F, Am, G, C and it keeps coming back; Easy chords mode swaps F for Fmaj7. Chords only (the lyrics are copyrighted). Based on fan transcriptions, simplified for beginners, so check it against the recording. The tempo is approximate; use the speed slider.}
{comment: Verse}
[F]  [Am]  [G]  [C]
[F]  [Am]  [G]  [C]
{comment: Chorus}
[F]  [Am]  [G]  [C]
[F]  [G]  [C*2]`,

  'tishomingo': `{genre: hits}
{title: Tishomingo (chord chart)}
{artist: Zach Bryan}
{tempo: 84}
{level: 2}
{strum: popular}
{note: Capo on fret 6 to match the recording. Easy C-family shapes: C, Am, G and F (Easy chords mode swaps F for Fmaj7). Chords only (the lyrics are copyrighted). Based on fan transcriptions, simplified for beginners, so check it against the recording. The tempo is approximate; use the speed slider.}
{comment: Verse}
[C]  [Am]  [G]  [C]
[C]  [Am]  [G]  [C]
{comment: Chorus}
[F]  [C]  [G]  [Am]
[F]  [C]  [G*2]`,

  'cover-me-up': `{genre: hits}
{title: Cover Me Up (chord chart)}
{artist: Morgan Wallen (written by Jason Isbell)}
{tempo: 70}
{level: 3}
{strum: down8}
{note: No capo, key of D. Uses B minor (a barre chord), so it's a goal song: D, G, Bm and Em. Chords only (the lyrics are copyrighted). Based on fan transcriptions, simplified for beginners, so check it against the recording. The tempo is approximate; use the speed slider.}
{comment: Verse}
[D*2]  [G*2]  [D*2]  [G*2]
[Bm*2]  [G*2]  [D*2]  [D*2]
{comment: Chorus}
[G*2]  [D*2]  [Em*2]  [G*2]
[G*2]  [D*2]  [Em]  [G]  [D*2]`,

  'neon-moon': `{genre: country}
{title: Neon Moon (chord chart)}
{artist: Brooks & Dunn}
{tempo: 100}
{level: 2}
{strum: popular}
{note: The original is in A with no capo. A, D and E, plus Asus2 (just lift a finger off A) for that shimmery 90s sound. Chords only (the lyrics are copyrighted). Based on fan transcriptions, simplified for beginners, so check it against the recording. The tempo is approximate; use the speed slider.}
{comment: Verse}
[A]  [Asus2]  [A]  [E]
[D]  [A]  [E*2]
{comment: Chorus}
[D]  [A]  [E]  [A]
[D]  [A]  [E]  [A]`,

  'your-man': `{genre: country}
{title: Your Man (chord chart)}
{artist: Josh Turner}
{tempo: 70}
{level: 2}
{strum: country2}
{note: Capo on fret 2 to match how Josh plays it. A slow, deep-voiced country love song in E: E, A and B7. Chords only (the lyrics are copyrighted). Based on fan transcriptions, simplified for beginners, so check it against the recording. The tempo is approximate; use the speed slider.}
{comment: Verse}
[E*2]  [A*2]  [E*2]  [B7*2]
[E*2]  [A*2]  [B7*2]  [E*2]
{comment: Chorus}
[A*2]  [E*2]  [B7*2]  [E*2]
[A*2]  [E*2]  [B7*2]  [E*2]`,

  'chattahoochee': `{genre: country}
{title: Chattahoochee (chord chart)}
{artist: Alan Jackson}
{tempo: 135}
{level: 1}
{strum: country2}
{note: A fast, happy 90s country hit. Written here in G with G, C and D; put a capo on fret 5 to sound like the record (in C). Chords only (the lyrics are copyrighted). Based on fan transcriptions, simplified for beginners, so check it against the recording. The tempo is approximate; use the speed slider.}
{comment: Verse}
[G*2]  [C*2]  [G*2]  [D*2]
[G*2]  [C*2]  [D*2]  [G*2]
{comment: Chorus}
[C*2]  [G*2]  [D*2]  [G*2]
[C*2]  [G*2]  [D*2]  [G*2]`,

  'jolene': `{genre: country}
{title: Jolene (chord chart)}
{artist: Dolly Parton}
{tempo: 110}
{level: 2}
{strum: country}
{note: Capo on fret 4 to match the record. Am, C and G with a dash of Em: the famous minor-key country song. Try picking the bass note on beat 1 and strumming the rest. Chords only (the lyrics are copyrighted). Based on fan transcriptions, simplified for beginners, so check it against the recording. The tempo is approximate; use the speed slider.}
{comment: Chorus}
[Am]  [C]  [G]  [Am]
[G]  [Em]  [Am*2]
{comment: Verse}
[Am]  [C]  [G]  [Am]
[G]  [Em]  [Am*2]
[Am]  [C]  [G]  [Am]
[G]  [Em]  [Am*2]`,

  'shouldve-been-cowboy': `{genre: country}
{title: Should've Been a Cowboy (chord chart)}
{artist: Toby Keith}
{tempo: 132}
{level: 1}
{strum: country2}
{note: No capo, key of G. The whole song is basically one loop: G, D, C, D. Perfect for practising fast changes. Chords only (the lyrics are copyrighted). Based on fan transcriptions, simplified for beginners, so check it against the recording. The tempo is approximate; use the speed slider.}
{comment: Intro}
[G]  [D]  [C]  [D]
{comment: Verse}
[G]  [D]  [C]  [D]
[G]  [D]  [C]  [D]
{comment: Chorus}
[G]  [D]  [C]  [D]
[G]  [D]  [C]  [D]
[G]  [D]  [C]  [G]`,

  'the-gambler': `{genre: country}
{title: The Gambler (chord chart)}
{artist: Kenny Rogers}
{tempo: 86}
{level: 1}
{strum: country2}
{note: Played here in D with D, G and A; put a capo on fret 1 to match the record (it also steps up half a step near the end). A storytelling classic with only three chords. Chords only (the lyrics are copyrighted). Based on fan transcriptions, simplified for beginners, so check it against the recording. The tempo is approximate; use the speed slider.}
{comment: Verse}
[D*2]  [G*2]  [D*2]  [A*2]
[D*2]  [G*2]  [D]  [A]  [D*2]
{comment: Chorus}
[D*2]  [G*2]  [D*2]  [A*2]
[D*2]  [G*2]  [D]  [A]  [D*2]`,

  'fishin-dark': `{genre: country}
{title: Fishin' in the Dark (chord chart)}
{artist: Nitty Gritty Dirt Band}
{tempo: 124}
{level: 1}
{strum: popular}
{note: No capo, key of D: D, G, A and a little Em. The band plays it in drop D (see the Tuner page) for an extra-deep low string, but standard tuning works fine. Chords only (the lyrics are copyrighted). Based on fan transcriptions, simplified for beginners, so check it against the recording. The tempo is approximate; use the speed slider.}
{comment: Verse}
[D]  [G]  [D]  [A]
[D]  [G]  [A]  [D]
{comment: Chorus}
[G]  [D]  [Em]  [A]
[G]  [D]  [A]  [D]`,

  // ---------------- Modern folk-country: Noah Kahan, Sam Barber & Dylan Gossett ----------------
  'coal': `{genre: modern}
{title: Coal (chord chart)}
{artist: Dylan Gossett}
{tempo: 80}
{level: 2}
{strum: popular}
{note: Capo on fret 4 to match the recording. Just three chords, Am, G and F, round and round; Easy chords mode swaps F for Fmaj7. Chords only (the lyrics are copyrighted). Based on fan transcriptions, simplified for beginners, so check it against the recording. The tempo is approximate; use the speed slider.}
{comment: Verse}
[Am]  [G]  [F]  [F]
[Am]  [G]  [F]  [F]
{comment: Chorus}
[Am]  [G]  [F]  [F]
[Am]  [G]  [F*2]`,

  'beneath-oak-trees': `{genre: modern}
{title: Beneath Oak Trees (chord chart)}
{artist: Dylan Gossett}
{tempo: 93}
{level: 1}
{strum: popular}
{note: Capo on fret 4 to match the recording. Em, Cadd9, G and D, the same friendly shapes as Something in the Orange. Chords only (the lyrics are copyrighted). Based on fan transcriptions, simplified for beginners, so check it against the recording. The tempo is approximate; use the speed slider.}
{comment: Verse}
[Em]  [Cadd9]  [G]  [D]
[Em]  [Cadd9]  [G]  [D]
{comment: Chorus}
[Cadd9]  [G]  [D]  [Em]
[Cadd9]  [G]  [D*2]`,

  'lone-ole-cowboy': `{genre: modern}
{title: Lone Ole Cowboy (chord chart)}
{artist: Dylan Gossett}
{tempo: 119}
{level: 2}
{strum: popular}
{note: Capo on fret 1 to match the recording. C, G, Am and F; Easy chords mode swaps F for Fmaj7. Chords only (the lyrics are copyrighted). Based on fan transcriptions, simplified for beginners, so check it against the recording. The tempo is approximate; use the speed slider.}
{comment: Verse}
[C]  [G]  [Am]  [F]
[C]  [G]  [Am]  [F]
{comment: Chorus}
[F]  [C]  [G]  [Am]
[F]  [C]  [G*2]`,

  'to-be-free': `{genre: modern}
{title: To Be Free (chord chart)}
{artist: Dylan Gossett}
{tempo: 76}
{level: 2}
{strum: popular}
{note: Capo on fret 3 to match the recording. F, C, Am and G; Easy chords mode swaps F for Fmaj7. Chords only (the lyrics are copyrighted). Based on fan transcriptions, simplified for beginners, so check it against the recording. The tempo is approximate; use the speed slider.}
{comment: Verse}
[F]  [C]  [Am]  [G]
[F]  [C]  [Am]  [G]
{comment: Chorus}
[F]  [C]  [G]  [Am]
[F]  [C]  [G*2]`,

  'flip-a-coin': `{genre: modern}
{title: Flip a Coin (chord chart)}
{artist: Dylan Gossett}
{tempo: 92}
{level: 2}
{strum: popular}
{note: Capo on fret 4 to match the recording. C, G, Am7 and F (the recording uses Gsus4 here and there; plain G is fine). Chords only (the lyrics are copyrighted). Based on fan transcriptions, simplified for beginners, so check it against the recording. The tempo is approximate; use the speed slider.}
{comment: Verse}
[C]  [G]  [Am7]  [F]
[C]  [G]  [Am7]  [F]
{comment: Chorus}
[F]  [C]  [G]  [Am7]
[F]  [C]  [G*2]`,

  'stick-season': `{genre: modern}
{title: Stick Season (chord chart)}
{youtube: gLA6VyT4QOw}
{artist: Noah Kahan}
{tempo: 118}
{level: 1}
{strum: popular}
{note: Capo on fret 2 to match the recording. One four-chord loop (G, D, Em, C) runs through the whole song. Chords only (the lyrics are copyrighted). Based on fan transcriptions, simplified for beginners, so check it against the recording. The tempo is approximate; use the speed slider.}
{comment: Verse}
[G]  [D]  [Em]  [C]
[G]  [D]  [Em]  [C]
{comment: Chorus}
[G]  [D]  [Em]  [C]
[G]  [D]  [Em]  [C]`,

  'dial-drunk': `{genre: modern}
{title: Dial Drunk (chord chart)}
{artist: Noah Kahan}
{tempo: 110}
{level: 1}
{strum: popular}
{note: Capo on fret 1 to match the recording. The sheet music writes the first chord as C/G (a C with a G bass note); plain C works fine. Chords only (the lyrics are copyrighted). Based on fan transcriptions, simplified for beginners, so check it against the recording. The tempo is approximate; use the speed slider.}
{comment: Intro}
[C]  [G]  [Em*2]
{comment: Verse & chorus}
[C]  [G]  [Em]  [D]
[C]  [G]  [Em]  [D]`,

  'straight-narrow': `{genre: modern}
{title: Straight and Narrow (chord chart)}
{youtube: LL2yQ2hAOdg}
{artist: Sam Barber}
{tempo: 80}
{level: 1}
{strum: popular}
{note: Capo on fret 3 to match the recording. The same Em, C, G, D loop repeats throughout. Chords only (the lyrics are copyrighted). Based on fan transcriptions, simplified for beginners, so check it against the recording. The tempo is approximate; use the speed slider.}
{comment: Verse}
[Em]  [C]  [G]  [D]
[Em]  [C]  [G]  [D]
{comment: Chorus}
[Em]  [C]  [G]  [D]
[Em]  [C]  [G]  [D]`,

  'satellite': `{genre: modern}
{title: Satellite (chord chart)}
{artist: Sam Barber}
{tempo: 80}
{level: 2}
{strum: down8}
{note: Capo on fret 1 to match the recording. The verse and chorus use the same four chords in a different order: good practice for chord changes. Chords only (the lyrics are copyrighted). Based on fan transcriptions, simplified for beginners, so check it against the recording. The tempo is approximate; use the speed slider.}
{comment: Verse}
[G]  [D]  [Em]  [D]  [C*2]
[G]  [D]  [Em]  [D]  [C*2]
{comment: Chorus}
[Em]  [C]  [G]  [D]
[Em]  [C]  [G]  [D]`,

  'run': `{genre: modern}
{title: Run (chord chart)}
{artist: Sam Barber}
{tempo: 80}
{level: 1}
{strum: popular}
{note: Capo on fret 3 to match the recording. The recording uses D/F# (a D with an F# bass note) as a passing chord; plain D works fine while you learn. Chords only (the lyrics are copyrighted). Based on fan transcriptions, simplified for beginners, so check it against the recording. The tempo is approximate; use the speed slider.}
{comment: Intro & verse}
[G]  [D]  [Em]  [C]
[G]  [D]  [Em]  [C]  [G*2]`,

  'all-for-you': `{genre: modern}
{title: All For You (chord chart)}
{artist: Sam Barber}
{tempo: 85}
{level: 3}
{strum: popular}
{note: Capo on fret 4 to match the recording. Uses B minor (a barre chord), so it's a goal song. The recording uses A/C# (an A with a C# bass note); plain A works fine. Chords only (the lyrics are copyrighted). Based on fan transcriptions, simplified for beginners, so check it against the recording. The tempo is approximate; use the speed slider.}
{comment: Main progression}
[Bm]  [G]  [D]  [A]
[Bm]  [G]  [D]  [A]
[Bm]  [G]  [D]  [A]`,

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
