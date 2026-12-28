// Pictures for "Palm muting" and "Hammer-ons".
import { useState } from 'react';
import { getChord } from '../../music/chords';
import { StrumHand } from './BeatArt';
import { ChordBox, Choices, Fingertip, Label, Pick, PlayButton, Scene, Tag } from './kit';
import { pluck, strum, useHush, usePattern } from './sound';
import { CREAM, CYAN, GAUGE, GOOD, INK, METAL, NECK, NECK_DARK, PINK, STRING, WOOD, WOOD_DARK, YELLOW } from './theme';

const E = getChord('E')!;

/** The bridge end of the guitar from the front, thickest string at the top, neck off to the right. */
export function PalmArt() {
  const [on, setOn] = useState<'open' | 'mute'>('mute');
  useHush();
  const mute = on === 'mute';
  return (
    <>
      <Scene label={mute ? 'The edge of the strumming hand rests on the strings right beside the bridge.' : 'The strumming hand is lifted clear of the strings.'}>
        <clipPath id="art-palm"><rect width="320" height="200" rx="16" /></clipPath>
        <g clipPath="url(#art-palm)">
          <rect width="320" height="200" fill={WOOD} />
          <circle cx="290" cy="112" r="66" fill={WOOD_DARK} stroke={INK} strokeWidth="4" /><circle cx="290" cy="112" r="54" fill="#2b174f" stroke={INK} strokeWidth="3" />
          <path d="M34 34 H74 V190 H34 Q20 112 34 34 Z" fill={NECK_DARK} stroke={INK} strokeWidth="4.5" strokeLinejoin="round" />
          {mute && <rect x="78" y="52" width="38" height="126" rx="14" fill={PINK} opacity=".9" />}
          {GAUGE.map((w, s) => { const y = 66 + s * 19; return <g key={s}><path d={`M46 ${y} H330`} stroke={INK} strokeWidth={w + 3.5} /><path d={`M46 ${y} H330`} stroke={STRING} strokeWidth={w} /><circle cx="46" cy={y} r="5" fill={CREAM} stroke={INK} strokeWidth="2.5" /></g>; })}
          <rect x="66" y="54" width="8" height="120" rx="3" fill={CREAM} stroke={INK} strokeWidth="3" />
          <g className="art-move" style={{ transform: mute ? 'none' : 'translate(14px, -34px)' }}><g transform="translate(226 158) scale(1.72)"><StrumHand /></g></g>
          <Tag x={42} y={184} to={[54, 142]}>Bridge</Tag>
          {mute && <Tag x={150} y={186} to={[96, 134]}>Rest here</Tag>}
        </g>
      </Scene>
      <Choices label="Hear the difference" options={[['open', 'Ring'], ['mute', 'Chug']] as const} value={on} onPick={v => { setOn(v); strum(E, 'down', 0, v === 'mute' ? { ring: 0.3, volume: 0.5 } : {}); }} />
    </>
  );
}

const MUTES = [['light', 'Light'], ['medium', 'Medium'], ['heavy', 'Heavy']] as const;
const RING = { light: 0.9, medium: 0.4, heavy: 0.18 };

/** How long the sound lasts as the hand presses more. */
export function MuteAmountArt() {
  const [v, setV] = useState<'light' | 'medium' | 'heavy'>('light');
  useHush();
  const len = { light: 190, medium: 112, heavy: 46 };
  const wave = (n: number) => { let d = 'M100 0'; for (let i = 0; i < n; i += 13) d += ` q3.250 ${-34 * (1 - i / (n + 14))} 6.5 0 t6.5 0`; return d; };
  return (
    <>
      <Scene label="Three sounds drawn as waves. A light hand gives a long sound, a medium hand a shorter one, a heavy hand a short thump.">
        {MUTES.map(([id, name], i) => (
          <g key={id} transform={`translate(0 ${36 + i * 64})`} opacity={v === id ? 1 : 0.62}>
            <rect x="8" y="-28" width="304" height="56" rx="14" fill={v === id ? '#432b85' : '#4b3399'} stroke={v === id ? YELLOW : INK} strokeWidth="3.5" />
            <Label x={52} y={6} size={16}>{name}</Label>
            <path d={wave(len[id])} fill="none" stroke={INK} strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" /><path d={wave(len[id])} fill="none" stroke={[GOOD, YELLOW, PINK][i]} strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
          </g>
        ))}
      </Scene>
      <Choices label="How firmly the hand rests" options={MUTES} value={v} onPick={x => { setV(x); strum(E, 'down', 0, { ring: RING[x], volume: 0.5 }); }} />
    </>
  );
}

