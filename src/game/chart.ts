// A "chart" is what the Rock Band-style game plays: lanes, timed notes, and song sections.
import type { Song } from '../music/songs';
import { STRUM_MAP, STRUMS } from '../music/strums';
import { STRING_COLORS, STRING_LABEL, type Riff } from '../music/riffs';
import { bandStyle, type BandPart } from '../audio/band';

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
}

export function chartFromSong(song: Song, density: Density, bpm: number): Chart {
  const p = STRUM_MAP[song.strum];
  const pattern = p && p.beatsPerBar === song.beatsPerBar ? p : (STRUMS.find(s => s.beatsPerBar === song.beatsPerBar) ?? STRUMS[0]);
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
        let c = '-';
        if (density === 'bar') c = s === 0 ? 'D' : '-';
        else if (density === 'beat') c = s % 2 === 0 ? 'D' : '-';
        else c = pattern.slots[s % pattern.slots.length];
        if (c === 'D' || c === 'U' || c === 'B') {
          kinds.add(c);
          notes.push({
            beat: beat + s / 2, beats: 0.5, lane: -1, label: c === 'D' ? '↓' : c === 'U' ? '↑' : '●',
            check: c === 'B' ? { kind: 'timing' } : { kind: 'chord', chord: step.chord },
            chord: step.chord, play: { kind: 'strum', c, slot: s, chord: step.chord },
          });
        }
      }
      beat += song.beatsPerBar;
    }
  });
  const laneDefs: [string, Lane][] = [['B', { label: 'BASS', color: '#c084fc' }], ['D', { label: 'DOWN', color: '#ffb020' }], ['U', { label: 'UP', color: '#38bdf8' }]];
  const used = laneDefs.filter(([k]) => kinds.has(k));
  notes.forEach(n => { n.lane = used.findIndex(([k]) => k === (n.play as { c: string }).c); });
  if (!sections.length || sections[0].beat > 0) sections.unshift({ beat: 0, name: 'Intro' });
  return {
    mode: 'strum', title: song.title, bpm, beatsPerBar: song.beatsPerBar, totalBeats: beat, lanes: used.map(u => u[1]), notes, sections,
    band: { style: bandStyle(song.strum, song.genre, song.bpm, song.beatsPerBar), chords }, // (the record's tempo, not the practice speed)
  };
}

/** Pluck charts have one lane per string, thick low E on the left (like looking down at your guitar). */
export function chartFromRiff(riff: Riff, bpm: number): Chart {
  const lanes: Lane[] = [6, 5, 4, 3, 2, 1].map(s => ({ label: STRING_LABEL[s], color: STRING_COLORS[s] }));
  const sectionStarts = new Map<number, number>();
  riff.notes.forEach(n => { if (!sectionStarts.has(n.section)) sectionStarts.set(n.section, n.beat); });
  const sections = riff.sections.map((name, i) => ({ beat: sectionStarts.get(i) ?? 0, name }));
  sections[0].beat = 0;
  return {
    mode: 'pluck', title: riff.title, bpm, beatsPerBar: riff.beatsPerBar,
    totalBeats: Math.ceil(riff.totalBeats / riff.beatsPerBar) * riff.beatsPerBar,
    lanes,
    sections,
    // the band follows the chord you hold (picking lessons); riffs without chords just get drums
    band: {
      style: riff.beatsPerBar === 3 ? 'waltz' : riff.group === 'country' ? 'train' : 'pop',
      chords: riff.notes.filter((n, i, a) => n.chord && n.chord !== a[i - 1]?.chord).map(n => ({ beat: n.beat, chord: n.chord! })),
    },
    notes: riff.notes.map(n => ({
      beat: n.beat, beats: n.beats, lane: 6 - n.string, label: String(n.fret),
      check: { kind: 'pitch', midi: n.midi }, string: n.string, fret: n.fret, chord: n.chord,
      play: { kind: 'note', midi: n.midi },
    })),
  };
}
