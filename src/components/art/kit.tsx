// Building blocks for the lesson pictures: thick ink outlines, flat colours.
import type { ReactNode } from 'react';
import type { Chord } from '../../music/chords';
import { ChordDiagram } from '../ChordDiagram';
import { Icon } from '../Icon';
import { hush } from './sound';
import { BACK, BACK_LIGHT, BAD, CREAM, GAUGE, GOOD, INK, METAL, NAIL, NECK, NECK_DARK, PINK, SKIN, SKIN_DARK, STRING, WOOD, WOOD_DARK } from './theme';

/** The board every picture is drawn on. `label` describes it for screen readers. */
export function Scene({ label, children, plain }: { label: string; children: ReactNode; plain?: boolean }) {
  return (
    <svg className="art" viewBox="0 0 320 200" role="img" aria-label={label}>
      {!plain && <><rect width="320" height="200" rx="16" fill={BACK} /><circle cx="160" cy="104" r="88" fill={BACK_LIGHT} /></>}
      {children}
    </svg>
  );
}

/** A thick line with an ink outline: arms, fingers, strings, capos… */
export function Tube({ d, w, fill = SKIN, edge = 3, cap = 'round' }: { d: string; w: number; fill?: string; edge?: number; cap?: 'round' | 'butt' }) {
  return (
    <g fill="none" strokeLinecap={cap} strokeLinejoin="round">
      <path d={d} stroke={INK} strokeWidth={w + edge * 2} />
      <path d={d} stroke={fill} strokeWidth={w} />
    </g>
  );
}

/** Text with an ink outline, readable on any colour. */
export function Label({ x, y, children, size = 14, fill = CREAM, anchor = 'middle' }: { x: number; y: number; children: ReactNode; size?: number; fill?: string; anchor?: 'start' | 'middle' | 'end' }) {
  return <text x={x} y={y} fontSize={size} fill={fill} textAnchor={anchor} className="art-text">{children}</text>;
}

/** A dark tag with a pointer line to the thing it names. */
export function Tag({ x, y, to, children, w }: { x: number; y: number; to?: [number, number]; children: string; w?: number }) {
  const width = w ?? children.length * 7.4 + 14;
  return (
    <g>
      {to && <><path d={`M${x} ${y} L${to[0]} ${to[1]}`} stroke={INK} strokeWidth="6" strokeLinecap="round" /><path d={`M${x} ${y} L${to[0]} ${to[1]}`} stroke={CREAM} strokeWidth="2.5" strokeLinecap="round" /><circle cx={to[0]} cy={to[1]} r="4" fill={CREAM} stroke={INK} strokeWidth="2" /></>}
      <rect x={x - width / 2} y={y - 11} width={width} height="22" rx="11" fill={CREAM} stroke={INK} strokeWidth="2.5" />
      <text x={x} y={y + 4.8} fontSize="13.5" fontWeight="600" textAnchor="middle" fill={INK}>{children}</text>
    </g>
  );
}

