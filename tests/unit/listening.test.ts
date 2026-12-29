// The chord listener on real recorded guitar notes (see tests/fixtures/sounds), put together into strums. This checks
// that it keeps working; how often it's right on lots of recordings (including awkward ones) is measured in bench/.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { LOOKS, diagnose, rankChords, readChord, strumMatches, type Strum } from '../../src/audio/chordCheck';
import { readNotes } from '../../src/audio/noteModel';
import { adviceFor } from '../../src/components/advice';
import { COUNTRY_G, OPEN_MIDI, getChord } from '../../src/music/chords';

const RATE = 16000, dir = path.join(import.meta.dirname, '../fixtures/sounds');
const wav = (name: string) => { const b = fs.readFileSync(path.join(dir, name + '.wav')); return Float32Array.from({ length: (b.length - 44) / 2 }, (_, i) => b.readInt16LE(44 + i * 2) / 32768); };
const recorded = fs.readdirSync(dir).filter(f => f.startsWith('guitar')).map(f => ({ midi: parseInt(f.slice(7)), x: wav(f.slice(0, -4)) }));

/** One string: the nearest recording, played a little faster or slower. */
function string(midi: number): Float32Array {
  const r = recorded.reduce((a, b) => (Math.abs(b.midi - midi) < Math.abs(a.midi - midi) ? b : a)), step = 2 ** ((midi - r.midi) / 12);
  return Float32Array.from({ length: Math.floor(r.x.length / step) - 1 }, (_, i) => { const at = i * step, k = Math.floor(at); return r.x[k] + (r.x[k + 1] - r.x[k]) * (at - k); });
}
/** A strum as the microphone hears it. `muted`: strings that only click. */
function strum(frets: number[], muted: number[] = [], capo = 0, volume = 0.1): Strum {
  const x = new Float32Array(RATE * 0.8);
  let k = 0;
  frets.forEach((f, s) => {
    if (f < 0) return;
    const at = Math.floor(k++ * 0.012 * RATE), y = string(OPEN_MIDI[s] + f + capo);
    for (let i = 0; i < y.length && at + i < x.length; i++) x[at + i] += volume * y[i] * (muted.includes(s) ? Math.exp(-i / (0.012 * RATE)) : 1);
  });
  return hear(x, 0, capo);
}
const loud = (x: Float32Array, a: number, b: number) => { let s = 0; for (let i = a * RATE | 0; i < (b * RATE | 0); i++) s += x[i] * x[i]; return Math.sqrt(s / ((b - a) * RATE)); };
const hear = (x: Float32Array, at = 0, capo = 0): Strum => ({
  looks: LOOKS.map(([a, b]) => readChord(readNotes(x.subarray((at + a) * RATE | 0, (at + b) * RATE | 0), RATE), capo)),
  fade: loud(x, at + 0.22, at + 0.3) / (loud(x, at, at + 0.08) || 1),
});
const chord = (n: string) => getChord(n)!;

describe('a strummed chord', () => {
  it('is recognised, and its look-alikes are not accepted', () => {
    for (const [name, not] of [['Em', ['G', 'C', 'Am']], ['G', ['Em', 'D', 'C']], ['C', ['Am', 'Em', 'F']], ['D', ['Dm', 'G', 'A']], ['Am', ['C', 'A', 'F']], ['E', ['Em', 'A']], ['A', ['Am', 'D']]] as [string, string[]][]) {
      const s = strum(chord(name).frets);
      expect(strumMatches(s, name), name).toBe(true);
      expect(diagnose(s, chord(name)).heard, name).toBe('right');
      for (const n of not) expect(strumMatches(s, n), `${name} taken for ${n}`).toBe(false);
      expect(rankChords(s.looks[0])[0].name.replace(/7$/, ''), name).toBe(name);
    }
  });
  it('works for either G, and with a capo', () => {
    expect(diagnose(strum(COUNTRY_G.frets), COUNTRY_G).heard).toBe('right');
    expect(strumMatches(strum(COUNTRY_G.frets), 'G')).toBe(true);
    expect(strumMatches(strum(chord('C').frets, [], 3), 'C')).toBe(true);
  });
});

