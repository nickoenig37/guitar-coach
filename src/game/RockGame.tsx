import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useWakeLock } from '../useWakeLock';
import { getChord, shapeFor } from '../music/chords';
import { ChordDiagram } from '../components/ChordDiagram';
import { BeatClock, cheer, drumStep, getCapo, getCtx, getLatency, playNote, playSlot, setLatency, tick } from '../audio/engine';
import { bandFinale, bandStep, countInStick, loadBand, probeHit, setBandVolume, STYLE_LABEL, type BandCtx } from '../audio/band';
import { notePower, useListener } from '../audio/useListener';
import { dayKey, updateProgress } from '../progress';
import { matchesTarget, type ChordScore } from '../audio/detect';
import { LevelMeter } from '../components/Listening';
import { Mascot } from '../components/Mascot';
import { STRING_LABEL } from '../music/riffs';
import { hearsBand, PROBE_LEAD, PROBE_TIMES } from './bleed';
import { practiceChart, type Chart, type ChartNote } from './chart';

export interface GameResult { accuracy: number; passed: boolean }

interface GNote extends ChartNote {
  abs: number;
  state: 'pending' | 'hit' | 'miss';
  offset?: number;
  ok?: boolean;
  votes?: { yes: number; no: number; heard: Record<string, number> };
  pre?: [number, number, number]; // how loud this note (and the notes a half step either side) were just before the pick
  jump?: number;
  heard?: string;
  final?: boolean;
}

const LEAD = 2.0; // seconds a gem takes to travel down the highway
const HIT_WINDOW = 0.2;
const PERFECT = 0.06, GOOD = 0.12;
const INK = '#160b33';
const MAX_MULT = 4;

// ---- perspective: d = 1 at the far end of the highway, d = 0 at the strike line ----
const K = 2.6;
const persp = (d: number) => (1 / (1 + K * d) - 1 / (1 + K)) / (1 - 1 / (1 + K));

function lighten(hex: string, amt: number) {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const f = (c: number) => Math.round(c + (255 - c) * amt);
  return `rgb(${f(r)},${f(g)},${f(b)})`;
}
function darken(hex: string, amt: number) {
  const n = parseInt(hex.slice(1), 16);
  const f = (c: number) => Math.round(c * (1 - amt));
  return `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`;
}
const fmtTime = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;

interface Props { chart: Chart; passMark?: number; onFinish?: (r: GameResult) => void; historyId?: string }

/** The section the player did worst in (if it's noticeably worse than perfect), for a "practise this" button. */
function weakestSection(sections: Chart['sections'], notes: { beat: number; state: string; ok?: boolean }[]) {
  if (sections.length < 2) return null;
  let worst: null | { idx: number; acc: number } = null;
  sections.forEach((sec, i) => {
    const end = sections[i + 1]?.beat ?? Infinity;
    const ns = notes.filter(n => n.beat >= sec.beat && n.beat < end);
    if (ns.length < 3) return;
    const acc = Math.round(100 * ns.filter(n => n.state === 'hit' && n.ok).length / ns.length);
    if (!worst || acc < worst.acc) worst = { idx: i, acc };
  });
  return worst && (worst as { acc: number }).acc < 90 ? worst : null;
}