export function Mark({ x, y, ok, r = 12 }: { x: number; y: number; ok: boolean; r?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${r / 12})`}>
      <circle r="12" fill={ok ? GOOD : BAD} stroke={INK} strokeWidth="3" />
      <path d={ok ? 'M-5.5 .5 L-1.5 4.5 L6 -4.5' : 'M-4.5 -4.5 L4.5 4.5 M4.5 -4.5 L-4.5 4.5'} fill="none" stroke={ok ? INK : '#fff'} strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round" />
    </g>
  );
}

/** Two pictures next to each other, each on a 156 × 200 board: do this, not that. */
export function GoodBad({ label, good, bad, goodText, badText }: { label: string; good: ReactNode; bad: ReactNode; goodText: string; badText: string }) {
  const panel = (x: number, ok: boolean, el: ReactNode, text: string) => (
    <svg x={x} width="156" height="200" viewBox="0 0 156 200">
      <rect width="156" height="200" rx="14" fill={ok ? '#2f7f68' : '#94396f'} />
      <rect y="0" width="156" height="166" rx="14" fill={ok ? '#3c9a7c' : '#ab4682'} />
      {el}
      <Mark x={20} y={20} ok={ok} />
      <Label x={78} y={188} size={14.5}>{text}</Label>
    </svg>
  );
  return <Scene label={label} plain>{panel(0, true, good, goodText)}{panel(164, false, bad, badText)}</Scene>;
}

/** A guitar lying on its side with the neck to the right, as you see it when someone faces you. The sound hole is at 0,0. */
export function Guitar({ strings = true }: { strings?: boolean }) {
  return (
    <g strokeLinejoin="round" strokeLinecap="round">
      <path d="M148 -9 L156 -12 L190 -14 L194 0 L190 14 L156 12 L148 9 Z" fill={WOOD_DARK} stroke={INK} strokeWidth="4" />
      {[160, 171, 182].map(x => [-17, 17].map(y => <circle key={`${x}${y}`} cx={x} cy={y} r="4" fill={METAL} stroke={INK} strokeWidth="2.5" />))}
      <path d="M44 -8 C44 -26 33 -34 17 -34 C3 -34 -2 -28 -12 -28 C-24 -28 -28 -45 -50 -45 C-75 -45 -90 -25 -90 0 C-90 25 -75 45 -50 45 C-28 45 -24 28 -12 28 C-2 28 3 34 17 34 C33 34 44 26 44 8 Z" fill={WOOD} stroke={INK} strokeWidth="4.5" />
      <path d="M-79 -14 C-75 -28 -66 -36 -52 -37" fill="none" stroke="#ffd995" strokeWidth="4" />
      <circle r="17" fill={WOOD_DARK} stroke={INK} strokeWidth="2.5" /><circle r="12" fill={INK} />
      <rect x="-56" y="-16" width="10" height="32" rx="4" fill={NECK_DARK} stroke={INK} strokeWidth="3" />
      <rect x="15" y="-8.5" width="134" height="17" rx="2" fill={NECK} stroke={INK} strokeWidth="3.5" />
      {[42, 56, 71, 87, 105, 125].map(x => <path key={x} d={`M${x} -7 V7`} stroke={METAL} strokeWidth="2" />)}
      <path d="M147 -9 V9" stroke={CREAM} strokeWidth="4" />
      {strings && [0, 1, 2, 3, 4, 5].map(i => <path key={i} d={`M-51 ${-5.5 + i * 2.2} H148`} stroke={STRING} strokeWidth={1.4 - i * 0.13} />)}
    </g>
  );
}

/** The six strings over the sound hole, seen from the front: thickest at the top, neck off to the right. Fills 320 × h. */
export function StringsClose({ h = 128, lit = [], litColor = CREAM, dim = [], tick = 0, holeX = 130 }: { h?: number; lit?: number[]; litColor?: string; dim?: number[]; tick?: number; holeX?: number }) {
  return (
    <g>
      <clipPath id="art-top"><path d={`M0 16 Q0 0 16 0 H304 Q320 0 320 16 V${h} H0 Z`} /></clipPath>
      <g clipPath="url(#art-top)">
        <rect width="320" height={h} fill={WOOD} />
        <path d={`M0 12 H320 M0 ${h - 10} H320`} stroke="#ffc46b" strokeWidth="5" />
        <circle cx={holeX} cy={h / 2 + 6} r={h * 0.44} fill={WOOD_DARK} stroke={INK} strokeWidth="3" />
        <circle cx={holeX} cy={h / 2 + 6} r={h * 0.36} fill="#2b174f" stroke={INK} strokeWidth="3" />
        <rect x="236" y={h / 2 - 42} width="100" height="96" fill={NECK} stroke={INK} strokeWidth="4" />
        <path d={`M262 ${h / 2 - 40} V${h / 2 + 52} M292 ${h / 2 - 40} V${h / 2 + 52}`} stroke={METAL} strokeWidth="4" />
        {GAUGE.map((w, s) => {
          const y = h / 2 - 31 + s * 15, on = lit.includes(s);
          return (
            <g key={s} opacity={dim.includes(s) ? 0.4 : 1}>
              <path d={`M0 ${y} H320`} stroke={INK} strokeWidth={w + 3.5} />
              <path key={on ? tick : 'off'} className={on ? 'art-buzz' : ''} d={`M0 ${y} H320`} stroke={on ? litColor : STRING} strokeWidth={on ? w + 2 : w} />
            </g>
          );
        })}
      </g>
      <path d={`M0 ${h} H320`} stroke={INK} strokeWidth="4" />
    </g>
  );
}

/** A fingertip seen from the nail side, pointing down, its tip touching 0,0. */
export function Fingertip({ x, y, w = 34, len = 90, color, n, rot = 0 }: { x: number; y: number; w?: number; len?: number; color?: string; n?: number; rot?: number }) {
  const r = w / 2;
  return (
    <g transform={`translate(${x} ${y}) rotate(${rot})`}>
      <path d={`M${-r} ${-len} V${-r} A${r} ${r * 0.95} 0 0 0 ${r} ${-r} V${-len}`} fill={SKIN} stroke={INK} strokeWidth="4" strokeLinejoin="round" />
      <path d={`M${-r * 0.55} ${-w * 1.02} V${-w * 0.55} A${r * 0.55} ${r * 0.5} 0 0 0 ${r * 0.55} ${-w * 0.55} V${-w * 1.02} Q0 ${-w * 1.25} ${-r * 0.55} ${-w * 1.02} Z`} fill={NAIL} stroke={SKIN_DARK} strokeWidth="2" />
      <path d={`M${-r * 0.6} ${-w * 1.62} Q0 ${-w * 1.5} ${r * 0.6} ${-w * 1.62}`} fill="none" stroke={SKIN_DARK} strokeWidth="2.5" strokeLinecap="round" />
      {color && <><circle cy={-w * 1.95} r={r * 0.62} fill={color} stroke={INK} strokeWidth="2.5" />{n && <text transform={`translate(0 ${-w * 1.95}) rotate(${-rot})`} y="4.5" fontSize="13" fontWeight="700" textAnchor="middle" fill={INK}>{n}</text>}</>}
    </g>
  );
}

/** A guitar pick with its point at 0,0, pointing down. */
export function Pick({ x, y, s = 1, rot = 0 }: { x: number; y: number; s?: number; rot?: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${rot}) scale(${s})`}>
      <path d="M0 0 C-7 -7 -17 -22 -16 -32 C-15 -40 -7 -42 0 -42 C7 -42 15 -40 16 -32 C17 -22 7 -7 0 0 Z" fill={PINK} stroke={INK} strokeWidth="4" strokeLinejoin="round" />
      <path d="M-9 -31 C-8 -35 -4 -36 0 -36" fill="none" stroke="#ffd0e6" strokeWidth="3" strokeLinecap="round" />
    </g>
  );
}