describe('things that are not the chord', () => {
  it('open strings are not Em or Em7', () => {
    const s = strum([0, 0, 0, 0, 0, 0]);
    for (const n of ['Em', 'Em7', 'G', 'Am', 'D']) expect(strumMatches(s, n), n).toBe(false);
  });
  it('a muted strum, one string, speech, singing, hiss and silence never score', () => {
    let seed = 3;
    const hiss = new Float32Array(RATE).map(() => { seed = (seed * 16807) % 2147483647; return 0.1 * (seed / 1073741824 - 1); });
    const sounds: Record<string, Strum> = {
      muted: strum(chord('G').frets, [0, 1, 2, 3, 4, 5]), 'one string': strum([-1, -1, 2, -1, -1, -1]), hiss: hear(hiss), silence: hear(new Float32Array(RATE)), singing: hear(wav('voice-52')),
    };
    for (const w of ['yes', 'stop', 'go']) for (const at of [0.1, 0.25, 0.4]) sounds[`${w} from ${at}`] = hear(wav('speech-' + w), at);
    for (const [k, s] of Object.entries(sounds)) for (const n of ['Em', 'Em7', 'G', 'C', 'D', 'Am', 'A', 'E']) {
      expect(strumMatches(s, n), `${k} taken for ${n}`).toBe(false);
      const d = diagnose(s, chord(n));
      expect(d.heard, `${k}, asked for ${n}`).not.toBe('right');
      expect(adviceFor(d, chord(n))?.text ?? '', `${k}, asked for ${n}`).not.toMatch(/string (didn't|played)/);
    }
    expect(diagnose(sounds.muted, chord('G')).heard).toBe('muffled');
    expect(diagnose(sounds.silence, chord('G')).heard).toBe('nothing');
  });
});

describe('what to fix', () => {
  const told = (name: string, frets: number[], muted: number[] = []) => { const d = diagnose(strum(frets, muted), chord(name)); return { ...d, text: adviceFor(d, chord(name))!.text }; };
  it('names the finger and the string that did not ring', () => {
    const am = told('Am', chord('Am').frets, [4]); // the only C in an Am
    expect(am.heard).toBe('close');
    expect(am.strings[4]).toBe('missing');
    expect(am.text).toBe("Almost! The B string didn't ring. Check your index finger.");
  });
  it('spots a string left open', () => {
    const am = told('Am', [-1, 0, 2, 2, 0, 0]);
    expect(am.strings[4]).toBe('wrong');
    expect(am.text).toMatch(/The B string played a different note. Is your index finger pressing it down at fret 1/);
  });
  it('says which other chord it was', () => {
    const d = told('G', chord('D').frets);
    expect(d.heard).toBe('other-chord');
    expect(d.text).toMatch(/more like D/);
  });
  it('never blames a string without good evidence', () => {
    const unsure = { heard: 'close' as const, strings: ['skip', 'ok', 'unsure', 'ok', 'unsure', 'ok'] as const };
    const a = adviceFor({ ...unsure, strings: [...unsure.strings] }, chord('Am'))!;
    expect(a.pick).toBe(true);
    expect(a.text).toMatch(/one at a time/);
  });
});

describe('a voice whose overtones spell a major chord', () => {
  // Buzz (vocal cords) through the resonances of a hum or an "oo", with vibrato: these notes used to pass as A or D
  const sing = (f0: number, formants: number[]) => {
    const x = new Float32Array(RATE * 0.8), mem = formants.map(() => [0, 0]);
    let phase = 0;
    for (let i = 0; i < x.length; i++) {
      phase += (f0 * (1 + 0.012 * Math.sin(2 * Math.PI * 5.5 * i / RATE))) / RATE;
      let buzz = 0;
      if (phase >= 1) { phase -= 1; buzz = 1; }
      formants.forEach((f, k) => {
        const r = Math.exp(-Math.PI * (70 + 40 * k) / RATE), v = buzz * (1 - r) + 2 * r * Math.cos(2 * Math.PI * f / RATE) * mem[k][0] - r * r * mem[k][1];
        mem[k][1] = mem[k][0]; mem[k][0] = v; x[i] += v / (k + 1);
      });
    }
    const top = x.reduce((a, b) => Math.max(a, Math.abs(b)), 0);
    return x.map(v => (v / top) * 0.3);
  };
  it('hardly ever passes, at any pitch', () => {
    let passed = 0, asked = 0;
    for (const formants of [[250, 1100, 2100], [300, 870, 2240], [730, 1090, 2440]]) for (let midi = 40; midi <= 67; midi++) {
      const s = hear(sing(440 * 2 ** ((midi - 69) / 12), formants));
      for (const n of ['G', 'C', 'D', 'Em', 'Am', 'E', 'A']) { asked++; if (strumMatches(s, n)) passed++; }
    }
    expect(passed / asked).toBeLessThan(0.01);
  });
});
