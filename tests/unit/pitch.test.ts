import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { detectPitch } from '../../src/audio/detect';
import { stringPitch } from '../../src/audio/tuner';

/** A plucked string with overtones, some of them stronger than the note itself. */
function string(hz: number, sr: number, noise = 0, fundamental = 1) {
  const x = new Float32Array(8192);
  let seed = 1;
  for (let i = 0; i < x.length; i++) {
    for (let k = 1; k <= 8; k++) x[i] += (0.2 / k) * (k === 1 ? fundamental : 1) * Math.sin((2 * Math.PI * hz * k * i) / sr + k);
    seed = (seed * 16807) % 2147483647;
    x[i] += noise * (seed / 1073741824 - 1);
  }
  return x;
}
const cents = (a: number, b: number) => 1200 * Math.log2(a / b);

describe('the tuner', () => {
  it('is within 2 cents on every note from low D to the 12th fret, also when the mic loses the bass', () => {
    for (const sr of [44100, 48000]) for (let m = 38; m <= 76; m++) for (const off of [-0.3, 0, 0.17]) for (const f of [1, 0.15]) {
      const hz = 440 * 2 ** ((m + off - 69) / 12), got = detectPitch(string(hz, sr, 0.01, f), sr);
      expect(got, `${m} at ${sr}`).not.toBeNull();
      expect(Math.abs(cents(got!, hz)), `${m} ${off} ${f} at ${sr}: ${got} for ${hz}`).toBeLessThan(2);
    }
  });
  it('stays quiet for silence and hiss', () => {
    expect(detectPitch(new Float32Array(8192), 48000)).toBeNull();
    let seed = 7;
    const hiss = new Float32Array(8192).map(() => { seed = (seed * 16807) % 2147483647; return 0.3 * (seed / 1073741824 - 1); });
    expect(detectPitch(hiss, 48000)).toBeNull();
  });
});

describe('tuning one string (recorded guitar notes)', () => {
  const RATE = 48000, OPEN = [40, 45, 50, 55, 59, 64], hz = (m: number) => 440 * 2 ** ((m - 69) / 12);
  const dir = path.join(import.meta.dirname, '../fixtures/sounds');
  const recorded = fs.readdirSync(dir).filter(f => f.startsWith('guitar')).map(f => {
    const b = fs.readFileSync(path.join(dir, f));
    return { midi: parseInt(f.slice(7)), x: Float32Array.from({ length: (b.length - 44) / 2 }, (_, i) => b.readInt16LE(44 + i * 2) / 32768) };
  });
  /** A quarter of a second of a string, a moment after it was plucked. */
  const ring = (midi: number, volume: number) => play(midi - off(midi), volume); // (the recordings aren't in tune with each other)
  const off = (midi: number) => { const heard = cents(stringPitch(play(midi, 0.3), RATE, hz(midi))!, hz(midi)); return heard / 100; };
  const play = (midi: number, volume: number) => {
    const r = recorded.reduce((a, b) => (Math.abs(b.midi - midi) < Math.abs(a.midi - midi) ? b : a)), step = (2 ** ((midi - r.midi) / 12) * 16000) / RATE;
    return Float32Array.from({ length: 8192 }, (_, i) => { const p = 1600 + i * step, k = Math.floor(p); return volume * (r.x[k] + (r.x[k + 1] - r.x[k]) * (p - k)); });
  };
  const add = (...parts: Float32Array[]) => parts[0].map((_, i) => parts.reduce((s, p) => s + p[i], 0));
  const hum = Float32Array.from({ length: 8192 }, (_, i) => 0.012 * Math.sin((2 * Math.PI * 60 * i) / RATE) + 0.008 * Math.sin((2 * Math.PI * 120 * i) / RATE));

  it('follows the string while the others hum along and the room buzzes', () => {
    OPEN.forEach((m, i) => {
      const alone = stringPitch(ring(m, 0.3), RATE, hz(m))!;
      expect(alone, `string ${i}`).not.toBeNull();
      const others = OPEN.filter(o => o !== m).map(o => ring(o, 0.03));
      for (const [what, x] of [['others', add(ring(m, 0.3), ...others)], ['hum', add(ring(m, 0.3), hum)]] as const) {
        const got = stringPitch(x, RATE, hz(m));
        expect(got, `string ${i} with ${what}`).not.toBeNull();
        expect(Math.abs(cents(got!, alone)), `string ${i} with ${what}: ${got} for ${alone}`).toBeLessThan(6);
      }
    });
  });
  it('stays put while a string rings (the screen shows the middle one of several readings, so one odd moment is fine)', () => {
    for (const { midi, x } of recorded) {
      const seen = [800, 1600, 2400, 3200, 4000, 5000].map(from => stringPitch(Float32Array.from({ length: 8192 }, (_, i) => { const p = from + i / 3, k = Math.floor(p); return 0.3 * (x[k] + (x[k + 1] - x[k]) * (p - k)); }), RATE, hz(midi))).filter(p => p !== null).sort((a, b) => a - b);
      expect(seen.length, `${midi}`).toBeGreaterThan(3);
      const mid = seen[seen.length >> 1];
      expect(seen.filter(p => Math.abs(cents(p, mid)) > 8).length, `${midi}: ${seen}`).toBeLessThan(2);
    }
  });
  it('shows how far out it is, both ways', () => {
    for (const m of OPEN) {
      const at = cents(stringPitch(ring(m, 0.3), RATE, hz(m))!, hz(m));
      for (const off of [-0.8, -0.3, 0.3, 0.8]) expect(cents(stringPitch(ring(m, 0.3), RATE, hz(m - off))!, hz(m - off)) - at, `${m} ${off}`).toBeCloseTo(off * 100, -1);
    }
  });
  it('does not take another string for this one', () => {
    for (const m of OPEN) for (const o of OPEN) if (o !== m) {
      const got = stringPitch(ring(o, 0.3), RATE, hz(m));
      if (got) expect(Math.abs(cents(got, hz(m))), `${o} plucked, waiting for ${m}`).toBeGreaterThan(250);
    }
  });
});