/** The app's own chord picture, `w` wide, cut off after `h` (the string names at the bottom are left out). */
export function ChordBox({ chord, x, y, w, h, title = true }: { chord: Chord; x: number; y: number; w: number; h: number; title?: boolean }) {
  return <svg x={x} y={y} width={w} height={h} viewBox={`0 0 162 ${title ? 234 : 210}`} preserveAspectRatio="xMidYMin slice"><ChordDiagram chord={chord} width={162} title={title} /></svg>;
}

/** The big "hear it" button under a picture. */
export function PlayButton({ playing = false, onClick, children = 'Hear it' }: { playing?: boolean; onClick: () => void; children?: ReactNode }) {
  return <button className="btn art-play" onClick={onClick}><Icon name={playing ? 'stop' : 'play'} size={22} />{playing ? 'Stop' : children}</button>;
}

/** A row of choices under a picture. Each one starts from silence, so sounds are easy to compare. */
export function Choices<T extends string | number>({ label, options, value, onPick }: { label: string; options: readonly (readonly [T, string])[]; value: T; onPick: (v: T) => void }) {
  return (
    <div className="art-choices" role="group" aria-label={label}>
      {options.map(([v, text]) => <button key={v} className={'chip-btn' + (v === value ? ' on' : '')} aria-pressed={v === value} onClick={() => { hush(); onPick(v); }}>{text}</button>)}
    </div>
  );
}
