// Sound for the lesson pictures. Unlike the engine's playNote, these notes can be cut short (palm muting, dead strings)
// and all go through one volume knob, so leaving a card really does silence it.
import { useCallback, useEffect, useRef, useState } from 'react';
import { BeatClock, getCtx, getMaster } from '../../audio/engine';
import { chordMidiNotes, midiToFreq, type Chord } from '../../music/chords';

const buffers = new Map<number, AudioBuffer>();
function pluckBuffer(midi: number): AudioBuffer { // Karplus-Strong, as in the engine
  const known = buffers.get(midi);
  if (known) return known;
  const ac = getCtx(), period = Math.max(2, Math.round(ac.sampleRate / midiToFreq(midi)));
  const buf = ac.createBuffer(1, Math.floor(ac.sampleRate * 2.5), ac.sampleRate), out = buf.getChannelData(0);
  const ring = Float32Array.from({ length: period }, () => Math.random() * 2 - 1);
  for (let i = 1; i < period; i++) ring[i] = 0.5 * (ring[i] + ring[i - 1]);
  for (let n = 0, i = 0; n < out.length; n++) {
    const next = (i + 1) % period;
    out[n] = ring[i];
    ring[i] = 0.498 * (ring[i] + ring[next]);
    i = next;
  }
  buffers.set(midi, buf);
  return buf;
}

let bus: GainNode | null = null;

/** Pluck one note. `ring` is how many seconds it sounds; short ones are also duller, like a string being touched. */
export function pluck(midi: number, when = 0, volume = 0.5, ring = 2.5) {
  const ac = getCtx(), t = when || ac.currentTime;
  if (!bus) { bus = ac.createGain(); bus.connect(getMaster()); }
  const src = ac.createBufferSource(), g = ac.createGain();
  src.buffer = pluckBuffer(midi);
  g.gain.setValueAtTime(volume, t);
  if (ring < 2.5) {
    const lp = ac.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 500 + ring * 1800;
    g.gain.setTargetAtTime(0, t + 0.01, ring / 4);
    src.connect(lp).connect(g);
  } else src.connect(g);
  g.connect(bus);
  src.start(t); src.stop(t + 2.5);
}

/** Strum a chord: thick to thin going down, the four thin strings going up. */
export function strum(chord: Chord, dir: 'down' | 'up' = 'down', when = 0, { volume = 0.3, ring = 2.5, capo = 0, skip = 0 } = {}) {
  const t = when || getCtx().currentTime, notes = chordMidiNotes(chord).slice(skip);
  (dir === 'up' ? notes.reverse().slice(0, 4) : notes).forEach((m, i) => pluck(m + capo, t + i * 0.022, dir === 'up' ? volume * 0.7 : volume, ring));
}

/** Fade out everything that is still ringing. */
export function hush() {
  if (!bus) return;
  const old = bus;
  bus = null;
  old.gain.setTargetAtTime(0, getCtx().currentTime, 0.02);
  window.setTimeout(() => old.disconnect(), 250);
}

/** Silence the picture when its card goes away or the app goes to the background. */
export function useHush(stop?: () => void) {
  const last = useRef(stop);
  useEffect(() => { last.current = stop; });
  useEffect(() => {
    const quiet = () => { last.current?.(); hush(); };
    const hidden = () => { if (document.hidden) quiet(); };
    document.addEventListener('visibilitychange', hidden);
    return () => { document.removeEventListener('visibilitychange', hidden); quiet(); };
  }, []);
}

/** Play a little pattern in time. `tick` is the step sounding now, or -1. `steps` ends it by itself. */
export function usePattern(bpm: number, subdivisions: number, sound: (tick: number, time: number) => void, steps = Infinity) {
  const [tick, setTick] = useState(-1);
  const clock = useRef<BeatClock | null>(null);
  const stop = useCallback(() => { clock.current?.stop(); clock.current = null; setTick(-1); }, []);
  useHush(stop);
  const toggle = () => {
    if (clock.current) { stop(); hush(); return; }
    clock.current = new BeatClock({
      bpm, subdivisions,
      onTick: (t, time) => { if (t < steps) sound(t, time); },
      onVisual: t => { if (t < steps) setTick(t); else stop(); },
    });
    clock.current.start();
  };
  return { tick, playing: tick >= 0, toggle };
}
