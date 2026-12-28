// The second half of "which strings are ringing?": a very small neural network (about 3,000 numbers, trained on real
// guitar recordings, see bench/README.md) that looks at one candidate note at a time.
import { FEATURES, NOTE_COUNT, NOTE_LO, noteFeatures, noteSpectrum } from './noteFeatures';
import { LAYERS, WEIGHTS } from './noteWeights';

interface Layer { inputs: number; outputs: number; w: Float32Array; b: Float32Array } // w is stored output by output
let layers: Layer[] | null = null;

function load(): Layer[] {
  const v = Float32Array.from(WEIGHTS.split(' '), Number);
  let o = 0;
  return LAYERS.slice(1).map((outputs, i) => {
    const inputs = LAYERS[i], w = v.subarray(o, (o += inputs * outputs)), b = v.subarray(o, (o += outputs));
    return { inputs, outputs, w, b };
  });
}

export interface NoteReading {
  /** How likely each note is to be sounding (0..1), from MIDI NOTE_LO upwards. */
  p: Float32Array;
  /** How far the guitar is off concert pitch, in semitones. */
  tuning: number;
  rms: number;
}

/** Which notes are sounding in this piece of sound? Best with 0.2 to 0.5 s that starts just after a strum. */
export function readNotes(x: Float32Array, sampleRate: number): NoteReading {
  layers ??= load();
  const sp = noteSpectrum(x, sampleRate), p = new Float32Array(NOTE_COUNT), f = new Float32Array(FEATURES);
  for (let i = 0; i < NOTE_COUNT; i++) {
    noteFeatures(sp, NOTE_LO + i, f);
    let a: Float32Array = f;
    for (const [n, L] of layers.entries()) {
      const out = new Float32Array(L.outputs);
      for (let j = 0, k = 0; j < L.outputs; j++) {
        let s = L.b[j];
        for (let q = 0; q < L.inputs; q++) s += a[q] * L.w[k++];
        out[j] = n < layers.length - 1 ? Math.max(0, s) : 1 / (1 + Math.exp(-s));
      }
      a = out;
    }
    p[i] = a[0];
  }
  return { p, tuning: sp.tuning, rms: sp.rms };
}
