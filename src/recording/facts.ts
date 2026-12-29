import { chordInfo } from '../audio/band';
import { getChord } from '../music/chords';
import { recordingCapo, type Song } from '../music/songs';
import type { SongFacts } from './analyse';

/** What we know about a song before listening to its recording. */
export function factsOf(song: Song): SongFacts {
  const names = [...new Set(song.steps.map(s => s.chord))].filter(c => getChord(c));
  const form: number[] = [], parts: number[] = [];
  for (const step of song.steps) {
    const line = song.lines[step.line];
    if (line?.section && step.seg === line.segments.findIndex(s => s.chord)) parts.push(form.length);
    const c = names.indexOf(step.chord), last = form[form.length - 1] ?? 0;
    for (let b = 0; b < step.bars * song.beatsPerBar; b++) form.push(c >= 0 ? c : last);
  }
  return {
    bpm: song.bpm, beatsPerBar: song.beatsPerBar, form, parts: [0, ...parts], capo: recordingCapo(song.note),
    // plain triads: what the rest of the band plays, whatever extra strings ring in our shape
    chords: names.map(name => { const { root, minor } = chordInfo(name); return { name, root, pcs: [root, (root + (minor ? 3 : 4)) % 12, (root + 7) % 12] }; }),
  };
}
