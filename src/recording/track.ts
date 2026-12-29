// Plays a recording bent to the game's beat: every beat of the recording lands exactly on the game's, at any speed,
// and the pitch stays the same. (WSOLA: the sound is copied in short overlapping pieces, each taken from the spot
// near where we should be that best continues the piece before.)
import { getCtx, getMaster } from '../audio/engine';
import { getBandVolume } from '../audio/band';

const HOP = 1024;
const fade = Float32Array.from({ length: HOP }, (_, i) => 0.5 - 0.5 * Math.cos((Math.PI * (i + 0.5)) / HOP));

/** The stretching itself, without any Web Audio: feed it "from here to there in the recording, over this many samples". */
export class Stretcher {
  private at = 0; // where the last piece came from
  private tail: Float32Array[] | null = null;
  made = 0; // samples made so far
  private src: Float32Array[];
  private rate: number;
  constructor(src: Float32Array[], rate: number) { this.src = src; this.rate = rate; }

  /** The next stretch of sound: from second `a` to `b` of the recording, ending at output sample `until` (or a little after). */
  make(a: number, b: number, until: number): Float32Array[] {
    const from = this.made, span = Math.max(1, until - from), count = Math.max(0, Math.ceil((until - from) / HOP));
    const out = this.src.map(() => new Float32Array(count * HOP));
    for (let f = 0; f < count; f++) {
      const want = Math.round((a + ((b - a) * (f * HOP)) / span) * this.rate), natural = this.at + HOP;
      let pos = want;
      if (this.tail) pos = Math.abs(want - natural) < this.rate * 0.008 ? natural : this.best(want, natural);
      this.src.forEach((ch, c) => {
        const o = out[c], t = this.tail?.[c];
        for (let i = 0; i < HOP; i++) o[f * HOP + i] = (ch[pos + i] ?? 0) * fade[i] + (t ? t[i] : 0);
      });
      this.tail = this.src.map(ch => { const t = new Float32Array(HOP); for (let i = 0; i < HOP; i++) t[i] = (ch[pos + HOP + i] ?? 0) * fade[HOP - 1 - i]; return t; });
      this.at = pos;
    }
    this.made = from + count * HOP;
    return out;
  }

  /** Near `want`, the spot that sounds most like what would have come next. */
  private best(want: number, natural: number): number {
    const x = this.src[0], reach = Math.round(this.rate * 0.012);
    const like = (p: number, step: number) => {
      let xy = 0, xx = 1e-9;
      for (let i = 0; i < HOP; i += step) { const u = x[p + i] ?? 0, v = x[natural + i] ?? 0; xy += u * v; xx += u * u; }
      return xy / Math.sqrt(xx);
    };
    let best = want, top = -Infinity;
    for (let p = want - reach; p <= want + reach; p += 6) { const v = like(p, 6); if (v > top) { top = v; best = p; } }
    const mid = best;
    top = -Infinity;
    for (let p = mid - 5; p <= mid + 5; p++) { const v = like(p, 2); if (v > top) { top = v; best = p; } }
    return best;
  }
}

/** The same sound, `semitones` higher or lower (it also gets shorter or longer; the stretcher makes up for that). */
function repitch(x: Float32Array, ratio: number): Float32Array {
  const y = new Float32Array(Math.floor(x.length / ratio));
  for (let i = 0; i < y.length; i++) {
    const p = i * ratio, k = p | 0, t = p - k, a = x[k - 1] ?? 0, b = x[k], c = x[k + 1] ?? 0, d = x[k + 2] ?? 0;
    y[i] = b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
  }
  return y;
}

export class Track {
  private src: Float32Array[];
  private rate: number;
  private ratio: number;
  private gain: number;
  private beats: number[];
  private bus: GainNode | null = null;
  private line: Stretcher | null = null;
  private began = 0;
  private playing = new Set<AudioBufferSourceNode>();

  constructor(buf: AudioBuffer, beats: number[], semitones: number) {
    this.rate = buf.sampleRate; this.beats = beats; this.ratio = Math.pow(2, semitones / 12);
    const chs = Array.from({ length: Math.min(2, buf.numberOfChannels) }, (_, i) => buf.getChannelData(i));
    this.src = semitones ? chs.map(c => repitch(c, this.ratio)) : chs;
    let e = 0, n = 0;
    for (let i = 0; i < this.src[0].length; i += 37) { e += this.src[0][i] ** 2; n++; }
    this.gain = Math.min(4, 0.11 / Math.max(0.005, Math.sqrt(e / Math.max(1, n)))); // about as loud as the band
  }

  private timeOf(beat: number): number {
    const b = this.beats, i = Math.max(0, Math.min(b.length - 2, Math.floor(beat)));
    return (b[i] + (beat - i) * (b[i + 1] - b[i])) / this.ratio;
  }

  setVolume(v: number) { this.bus?.gain.setTargetAtTime(v * this.gain, getCtx().currentTime, 0.05); }

  /** Play from one beat of the recording to another, starting at `when` and lasting `dur` seconds. */
  play(from: number, to: number, when: number, dur: number) {
    const ac = getCtx();
    if (!this.bus) { this.bus = ac.createGain(); this.bus.gain.value = getBandVolume() * this.gain; this.bus.connect(getMaster()); }
    // the first piece, or the page was frozen for a while: start afresh
    if (!this.line || when - (this.began + this.line.made / this.rate) > 0.05) { this.line = new Stretcher(this.src, this.rate); this.began = when; }
    const at = this.line.made, made = this.line.make(this.timeOf(from), this.timeOf(to), Math.round((when + dur - this.began) * this.rate));
    if (!made[0].length) return;
    const buf = ac.createBuffer(made.length, made[0].length, this.rate), node = ac.createBufferSource();
    made.forEach((m, c) => buf.getChannelData(c).set(m));
    node.buffer = buf;
    node.connect(this.bus);
    const start = this.began + at / this.rate, late = Math.max(0, ac.currentTime - start);
    node.start(start + late, late);
    this.playing.add(node);
    node.onended = () => this.playing.delete(node);
  }

  stop() {
    for (const n of this.playing) { n.onended = null; try { n.stop(); } catch { /* it never started */ } }
    this.playing.clear();
    this.line = null;
    this.bus?.disconnect(); this.bus = null;
  }
}
