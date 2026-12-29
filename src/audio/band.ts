// The backing band: drums, bass, guitars, piano, organ, strings, banjo and fiddle, playing the song's chords in a
// groove that fits its style, so playing along feels like playing with a real band (minus your guitar part).
// Everything is played from recordings: the drum kit is Virtuosity Drums (CC0), the rest the FluidR3 GM soundfont
// (CC BY 3.0). See the README.
import { getCapo, getCtx, getMaster } from './engine';
import { getChord, chordMidiNotes } from '../music/chords';
import { swingOf } from '../music/strums';

export type BandStyle = 'pop' | 'ballad' | 'train' | 'waltz' | 'shuffle' | 'rock' | 'folk';

export interface BandPart {
  style: BandStyle;
  chords: { beat: number; chord: string }[]; // the chord from each beat on, in order
  double?: boolean; // a slow count with quick sixteenths on top (many country records)
  riff?: { beat: number; beats: number; midi: number }[]; // a rock riff: the bass plays it with you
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
  electric: [45, 48, 51, 54, 57, 60, 63, 66, 69, 72, 75, 78], // clean; slides and swells make it a pedal steel
  overdrive: [42, 45, 48, 51, 54, 57, 60, 63],
  banjo: [57, 60, 63, 66, 69, 72, 75, 78, 81],
  fiddle: [57, 60, 63, 66, 69, 72, 75, 78, 81],
  organ: [48, 51, 54, 57, 60, 63, 66, 69, 72],
};
type Inst = keyof typeof SAMPLES;
// Which instruments each style brings along (only those are downloaded)
const LINEUP: Record<BandStyle, Inst[]> = {
  pop: ['bass', 'piano', 'electric', 'overdrive', 'organ', 'strings'],
  ballad: ['bass', 'piano', 'electric', 'organ', 'strings'],
  train: ['bass', 'piano', 'electric', 'banjo', 'fiddle'],
  waltz: ['bass', 'piano', 'electric', 'fiddle', 'strings'],
  shuffle: ['bass', 'piano', 'electric', 'organ'],
  rock: ['bass', 'electric', 'overdrive', 'organ'],
  folk: ['bass', 'piano', 'electric', 'banjo', 'fiddle'],
};
interface Rec { buf: AudioBuffer; from: number; gain: number } // from: where the sound starts; gain: evens out the recordings
const buffers: Record<string, Map<number, Rec>> = {};
const loading: Record<string, Promise<boolean>> = {};

/** Skip the silence at the start (MP3s have some, and not every browser removes it) and even out the loudness. */
function trim(buf: AudioBuffer, level: 'rms' | 'none'): Rec {
  const d = buf.getChannelData(0), sr = buf.sampleRate;
  let peak = 0;
  for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]));
  let i = 0;
  while (i < d.length && Math.abs(d[i]) < peak * 0.02) i++;
  const from = Math.max(0, i / sr - 0.002);
  if (level === 'none') return { buf, from, gain: 1 };
  let e = 0;
  const n = Math.min(d.length - i, Math.round(sr * 0.6));
  for (let k = i; k < i + n; k++) e += d[k] * d[k];
  return { buf, from, gain: 0.18 / Math.max(0.002, Math.sqrt(e / Math.max(1, n))) };
}
async function fetchSample(path: string, level: 'rms' | 'none'): Promise<Rec> {
  const res = await fetch(new URL(`band/${path}.mp3`, document.baseURI));
  if (!res.ok) throw new Error('sample ' + path);
  return trim(await getCtx().decodeAudioData(await res.arrayBuffer()), level);
}
function loadPart(name: string): Promise<boolean> {
  return loading[name] ??= (async () => {
    const map = new Map<number, Rec>();
    if (name === 'drums') await Promise.all(DRUM_FILES.map(async (f, i) => { map.set(i, await fetchSample('drums/' + f, 'none')); }));
    else await Promise.all(SAMPLES[name].map(async m => { map.set(m, await fetchSample(`${name}/${NAMES[m % 12]}${Math.floor(m / 12) - 1}`, 'rms')); }));
    buffers[name] = map;
    return true;
  })().catch(() => { delete loading[name]; return false; });
}

/** Fetch and decode what this style needs (about 1 MB, saved for offline use after the first time). */
export async function loadBand(style: BandStyle = 'pop'): Promise<boolean> {
  return (await Promise.all(['drums', ...LINEUP[style]].map(loadPart))).every(Boolean);
}
/** Just the drummer, to count in. */
export const loadDrums = () => loadPart('drums');
const bandLoaded = () => !!buffers.drums && !!buffers.bass;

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

