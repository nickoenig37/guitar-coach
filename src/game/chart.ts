// A "chart" is what the Rock Band-style game plays: lanes, timed notes, and song sections.
import type { Song } from '../music/songs';
import { STRUM_MAP, STRUMS, swingOf } from '../music/strums';
import { riffChords, STRING_COLORS, STRING_LABEL, type Riff } from '../music/riffs';
import type { RecordingMap } from '../recording/analyse';
import { bandStyle, type BandPart, type BandStyle } from '../audio/band';

export type Density = 'bar' | 'beat' | 'pattern';
export const DENSITY_LABEL: Record<Density, string> = {
  bar: 'Easy: one strum per bar',
  beat: 'Medium: one strum per beat',
  pattern: 'Expert: the real strum pattern',
};

export type Check = { kind: 'chord'; chord: string } | { kind: 'pitch'; midi: number } | { kind: 'timing' };

export interface ChartNote {
  beat: number;
  beats: number; // length (for sustain tails)
  lane: number;
  label: string; // printed on the gem
  check: Check;
  chord?: string; // the chord being played (strum charts) or held (picking lessons)
  string?: number; // for pluck charts
  fret?: number;
  play: { kind: 'strum'; c: string; slot: number; chord: string } | { kind: 'note'; midi: number };
}
export interface Lane { label: string; color: string }
export interface Chart {
  mode: 'strum' | 'pluck';
  title: string;
  bpm: number;
  beatsPerBar: number;
  totalBeats: number;
  lanes: Lane[];
  notes: ChartNote[];
  sections: { beat: number; name: string }[];
  band?: BandPart; // what the backing band plays
  music?: { beat: number; from: number }[]; // playing with a recording: from `beat` on you hear it from its beat `from`
}

/** Songs whose record has a different feel from what their strum pattern suggests. */
const FEEL: Record<string, BandStyle> = Object.fromEntries(([
  ['folk', 'wagon-wheel country-roads stick-season dial-drunk revival something-orange heading-south oklahoma-smokeshow burn-burn-burn pink-skies sun-to-me quittin-time tishomingo dawns coal beneath-oak-trees lone-ole-cowboy flip-a-coin to-be-free straight-narrow all-for-you bar-song all-yourn'],
  ['pop', 'hurricane whiskey-glasses chasin-you'],
] as [BandStyle, string][]).flatMap(([style, ids]) => ids.split(' ').map(id => [id, style])));

function strumming(song: Song, density: Density) {
  const p = STRUM_MAP[song.strum];
  const pattern = p && p.beatsPerBar === song.beatsPerBar ? p : (STRUMS.find(s => s.beatsPerBar === song.beatsPerBar) ?? STRUMS[0]);
  const swing = density === 'pattern' ? swingOf(pattern.id) : 0; // the "&"s swing together with the band
  /** What to strum on this half beat of the bar. */
  const charAt = (s: number): 'D' | 'U' | 'B' | '-' => {
    const c = density === 'bar' ? (s === 0 ? 'D' : '-') : density === 'beat' ? (s % 2 === 0 ? 'D' : '-') : pattern.slots[s % pattern.slots.length];
    return c === 'D' || c === 'U' || c === 'B' ? c : '-';
  };
  return { swing, charAt };
}
const strumNote = (beat: number, c: 'D' | 'U' | 'B', slot: number, chord: string): ChartNote => ({
  beat, beats: 0.5, lane: -1, label: c === 'D' ? '↓' : c === 'U' ? '↑' : '●',
  check: c === 'B' ? { kind: 'timing' } : { kind: 'chord', chord }, chord, play: { kind: 'strum', c, slot, chord },
});
/** Puts the notes in their lanes (only the lanes this strum uses). */
function strumLanes(notes: ChartNote[], kinds: Set<string>): Lane[] {
  const laneDefs: [string, Lane][] = [['B', { label: 'BASS', color: '#c084fc' }], ['D', { label: 'DOWN', color: '#ffb020' }], ['U', { label: 'UP', color: '#38bdf8' }]];
  const used = laneDefs.filter(([k]) => kinds.has(k));
  notes.forEach(n => { n.lane = used.findIndex(([k]) => k === (n.play as { c: string }).c); });
  return used.map(u => u[1]);
}

/** The whole recording as a chart: the song's strum, with the chords we heard on each beat. */
export function chartFromRecording(song: Song, map: RecordingMap, density: Density): Chart {
  const { swing, charAt } = strumming(song, density), notes: ChartNote[] = [], kinds = new Set<string>(), bpb = song.beatsPerBar;
  map.chords.forEach((chord, b) => {
    if (!chord) return;
    for (const h of [0, 1]) {
      const slot = (b % bpb) * 2 + h, c = charAt(slot);
      if (c !== '-') { kinds.add(c); notes.push(strumNote(b + h / 2 + (h ? swing : 0), c, slot, chord)); }
    }
  });
  const part = bpb * 8, total = map.chords.length;
  const sections = Array.from({ length: Math.max(1, Math.round(total / part)) }, (_, i) => ({ beat: i * part, name: `Part ${i + 1}` }));
  return { mode: 'strum', title: song.title, bpm: map.bpm, beatsPerBar: bpb, totalBeats: total, lanes: strumLanes(notes, kinds), notes, sections, music: [{ beat: 0, from: 0 }] };
}

