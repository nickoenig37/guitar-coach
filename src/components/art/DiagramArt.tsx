// Pictures for "Read a chord picture".
import { useState } from 'react';
import { getChord } from '../../music/chords';
import { ChordBox, Fingertip, Label, PlayButton, Scene, Tag, Tube } from './kit';
import { hush, strum, useHush } from './sound';
import { BAD, CREAM, FINGER, GAUGE, GOOD, INK, METAL, NECK, PINK, SKIN, SKIN_DARK, STRING, WOOD, YELLOW } from './theme';

const PANEL = '#33206b';

/** An empty chord box in the same proportions as ChordDiagram. */
function Box({ x, y, w, h, frets }: { x: number; y: number; w: number; h: number; frets: number }) {
  return (
    <g stroke={CREAM} strokeLinecap="round">
      {Array.from({ length: frets + 1 }, (_, i) => <path key={i} d={`M${x} ${y + i * h / frets} h${w}`} strokeWidth={i ? 2 : 7} />)}
      {[0, 1, 2, 3, 4, 5].map(s => <path key={s} d={`M${x + s * w / 5} ${y} v${h}`} strokeWidth={4 - s * 0.55} />)}
    </g>
  );
}

/** The real top of a neck, upright, with its nut at y. */
function Neck({ x, y, w, h, frets, head = true }: { x: number; y: number; w: number; h: number; frets: number; head?: boolean }) {
  return (
    <g strokeLinejoin="round">
      {head && <>
        <path d={`M${x} ${y} L${x - 12} ${y - 10} L${x - 7} ${y - 48} Q${x + w / 2} ${y - 58} ${x + w + 7} ${y - 48} L${x + w + 12} ${y - 10} L${x + w} ${y} Z`} fill={WOOD} stroke={INK} strokeWidth="4" />
        {[0, 1, 2].map(i => [x - 17, x + w + 17].map(cx => <rect key={`${i}${cx}`} x={cx - 6} y={y - 45 + i * 12.5} width="12" height="8" rx="3" fill={METAL} stroke={INK} strokeWidth="2.5" />))}
      </>}
      <rect x={x - 6} y={y} width={w + 12} height={h + 8} rx="2" fill={NECK} stroke={INK} strokeWidth="4" />
      {Array.from({ length: frets }, (_, i) => <path key={i} d={`M${x - 4} ${y + (i + 1) * h / frets} h${w + 8}`} stroke={METAL} strokeWidth="4" />)}
      {GAUGE.map((g, s) => <path key={s} d={`M${x + s * w / 5} ${y - (head ? 36 - (s < 3 ? s : 5 - s) * 10 : 0)} V${y + h + 6}`} stroke={STRING} strokeWidth={g * 0.75} />)}
      <rect x={x - 8} y={y - 4} width={w + 16} height="8" rx="2" fill={CREAM} stroke={INK} strokeWidth="3" />
    </g>
  );
}

export function UprightArt() {
  return (
    <Scene label="On the left, the top of a real guitar neck standing up and facing you. On the right, the same thing as a chord picture: six lines down for the strings, thickest on the left, and lines across for the frets.">
      <Neck x={42} y={66} w={64} h={120} frets={4} />
      <path d="M134 112 h24 m-9 -9 l9 9 l-9 9" fill="none" stroke={INK} strokeWidth="11" strokeLinecap="round" strokeLinejoin="round" /><path d="M134 112 h24 m-9 -9 l9 9 l-9 9" fill="none" stroke={YELLOW} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="176" y="8" width="136" height="184" rx="14" fill={PANEL} stroke={INK} strokeWidth="4" />
      <Box x={209} y={52} w={70} h={110} frets={4} />
      <Label x={209} y={181} size={13}>thick</Label><Label x={279} y={181} size={13}>thin</Label>
      <Label x={244} y={34} size={13}>head end</Label>
    </Scene>
  );
}

