// The backing band: drums, bass, piano, strings and a steel-guitar swell, playing the song's chords in a
// groove that fits its style, so playing along feels like playing with the record (minus your guitar part).
// Bass, piano, strings and steel use recorded instrument samples (FluidR3 GM soundfont, CC BY 3.0, see the
// README); the drums are synthesised.
import { getCapo, getCtx, getMaster } from './engine';
import { getChord, chordMidiNotes } from '../music/chords';
import { swingOf } from '../music/strums';

export type BandStyle = 'pop' | 'ballad' | 'train' | 'waltz' | 'shuffle' | 'rock' | 'folk';

export interface BandPart {
  style: BandStyle;
  chords: { beat: number; chord: string }[]; // the chord from each beat on, in order
}

/** Which groove suits a song. */
export function bandStyle(strum: string, genre: string, bpm: number, beatsPerBar: number): BandStyle {
  if (beatsPerBar === 3 || strum === 'waltz' || strum === 'countrywaltz') return 'waltz';
  if (strum === 'country' || strum === 'country2') return 'train';
  if (strum === 'shuffle') return 'shuffle';
  if (strum === 'rock') return 'rock';
  if (genre === 'folk' || genre === 'practice') return 'folk';
  return bpm < 84 ? 'ballad' : 'pop';
}

export const STYLE_LABEL: Record<BandStyle, string> = {
  pop: 'country-pop band', ballad: 'slow ballad band', train: 'country train beat', waltz: 'country waltz',
  shuffle: 'shuffle', rock: 'rock band', folk: 'stomp-and-clap folk',
};

// ---------------- samples ----------------
const NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const SAMPLES: Record<string, number[]> = {
  bass: [27, 30, 33, 36, 39, 42, 45, 48, 51],
  piano: [48, 51, 54, 57, 60, 63, 66, 69, 72, 75, 78],
  strings: [48, 51, 54, 57, 60, 63, 66, 69, 72],
  steel: [57, 60, 63, 66, 69, 72, 75, 78, 81],
};
type Inst = keyof typeof SAMPLES;
// The recordings are quiet; this evens them out against the drums (measured by recording each instrument on its own)
const LEVEL: Record<Inst, number> = { bass: 5.5, piano: 10, strings: 6, steel: 10 };
const buffers: Partial<Record<Inst, Map<number, AudioBuffer>>> = {};
let loading: Promise<boolean> | null = null;

/** Fetch and decode the band's samples (about 0.9 MB, saved for offline use after the first time). */
export function loadBand(): Promise<boolean> {
  if (!loading) {
    const ac = getCtx();
    loading = Promise.all((Object.keys(SAMPLES) as Inst[]).map(async inst => {
      const map = new Map<number, AudioBuffer>();
      await Promise.all(SAMPLES[inst].map(async m => {
        const url = new URL(`band/${inst}/${NAMES[m % 12]}${Math.floor(m / 12) - 1}.mp3`, document.baseURI);
        const res = await fetch(url);
        if (!res.ok) throw new Error('sample ' + url);
        map.set(m, await ac.decodeAudioData(await res.arrayBuffer()));
      }));
      buffers[inst] = map;
    })).then(() => true, () => { loading = null; return false; });
  }
  return loading;
}
export const bandLoaded = () => !!buffers.steel;

// ---------------- mixing desk: band bus → compressor → master, with a little room reverb ----------------
let bus: GainNode | null = null, verb: GainNode | null = null;
function busses() {
  const ac = getCtx();
  if (!bus || !verb) {
    bus = ac.createGain(); bus.gain.value = volume;
    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -16; comp.ratio.value = 3; comp.attack.value = 0.01; comp.release.value = 0.2;
    bus.connect(comp).connect(getMaster());
    const conv = ac.createConvolver();
    const len = Math.floor(ac.sampleRate * 1.8), ir = ac.createBuffer(2, len, ac.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3) * (i < 200 ? i / 200 : 1);
    }
    conv.buffer = ir;
    verb = ac.createGain(); verb.gain.value = 0.22;
    verb.connect(conv).connect(comp);
  }
  return { bus, verb };
}
let volume = 1;
/** Band loudness, 0..1 (the drums and everything). */
export function setBandVolume(v: number) { volume = v; if (bus) bus.gain.setTargetAtTime(v, getCtx().currentTime, 0.05); }
export const getBandVolume = () => volume;