interface PlayOpts { attack?: number; release?: number; bendFrom?: number; pan?: number; wet?: number; lowpass?: number }
// tests: play one instrument on its own
const solo = () => (import.meta.env.DEV ? (window as unknown as { __bandSolo?: string }).__bandSolo : undefined);

function sample(inst: Inst, midi: number, when: number, dur: number, vol: number, o: PlayOpts = {}) {
  if (solo() && solo() !== inst) return;
  const map = buffers[inst];
  if (!map) return;
  // the recordings last about 3 seconds: a longer held note is several, faded into each other
  if (dur > 2.7 && (inst === 'organ' || inst === 'strings' || inst === 'fiddle' || inst === 'overdrive')) {
    sample(inst, midi, when, 2.4, vol, { ...o, release: 0.4 });
    sample(inst, midi, when + 2.4, dur - 2.4, vol, { ...o, attack: 0.35, bendFrom: undefined });
    return;
  }
  const ac = getCtx();
  let best = 0, bd = Infinity;
  for (const m of map.keys()) { const d = Math.abs(m - midi); if (d < bd) { bd = d; best = m; } }
  const src = ac.createBufferSource();
  const rec = map.get(best)!;
  src.buffer = rec.buf;
  const rate = Math.pow(2, (midi - best) / 12);
  if (o.bendFrom) {
    src.playbackRate.setValueAtTime(rate * Math.pow(2, o.bendFrom / 12), when);
    src.playbackRate.linearRampToValueAtTime(rate, when + 0.18);
  } else src.playbackRate.value = rate;
  const g = ac.createGain();
  vol *= rec.gain;
  const a = o.attack ?? 0.005, r = o.release ?? 0.12;
  g.gain.setValueAtTime(0.0001, when);
  g.gain.linearRampToValueAtTime(vol, when + a);
  g.gain.setValueAtTime(vol, when + Math.max(a, dur));
  g.gain.exponentialRampToValueAtTime(0.0001, when + Math.max(a, dur) + r);
  const { bus: b, verb: v } = busses();
  let node: AudioNode = g;
  if (o.pan) { const p = ac.createStereoPanner(); p.pan.value = o.pan; g.connect(p); node = p; }
  if (o.lowpass) { const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lowpass; src.connect(f).connect(g); }
  else src.connect(g);
  node.connect(b);
  if (o.wet) { const w = ac.createGain(); w.gain.value = o.wet; node.connect(w).connect(v); }
  src.start(when, rec.from);
  src.stop(when + Math.max(a, dur) + r + 0.05);
}

// ---------------- drum kit ----------------
type Hit = 'kick' | 'snare' | 'ghost' | 'rim' | 'hat' | 'openhat' | 'ride' | 'crash' | 'clap' | 'shaker' | 'tamb' | 'tomHi' | 'tomMid' | 'tomLo' | 'stick';
const DRUM_FILES = ['kick1', 'kick2', 'kicksoft1', 'snare1', 'snare2', 'snaresoft1', 'snaresoft2', 'ghost1', 'ghost2', 'rim1', 'rim2', 'hat1', 'hat2', 'hat3',
  'openhat1', 'ride1', 'ride2', 'crash1', 'tomHi1', 'tomLo1', 'stick1', 'shaker1', 'shaker2', 'tamb1'];