export function RockGame({ chart: fullChart, passMark = 70, onFinish, historyId }: Props) {
  const [part, setPart] = useState<number | null>(null);
  const [loops, setLoops] = useState(3);
  // Speed trainer (practice only): play the part slower, and step the speed up each time you nail it
  const [tempo, setTempo] = useState(1);
  const [autoUp, setAutoUp] = useState(true);
  const chart = useMemo(() => {
    if (part === null) return fullChart;
    const c = practiceChart(fullChart, part, loops);
    return tempo === 1 ? c : { ...c, bpm: Math.round(c.bpm * tempo) };
  }, [fullChart, part, loops, tempo]);
  const practicing = part !== null;
  const speedRef = useRef({ tempo, autoUp });
  speedRef.current = { tempo, autoUp };
  const [speedUp, setSpeedUp] = useState<null | { from: number; to: number }>(null);
  const beat = 60 / chart.bpm;
  const pluck = chart.mode === 'pluck';
  const [phase, setPhase] = useState<'ready' | 'playing' | 'done'>('ready');
  useWakeLock(phase === 'playing');
  const [starting, setStarting] = useState(false); // opening the mic / loading the band
  const runRef = useRef(0); // goes up on every start, stop and exit: a start that was overtaken gives up
  const [micFailed, setMicFailed] = useState(false);
  const [paused, setPaused] = useState(false); // the app went to the background mid-song
  const [useMic, setUseMic] = useState(true);
  // Tap mode: no guitar handy? Tap the screen (or press Space) on each note: timing only
  const [tap, setTap] = useState(false);
  const tapRef = useRef(false);
  const [demo, setDemo] = useState(false);
  // The backing band (drums, bass, piano, strings, steel). With the mic on it needs headphones: a band the
  // mic can hear sounds like you playing. If it hears the count-in clicks, the band switches itself off.
  const [bandOn, setBandOnState] = useState(() => localStorage.getItem('gc.band') !== 'off');
  const setBandOn = (v: boolean) => { setBandOnState(v); localStorage.setItem('gc.band', v ? 'on' : 'off'); };
  const [bandVol, setBandVolState] = useState(() => { const v = parseFloat(localStorage.getItem('gc.bandVol') ?? ''); return Number.isFinite(v) ? v : 0.8; });
  const setBandVol = (v: number) => { setBandVolState(v); setBandVolume(v); localStorage.setItem('gc.bandVol', String(v)); };
  const [bandState, setBandState] = useState<'idle' | 'loading' | 'failed'>('idle');
  const [bleed, setBleed] = useState(false); // the mic heard the band: we turned it off for this run
  const bandMutedRef = useRef(false);
  const bandPlayingRef = useRef(false); // the band is playing while the mic is scoring
  const countInOnsets = useRef<number[]>([]);
  const bleedCheck = useRef<null | { probes: number[]; sticks: number[] }>(null);
  // fetch the band's samples while the player reads the screen, so "Rock out!" starts straight away
  useEffect(() => { if (bandOn && fullChart.band) void loadBand(); }, [bandOn, fullChart.band]);
  const [showCal, setShowCal] = useState(false);
  const [prevRuns, setPrevRuns] = useState<{ d: string; a: number }[] | null>(null); // runs before this one
  const [hud, setHud] = useState({ pos: 0, cur: 0 as number, countIn: 0 });
  const [result, setResult] = useState<null | {
    accuracy: number; perfect: number; good: number; ok: number; miss: number; wrong: number; avgOffset: number;
    total: number; passed: boolean; score: number; stars: number; best: number; shift: number;
    weak: null | { idx: number; acc: number }; // the section with the lowest accuracy
  }>(null);
  const sectionsRef = useRef(chart.sections);
  sectionsRef.current = chart.sections;

  const notesRef = useRef<GNote[]>([]);
  const t0Ref = useRef(0);
  const clockRef = useRef<BeatClock | null>(null);
  const rafRef = useRef<number | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gameRef = useRef<HTMLDivElement>(null);
  const S = useRef({ score: 0, streak: 0, best: 0, rock: 0.5, base: 0, judged: 0 });
  const fx = useRef<{
    feedback: { text: string; color: string; at: number } | null;
    popup: { text: string; at: number } | null;
    sparks: { x: number; y: number; vx: number; vy: number; color: string; at: number }[];
    flash: { lane: number; at: number }[];
  }>({ feedback: null, popup: null, sparks: [], flash: [] });
  const scoresRef = useRef<ChordScore[]>([]);
  const notesHeardRef = useRef<number[]>([]);
  const pitchRef = useRef<number | null>(null);
  const latencyRef = useRef(getLatency());
  const micOnRef = useRef(useMic);
  const previewRef = useRef(false);
  const listenerRef = useRef<ReturnType<typeof useListener> | null>(null);
  const practicingRef = useRef(practicing);
  practicingRef.current = practicing;
  const geomRef = useRef<{ laneX: (i: number, d: number) => number; yS: number } | null>(null);

  const bandOff = () => {
    bandMutedRef.current = true;
    setBandVolume(0); // (also what's still ringing; the next start turns it up again)
    setBleed(true);
    fx.current.popup = { text: 'BAND OFF: USE HEADPHONES', at: performance.now() };
  };
  // Did the mic hear the drummer's test hits? Then it would hear the whole band as "you". Decided right
  // before the song's first beat is scheduled, so the band never plays a note the mic could mistake for you.
  const checkBleed = () => {
    const bc = bleedCheck.current;
    if (!bc) return;
    bleedCheck.current = null;
    if (hearsBand(bc.probes, bc.sticks, countInOnsets.current)) bandOff();
  };
  // Headphones unplugged (or a speaker connected) mid-song: the mic may hear the band from now on
  useEffect(() => {
    if (phase !== 'playing' || !navigator.mediaDevices?.addEventListener) return;
    const onDevices = () => { if (bandPlayingRef.current && !bandMutedRef.current) bandOff(); };
    navigator.mediaDevices.addEventListener('devicechange', onDevices);
    return () => navigator.mediaDevices.removeEventListener('devicechange', onDevices);
  }, [phase]);

  const onOnset = useCallback((t: number) => {
    if (!t0Ref.current) return;
    if (bleedCheck.current) countInOnsets.current.push(t);
    if (import.meta.env.DEV) ((window as unknown as { __onsets?: number[] }).__onsets ??= []).push(t);
    const adj = t - latencyRef.current;
    let best: GNote | null = null;
    for (const n of notesRef.current) {
      if (n.state !== 'pending') continue;
      if (n.abs - adj > HIT_WINDOW) break;
      const d = Math.abs(n.abs - adj);
      if (d < HIT_WINDOW && (!best || d < Math.abs(best.abs - adj))) best = n;
    }
    if (!best) return;
    if (best.check.kind === 'pitch') {
      const sp = listenerRef.current?.spectrum.current ?? null, m = best.check.midi;
      // (floored at about -70 dB, so "it was silent before" can't turn a tiny spill into a huge jump)
      best.pre = [notePower(sp, m), notePower(sp, m - 1), notePower(sp, m + 1)].map(x => Math.max(x, 1e-7)) as [number, number, number];
    }
    best.state = 'hit';
    best.offset = adj - best.abs;
    const a = Math.abs(best.offset);
    fx.current.feedback = {
      text: a <= PERFECT ? 'PERFECT!' : (a <= GOOD ? 'GOOD' : 'OK') + (best.offset < 0 ? ' · early' : ' · late'),
      color: a <= PERFECT ? '#5cff8a' : a <= GOOD ? '#ffd23f' : '#ff9f1c', at: performance.now(),
    };
    fx.current.flash.push({ lane: best.lane, at: performance.now() });
  }, []);

  const listener = useListener(pluck ? 'pitch' : 'chord', undefined, onOnset);
  listenerRef.current = listener;
  // Tap mode input: a tap counts as a strum at the moment you heard the beat
  useEffect(() => {
    if (phase !== 'playing' || !tapRef.current) return;
    const hit = () => { const ac = getCtx(); onOnset(ac.currentTime - (ac.outputLatency || 0) + latencyRef.current); };
    const onKey = (e: KeyboardEvent) => { if ((e.code === 'Space' || e.key === 'j' || e.key === 'f') && !e.repeat) { e.preventDefault(); hit(); } };
    const el = gameRef.current;
    const onDown = (e: PointerEvent) => { if (!(e.target as HTMLElement).closest('button, input, label, select')) hit(); };
    window.addEventListener('keydown', onKey);
    el?.addEventListener('pointerdown', onDown);
    return () => { window.removeEventListener('keydown', onKey); el?.removeEventListener('pointerdown', onDown); };
  }, [phase, onOnset]);
  scoresRef.current = listener.scores;
  notesHeardRef.current = listener.notes;
  pitchRef.current = listener.pitch;

  const stopAll = useCallback(() => {
    runRef.current++;
    clockRef.current?.stop();
    clockRef.current = null;
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    t0Ref.current = 0;
  }, []);
  useEffect(() => stopAll, [stopAll]);
  // Leaving the app mid-song (another tab, a call, the lock screen) would count everything you miss as mistakes:
  // stop the run instead, without scoring it. The mic is closed too: iPhones cut it off in the background.
  useEffect(() => {
    if (phase !== 'playing') return;
    const onHide = () => {
      if (document.visibilityState !== 'hidden') return;
      stopAll();
      listenerRef.current?.stop();
      setPhase('ready');
      setPaused(true);
    };
    document.addEventListener('visibilitychange', onHide);
    return () => document.removeEventListener('visibilitychange', onHide);
  }, [phase, stopAll]);

  const finish = useCallback(() => {
    stopAll();
    const notes = notesRef.current;
    const judged = micOnRef.current;
    const hits = notes.filter(n => n.state === 'hit');
    const good = hits.filter(n => n.ok);
    const offs = hits.map(n => n.offset ?? 0);
    const acc = judged ? Math.round((good.length / Math.max(1, notes.length)) * 100) : 0;
    const r = {
      total: notes.length, accuracy: acc,
      perfect: hits.filter(n => Math.abs(n.offset!) <= PERFECT).length,
      good: hits.filter(n => Math.abs(n.offset!) > PERFECT && Math.abs(n.offset!) <= GOOD).length,
      ok: hits.filter(n => Math.abs(n.offset!) > GOOD).length,
      miss: notes.filter(n => n.state !== 'hit').length,
      wrong: hits.filter(n => !n.ok).length,
      avgOffset: offs.length ? offs.reduce((a, b) => a + b, 0) / offs.length : 0,
      passed: judged && acc >= passMark, score: Math.round(S.current.score), stars: starsFor(acc), best: S.current.best,
      shift: judged && !pluck && !tapRef.current ? chordShift(hits.filter(n => !n.ok)) : 0,
      weak: judged && !practicingRef.current ? weakestSection(sectionsRef.current, notes) : null,
    };
    setResult(r);
    setPhase('done');
    // Speed trainer: nailed it (90%+) below full speed, so the next practice run is 10% faster
    const sp = speedRef.current;
    if (judged && practicingRef.current && sp.autoUp && acc >= 90 && sp.tempo < 1) {
      const to = Math.min(1, Math.round((sp.tempo + 0.1) * 10) / 10);
      setSpeedUp({ from: sp.tempo, to });
      setTempo(to);
    } else setSpeedUp(null);
    if (r.passed && r.stars >= 3) cheer(0.35);
    if (judged) updateProgress(p => {
      if (tapRef.current) return p; // tapping isn't guitar playing: it only counts as a practice day
      const next = { ...p, bestStreak: Math.max(p.bestStreak ?? 0, r.best) };
      if (practicingRef.current) return next;
      if (r.stars === 5) next.fiveStars = (p.fiveStars ?? 0) + 1;
      if (!historyId) return next;
      const runs = p.history?.[historyId] ?? [];
      setPrevRuns(runs);
      return { ...next, history: { ...p.history, [historyId]: [...runs, { d: dayKey(), a: r.accuracy }].slice(-30) } };
    });
    // Practising one part doesn't count towards passing the step
    if (judged && !practicingRef.current && !tapRef.current) onFinish?.({ accuracy: r.accuracy, passed: r.passed });
  }, [stopAll, passMark, onFinish, pluck, historyId]);

  // ---------------- the main loop: judge + draw ----------------
  const draw = useCallback(function frame() {
    const cv = canvasRef.current;
    if (!cv) { rafRef.current = requestAnimationFrame(frame); return; }
    const ac = getCtx();
    const now = ac.currentTime - (ac.outputLatency || 0);
    const adjNow = ac.currentTime - latencyRef.current;
    const notes = notesRef.current;
    const t0 = t0Ref.current;
    const s = S.current;
    const P = performance.now();

    // ---- judging ----
    if (micOnRef.current && !previewRef.current) {
      for (let i = 0; i < notes.length; i++) {
        const n = notes[i];
        if (n.final) continue;
        if (n.abs - adjNow > 0.3) break;
        if (n.state === 'hit' && n.check.kind !== 'timing') {
          const onset = n.abs + (n.offset ?? 0);
          const next = notes[i + 1];
          // chords: skip the first 0.1 s (the previous chord is still fading); single notes can be fast, so start sooner
          const from = onset + (n.check.kind === 'chord' ? 0.1 : 0.06);
          const end = Math.min(onset + (n.check.kind === 'chord' ? 0.42 : 0.32), next ? next.abs + 0.03 : Infinity);
          if (adjNow >= from && adjNow <= end) {
            const v = (n.votes ??= { yes: 0, no: 0, heard: {} });
            if (n.check.kind === 'chord') {
              const sc = scoresRef.current;
              if (matchesTarget(sc, n.check.chord, notesHeardRef.current)) v.yes++;
              else { v.no++; if (sc[0]) v.heard[sc[0].name] = (v.heard[sc[0].name] ?? 0) + 1; }
            } else {
              const hz = pitchRef.current;
              // The target's own frequencies jumped up after the pick: it was played, even if a
              // louder ringing string hides it from the pitch detector.
              // (Compared with the notes a half step either side, so the pick's scratchy attack, which
              // raises everything a bit, doesn't count.)
              const sp = listenerRef.current?.spectrum.current ?? null, m0 = n.check.midi;
              let jumped = false;
              if (n.pre) {
                const now = notePower(sp, m0), lo = notePower(sp, m0 - 1), hi = notePower(sp, m0 + 1);
                const jT = now / n.pre[0];
                const jN = Math.max(lo / n.pre[1], hi / n.pre[2]);
                // ...and a note that's really sounding is louder at its own pitch than a half step either side
                jumped = now > 1e-7 && now > Math.max(lo, hi) && jT > 2 && jT > 2.5 * jN && !(import.meta.env.DEV && (window as unknown as { __noJump?: boolean }).__noJump);
                if (import.meta.env.DEV) n.jump = Math.max(n.jump ?? 0, Math.round(jT * 10) / 10 + Math.round(jN * 10) / 10000);
              }
              if (hz) {
                const m = 69 + 12 * Math.log2(hz / 440);
                const d = m - n.check.midi;
                const d12 = ((d % 12) + 18) % 12 - 6;
                if (Math.abs(d12) < 0.5 || jumped) v.yes++;
                else { v.no++; const name = noteName(m); v.heard[name] = (v.heard[name] ?? 0) + 1; }
              } else if (jumped) v.yes++;
            }
          }
        }
        const lateBy = adjNow - n.abs;
        if (n.state === 'pending' && lateBy > HIT_WINDOW + 0.02) {
          n.state = 'miss'; n.final = true;
          if (s.streak >= 10) fx.current.popup = { text: 'STREAK LOST!', at: P };
          s.streak = 0; s.rock = Math.max(0, s.rock - 0.06); s.judged++;
          fx.current.feedback = { text: 'MISS', color: '#ff4f5e', at: P };
        } else if (n.state === 'hit' && adjNow > n.abs + (n.offset ?? 0) + (n.check.kind === 'chord' ? 0.45 : 0.36)) {
          n.final = true;
          s.judged++;
          if (n.check.kind === 'timing' || tapRef.current || (n.check.kind === 'chord' && !getChord(n.check.chord))) n.ok = true;
          else {
            const v = n.votes ?? { yes: 0, no: 0, heard: {} };
            // chords: heard clearly in at least two looks, and in most of them
            n.ok = n.check.kind === 'chord' ? v.yes >= 2 && v.yes >= v.no : v.yes > 0 && v.yes * 2 >= v.no;
            n.heard = Object.entries(v.heard).sort((a, b) => b[1] - a[1])[0]?.[0];
          }
          const a = Math.abs(n.offset ?? 0);
          const pts = a <= PERFECT ? 50 : a <= GOOD ? 40 : 25;
          if (n.ok) {
            s.streak++; s.best = Math.max(s.best, s.streak);
            s.score += pts * mult(s.streak); s.base += pts; s.rock = Math.min(1, s.rock + 0.025);
            if ([10, 25, 50, 75, 100, 150, 200].includes(s.streak)) fx.current.popup = { text: `${s.streak} NOTE STREAK!`, at: P };
            // sparks!
            const geo = geomRef.current;
            if (geo) {
              const x = geo.laneX(n.lane, 0), y = geo.yS;
              const color = chart.lanes[n.lane]?.color ?? '#ffd23f';
              for (let k = 0; k < 14; k++) {
                const ang = -Math.PI / 2 + (Math.random() - 0.5) * 2.2;
                const sp = 2 + Math.random() * 5;
                fx.current.sparks.push({ x, y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, color, at: P });
              }
            }
          } else {
            if (s.streak >= 10) fx.current.popup = { text: 'STREAK LOST!', at: P };
            s.streak = 0; s.rock = Math.max(0, s.rock - 0.04); s.base += pts * 0.2;
            const want = n.check.kind === 'chord' ? n.check.chord : n.check.kind === 'pitch' ? `fret ${n.fret} on the ${STRING_LABEL[n.string ?? 1]} string` : '';
            fx.current.feedback = {
              text: n.heard ? `WRONG ${pluck ? 'NOTE' : 'CHORD'}: heard ${n.heard}` : `NOT CLEAR: play ${want}`,
              color: '#ff9f1c', at: P,
            };
          }
        }
      }
    }

    // ---- drawing ----
    const dpr = window.devicePixelRatio || 1;
    const W = cv.clientWidth, H = cv.clientHeight;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    const g = cv.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const n = chart.lanes.length;
    const yTop = 30, yS = H - 78;
    const wBot = Math.min(W - 96, Math.max(n * (pluck ? 72 : 110), W * 0.5));
    const wTop = wBot * 0.3;
    const cx = W / 2 + 10;
    const yAt = (d: number) => yTop + (yS - yTop) * persp(d);
    const wAt = (d: number) => wTop + (wBot - wTop) * persp(d);
    const laneX = (i: number, d: number) => cx + (i + 0.5 - n / 2) * (wAt(d) / n);
    geomRef.current = { laneX, yS };

    // stage background with spotlights
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#1b0f45'); bg.addColorStop(1, '#3a1670');
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    const beatPulse = t0 ? Math.max(0, 1 - (((now - t0) / beat) % 1 + 1) % 1 * 3) : 0;
    for (const [x, col] of [[W * 0.1, '255,79,154'], [W * 0.9, '62,230,255']] as const) {
      const rg = g.createRadialGradient(x, 0, 10, x, 0, H * 0.9);
      rg.addColorStop(0, `rgba(${col},${0.22 + beatPulse * 0.12})`); rg.addColorStop(1, `rgba(${col},0)`);
      g.fillStyle = rg; g.fillRect(0, 0, W, H);
    }

    // the highway
    const dBottom = -0.16;
    const trap = () => {
      g.beginPath();
      g.moveTo(cx - wAt(1) / 2, yAt(1)); g.lineTo(cx + wAt(1) / 2, yAt(1));
      g.lineTo(cx + wAt(dBottom) / 2, yAt(dBottom)); g.lineTo(cx - wAt(dBottom) / 2, yAt(dBottom)); g.closePath();
    };
    trap();
    const road = g.createLinearGradient(0, yTop, 0, yS);
    road.addColorStop(0, '#120a2a'); road.addColorStop(1, '#2b1a4f');
    g.fillStyle = road; g.fill();
    g.save(); trap(); g.clip();
    for (let i = 0; i < n; i++) {
      // lane tint
      g.beginPath();
      g.moveTo(cx + (i - n / 2) * wAt(1) / n, yAt(1)); g.lineTo(cx + (i + 1 - n / 2) * wAt(1) / n, yAt(1));
      g.lineTo(cx + (i + 1 - n / 2) * wAt(dBottom) / n, yAt(dBottom)); g.lineTo(cx + (i - n / 2) * wAt(dBottom) / n, yAt(dBottom)); g.closePath();
      g.fillStyle = hexA(chart.lanes[i].color, 0.07 + (i % 2) * 0.03); g.fill();
    }
    // beat & bar lines, section banners, chord-change labels
    const nowBeat = t0 ? (now - t0) / beat : -chart.beatsPerBar;
    for (let b = Math.ceil(nowBeat + dBottom * LEAD / beat); b <= nowBeat + LEAD / beat; b++) {
      if (b < 0 || b > chart.totalBeats) continue;
      const d = (b - nowBeat) * beat / LEAD;
      const y = yAt(d), w = wAt(d);
      const isBar = b % chart.beatsPerBar === 0;
      g.strokeStyle = isBar ? 'rgba(255,255,255,0.45)' : 'rgba(255,255,255,0.13)';
      g.lineWidth = (isBar ? 3 : 1.2) * persp(d) + 0.5;
      g.beginPath(); g.moveTo(cx - w / 2, y); g.lineTo(cx + w / 2, y); g.stroke();
    }
    g.restore();
    // highway rails (glow brighter with a bigger multiplier)
    const m = mult(s.streak);
    const railCol = m >= 4 ? '#3ee6ff' : m >= 3 ? '#5cff8a' : m >= 2 ? '#ffd23f' : '#ff4f9a';
    for (const side of [-1, 1]) {
      g.beginPath(); g.moveTo(cx + side * wAt(1) / 2, yAt(1)); g.lineTo(cx + side * wAt(dBottom) / 2, yAt(dBottom));
      g.strokeStyle = INK; g.lineWidth = 9; g.stroke();
      g.strokeStyle = railCol; g.lineWidth = 4; g.stroke();
    }
    // section banners & chord labels (outside the clip so they can stick out)
    for (const sec of chart.sections) {
      const d = (sec.beat - nowBeat) * beat / LEAD;
      if (d < -0.05 || d > 1 || sec.beat === 0) continue;
      const y = yAt(d), sc = 0.45 + persp(d) * 0.55;
      bubbleText(g, sec.name.toUpperCase(), cx, y - 4 * sc, 15 * sc, '#ff4f9a');
    }
    {
      let prev = '';
      for (const note of notes) {
        if (note.chord && note.chord !== prev) {
          const d = (note.abs - now) / LEAD;
          if (d >= -0.05 && d <= 1) {
            const sc = 0.45 + persp(d) * 0.65;
            g.font = `700 ${Math.round(22 * sc)}px "Fredoka Variable", system-ui`;
            g.textAlign = 'right';
            g.lineWidth = 5 * sc; g.strokeStyle = INK; g.lineJoin = 'round';
            g.strokeText(note.chord!, cx - wAt(d) / 2 - 8, yAt(d) + 7 * sc);
            g.fillStyle = '#ffd23f'; g.fillText(note.chord!, cx - wAt(d) / 2 - 8, yAt(d) + 7 * sc);
          }
          prev = note.chord!;
        }
      }
    }

    // strikers
    const laneW0 = wAt(0) / n;
    const rS = Math.min(W > 600 ? 44 : 30, laneW0 * 0.36);
    fx.current.flash = fx.current.flash.filter(f => P - f.at < 220);
    chart.lanes.forEach((lane, i) => {
      const x = laneX(i, 0);
      const lit = fx.current.flash.some(f => f.lane === i);
      g.beginPath(); g.ellipse(x, yS + 4, rS + 3, (rS + 3) * 0.62, 0, 0, Math.PI * 2); g.fillStyle = INK; g.fill();
      g.beginPath(); g.ellipse(x, yS, rS, rS * 0.6, 0, 0, Math.PI * 2);
      g.fillStyle = lit ? lighten(lane.color, 0.5) : darken(lane.color, 0.55); g.fill();
      g.lineWidth = 4; g.strokeStyle = lane.color; g.stroke();
      g.lineWidth = 2; g.strokeStyle = INK; g.stroke();
      g.font = `700 ${pluck ? 15 : 11}px "Fredoka Variable", system-ui`;
      g.textAlign = 'center'; g.fillStyle = lane.color;
      g.fillText(lane.label, x, yS + rS + 24);
    });

    // gems, far to near
    for (let i = notes.length - 1; i >= 0; i--) {
      const note = notes[i];
      const d = (note.abs - now) / LEAD;
      if (d > 1.05 || d < dBottom) continue;
      if (note.state === 'hit') continue; // smashed!
      const col = note.state === 'miss' ? '#6b6390' : chart.lanes[note.lane].color;
      const x = laneX(note.lane, d), y = yAt(d);
      const r = rS * (wAt(d) / wAt(0)); // same size as the target circle when it arrives
      // sustain tail for long notes
      if (pluck && note.beats >= 1) {
        const d2 = Math.min(1.05, (note.abs + note.beats * beat * 0.9 - now) / LEAD);
        g.strokeStyle = INK; g.lineWidth = r * 0.55;
        g.beginPath(); g.moveTo(x, y); g.lineTo(laneX(note.lane, d2), yAt(d2)); g.stroke();
        g.strokeStyle = hexA(chart.lanes[note.lane].color, 0.85); g.lineWidth = r * 0.3; g.stroke();
      }
      drawGem(g, x, y, r, col, note.label);
    }

    // sparks
    fx.current.sparks = fx.current.sparks.filter(p => P - p.at < 450);
    for (const p of fx.current.sparks) {
      const age = (P - p.at) / 16.7;
      const px = p.x + p.vx * age, py = p.y + p.vy * age + 0.12 * age * age;
      g.globalAlpha = 1 - (P - p.at) / 450;
      g.fillStyle = p.color;
      g.beginPath(); g.arc(px, py, 3.2, 0, Math.PI * 2); g.fill();
      g.globalAlpha = 1;
    }

    // crowd (rock) meter on the left
    const mx = 16, mTop = 70, mH = yS - mTop - 10;
    roundRect(g, mx - 3, mTop - 3, 20, mH + 6, 10, INK);
    const grad = g.createLinearGradient(0, mTop, 0, mTop + mH);
    grad.addColorStop(0, '#5cff8a'); grad.addColorStop(0.5, '#ffd23f'); grad.addColorStop(1, '#ff4f5e');
    roundRect(g, mx, mTop, 14, mH, 7, grad);
    const ny = mTop + mH * (1 - s.rock);
    g.beginPath(); g.moveTo(mx + 18, ny); g.lineTo(mx + 30, ny - 8); g.lineTo(mx + 30, ny + 8); g.closePath();
    g.fillStyle = '#fff'; g.fill(); g.lineWidth = 2.5; g.strokeStyle = INK; g.stroke();
    g.save(); g.translate(mx + 7, mTop - 12); g.font = '700 10px "Fredoka Variable", system-ui'; g.textAlign = 'center'; g.fillStyle = '#fff'; g.fillText('CROWD', 0, 0); g.restore();

    // score, stars & multiplier
    g.textAlign = 'right';
    outlined(g, Math.round(s.score).toLocaleString(), W - 14, 34, 26, '#fff');
    const liveStars = s.judged ? starsFor((s.base / (s.judged * 50)) * 100) : 0;
    g.font = '20px system-ui';
    for (let k = 0; k < 5; k++) outlined(g, '★', W - 14 - (4 - k) * 20, 60, 20, k < liveStars ? '#ffd23f' : '#4b3d78');
    const bx = W - 40, by = 100;
    g.beginPath(); g.arc(bx, by, 26, 0, Math.PI * 2); g.fillStyle = INK; g.fill();
    g.beginPath(); g.arc(bx, by, 22, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (m >= MAX_MULT ? 1 : (s.streak % 10) / 10));
    g.strokeStyle = railCol; g.lineWidth = 6; g.stroke();
    g.textAlign = 'center';
    outlined(g, `×${m}`, bx, by + 8, 22, railCol);

    // feedback near the strike line
    const fb = fx.current.feedback;
    if (fb && P - fb.at < 650) {
      g.globalAlpha = 1 - (P - fb.at) / 650;
      g.textAlign = 'center';
      outlined(g, fb.text, cx, yS - 52 - (P - fb.at) / 30, fb.text.length > 14 ? 17 : 26, fb.color);
      g.globalAlpha = 1;
    }
    const pop = fx.current.popup;
    if (pop && P - pop.at < 1300) {
      const a = (P - pop.at) / 1300;
      const sc = a < 0.15 ? 0.6 + a / 0.15 * 0.5 : 1.1 - Math.min(0.1, (a - 0.15));
      g.globalAlpha = a > 0.8 ? (1 - a) / 0.2 : 1;
      g.textAlign = 'center';
      outlined(g, pop.text, cx, H * 0.38, 30 * sc, pop.text.includes('LOST') ? '#ff4f5e' : '#ffd23f');
      g.globalAlpha = 1;
    }
    // count-in
    const toStart = t0 - now;
    if (toStart > 0) {
      g.textAlign = 'center';
      outlined(g, String(Math.min(chart.beatsPerBar, Math.ceil(toStart / beat))), cx, H * 0.42, 84, '#ffd23f');
    }

    if (previewRef.current) return; // a still picture of the start of the song
    // ---- React HUD (position in the track, current chord / note) ----
    let cur = 0;
    for (let i = 0; i < notes.length; i++) { if (notes[i].abs - 0.08 <= now) cur = i; else break; }
    const pos = Math.max(0, nowBeat);
    setHud(h => (Math.floor(h.pos * 4) === Math.floor(pos * 4) && h.cur === cur && h.countIn === Math.ceil(Math.max(0, toStart) / beat))
      ? h : { pos, cur, countIn: Math.ceil(Math.max(0, toStart) / beat) });

    const last = notes[notes.length - 1];
    // the end: the last note has rung, and the song's last bar (with the band's big final chord) has played
    if (!last || now > Math.max(last.abs + Math.max(1.2, last.beats * beat), t0 + chart.totalBeats * beat + 1)) { finish(); return; }
    rafRef.current = requestAnimationFrame(frame);
  }, [chart, beat, pluck, finish]);
  // Before starting, show the highway with the first notes waiting at the top
  useEffect(() => {
    if (phase !== 'ready') return;
    const preview = () => {
      const now = getCtx().currentTime - (getCtx().outputLatency || 0);
      t0Ref.current = 0;
      notesRef.current = chart.notes.map(n => ({ ...n, abs: now + (n.beat + chart.beatsPerBar) * beat, state: 'pending' as const }));
      S.current = { score: 0, streak: 0, best: 0, rock: 0.5, base: 0, judged: 0 };
      fx.current = { feedback: null, popup: null, sparks: [], flash: [] };
      previewRef.current = true;
      draw();
      previewRef.current = false;
    };
    let id = requestAnimationFrame(preview);
    // turning the phone or tablet changes the canvas size: draw it again
    const ro = new ResizeObserver(() => { cancelAnimationFrame(id); id = requestAnimationFrame(preview); });
    if (canvasRef.current) ro.observe(canvasRef.current);
    return () => { ro.disconnect(); cancelAnimationFrame(id); };
  }, [phase, chart, beat, draw]);

  const start = async (tap: boolean) => {
    const ac = getCtx();
    stopAll();
    const my = runRef.current;
    setMicFailed(false);
    setPaused(false);
    setStarting(true);
    micOnRef.current = useMic || tap;
    tapRef.current = tap;
    latencyRef.current = getLatency();
    if (useMic && !tap) {
      const ok = await listener.start();
      if (my !== runRef.current) return; // left the page, or started again
      if (!ok) { setStarting(false); setMicFailed(true); setPhase('ready'); return; }
    }
    if (!useMic || tap) listener.stop();
    let band = bandOn && !!chart.band;
    if (band) {
      setBandState('loading');
      setBandVolume(bandVol);
      band = await loadBand();
      if (my !== runRef.current) return;
      setBandState(band ? 'idle' : 'failed');
    }
    bandMutedRef.current = false;
    setBleed(false);
    countInOnsets.current = [];
    const testBleed = band && !!chart.band && useMic && !tap;
    bandPlayingRef.current = testBleed;
    const startAt = ac.currentTime + 0.4 + (testBleed ? PROBE_LEAD : 0);
    const t0 = startAt + chart.beatsPerBar * beat;
    notesRef.current = chart.notes.map(n => ({ ...n, abs: t0 + n.beat * beat, state: 'pending' as const }));
    S.current = { score: 0, streak: 0, best: 0, rock: 0.5, base: 0, judged: 0 };
    fx.current = { feedback: null, popup: null, sparks: [], flash: [] };
    setResult(null);
    const playAlong = !useMic || demo || tap;
    let ptr = 0;
    const sixteenth = beat / 4;
    const bandCtx: BandCtx | null = band && chart.band ? {
      beatsPerBar: chart.beatsPerBar, totalBeats: chart.totalBeats, beatSec: beat, sections: chart.sections, part: chart.band, guitarAlso: playAlong,
    } : null;
    // the drummer's test hits: do they come back through the mic? (only matters when the mic is scoring you)
    const probes = PROBE_TIMES.map(t => startAt - PROBE_LEAD + t);
    if (testBleed) probes.forEach(probeHit);
    bleedCheck.current = testBleed ? { probes, sticks: Array.from({ length: chart.beatsPerBar }, (_, i) => startAt + i * beat) } : null;
    const clock = new BeatClock({
      bpm: chart.bpm, subdivisions: 4,
      onTick: (k, time) => {
        const countIn = chart.beatsPerBar * 4;
        const lastBeat = chart.totalBeats * 4 + countIn;
        if (k >= countIn) checkBleed();
        const bandNow = bandCtx && !bandMutedRef.current;
        if (bandNow && k < countIn) { if (k % 4 === 0) countInStick(time); }
        else if (bandNow && k < lastBeat) bandStep(bandCtx, k - countIn, time);
        else if (bandNow && k === lastBeat) bandFinale(bandCtx, time);
        else if (bandOn && !bandCtx && k >= countIn && k < lastBeat) drumStep(k - countIn, chart.beatsPerBar, time, useMic ? 0.25 : 0.4); // samples didn't load: plain drums
        else if (k % 4 === 0 && k < lastBeat) tick(time, ((k - countIn) / 4) % chart.beatsPerBar === 0, useMic ? 0.12 : 0.2);
        if (!playAlong) return;
        const ns = notesRef.current;
        while (ptr < ns.length && ns[ptr].abs < time + sixteenth - 0.001) {
          const note = ns[ptr++];
          if (note.abs < time - 0.05) continue;
          if (note.play.kind === 'note') playNote(note.play.midi, note.abs, 0.5);
          else { const ch = getChord(note.play.chord); if (ch) playSlot(ch, note.play.c, note.play.slot, note.abs, 0.22); }
        }
      },
      onVisual: () => {},
    });
    clockRef.current = clock;
    t0Ref.current = t0;
    if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__game = { t0, notes: notesRef.current }; // for automated tests
    clock.start(startAt - ac.currentTime);
    setStarting(false);
    setPhase('playing');
    rafRef.current = requestAnimationFrame(draw);
    window.setTimeout(() => gameRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  };

  const curNote = chart.notes[hud.cur];
  const nextNote = chart.notes[hud.cur + 1];
  const songChords = useMemo(() => fullChart.notes.map(n => n.chord ?? ''), [fullChart]);
  const curChord = !pluck ? shapeFor(curNote?.chord ?? '', songChords) : undefined;
  const heldChord = pluck ? getChord((phase === 'playing' ? curNote : chart.notes[0])?.chord ?? '') : undefined;
  const nextChordName = !pluck ? chart.notes.slice(hud.cur).find(x => x.chord !== curNote?.chord)?.chord : undefined;
  const nextChord = nextChordName ? shapeFor(nextChordName, songChords) : undefined;

  return (
    <div className="game" ref={gameRef}>
      {phase !== 'done' && <TrackBar chart={chart} pos={hud.pos} />}
      {phase !== 'playing' && fullChart.sections.length > 1 && (
        <div className="part-picker">
          <span className="label">🎯 Practise one part</span>
          <div className="part-chips">
            <button className={'chip-btn' + (part === null ? ' on' : '')} onClick={() => { setPart(null); setPhase('ready'); }}>Whole song</button>
            {fullChart.sections.map((_, i) => (
              <button key={i} className={'chip-btn' + (part === i ? ' on' : '')} onClick={() => { setPart(i); setPhase('ready'); }}>{partLabel(fullChart, i)}</button>
            ))}
          </div>
          {practicing && (
            <div className="part-loops">
              Repeat it
              {[1, 2, 3, 5, 10].map(n => <button key={n} className={'chip-btn' + (loops === n ? ' on' : '')} onClick={() => setLoops(n)}>{n}×</button>)}
            </div>
          )}
          {practicing && (
            <div className="part-loops">
              Speed
              {[0.5, 0.6, 0.7, 0.8, 0.9, 1].map(t => <button key={t} className={'chip-btn' + (tempo === t ? ' on' : '')} onClick={() => { setTempo(t); setPhase('ready'); }}>{Math.round(t * 100)}%</button>)}
              <label className="check small"><input type="checkbox" checked={autoUp} onChange={e => setAutoUp(e.target.checked)} /> ⏩ Speed up when I nail it</label>
            </div>
          )}
        </div>
      )}
      {phase !== 'done' && (
        <div className="game-hint">
          {pluck ? (
            <>
              <NoteNeck string={(phase === 'playing' ? curNote : chart.notes[0])?.string ?? 1} fret={(phase === 'playing' ? curNote : chart.notes[0])?.fret ?? 0}
                next={phase === 'playing' && nextNote ? { string: nextNote.string!, fret: nextNote.fret! } : undefined} />
              {heldChord && (
                <div className="hint-chord hold">
                  <span className="label">Hold</span>
                  <ChordDiagram chord={heldChord} width={70} showStringNames={false} />
                </div>
              )}
            </>
          ) : (
            <>
              <div className="hint-chord">
                <span className="label">Now</span>
                {curChord ? <ChordDiagram chord={curChord} width={86} showStringNames={false} /> : <b>{curNote?.chord}</b>}
              </div>
              <div className="hint-chord next">
                <span className="label">Next</span>
                {nextChord ? <ChordDiagram chord={nextChord} width={66} showStringNames={false} /> : <b>{nextChordName ?? '–'}</b>}
              </div>
            </>
          )}
        </div>
      )}

      {phase !== 'done' && <canvas ref={canvasRef} className={'highway' + (pluck ? ' pluck' : '')} />}

      {phase === 'playing' && micOnRef.current && (
        <div className="small muted game-hearing">
          <LevelMeter level={listener.level} />
          {pluck ? (listener.pitch ? `Hearing: ${noteName(69 + 12 * Math.log2(listener.pitch / 440))}` : 'Listening…')
            : (listener.scores[0] ? `Hearing: ${listener.scores[0].name}` : 'Listening…')}
        </div>
      )}

      {phase === 'done' && result && (
        <div className="card results">
          {micOnRef.current ? (
            <>
              <Mascot mood={result.passed ? 'rock' : 'cheer'} size={110} />
              <div className="stars-big">{'★'.repeat(result.stars)}<span className="dim">{'★'.repeat(5 - result.stars)}</span></div>
              <h2 className="results-title">{result.passed ? (result.stars >= 4 ? 'YOU ROCK!' : 'NAILED IT!') : 'ENCORE?'}</h2>
              <p className="big-score">{result.score.toLocaleString()} pts · {result.accuracy}%</p>
              {prevRuns && !practicing && <RunHistory prev={prevRuns} now={result.accuracy} />}
              {practicing && speedUp && <p className="speed-up">⏩ Nailed it! Speeding up: {Math.round(speedUp.from * 100)}% → {Math.round(speedUp.to * 100)}%{speedUp.to === 1 ? ' (full speed!)' : ''}</p>}
              {practicing && !speedUp && tempo === 1 && result.accuracy >= 90 && <p className="speed-up">🏁 You nailed this part at full speed. Try the whole song!</p>}
              {practicing ? <p className="muted">Practice run: {partLabel(fullChart, part!)} × {loops}. Pick <b>Whole song</b> to go for the step.</p>
                : tapRef.current ? <p className="muted">👆 Tap-mode run: rhythm practice only, so it doesn't count towards the step. Grab your guitar for that!</p>
                : !result.passed && <p className="muted">You need {passMark}% to pass this step. Try a slower speed, or practise the hard part on its own!</p>}
              <div className="result-grid">
                <span>Perfect</span><b>{result.perfect}</b>
                <span>Good</span><b>{result.good}</b>
                <span>OK</span><b>{result.ok}</b>
                <span>Missed</span><b>{result.miss}</b>
                <span>Wrong {pluck ? 'note' : 'chord'}</span><b>{result.wrong}</b>
                <span>Best streak</span><b>{result.best}</b>
              </div>
              <p className="tip">⏱ {timingAdvice(result.avgOffset, result.perfect + result.good + result.ok)}</p>
              {result.shift !== 0 && <CapoHint shift={result.shift} />}
              {result.weak && (
                <div className="weak-part">
                  🎯 Trickiest part: <b>{partLabel(fullChart, result.weak.idx)}</b> ({result.weak.acc}%)
                  <button className="btn btn-small" onClick={() => { setPart(result.weak!.idx); setLoops(3); setTempo(0.8); setAutoUp(true); setPhase('ready'); }}>Practise it slowly ×3</button>
                </div>
              )}
            </>
          ) : <h2>Run-through finished</h2>}
          <div className="btn-row center-row">
            <button className="btn btn-primary" onClick={() => void start(tap)} disabled={starting}>{starting ? 'Getting ready…' : '↻ Play again'}</button>
          </div>
        </div>
      )}

      <div className="controls">
        {phase !== 'playing'
          ? phase === 'ready' && <button className="btn btn-primary btn-big" onClick={() => void start(tap)} disabled={starting}>{starting ? (bandState === 'loading' ? '🎸 The band is tuning up…' : '🎤 Getting ready…') : `🤘 Rock out! (${chart.bpm} BPM)`}</button>
          : <button className="btn btn-danger" onClick={() => { stopAll(); setPhase('ready'); }}>■ Stop</button>}
        {phase !== 'playing' && (
          <>
            <label className="check"><input type="checkbox" checked={tap} onChange={e => setTap(e.target.checked)} /> 👆 Tap mode: no guitar? Tap the screen (or press Space) on each note</label>
            {!tap && <label className="check"><input type="checkbox" checked={useMic} onChange={e => setUseMic(e.target.checked)} /> Score me with the microphone</label>}
            {useMic && !tap && <label className="check"><input type="checkbox" checked={demo} onChange={e => setDemo(e.target.checked)} /> App plays along too (use headphones)</label>}
            {chart.band && (
              <div className="band-box">
                <label className="check"><input type="checkbox" checked={bandOn} onChange={e => setBandOn(e.target.checked)} /> 🎸 Backing band <span className="muted small">({chart.band.chords.length ? STYLE_LABEL[chart.band.style] : 'drums'})</span></label>
                {bandOn && (
                  <label className="band-vol small">Band volume <input type="range" min={0.2} max={1} step={0.05} value={bandVol} onChange={e => setBandVol(+e.target.value)} /></label>
                )}
                {bandOn && <p className="tiny muted band-credit">Bass, piano, strings and steel: FluidR3 GM samples by Frank Wen (CC BY 3.0).</p>}
                {bandOn && useMic && !tap && <p className="small band-tip">🎧 <b>Wear headphones</b> (wired is best). The microphone must only hear your guitar. If it can hear the band, the band switches off by itself.</p>}
              </div>
            )}
            <button className="btn" onClick={() => setShowCal(v => !v)}>⚙ Timing calibration</button>
          </>
        )}
        {listener.error && <p className="error">{listener.error}</p>}
        {micFailed && phase !== 'playing' && (
          <div className="tip">
            I can't score your playing without the microphone. No problem: tap along to learn the rhythm instead.
            <div className="btn-row"><button className="btn btn-small" disabled={starting} onClick={() => { setTap(true); void start(true); }}>👆 Play in tap mode</button></div>
          </div>
        )}
        {paused && phase === 'ready' && <p className="tip">⏸ Paused, because you left the app. That run doesn't count: start again when you're ready.</p>}
        {bleed && <p className="tip">🎧 The microphone could hear the band, so I switched the band off for that run (otherwise it would think the band was you playing). Put headphones on to play with the band.</p>}
        {bandState === 'failed' && <p className="tip">The band couldn't load (are you offline?). Playing with plain drums instead.</p>}
      </div>
      {showCal && phase !== 'playing' && <Calibration onDone={(v) => { latencyRef.current = v; }} />}
      {phase === 'ready' && (
        <p className="muted small">
          {pluck
            ? <>Each lane is a string (thick low <b>E</b> on the left, thin high <b>e</b> on the right). The number on each gem is the <b>fret</b>; 0 means play the string open. Pick the note as the gem hits its circle.</>
            : <>Strum as each gem hits its circle: <b>↓</b> down strum, <b>↑</b> up strum, <b>●</b> pick the bass note. The yellow chord name shows where each chord starts.</>}
          {' '}The microphone checks your <b>timing</b> and the <b>{pluck ? 'note' : 'chord'}</b>. Build a streak for up to a ×4 multiplier, and keep the crowd happy!
        </p>
      )}
      {!useMic && phase === 'ready' && <p className="muted small">Without the microphone, the app plays the part so you can watch and listen first.</p>}
    </div>
  );
}

/** Personal best banner + a little bar chart of your recent runs on this song. */
function RunHistory({ prev, now }: { prev: { d: string; a: number }[]; now: number }) {
  const best = prev.reduce((m, r) => Math.max(m, r.a), 0);
  const runs = [...prev.slice(-9).map(r => r.a), now];
  return (
    <div className="run-history">
      {prev.length > 0 && now > best && <div className="pb-banner">🏅 NEW PERSONAL BEST! <small>(was {best}%)</small></div>}
      {prev.length > 0 && now <= best && <div className="muted small">Your best: {best}%</div>}
      {runs.length > 1 && (
        <div className="run-bars" title="Your last runs on this song">
          {runs.map((a, i) => <div key={i} className={'run-bar' + (i === runs.length - 1 ? ' latest' : '')} style={{ height: `${Math.max(6, a)}%` }}><span>{a}</span></div>)}
        </div>
      )}
    </div>
  );
}

const ROOTS: Record<string, number> = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };
function rootOf(name: string) { const m = name.match(/^([A-G][#b]?)(m(?!aj))?/); return m ? { root: ROOTS[m[1]], minor: !!m[2] } : null; }

/**
 * When lots of chords come out "wrong" by the same number of frets (you played G, we heard A, every time),
 * the guitar probably has a capo on, or is tuned differently. Returns that shift in semitones (0 = no pattern).
 */
function chordShift(wrong: GNote[]): number {
  const counts: Record<number, number> = {};
  let n = 0;
  for (const w of wrong) {
    const a = w.chord && rootOf(w.chord), b = w.heard && rootOf(w.heard);
    if (!a || !b || a.minor !== b.minor) continue;
    const k = (b.root - a.root + 12) % 12;
    if (k) { counts[k] = (counts[k] ?? 0) + 1; n++; }
  }
  const best = Object.entries(counts).sort((x, y) => y[1] - x[1])[0];
  return best && n >= 5 && best[1] >= Math.max(5, wrong.length * 0.6) ? +best[0] : 0;
}

function CapoHint({ shift }: { shift: number }) {
  const fret = (getCapo() + shift) % 12;
  if (shift === 11 || shift === 10) {
    return (
      <p className="tip">🎛 Your chords sounded {shift === 11 ? 'a half step' : 'a whole step'} <b>lower</b> than expected every time. Is your guitar tuned down? Tune up with the 🎚 Tuner tab
        {shift === 11 && getCapo() === 0 && <>, or if it's on purpose: <button className="chip-btn" onClick={() => window.dispatchEvent(new CustomEvent('gc-set-capo', { detail: -1 }))}>I'm tuned ½ step down</button></>}.</p>
    );
  }
  if (fret < 1 || fret > 9) return null;
  return (
    <p className="tip">
      🎚 Your chord shapes looked right but sounded <b>{shift} fret{shift > 1 ? 's' : ''} higher</b> every time. Do you have a capo on fret {fret}?{' '}
      <button className="chip-btn" onClick={() => window.dispatchEvent(new CustomEvent('gc-set-capo', { detail: fret }))}>Yes, set capo {fret}</button>
    </p>
  );
}

/** "Verse", or "Verse 2" when the name repeats. */
function partLabel(c: Chart, i: number) {
  const name = c.sections[i].name;
  const same = c.sections.filter(x => x.name === name).length;
  return same > 1 ? `${name} ${c.sections.slice(0, i + 1).filter(x => x.name === name).length}` : name;
}

function mult(streak: number) { return Math.min(MAX_MULT, 1 + Math.floor(streak / 10)); }
function starsFor(acc: number) { return acc >= 95 ? 5 : acc >= 85 ? 4 : acc >= 70 ? 3 : acc >= 50 ? 2 : acc >= 25 ? 1 : 0; }
const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
function noteName(m: number) { return NAMES[((Math.round(m) % 12) + 12) % 12]; }
function hexA(hex: string, a: number) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
function outlined(g: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, color: string) {
  g.font = `700 ${Math.round(size)}px "Fredoka Variable", system-ui`;
  g.lineJoin = 'round';
  g.lineWidth = Math.max(3, size / 4.5); g.strokeStyle = INK; g.strokeText(text, x, y);
  g.fillStyle = color; g.fillText(text, x, y);
}
function bubbleText(g: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, color: string) {
  g.font = `700 ${Math.round(size)}px "Fredoka Variable", system-ui`;
  const w = g.measureText(text).width + size * 1.2, h = size * 1.5;
  roundRect(g, x - w / 2 + 2, y - h / 2 + 3, w, h, h / 2, INK);
  roundRect(g, x - w / 2, y - h / 2, w, h, h / 2, color);
  g.lineWidth = 2; g.strokeStyle = INK; g.stroke();
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.fillText(text, x, y + size * 0.36);
}
function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, fill: string | CanvasGradient) {
  g.beginPath(); g.roundRect(x, y, w, h, r); g.fillStyle = fill; g.fill();
}
function drawGem(g: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, label: string) {
  const ry = r * 0.62;
  g.beginPath(); g.ellipse(x, y + r * 0.22, r + 2, ry + 2, 0, 0, Math.PI * 2); g.fillStyle = INK; g.fill(); // shadow / outline
  g.beginPath(); g.ellipse(x, y + r * 0.12, r, ry, 0, 0, Math.PI * 2); g.fillStyle = darken(color, 0.35); g.fill(); // side
  g.beginPath(); g.ellipse(x, y - r * 0.05, r * 0.92, ry * 0.86, 0, 0, Math.PI * 2); g.fillStyle = color; g.fill(); // top
  g.lineWidth = Math.max(1.5, r * 0.09); g.strokeStyle = INK; g.stroke();
  g.beginPath(); g.ellipse(x - r * 0.3, y - r * 0.28, r * 0.32, ry * 0.22, -0.2, 0, Math.PI * 2); g.fillStyle = 'rgba(255,255,255,0.65)'; g.fill(); // shine
  if (r > 7) {
    g.font = `700 ${Math.round(r * 0.95)}px "Fredoka Variable", system-ui`;
    g.textAlign = 'center'; g.lineJoin = 'round';
    g.lineWidth = Math.max(2, r * 0.22); g.strokeStyle = INK; g.strokeText(label, x, y + r * 0.28);
    g.fillStyle = '#fff'; g.fillText(label, x, y + r * 0.28);
  }
}

/** Where you are in the song: coloured section blocks with a moving playhead. */
function TrackBar({ chart, pos }: { chart: Chart; pos: number }) {
  const total = Math.max(1, chart.totalBeats);
  const beat = 60 / chart.bpm;
  const COLORS = ['#ff4f9a', '#3ee6ff', '#ffd23f', '#5cff8a', '#c084fc', '#ff9f1c'];
  const names = [...new Set(chart.sections.map(s => s.name))];
  let curIdx = 0;
  chart.sections.forEach((s, i) => { if (s.beat <= pos) curIdx = i; });
  const bar = Math.min(Math.floor(pos / chart.beatsPerBar) + 1, Math.ceil(total / chart.beatsPerBar));
  return (
    <div className="trackbar">
      <div className="trackbar-info">
        <b>{chart.sections[curIdx]?.name ?? ''}{getCapo() !== 0 && <span className="capo-tag">{getCapo() > 0 ? `Capo ${getCapo()}` : '½ step down'}</span>}</b>
        <span>Bar {bar}/{Math.ceil(total / chart.beatsPerBar)} · {fmtTime(pos * beat)} / {fmtTime(total * beat)}</span>
      </div>
      <div className="trackbar-track">
        {chart.sections.map((s, i) => {
          const end = chart.sections[i + 1]?.beat ?? total;
          return (
            <div key={i} className={'tb-seg' + (i === curIdx ? ' cur' : '')}
              style={{ left: `${(s.beat / total) * 100}%`, width: `${((end - s.beat) / total) * 100}%`, background: COLORS[names.indexOf(s.name) % COLORS.length] }}
              title={s.name}>
              <span>{s.name}</span>
            </div>
          );
        })}
        <div className="tb-head" style={{ left: `${Math.min(100, (pos / total) * 100)}%` }} />
      </div>
    </div>
  );
}

/** A little fretboard showing where the current (and next) note is. */
export function NoteNeck({ string, fret, next }: { string: number; fret: number; next?: { string: number; fret: number } }) {
  const maxF = Math.max(fret, next?.fret ?? 0);
  const start = maxF > 5 ? Math.max(1, Math.min(fret, next?.fret ?? fret) - 1) : 1;
  const frets = 5;
  const W = 250, H = 92, left = 30, top = 10, fw = (W - left - 10) / frets, sh = (H - top - 18) / 5;
  const yOf = (s: number) => top + (s - 1) * sh; // string 1 (high e) on top, like tab
  const xOf = (f: number) => f === 0 ? left - 12 : left + (f - start + 0.5) * fw;
  return (
    <div className="note-neck">
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ maxWidth: 280 }}>
        <rect x={left} y={top - 4} width={W - left - 10} height={sh * 5 + 8} rx={6} fill="#6b3f1f" stroke={INK} strokeWidth={3} />
        {Array.from({ length: frets + 1 }, (_, i) => (
          <line key={i} x1={left + i * fw} x2={left + i * fw} y1={top - 4} y2={top + sh * 5 + 4} stroke={i === 0 && start === 1 ? '#f5ede3' : '#c9a36b'} strokeWidth={i === 0 && start === 1 ? 5 : 2} />
        ))}
        {[1, 2, 3, 4, 5, 6].map(s => (
          <g key={s}>
            <line x1={left} x2={W - 10} y1={yOf(s)} y2={yOf(s)} stroke="#e8e0d0" strokeWidth={0.8 + s * 0.35} />
            <text x={6} y={yOf(s) + 4} className="neck-label">{STRING_LABEL[s]}</text>
          </g>
        ))}
        {Array.from({ length: frets }, (_, i) => (
          <text key={i} x={left + (i + 0.5) * fw} y={H - 2} textAnchor="middle" className="neck-fret">{start + i}</text>
        ))}
        {next && !(next.string === string && next.fret === fret) && (
          <circle cx={xOf(next.fret)} cy={yOf(next.string)} r={8} fill="none" stroke="#fff" strokeWidth={2.5} strokeDasharray="3 3" />
        )}
        <circle cx={xOf(fret)} cy={yOf(string)} r={10} fill="#ffd23f" stroke={INK} strokeWidth={3} />
        <text x={xOf(fret)} y={yOf(string) + 4} textAnchor="middle" className="neck-dot">{fret}</text>
      </svg>
      <div className="small"><b>{STRING_LABEL[string]} string</b> ({stringOrdinal(string)}), {fret === 0 ? 'open' : `fret ${fret}`}{next ? <span className="muted"> · next: {STRING_LABEL[next.string]} {next.fret === 0 ? 'open' : next.fret}</span> : null}</div>
    </div>
  );
}
function stringOrdinal(s: number) { return ['', '1st', '2nd', '3rd', '4th', '5th', '6th'][s]; }

function timingAdvice(avg: number, hits: number): string {
  if (!hits) return 'No notes were detected. Check the microphone permission and play a little louder.';
  const ms = Math.round(avg * 1000);
  if (Math.abs(ms) < 25) return `Your timing is right on the beat (average ${ms >= 0 ? '+' : ''}${ms} ms). Nice!`;
  if (ms < 0) return `You tend to play ${-ms} ms early: you're rushing. Relax and let the gem reach the circle.`;
  return `You tend to play ${ms} ms late: you're dragging. Get your hand ready sooner. (If it always says this, run the timing calibration.)`;
}

/** Measures the delay between the beat you hear and the strum the microphone picks up. */
export function Calibration({ onDone }: { onDone: (v: number) => void }) {
  const [latency, setLat] = useState(getLatency());
  const [status, setStatus] = useState('');
  const [running, setRunning] = useState(false);
  const ticks = useRef<number[]>([]);
  const onsets = useRef<number[]>([]);
  const listener = useListener('chord', undefined, (t) => { onsets.current.push(t); });
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const run = async () => {
    const ac = getCtx();
    if (!await listener.start()) { setStatus(''); return; }
    onsets.current = [];
    ticks.current = [];
    setRunning(true);
    const bpm = 80, n = 12, b = 60 / bpm;
    const st = ac.currentTime + 0.5;
    for (let i = 0; i < n; i++) {
      const t = st + i * b;
      tick(t, i % 4 === 0, 0.35);
      if (i >= 4) ticks.current.push(t);
    }
    setStatus('Listen to the first 4 ticks, then strum on every tick…');
    timer.current = window.setTimeout(() => {
      const offs: number[] = [];
      for (const tk of ticks.current) {
        const near = onsets.current.filter(o => Math.abs(o - tk) < 0.35).sort((a, c) => Math.abs(a - tk) - Math.abs(c - tk))[0];
        if (near !== undefined) offs.push(near - tk);
      }
      setRunning(false);
      listener.stop();
      if (offs.length < 5) { setStatus(`Only heard ${offs.length} of 8 strums. Strum louder or move closer to the mic, then try again.`); return; }
      offs.sort((a, c) => a - c);
      const v = Math.max(-0.1, Math.min(0.4, offs[Math.floor(offs.length / 2)]));
      setLat(v); setLatency(v); onDone(v);
      setStatus(`Done: measured ${Math.round(v * 1000)} ms. Saved.`);
    }, (n * b + 1) * 1000);
  };

  return (
    <div className="card">
      <h3>Timing calibration</h3>
      <p className="muted small">
        Phones and computers add a small delay to the sound. Strum muted strings (or any chord) exactly on 8 ticks so the game can
        line up its timing with your playing. Do this once per device, with the setup you'll play with (speakers or headphones).
      </p>
      <div className="btn-row">
        <button className="btn btn-primary" disabled={running} onClick={run}>{running ? 'Strum on the ticks…' : '▶ Calibrate'}</button>
      </div>
      {status && <p className="small">{status}</p>}
      {listener.error && <p className="error">{listener.error}</p>}
      <label className="slider">Delay: {Math.round(latency * 1000)} ms
        <input type="range" min={-100} max={400} step={5} value={Math.round(latency * 1000)}
          onChange={e => { const v = +e.target.value / 1000; setLat(v); setLatency(v); onDone(v); }} />
      </label>
    </div>
  );
}