interface PlayOpts { attack?: number; release?: number; bendFrom?: number; pan?: number; wet?: number }
// tests: play one instrument on its own
const solo = () => (import.meta.env.DEV ? (window as unknown as { __bandSolo?: string }).__bandSolo : undefined);

function sample(inst: Inst, midi: number, when: number, dur: number, vol: number, o: PlayOpts = {}) {
  if (solo() && solo() !== inst) return;
  const map = buffers[inst];
  if (!map) return;
  const ac = getCtx();
  let best = 0, bd = Infinity;
  for (const m of map.keys()) { const d = Math.abs(m - midi); if (d < bd) { bd = d; best = m; } }
  const src = ac.createBufferSource();
  src.buffer = map.get(best)!;
  const rate = Math.pow(2, (midi - best) / 12);
  if (o.bendFrom) {
    src.playbackRate.setValueAtTime(rate * Math.pow(2, o.bendFrom / 12), when);
    src.playbackRate.linearRampToValueAtTime(rate, when + 0.18);
  } else src.playbackRate.value = rate;
  const g = ac.createGain();
  vol *= LEVEL[inst];
  const a = o.attack ?? 0.005, r = o.release ?? 0.12;
  g.gain.setValueAtTime(0.0001, when);
  g.gain.linearRampToValueAtTime(vol, when + a);
  g.gain.setValueAtTime(vol, when + Math.max(a, dur));
  g.gain.exponentialRampToValueAtTime(0.0001, when + Math.max(a, dur) + r);
  const { bus: b, verb: v } = busses();
  let node: AudioNode = g;
  if (o.pan) { const p = ac.createStereoPanner(); p.pan.value = o.pan; g.connect(p); node = p; }
  src.connect(g);
  node.connect(b);
  if (o.wet) { const w = ac.createGain(); w.gain.value = o.wet; node.connect(w).connect(v); }
  src.start(when);
  src.stop(when + Math.max(a, dur) + r + 0.05);
}

