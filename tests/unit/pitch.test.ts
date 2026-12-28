import { describe, expect, it } from 'vitest';
import { detectPitch } from '../../src/audio/detect';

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