/** Your left hand held up with the palm towards you: the numbers run 1 to 4 from the thumb side. */
export function FingersArt() {
  const f: [string, string, string, number, number][] = [
    ['M62 122 L50 62', FINGER.index, '1', 50, 60], ['M82 116 L78 44', FINGER.middle, '2', 78, 42],
    ['M102 118 L107 54', FINGER.ring, '3', 107, 52], ['M120 128 L133 80', FINGER.pinky, '4', 133, 78],
  ];
  return (
    <Scene label="Your left hand with numbered fingertips next to a C chord picture. Index is 1 and blue, middle is 2 and green, ring is 3 and orange, pinky is 4 and purple. The dots on the chord use the same numbers and colours.">
      <Tube d="M92 214 V170" w={44} />
      <Tube d="M58 160 Q34 146 20 118" w={21} />
      {f.map(([d, , n]) => <Tube key={n} d={d} w={20} />)}
      <path d="M53 122 Q50 178 74 184 H112 Q132 172 129 126 Q112 108 92 112 Q66 108 53 122 Z" fill={SKIN} stroke={INK} strokeWidth="4" strokeLinejoin="round" />
      <path d="M56 126 L68 118 L112 118 L126 130 L120 150 H60 Z" fill={SKIN} /><path d="M60 146 L66 168" stroke={SKIN} strokeWidth="18" strokeLinecap="round" />
      <path d="M66 132 Q88 144 118 134 M64 146 Q74 152 76 172" fill="none" stroke={SKIN_DARK} strokeWidth="3" strokeLinecap="round" />
      {f.map(([, c, n, x, y]) => <g key={n}><circle cx={x} cy={y} r="11.5" fill={c} stroke={INK} strokeWidth="3" /><text x={x} y={y + 5.5} fontSize="15.5" fontWeight="700" textAnchor="middle" fill={INK}>{n}</text></g>)}
      <Label x={90} y={20} size={13.5}>Your left hand</Label>
      <rect x="172" y="8" width="140" height="184" rx="14" fill={PANEL} stroke={INK} strokeWidth="4" />
      <ChordBox chord={getChord('C')!} x={171} y={10} w={140} h={178} />
    </Scene>
  );
}

/** A dot in the gap means: fingertip in that gap, close to the metal strip below it. */
export function GapArt() {
  return (
    <Scene label="On the left, a dot in the second gap of a chord picture. On the right, a real fingertip in the same gap on the neck, right next to the metal strip.">
      <rect x="8" y="8" width="136" height="184" rx="14" fill={PANEL} stroke={INK} strokeWidth="4" />
      <Box x={36} y={32} w={70} h={144} frets={3} />
      {[1, 2, 3].map(i => <text key={i} x={119} y={13 + i * 48} fontSize="15" fontWeight="600" fill={i === 2 ? YELLOW : '#ddd0ff'}>{i}</text>)}
      <circle cx="64" cy="104" r="13" fill={FINGER.middle} stroke={INK} strokeWidth="3" /><text x="64" y="109.5" fontSize="16" fontWeight="700" textAnchor="middle" fill={INK}>2</text>
      <Neck x={176} y={32} w={70} h={144} frets={3} head={false} />
      <Fingertip x={190} y={108} w={33} len={170} color={FINGER.middle} n={2} rot={82} />
      <Tag x={258} y={166} to={[214, 129]}>By the metal</Tag>
    </Scene>
  );
}

export function OpenMutedArt() {
  const [n, setN] = useState(0);
  useHush();
  const D = getChord('D')!;
  // where ChordDiagram draws its strings, in this picture's units
  const k = 152 / 162, sx = (s: number) => 10 + (26 + s * 22) * k;
  return (
    <>
      <Scene label="A D chord picture. Red crosses above the two thickest strings: don't play them. A green O above the third: let it ring open. Strum only the four thinnest strings.">
        <rect x="8" y="6" width="160" height="188" rx="14" fill={PANEL} stroke={INK} strokeWidth="4" />
        {n > 0 && [2, 3, 4, 5].map(s => <path key={`${n}-${s}`} className="art-buzz sideways fade" d={`M${sx(s)} ${10 + 58 * k} V188`} stroke={YELLOW} strokeWidth="8" strokeLinecap="round" />)}
        <ChordBox chord={D} x={10} y={10} w={152} h={180} />
        <circle cx="204" cy="52" r="15" fill="none" stroke={INK} strokeWidth="10" /><circle cx="204" cy="52" r="15" fill="none" stroke={GOOD} strokeWidth="5" />
        <Label x={232} y={49} anchor="start" size={16}>Play it</Label><Label x={232} y={65} anchor="start" size={12.5}>no finger</Label>
        <path d="M192 96 l24 24 m0 -24 l-24 24" stroke={INK} strokeWidth="13" strokeLinecap="round" /><path d="M192 96 l24 24 m0 -24 l-24 24" stroke={BAD} strokeWidth="7" strokeLinecap="round" />
        <Label x={232} y={105} anchor="start" size={16}>Skip it</Label><Label x={232} y={121} anchor="start" size={12.5}>don't strum</Label>
        <circle cx="204" cy="162" r="14" fill={PINK} stroke={INK} strokeWidth="3" /><path d="M198 162 h12 m-5 -5 l5 5 l-5 5" stroke="#fff" strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <Label x={232} y={159} anchor="start" size={16}>Strum 4</Label><Label x={232} y={175} anchor="start" size={12.5}>thin strings</Label>
      </Scene>
      <PlayButton onClick={() => { hush(); strum(D); setN(n + 1); }}>Hear D</PlayButton>
    </>
  );
}