// ---------------- drum kit (synthesised) ----------------
let noiseBuf: AudioBuffer | null = null;
function noise() {
  const ac = getCtx();
  if (!noiseBuf) {
    noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return noiseBuf;
}
function noiseHit(when: number, vol: number, len: number, type: BiquadFilterType, freq: number, q = 0.7, attack = 0.001, pan = 0) {
  const ac = getCtx(), { bus: b, verb: v } = busses();
  const src = ac.createBufferSource(); src.buffer = noise();
  const f = ac.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, when);
  g.gain.exponentialRampToValueAtTime(vol, when + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, when + attack + len);
  const p = ac.createStereoPanner(); p.pan.value = pan;
  src.connect(f).connect(g).connect(p);
  p.connect(b);
  const w = ac.createGain(); w.gain.value = 0.25; p.connect(w).connect(v);
  src.start(when, Math.random() * 1.5); src.stop(when + attack + len + 0.02);
}
function tone(when: number, vol: number, len: number, f0: number, f1: number, sweep: number, type: OscillatorType = 'sine') {
  const ac = getCtx(), { bus: b } = busses();
  const o = ac.createOscillator(); o.type = type;
  o.frequency.setValueAtTime(f0, when); o.frequency.exponentialRampToValueAtTime(f1, when + sweep);
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, when); g.gain.exponentialRampToValueAtTime(vol, when + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0001, when + len);
  o.connect(g).connect(b); o.start(when); o.stop(when + len + 0.02);
}
// cymbals: a cluster of square waves at odd ratios (the classic metallic recipe), high-passed
function metal(when: number, vol: number, len: number, hp: number, pan = 0) {
  const ac = getCtx(), { bus: b, verb: v } = busses();
  const f = ac.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = hp;
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, when); g.gain.exponentialRampToValueAtTime(vol, when + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0001, when + len);
  const p = ac.createStereoPanner(); p.pan.value = pan;
  f.connect(g).connect(p); p.connect(b);
  const w = ac.createGain(); w.gain.value = 0.3; p.connect(w).connect(v);
  for (const r of [2, 3, 4.16, 5.43, 6.79, 8.21]) {
    const o = ac.createOscillator(); o.type = 'square'; o.frequency.value = 40 * r * 4.3;
    o.connect(f); o.start(when); o.stop(when + len + 0.02);
  }
}
type Hit = 'kick' | 'snare' | 'rim' | 'brush' | 'hat' | 'openhat' | 'ride' | 'crash' | 'clap' | 'shaker' | 'tomHi' | 'tomMid' | 'tomLo' | 'stick';
function hit(kind: Hit, when: number, v: number) {
  if (solo() && solo() !== 'drums' && solo() !== kind) return;
  v *= 0.6 * (0.85 + Math.random() * 0.3); // (a human drummer never hits twice the same)
  switch (kind) {
    case 'kick': tone(when, v * 1.3, 0.38, 130, 45, 0.09); noiseHit(when, v * 0.12, 0.01, 'lowpass', 3000); break;
    case 'snare': tone(when, v * 0.8, 0.12, 230, 170, 0.05, 'triangle'); noiseHit(when, v * 1.1, 0.17, 'bandpass', 2200, 0.6); break;
    case 'rim': tone(when, v * 0.5, 0.04, 1700, 1600, 0.02, 'triangle'); noiseHit(when, v * 0.4, 0.03, 'bandpass', 2500, 2); break;
    case 'brush': noiseHit(when, v * 0.45, 0.12, 'bandpass', 3500, 0.5, 0.02); break;
    case 'hat': metal(when, v * 0.35, 0.05, 7500, 0.3); break;
    case 'openhat': metal(when, v * 0.3, 0.35, 7000, 0.3); break;
    case 'ride': metal(when, v * 0.22, 0.7, 5000, -0.3); break;
    case 'crash': metal(when, v * 0.25, 1.6, 4000, -0.4); noiseHit(when, v * 0.6, 1.4, 'highpass', 5000, 0.7, 0.001, -0.4); break;
    case 'clap': for (let i = 0; i < 3; i++) noiseHit(when + i * 0.011, v * 0.4, i === 2 ? 0.12 : 0.012, 'bandpass', 1300, 1.2); break;
    case 'shaker': noiseHit(when, v * 0.35, 0.05, 'bandpass', 6500, 1, 0.012, 0.25); break;
    case 'tomHi': tone(when, v, 0.3, 240, 160, 0.2); break;
    case 'tomMid': tone(when, v, 0.35, 180, 115, 0.25); break;
    case 'tomLo': tone(when, v, 0.45, 130, 80, 0.3); break;
    case 'stick': tone(when, v * 0.5, 0.05, 1050, 1000, 0.03, 'triangle'); noiseHit(when, v * 0.2, 0.02, 'bandpass', 1200, 3); break;
  }
}

/** One count-in click ("1, 2, 3, 4" on the drummer's sticks). */
export function countInStick(when: number) { busses(); hit('stick', when, 0.9); }

/** A loud kick + snare, to test whether the mic can hear the band (see game/bleed.ts). */
export function probeHit(when: number) { busses(); hit('kick', when, 1); hit('snare', when, 1); }