export function chartFromSong(song: Song, density: Density, bpm: number): Chart {
  const { swing, charAt } = strumming(song, density);
  const notes: ChartNote[] = [];
  const sections: Chart['sections'] = [];
  let beat = 0;
  const kinds = new Set<string>();
  const chords: BandPart['chords'] = [];
  song.steps.forEach(step => {
    chords.push({ beat, chord: step.chord });
    const sec = song.lines[step.line]?.section;
    if (sec && step.seg === song.lines[step.line].segments.findIndex(s => s.chord)) sections.push({ beat, name: sec });
    for (let bar = 0; bar < step.bars; bar++) {
      for (let s = 0; s < song.beatsPerBar * 2; s++) {
        const c = charAt(s);
        if (c !== '-') { kinds.add(c); notes.push(strumNote(beat + s / 2 + (s % 2 ? swing : 0), c, s, step.chord)); }
      }
      beat += song.beatsPerBar;
    }
  });
  const lanes = strumLanes(notes, kinds);
  if (!sections.length || sections[0].beat > 0) sections.unshift({ beat: 0, name: 'Intro' });
  return {
    mode: 'strum', title: song.title, bpm, beatsPerBar: song.beatsPerBar, totalBeats: beat, lanes, notes, sections,
    band: { style: FEEL[song.id] ?? bandStyle(song.strum, song.genre, song.bpm, song.beatsPerBar), chords, ...(song.bpm < 95 ? { double: true } : {}) }, // (the record's tempo, not the practice speed)
  };
}

/** Pluck charts have one lane per string, thick low E on the left (like looking down at your guitar). */
export function chartFromRiff(riff: Riff, bpm: number): Chart {
  const lanes: Lane[] = [6, 5, 4, 3, 2, 1].map(s => ({ label: STRING_LABEL[s], color: STRING_COLORS[s] }));
  const sections = riff.sections.map((name, i) => ({ beat: riff.sectionBeats[i], name }));
  return {
    mode: 'pluck', title: riff.title, bpm, beatsPerBar: riff.beatsPerBar,
    totalBeats: Math.ceil(riff.totalBeats / riff.beatsPerBar) * riff.beatsPerBar,
    lanes,
    sections,
    // the band follows the chord you hold (picking lessons) or the melody's chords; in a rock riff the bass doubles you
    band: {
      style: riff.beatsPerBar === 3 ? 'waltz' : riff.band === 'rock' || riff.id === 'megalovania' ? 'rock' : riff.group === 'country' ? 'train' : 'pop',
      chords: riff.band ? riffChords(riff) : riff.notes.filter((n, i, a) => n.chord && n.chord !== a[i - 1]?.chord).map(n => ({ beat: n.beat, chord: n.chord! })),
      ...(riff.band === 'rock' ? { riff: riff.notes.map(n => ({ beat: n.beat, beats: n.beats, midi: n.midi })) } : {}),
    },
    notes: riff.notes.map(n => ({
      beat: n.beat, beats: n.beats, lane: 6 - n.string, label: String(n.fret),
      check: { kind: 'pitch', midi: n.midi }, string: n.string, fret: n.fret, chord: n.chord,
      play: { kind: 'note', midi: n.midi },
    })),
  };
}

/**
 * Just one section of a chart, repeated `loops` times: for practising the tricky part. Every repeat is a whole
 * number of bars and starts at the same place in the bar as in the song (some parts begin with a pickup), so the
 * notes stay on the beat of the drums.
 */
export function practiceChart(c: Chart, idx: number, loops: number): Chart {
  const from = c.sections[idx].beat, to = c.sections[idx + 1]?.beat ?? c.totalBeats, bar = c.beatsPerBar;
  const lead = from % bar, every = Math.ceil((to - from) / bar) * bar;
  const at = (beat: number, k: number) => beat - from + lead + k * every;
  const name = c.sections[idx].name;
  const notes: ChartNote[] = [];
  const sections: Chart['sections'] = [];
  for (let k = 0; k < loops; k++) {
    sections.push({ beat: k ? at(from, k) : 0, name: loops > 1 ? `${name} ${k + 1}/${loops}` : name });
    for (const n of c.notes) if (n.beat >= from && n.beat < to) notes.push({ ...n, beat: at(n.beat, k) });
  }
  // the band's chords for the part: whatever is playing when the part starts, then the changes inside it
  let band = c.band;
  if (band) {
    const start = [...band.chords].reverse().find(x => x.beat <= from);
    const inside = band.chords.filter(x => x.beat > from && x.beat < to);
    const one = [...(start ? [{ beat: from, chord: start.chord }] : []), ...inside];
    const chords: BandPart['chords'] = [];
    for (let k = 0; k < loops; k++) for (const x of one) chords.push({ beat: at(x.beat, k), chord: x.chord });
    const line = band.riff?.filter(n => n.beat >= from && n.beat < to);
    band = { ...band, chords, ...(line ? { riff: Array.from({ length: loops }, (_, k) => line.map(n => ({ ...n, beat: at(n.beat, k) }))).flat() } : {}) };
  }
  const music = c.music && Array.from({ length: loops }, (_, k) => ({ beat: at(from, k) - lead, from: from - lead }));
  return { ...c, music, notes, sections, totalBeats: Math.ceil((lead + loops * every) / bar) * bar, band };
}