// Each hit: its recordings (played in turn), softer ones for quiet hits, how loud, where it stands, and its room sound
const KIT: Record<Hit, { hard: string[]; soft?: string[]; vol: number; pan?: number; wet?: number; rate?: number }> = {
  kick: { hard: ['kick1', 'kick2'], soft: ['kicksoft1'], vol: 1.05, wet: 0.04 },
  snare: { hard: ['snare1', 'snare2'], soft: ['snaresoft1', 'snaresoft2'], vol: 0.8, pan: -0.05, wet: 0.3 },
  ghost: { hard: ['ghost1', 'ghost2'], vol: 0.28, pan: -0.05, wet: 0.15 },
  rim: { hard: ['rim1', 'rim2'], vol: 0.46, pan: -0.05, wet: 0.35 },
  hat: { hard: ['hat1', 'hat2'], soft: ['hat3'], vol: 0.42, pan: 0.3, wet: 0.08 },
  openhat: { hard: ['openhat1'], vol: 0.32, pan: 0.3, wet: 0.1 },
  ride: { hard: ['ride1', 'ride2'], vol: 0.45, pan: -0.35, wet: 0.12 },
  crash: { hard: ['crash1'], vol: 0.5, pan: -0.3, wet: 0.2 },
  clap: { hard: ['snaresoft1'], vol: 0.3, wet: 0.4 }, // (several hands, see below)
  shaker: { hard: ['shaker1', 'shaker2'], vol: 0.22, pan: 0.4, wet: 0.1 },
  tamb: { hard: ['tamb1'], vol: 0.26, pan: 0.4, wet: 0.2 },
  tomHi: { hard: ['tomHi1'], vol: 0.6, pan: 0.2, wet: 0.2 },
  tomMid: { hard: ['tomLo1'], vol: 0.6, wet: 0.2, rate: 1.25 },
  tomLo: { hard: ['tomLo1'], vol: 0.65, pan: -0.25, wet: 0.2 },
  stick: { hard: ['stick1'], vol: 0.5, wet: 0.1 },
};
let turn = 0;
function drum(file: string, when: number, vol: number, pan = 0, wet = 0, rate = 1) {
  const rec = buffers.drums?.get(DRUM_FILES.indexOf(file));
  if (!rec) return;
  const ac = getCtx(), { bus: b, verb: v } = busses();
  const src = ac.createBufferSource(), g = ac.createGain(), p = ac.createStereoPanner();
  src.buffer = rec.buf; src.playbackRate.value = rate * (0.99 + Math.random() * 0.02);
  g.gain.value = vol; p.pan.value = pan;
  src.connect(g).connect(p).connect(b);
  if (wet) { const w = ac.createGain(); w.gain.value = wet; p.connect(w).connect(v); }
  src.start(Math.max(when, ac.currentTime), rec.from);
}
function hit(kind: Hit, when: number, v: number) {
  if (solo() && solo() !== 'drums' && solo() !== kind) return;
  const k = KIT[kind], files = k.soft && v < 0.6 ? k.soft : k.hard;
  v *= 0.92 + Math.random() * 0.16; // (a human drummer never hits twice the same)
  if (kind === 'clap') { for (let i = 0; i < 4; i++) drum('rim' + (1 + i % 2), when + 0.004 + Math.random() * 0.018, v * 0.16, (i - 1.5) * 0.3, k.wet, 1.5 + i * 0.12); drum('snaresoft1', when, v * k.vol, 0, k.wet, 1.15); return; }
  drum(files[turn++ % files.length], when, v * k.vol * (files === k.soft ? 1.25 : 1), k.pan, k.wet, k.rate);
}

/** One count-in click ("1, 2, 3, 4" on the drummer's sticks). */
export function countInStick(when: number) { busses(); hit('stick', when, 0.9); }

/** A loud kick + snare, to test whether the mic can hear the band (see game/bleed.ts). */
export function probeHit(when: number) { busses(); hit('kick', when, 1); hit('snare', when, 1); }