// ---------------- the arrangement ----------------
const ROOT: Record<string, number> = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };
function chordInfo(name: string) {
  const m = name.match(/^([A-G][#b]?)(m(?!aj))?/);
  const root = m ? ROOT[m[1]] : 0, minor = !!(m && m[2]);
  const ch = getChord(name);
  // the shape's notes (as pitch classes) if we know it, else a plain triad
  const pcs = ch ? [...new Set(chordMidiNotes(ch).map(x => x % 12))] : [root, (root + (minor ? 3 : 4)) % 12, (root + 7) % 12];
  return { root, minor, pcs };
}
/** A note of pitch class pc, at or just above midi `lo`. */
const near = (pc: number, lo: number) => lo + ((pc - lo) % 12 + 12) % 12;

/** How full the band plays in a section: 0.5 intro/outro, 1 verse, 1.5 bridge/pre-chorus, 2 chorus. */
function energy(section: string, only: boolean): number {
  if (only) return 1.5;
  if (/pre-?chorus/i.test(section)) return 1.5;
  if (/chorus|refrain|hook/i.test(section)) return 2;
  if (/bridge|solo|instrumental|break/i.test(section)) return 1.5;
  if (/intro|outro|tag|interlude|ending/i.test(section)) return 0.5;
  return 1;
}

export interface BandCtx {
  beatsPerBar: number;
  totalBeats: number;
  beatSec: number; // seconds per beat
  sections: { beat: number; name: string }[];
  part: BandPart;
  guitarAlso: boolean; // the app is strumming your part too (watch-and-listen mode): leave the band's piano a bit quieter
}

/**
 * Play one sixteenth-note step of the band. `step` counts 16ths from the first beat of the song;
 * `when` is the audio time of that step.
 */
export function bandStep(c: BandCtx, step: number, when: number) {
  if (!bandLoaded()) return;
  const bpb = c.beatsPerBar, perBar = bpb * 4;
  const beat = step / 4, pos = step % perBar, bar = Math.floor(step / perBar);
  if (beat >= c.totalBeats) return;
  const style = c.part.style;
  const sx = c.beatSec / 4;
  const k = getCapo();
  // where we are in the song
  const secIdx = c.sections.reduce((acc, s, i) => (s.beat <= beat ? i : acc), 0);
  const sec = c.sections[secIdx];
  const nextSec = c.sections[secIdx + 1];
  const lvl = energy(sec?.name ?? '', c.sections.length <= 1);
  const secStart = sec ? Math.abs(beat - sec.beat) < 1e-6 : beat === 0;
  const secEnd = nextSec ? nextSec.beat : c.totalBeats;
  const lastBarOfSec = beat >= secEnd - bpb && secEnd < c.totalBeats; // fill into the next part
  const chordAt = (b: number) => { let cur = c.part.chords[0]?.chord; for (const x of c.part.chords) { if (x.beat <= b + 1e-6) cur = x.chord; else break; } return cur; };
  const name = chordAt(beat);
  const nextName = chordAt(Math.floor(beat / bpb) * bpb + bpb);
  const chordStart = c.part.chords.some(x => Math.abs(x.beat - beat) < 1e-6);
  const info = name ? chordInfo(name) : null;
  // swing: the off-beat eighth comes late in a shuffle
  const swing = style === 'shuffle' && pos % 4 === 2 ? c.beatSec * swingOf('shuffle') : 0;
  const t = when + swing + (Math.random() - 0.5) * 0.006;

  // ---- drums ----
  const onBeat = pos % 4 === 0, b = Math.floor(pos / 4); // beat in bar
  const eighth = pos % 2 === 0;
  if (secStart && lvl >= 1 && beat > 0) hit('crash', t, 0.9);
  if (beat === 0 && lvl >= 1) hit('crash', t, 0.7);
  const fillNow = lastBarOfSec && b >= bpb - 1 && lvl >= 0.5;
  if (fillNow) {
    // a simple fill on the last beat: snare and toms on the 16ths
    const f = pos % 4;
    hit(f === 0 ? 'snare' : f === 1 ? 'tomHi' : f === 2 ? 'tomMid' : 'tomLo', t, 0.55 + f * 0.08);
    if (f === 0) hit('kick', t, 0.8);
  } else if (style === 'folk') {
    if (onBeat && (b === 0 || b === 2)) hit('kick', t, 0.9);
    if (onBeat && (b === 1 || b === 3)) hit(lvl >= 1.5 ? 'clap' : 'rim', t, 0.8);
    if (eighth && lvl >= 1) hit('shaker', t, onBeat ? 0.8 : 0.5);
    if (!eighth && lvl >= 2) hit('shaker', t, 0.3);
  } else if (style === 'waltz') {
    if (pos === 0) hit('kick', t, 1);
    if (onBeat && b > 0) hit(lvl >= 1.5 ? 'snare' : 'brush', t, lvl >= 1.5 ? 0.55 : 0.9);
    if (eighth) hit(lvl >= 2 ? 'ride' : 'hat', t, onBeat ? 0.8 : 0.5);
  } else if (style === 'train') {
    // the train beat: kick on 1 and 3, snare on 2 and 4, brushed sixteenths in between
    if (onBeat && (b === 0 || b === 2)) hit('kick', t, 1);
    if (onBeat && (b === 1 || b === 3)) hit('snare', t, lvl >= 1.5 ? 0.8 : 0.6);
    else hit('brush', t, pos % 4 === 2 ? 0.9 : 0.55);
    if (eighth && lvl >= 1.5) hit('hat', t, 0.6);
  } else if (style === 'ballad') {
    // half-time: kick on 1, snare (or cross-stick in the verse) on 3
    if (pos === 0 || (lvl >= 1.5 && pos === 10)) hit('kick', t, 1);
    if (pos === 8) hit(lvl >= 1.5 ? 'snare' : 'rim', t, 0.8);
    if (eighth && lvl >= 1) hit(lvl >= 2 ? 'ride' : 'hat', t, onBeat ? 0.8 : 0.5);
  } else {
    // pop, rock, shuffle: kick on 1 and 3 (and the "and" of 3 when it's busy), snare on 2 and 4
    if (onBeat && (b === 0 || b === 2)) hit('kick', t, 1);
    if (pos === 10 && (lvl >= 1.5 || style === 'rock')) hit('kick', t, 0.8);
    if (onBeat && (b === 1 || b === 3)) hit(lvl >= 1 ? 'snare' : 'rim', t, 0.85);
    if (style === 'shuffle') { if (eighth) hit('ride', t, onBeat ? 0.8 : 0.55); }
    else if (eighth) hit(lvl >= 2 && style === 'rock' ? 'openhat' : 'hat', t, onBeat ? 0.8 : 0.5);
    else if (lvl >= 2 && style === 'pop') hit('hat', t, 0.3);
  }

  if (!info) return;
  const shift = k; // the band plays in the key you hear (with a capo, a G shape sounds higher)
  const root = info.root + shift;
  const fifth = root + 7;
  const nextInfo = nextName ? chordInfo(nextName) : null;
  const changing = !!nextInfo && nextName !== name;
  const bassNote = (pc: number) => near(pc, 28); // E1..D#2
  const bv = 0.75;

  // ---- bass ----
  if (style === 'train' || style === 'waltz') {
    // boom-chick: root on 1, the fifth on 3 (or on the next bar's 1 in a waltz); walk up into a new chord
    if (pos === 0) sample('bass', bassNote(bar % 2 && style === 'waltz' ? fifth : root), t, c.beatSec * 0.9, bv);
    if (style === 'train' && pos === 8) {
      if (changing && lvl >= 1) {
        const target = bassNote(nextInfo!.root + shift);
        sample('bass', target - 3 < 28 ? target + 9 : target - 3, t, c.beatSec * 0.9, bv * 0.9);
      } else sample('bass', bassNote(fifth) - (bassNote(fifth) > 38 ? 12 : 0), t, c.beatSec * 0.9, bv);
    }
    if (style === 'train' && pos === 12 && changing && lvl >= 1) {
      const target = bassNote(nextInfo!.root + shift);
      sample('bass', target - 1 < 28 ? target + 11 : target - 1, t, c.beatSec * 0.9, bv * 0.9);
    }
  } else if (style === 'shuffle') {
    // a walking boogie: root, third, fifth, sixth
    if (onBeat) {
      const walk = [0, info.minor ? 3 : 4, 7, 9][b % 4];
      sample('bass', bassNote(root) + walk, t, c.beatSec * 0.8, bv);
    }
  } else {
    // pop / rock / ballad / folk: root on 1, again on the "and" of 2 when it's busy, fifth or approach on 4
    const len = style === 'rock' ? sx * 1.8 : style === 'ballad' ? c.beatSec * 1.8 : c.beatSec * 1.4;
    if (style === 'rock' && lvl >= 1.5 && eighth) sample('bass', bassNote(root), t, len, bv * (onBeat ? 1 : 0.85));
    else if (pos === 0) sample('bass', bassNote(root), t, style === 'ballad' ? c.beatSec * 2.5 : len, bv);
    else if (pos === 6 && lvl >= 1 && style !== 'ballad') sample('bass', bassNote(root), t, sx * 1.6, bv * 0.8);
    else if (pos === 8) sample('bass', style === 'ballad' ? bassNote(root) : bassNote(fifth) - (bassNote(fifth) > 38 ? 12 : 0), t, len, bv * 0.9);
    else if (pos === 14 && changing && lvl >= 1) {
      const target = bassNote(nextInfo!.root + shift);
      sample('bass', target - 1 < 28 ? target + 11 : target - 1, t, sx * 1.5, bv * 0.7);
    }
  }

  // ---- piano ----
  const pv = (c.guitarAlso ? 0.25 : 0.38) * (lvl >= 2 ? 1 : 0.8);
  const voicing = (lo: number) => [...new Set(info.pcs.map(pc => near(pc + shift, lo)))].sort((a, b2) => a - b2);
  if (lvl >= 0.5) {
    if (style === 'train' || style === 'shuffle') {
      // honky-tonk "chick" on 2 and 4
      if (onBeat && (b === 1 || b === 3) && lvl >= 1) voicing(55).forEach((m, i) => sample('piano', m, t + i * 0.004, c.beatSec * 0.35, pv * 0.8, { release: 0.08, pan: 0.25, wet: 0.2 }));
    } else if (style === 'waltz') {
      if (onBeat && b > 0 && lvl >= 1) voicing(55).forEach(m => sample('piano', m, t, c.beatSec * 0.5, pv * 0.7, { release: 0.1, pan: 0.25, wet: 0.2 }));
      if (pos === 0) sample('piano', near(root, 48), t, c.beatSec, pv * 0.8, { pan: 0.25, wet: 0.2 });
    } else {
      // pop/ballad/folk/rock: a chord at each change (and on beat 3 in a chorus), with a little arpeggio in a ballad
      if (chordStart || pos === 0) voicing(55).forEach((m, i) => sample('piano', m, t + (style === 'ballad' ? i * 0.02 : 0), c.beatSec * bpb * 0.95, pv, { release: 0.4, pan: 0.2, wet: 0.35 }));
      else if (pos === 8 && lvl >= 2 && style !== 'ballad') voicing(55).forEach(m => sample('piano', m, t, c.beatSec * 1.8, pv * 0.6, { release: 0.3, pan: 0.2, wet: 0.35 }));
      if (style === 'ballad' && lvl >= 1 && (pos === 6 || pos === 10 || pos === 14)) {
        const v2 = voicing(64);
        sample('piano', v2[(pos / 4 | 0) % v2.length], t, c.beatSec, pv * 0.45, { release: 0.3, pan: 0.2, wet: 0.4 });
      }
    }
  }

  // ---- strings pad (choruses, and the whole song in a ballad) ----
  if ((lvl >= 2 || (style === 'ballad' && lvl >= 1.5)) && pos === 0 && style !== 'rock' && style !== 'shuffle') {
    const len = c.beatSec * bpb;
    voicing(57).slice(0, 3).forEach(m => sample('strings', m, t, len * 0.9, 0.16, { attack: Math.min(0.5, len * 0.3), release: 0.5, pan: -0.25, wet: 0.5 }));
  }

  // ---- steel-guitar swell on a chord change (country sound) ----
  if ((style === 'train' || style === 'waltz' || style === 'ballad' || style === 'pop') && chordStart && lvl >= 1 && bar % 2 === 0) {
    const top = voicing(67).slice(-2);
    top.forEach((m, i) => sample('steel', m, t + 0.02 + i * 0.01, c.beatSec * Math.min(bpb, 3), 0.14, { attack: 0.25, release: 0.6, bendFrom: i === 0 ? -1 : 0, pan: -0.35, wet: 0.6 }));
  }
}

/** The big last chord, after the final bar. */
export function bandFinale(c: BandCtx, when: number) {
  if (!bandLoaded()) return;
  const last = c.part.chords[c.part.chords.length - 1]?.chord;
  hit('crash', when, 1); hit('kick', when, 1);
  if (!last) return;
  const info = chordInfo(last), shift = getCapo();
  const len = c.beatSec * c.beatsPerBar * 1.5;
  sample('bass', near(info.root + shift, 28), when, len, 0.8, { release: 0.8 });
  info.pcs.forEach(pc => sample('piano', near(pc + shift, 55), when, len, 0.35, { release: 1, wet: 0.4 }));
  if (c.part.style !== 'rock') info.pcs.slice(0, 3).forEach(pc => sample('strings', near(pc + shift, 57), when, len, 0.15, { attack: 0.3, release: 1, wet: 0.5 }));
}
