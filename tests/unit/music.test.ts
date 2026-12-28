import { describe, expect, it } from 'vitest';
import { CHORD_MAP, chordMidiNotes, CHORDS, COUNTRY_G, getChord, NOTE_NAMES, OPEN_MIDI, shapeFor, type Chord } from '../../src/music/chords';
import { COUNTRY_PICKING, RIFFS } from '../../src/music/riffs';
import { STRUM_MAP, STRUMS } from '../../src/music/strums';
import { BUILTIN_SONGS, EASY_SWAPS, easySwap, parseChordPro, recordingCapo } from '../../src/music/songs';

const INTERVALS: Record<string, number[]> = {
  '': [0, 4, 7], m: [0, 3, 7], 7: [0, 4, 7, 10], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11], add9: [0, 2, 4, 7], sus4: [0, 5, 7], sus2: [0, 2, 7],
};
const pitchClasses = (c: Chord) => [...new Set(chordMidiNotes(c).map(m => m % 12))].sort((a, b) => a - b);

describe('chords', () => {
  it.each([...CHORDS, COUNTRY_G].map(c => [c.fullName, c] as const))('%s has the right notes and a playable fingering', (_n, c) => {
    const [, root, kind] = c.name.match(/^([A-G]#?)(.*)$/)!;
    const r = NOTE_NAMES.indexOf(root);
    let want = INTERVALS[kind].map(i => (i + r) % 12).sort((a, b) => a - b);
    if (c.name === 'C7') want = want.filter(pc => pc !== 7); // the open C7 leaves out its fifth, as usual
    expect(pitchClasses(c)).toEqual(want);
    expect(chordMidiNotes(c)[0] % 12).toBe(r); // the lowest note is the root
    c.frets.forEach((f, i) => expect(c.fingers[i] > 0).toBe(f > 0));
    for (const finger of [1, 2, 3, 4]) { // one finger can't be on two frets (and only a barre covers two strings)
      const at = c.frets.filter((_, i) => c.fingers[i] === finger);
      expect(new Set(at).size).toBeLessThanOrEqual(1);
      if (at.length > 1) expect(c.barre?.fret).toBe(at[0]);
    }
  });
  it('shows the country G next to Cadd9 or Em7, and it is still called G', () => {
    expect(shapeFor('G', ['G', 'Cadd9'])).toBe(COUNTRY_G);
    expect(shapeFor('G', ['Em7', 'G'])).toBe(COUNTRY_G);
    expect(shapeFor('G', ['G', 'C', 'D', 'Em'])).toBe(CHORD_MAP.G);
    expect(COUNTRY_G.name).toBe('G');
    expect(CHORDS).not.toContain(COUNTRY_G);
    // the promise in the tips: fret 3 of the B and high E strings, same fingers, in all four shapes
    for (const c of [COUNTRY_G, CHORD_MAP.Cadd9, CHORD_MAP.Em7]) expect([...c.frets.slice(4), ...c.fingers.slice(4)]).toEqual([3, 3, 3, 4]);
    expect([...CHORD_MAP.Dsus4.frets.slice(4), ...CHORD_MAP.Dsus4.fingers.slice(4)]).toEqual([3, 3, 3, 4]);
  });
});

describe('strums and riffs', () => {
  it('strum patterns fill the bar', () => STRUMS.forEach(s => expect(s.slots).toHaveLength(s.beatsPerBar * 2)));
  it.each([...RIFFS, ...COUNTRY_PICKING].map(r => [r.title, r] as const))('%s: frets match notes and parts stay on the grid', (_t, r) => {
    for (const n of r.notes) {
      expect(OPEN_MIDI[6 - n.string] + n.fret).toBe(n.midi);
      expect(n.fret).toBeGreaterThanOrEqual(0);
      expect(n.fret).toBeLessThanOrEqual(12);
    }
    expect(r.totalBeats / r.beatsPerBar).toBeCloseTo(Math.round(r.totalBeats / r.beatsPerBar), 6);
    const pickup = ['happy-birthday', 'pirates'].includes(r.id) ? 2 : 0; // these parts start with a pickup on beat 3
    r.sectionBeats.slice(1).forEach(b => expect(b % r.beatsPerBar).toBeCloseTo(pickup, 6));
  });
});

describe('songs', () => {
  it.each(BUILTIN_SONGS.map(s => [s.id, s] as const))('%s: strum fits the metre and every chord has a shape', (_id, s) => {
    expect(STRUM_MAP[s.strum]?.beatsPerBar).toBe(s.beatsPerBar);
    s.chords.forEach(c => expect(getChord(c), c).toBeDefined());
    expect(s.steps.length).toBeGreaterThan(0);
  });
  it('reads the recording\'s capo from each note', () => {
    expect(Object.fromEntries(BUILTIN_SONGS.filter(s => recordingCapo(s.note)).map(s => [s.id, recordingCapo(s.note)]))).toMatchSnapshot();
    expect(recordingCapo('It steps up half a step near the end. Capo on fret 1')).toBe(1);
    expect(recordingCapo('No capo, key of D')).toBe(0);
  });
  it('notes that park fingers on fret 3 belong to songs that show the country G', () => {
    for (const s of BUILTIN_SONGS.filter(x => /fret 3 (of|for)|on fret 3/.test(x.note) && /finger|pinky/.test(x.note))) expect(shapeFor('G', s.chords), s.id).toBe(COUNTRY_G);
  });
  it('easy chords also work on songs pasted as chords over lyrics', () => {
    const pasted = parseChordPro('{title: x}\nG    F\nhello there\nC    Bm\nbye now', 'u');
    expect(pasted.chords).toEqual(['G', 'F', 'C', 'Bm']);
    expect(easySwap(pasted)?.chords).toEqual(['G', 'Fmaj7', 'C', 'Bm7']);
    for (const s of BUILTIN_SONGS) {
      const easy = easySwap(s);
      if (easy) expect(easy.steps.map(x => x.chord)).toEqual(s.steps.map(x => EASY_SWAPS[x.chord] ?? x.chord));
    }
  });
  it('treats [Verse 1] as a heading in ChordPro text', () => {
    const s = parseChordPro('[Verse 1]\n[G]hello [C]there\n[Chorus] [D*2]la', 'u');
    expect(s.steps.map(x => [x.chord, x.bars])).toEqual([['G', 1], ['C', 1], ['D', 2]]);
    expect(s.lines.map(l => l.section)).toEqual(['Verse 1', 'Chorus']);
  });
});