/** Pick the open string, then the finger drops and the note changes by itself. */
export function HammerArt() {
  const { tick, playing, toggle } = usePattern(92, 1, (t, time) => { if (t % 4 === 0) pluck(50, time, 0.6); else if (t % 4 === 1) pluck(52, time, 0.38); }, 8);
  const at = playing ? tick % 4 : -1, down = at >= 1;
  const line = down ? 'M0 98 L111 122 H131 L160 111 L320 92' : 'M0 98 L320 92';
  const step = (n: number, x: number, text: string, on: boolean) => (
    <g transform={`translate(${x} 183)`}><circle r="11" fill={on ? YELLOW : CREAM} stroke={INK} strokeWidth="3" /><text y="5" fontSize="14.5" fontWeight="700" textAnchor="middle" fill={INK}>{n}</text><Label x={18} y={5.5} anchor="start" size={15} fill={on ? YELLOW : CREAM}>{text}</Label></g>
  );
  return (
    <>
      <Scene label="One string from the side. First the pick plays the open string. Then a finger drops onto the string just behind the metal, and the note goes up without picking again.">
        <rect x="-4" y="128" width="328" height="34" fill={NECK} stroke={INK} strokeWidth="4" />
        {[40, 160].map(f => <path key={f} d={`M${f - 7} 127 Q${f - 7} 114 ${f} 114 Q${f + 7} 114 ${f + 7} 127 Z`} fill={METAL} stroke={INK} strokeWidth="3" />)}
        <rect x="212" y="120" width="112" height="42" fill={WOOD} stroke={INK} strokeWidth="4" />
        <path d={line} stroke={INK} strokeWidth="8.5" fill="none" strokeLinejoin="round" /><path key={at} className={at === 0 || at === 1 ? 'art-buzz' : ''} d={line} stroke={at === 0 ? CYAN : down ? GOOD : STRING} strokeWidth="4.5" fill="none" strokeLinejoin="round" />
        <g className="art-hammer" style={{ transform: `translateY(${down ? 0 : -52}px)` }}><Fingertip x={121} y={122} w={40} len={170} /></g>
        {!down && <g fill="none" strokeLinecap="round" strokeLinejoin="round"><path d="M160 46 V78 M151 69 L160 79 L169 69" stroke={INK} strokeWidth="11" /><path d="M160 46 V78 M151 69 L160 79 L169 69" stroke={YELLOW} strokeWidth="5.5" /></g>}
        <g className="art-hammer" style={{ transform: at === 0 ? 'translateY(9px)' : 'none' }}><Pick x={268} y={90} s={1.25} rot={10} /></g>
        {at === 1 && <path d="M88 108 l-13 -8 M86 124 h-15 M154 100 l10 -9" stroke={YELLOW} strokeWidth="5" strokeLinecap="round" />}
        <path d="M0 162 H320 V184 Q320 200 304 200 H16 Q0 200 0 184 Z" fill="#432b85" /><path d="M0 162 H320" stroke={INK} strokeWidth="4" />
        {step(1, 28, 'Pick', at === 0)}{step(2, 128, 'Drop the finger', at === 1)}
      </Scene>
      <PlayButton playing={playing} onClick={toggle} />
    </>
  );
}

const C = getChord('C')!;
const LIFTED = { ...C, frets: [-1, 3, 0, 0, 1, 0], fingers: [0, 3, 0, 0, 1, 0] };

/** C with the middle finger lifted, then dropped back on. */
export function HammerCArt() {
  const { tick, playing, toggle } = usePattern(84, 1, (t, time) => { if (t % 4 === 0) strum(LIFTED, 'down', time); else if (t % 4 === 1) pluck(52, time, 0.42); }, 8);
  const at = playing ? tick % 4 : -1;
  const k = 140 / 162, panel = (x: number, on: boolean, chord: typeof C, title: string) => (
    <g transform={`translate(${x} 0)`}>
      <rect x="4" y="6" width="150" height="188" rx="14" fill="#33206b" stroke={on ? YELLOW : INK} strokeWidth="4" />
      <Label x={79} y={29} size={14.5} fill={on ? YELLOW : CREAM}>{title}</Label>
      <ChordBox chord={chord} x={9} y={34} w={140} h={157} title={false} />
    </g>
  );
  // the middle finger's spot: D string (third from the left), fret 2
  const mx = 9 + (26 + 44) * k, my = 34 + (34 + 45) * k;
  return (
    <>
      <Scene label="Two C chord pictures. One: strum with finger 2 lifted off the D string. Two: drop finger 2 onto fret 2.">
        {panel(0, at === 0, LIFTED, '1. Strum')}{panel(162, at >= 1, C, '2. Drop finger 2')}
        <circle cx={mx} cy={my} r="9" fill="none" stroke={GOOD} strokeWidth="2.5" strokeDasharray="4 4" />
        {at === 1 && <circle className="art-ring" cx={mx + 162} cy={my} r="13" fill="none" stroke={YELLOW} strokeWidth="4" />}
      </Scene>
      <PlayButton playing={playing} onClick={toggle} />
    </>
  );
}