// ---------------- the arrangement ----------------
const ROOT: Record<string, number> = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };
export function chordInfo(name: string) {
  const m = name.match(/^([A-G][#b]?)(m(?!aj))?([05]$)?/);
  const root = m ? ROOT[m[1]] : 0, minor = !!(m && m[2]);
  if (m?.[3]) return { root, minor, pcs: m[3] === '0' ? [root] : [root, (root + 7) % 12] }; // just the root, or a power chord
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
  if (/riff/i.test(section)) return 1.5;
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
  const longSec = secEnd - (sec?.beat ?? 0) >= bpb * 12, barInSec = Math.floor((beat - (sec?.beat ?? 0)) / bpb);
  const fillNow = lvl >= 0.5 && b >= bpb - 1 && (lastBarOfSec || (longSec && barInSec % 8 === 7));
  const busier = bar % 2 === 1; // every other bar the kick does a little more
  if (fillNow) {
    const f = pos % 4, kind = bar % 3;
    if (lastBarOfSec && kind !== 2) hit(f === 0 ? 'snare' : f === 1 ? 'tomHi' : f === 2 ? 'tomMid' : 'tomLo', t, 0.65 + f * 0.1); // round the kit
    else if (kind === 0) { if (f !== 1) hit('snare', t, f === 0 ? 0.9 : 0.55); }
    else hit('snare', t, 0.45 + f * 0.17); // a quick build on the snare
    if (f === 0) hit('kick', t, 0.8);
  } else if (style === 'folk') {
    if (onBeat && (b === 0 || b === 2)) hit('kick', t, 0.9);
    if (pos === 10 && busier && lvl >= 1.5) hit('kick', t, 0.6);
    if (onBeat && (b === 1 || b === 3)) hit(lvl >= 1.5 ? 'clap' : 'rim', t, 0.85);
    if (lvl >= 1 && (eighth || lvl >= 2)) hit('shaker', t, onBeat ? 0.9 : eighth ? 0.65 : 0.4);
    if (lvl >= 2 && onBeat && (b === 1 || b === 3)) hit('tamb', t, 0.8);
  } else if (style === 'waltz') {
    if (pos === 0) hit('kick', t, 0.95);
    if (onBeat && b > 0) hit(lvl >= 1.5 ? 'snare' : 'rim', t, lvl >= 1.5 ? 0.5 : 0.7);
    if (eighth) hit(lvl >= 2 ? 'ride' : 'hat', t, onBeat ? 0.85 : 0.45);
  } else if (style === 'train') {
    // the train beat: sixteenths on the snare, leaning on the off-beats, over a kick on 1 and 3
    if (onBeat && (b === 0 || b === 2)) hit('kick', t, 0.95);
    if (onBeat && (b === 1 || b === 3)) hit('snare', t, lvl >= 1.5 ? 0.85 : 0.55);
    else if (pos % 4 === 2) hit('snare', t, 0.36);
    else hit('ghost', t, onBeat ? 0.7 : 0.95);
    if (lvl >= 1.5 && pos % 4 === 2) hit('hat', t, 0.7);
    if (lvl >= 2 && onBeat && (b === 1 || b === 3)) hit('tamb', t, 0.7);
  } else if (style === 'ballad') {
    // half-time: kick on 1, snare (or cross-stick in the verse) on 3
    if (pos === 0 || (lvl >= 1.5 && pos === 10)) hit('kick', t, 0.95);
    if (pos === 7 && busier && lvl >= 1) hit('kick', t, 0.5);
    if (pos === 8) hit(lvl >= 1.5 ? 'snare' : 'rim', t, 0.85);
    if (lvl >= 1.5 && (pos === 15 || pos === 6)) hit('ghost', t, 0.7);
    if (eighth && lvl >= 1) hit(lvl >= 2 ? 'ride' : 'hat', t, onBeat ? 0.85 : 0.45);
  } else {
    // pop, rock, shuffle: kick on 1 and 3 (and more when it's busy), snare on 2 and 4
    if (onBeat && (b === 0 || b === 2)) hit('kick', t, 1);
    if (pos === 10 && (lvl >= 1.5 || style === 'rock')) hit('kick', t, 0.8);
    if (pos === 6 && busier && lvl >= 1 && style !== 'shuffle') hit('kick', t, 0.65);
    if (onBeat && (b === 1 || b === 3)) hit(lvl >= 1 ? 'snare' : 'rim', t, 0.9);
    if (lvl >= 1 && style === 'pop' && (pos === 7 || pos === 9)) hit('ghost', t, 0.75);
    if (style === 'shuffle') { if (eighth) hit('ride', t, onBeat ? 0.9 : 0.55); }
    else if (eighth) hit(lvl >= 2 && style === 'rock' ? (onBeat ? 'openhat' : 'hat') : 'hat', t, onBeat ? 0.9 : 0.45);
    else if (lvl >= 2 && style === 'pop') hit('hat', t, 0.3);
  }

  const riffNote = c.part.riff?.find(n => n.beat >= beat - 1e-6 && n.beat < beat + 0.249);
  if (riffNote) {
    let m = riffNote.midi - 12;
    while (m < 28) m += 12;
    sample('bass', m, t + (riffNote.beat - beat) * c.beatSec, riffNote.beats * c.beatSec * 0.92, 0.75);
  }
  if (!info) return;
  const shift = k; // the band plays in the key you hear (with a capo, a G shape sounds higher)
  const root = info.root + shift;
  const fifth = root + 7;
  const nextInfo = nextName ? chordInfo(nextName) : null;
  const changing = !!nextInfo && nextName !== name;
  const bassNote = (pc: number) => near(pc, 28); // E1..D#2
  const bv = 0.75;
  /** Seconds until the next chord (at most to the end of the bar after next, so nothing hangs). */
  const toChange = () => {
    const next = c.part.chords.find(x => x.beat > beat + 1e-6 && x.chord !== name)?.beat ?? Infinity;
    return Math.min(next, chordStart ? beat + bpb * 2 : (Math.floor(beat / bpb) + 1) * bpb, Math.min(secEnd, c.totalBeats)) * c.beatSec - beat * c.beatSec;
  };

  // ---- bass ----
  if (c.part.riff) { /* the bass is on the riff */ }
  else if (style === 'train' || style === 'waltz') {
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
  if ((lvl >= 2 || (style === 'ballad' && lvl >= 1.5)) && pos === 0) {
    const len = c.beatSec * bpb;
    voicing(57).slice(0, 3).forEach(m => sample('strings', m, t, len * 0.9, 0.16, { attack: Math.min(0.5, len * 0.3), release: 0.5, pan: -0.25, wet: 0.5 }));
  }

  // ---- organ pad: holds the chords together from the first verse on ----
  if ((chordStart || pos === 0) && lvl >= 1 && (style === 'pop' || style === 'rock' || style === 'shuffle' || style === 'ballad')) {
    voicing(style === 'rock' ? 52 : 55).slice(0, 3).forEach(m => sample('organ', m, t, toChange(), lvl >= 2 ? 0.11 : 0.065, { attack: 0.08, release: 0.25, pan: -0.15, wet: 0.35, lowpass: 2500 }));
  }

  // ---- steel-guitar swell on a chord change (country sound) ----
  if ((style === 'train' || style === 'waltz' || style === 'ballad' || style === 'pop') && chordStart && lvl >= 1 && bar % 2 === 0) {
    const top = voicing(67).slice(-2);
    top.forEach((m, i) => sample('electric', m, t + 0.02 + i * 0.01, c.beatSec * Math.min(bpb, 3), 0.14, { attack: 0.25, release: 0.6, bendFrom: i === 0 ? -1 : 0, pan: -0.35, wet: 0.6 }));
  }

  // ---- lead guitar: picked chord notes in pop and ballads, a Telecaster "chank" in the train beat ----
  if (style === 'pop' || style === 'ballad') {
    const steps = style === 'pop' ? [0, 3, 6, 10, 12] : [0, 4, 8, 12], i = steps.indexOf(pos);
    if (i >= 0 && (lvl >= 1.5 || (lvl >= 1 && bar % 4 >= 2))) {
      const v2 = voicing(62);
      sample('electric', v2[[0, 2, 1, 2, 1][i] % v2.length], t, c.beatSec * 1.2, 0.13, { release: 0.3, pan: 0.45, wet: 0.45 });
    }
  } else if ((style === 'train' || style === 'shuffle') && lvl >= 1.5 && pos % 4 === 2 && eighth) {
    voicing(60).slice(-3).forEach((m, i) => sample('electric', m, t + i * 0.006, c.beatSec * 0.16, 0.09, { release: 0.05, pan: 0.45, wet: 0.15 }));
  }

  // ---- crunchy guitars: power chords in rock, and wide behind a pop chorus ----
  const power = [near(root, 42), near(root, 42) + (info.pcs.length > 1 ? 7 : 12)];
  if (style === 'rock' && lvl >= 1 && !c.part.riff) {
    if (lvl >= 1.5) { if (chordStart || pos === 0) for (const pan of [-0.6, 0.6]) power.forEach(m => sample('overdrive', m, t + (pan > 0 ? 0.012 : 0), toChange() * 0.97, 0.13, { release: 0.1, pan, wet: 0.15 })); }
    else if (eighth) power.forEach(m => sample('overdrive', m, t, sx * 1.1, onBeat ? 0.12 : 0.09, { release: 0.04, pan: -0.5, lowpass: 900 })); // palm-muted
  } else if (style === 'pop' && lvl >= 2 && (chordStart || pos === 0)) {
    for (const pan of [-0.7, 0.7]) power.forEach(m => sample('overdrive', m, t + (pan > 0 ? 0.015 : 0), toChange() * 0.97, 0.06, { release: 0.15, pan, wet: 0.25, lowpass: 3500 }));
  }

  const quick = c.part.double ? lvl >= 1.5 : lvl >= 2 && style === 'train';
  // ---- banjo roll (train beat and folk) ----
  if ((style === 'train' || style === 'folk') && lvl >= (style === 'folk' ? 1 : 1.5) && (eighth || quick)) {
    const v2 = voicing(62), roll = [0, 1, 2, 3, 1, 2, 3, 0], m = v2[roll[(quick ? pos : pos / 2) % 8] % v2.length];
    sample('banjo', m, t, c.beatSec * 0.4, onBeat ? 0.13 : 0.09, { release: 0.15, pan: -0.4, wet: 0.15 });
  }

  // ---- fiddle: long notes that lead from chord to chord ----
  if ((style === 'folk' || style === 'waltz' || style === 'train') && lvl >= 1.5 && chordStart) {
    const v2 = voicing(69);
    sample('fiddle', v2[bar % v2.length], t, toChange() * 0.95, 0.1, { attack: 0.12, release: 0.3, pan: 0.3, wet: 0.5 });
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
