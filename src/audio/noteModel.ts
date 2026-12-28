// The second half of "which strings are ringing?": a very small neural network (about 9,000 numbers, trained on real
// guitar recordings, see bench/README.md) that looks at one candidate note at a time.
import { FEATURES, NOTE_COUNT, NOTE_LO, noteFeatures, noteSpectrum } from './noteFeatures';
import { LAYERS, SCALES, WEIGHTS } from './noteWeights';

interface Layer { inputs: number; outputs: number; w: Float32Array; b: Float32Array; out: Float32Array }
let layers: Layer[] | null = null;

function load(): Layer[] {
  const text = atob(WEIGHTS), bytes = Uint8Array.from(text, c => c.charCodeAt(0)), view = new DataView(bytes.buffer);
  let o = 0;
  const take = (n: number, scale: number) => { const a = new Float32Array(n); for (let i = 0; i < n; i++, o += 2) a[i] = view.getInt16(o, true) / scale; return a; };
  return SCALES.map((scale, i) => {
    const inputs = LAYERS[i], outputs = LAYERS[i + 1];
    return { inputs, outputs, w: take(inputs * outputs, scale), b: take(outputs, scale), out: new Float32Array(outputs) };
  });
}

export interface NoteReading {
  /** How likely each note is to be sounding (0..1), from MIDI NOTE_LO upwards. */
  p: Float32Array;
  /** How far the guitar is off concert pitch, in semitones. */
  tuning: number;
  rms: number;
}

/** Which notes are sounding in this piece of sound? Best with 0.2 to 0.45 s that starts just after a strum. */
export function readNotes(x: Float32Array, sampleRate: number): NoteReading {
  layers ??= load();
  const sp = noteSpectrum(x, sampleRate), p = new Float32Array(NOTE_COUNT), f = new Float32Array(FEATURES);
  for (let i = 0; i < NOTE_COUNT; i++) {
    noteFeatures(sp, NOTE_LO + i, f);
    let a: Float32Array = f, last = 0;
    for (const L of layers) {
      const { w, b, inputs, outputs, out } = L;
      for (let j = 0, k = 0; j < outputs; j++) {
        let s = b[j], s1 = 0, s2 = 0, s3 = 0, q = 0; // (four sums side by side: about twice as fast)
        for (; q + 3 < inputs; q += 4, k += 4) { s += a[q] * w[k]; s1 += a[q + 1] * w[k + 1]; s2 += a[q + 2] * w[k + 2]; s3 += a[q + 3] * w[k + 3]; }
        for (; q < inputs; q++) s += a[q] * w[k++];
        s += s1 + s2 + s3;
        last = s;
        out[j] = s > 0 ? s : 0;
      }
      a = out;
    }
    p[i] = 1 / (1 + Math.exp(-last));
  }
  return { p, tuning: sp.tuning, rms: sp.rms };
}
