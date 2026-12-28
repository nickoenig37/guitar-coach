// Moving pictures that keep time: counting, strumming, boom-chick, Travis picking.
import type { CSSProperties, ReactNode } from 'react';
import { click } from '../../audio/engine';
import { getChord, OPEN_MIDI } from '../../music/chords';
import { Label, Pick, PlayButton, Scene, StringsClose, Tube } from './kit';
import { pluck, strum, usePattern } from './sound';
import { CREAM, CYAN, FINGER, INK, NAIL, ORANGE, PINK, SKIN, SKIN_DARK, WOOD_DARK, YELLOW } from './theme';

/** A row of counts. Extra marks (arrows, words) go above each one. */
function Counts({ names, cur, y = 178, above, color }: { names: string[]; cur: number; y?: number; above?: (i: number, on: boolean) => ReactNode; color?: (i: number) => string }) {
  const gap = names.length > 4 ? 38 : 68;
  return (
    <g>
      {names.map((n, i) => {
        const on = cur === i, big = n !== '&', x = 160 + (i - (names.length - 1) / 2) * gap;
        return (
          <g key={i} transform={`translate(${x} 0)`}>
            {above?.(i, on)}
            <g className="art-beat" style={{ transform: `translateY(${y}px) scale(${on ? 1.18 : 1})` }}>
              <circle r={big ? 15 : 12} fill={on ? color?.(i) ?? YELLOW : big ? CREAM : '#cdbdf5'} stroke={INK} strokeWidth="3.5" />
              <text y={big ? 6 : 5} fontSize={big ? 17 : 14} fontWeight="700" textAnchor="middle" fill={INK}>{n}</text>
            </g>
          </g>
        );
      })}
    </g>
  );
}

const EIGHTHS = ['1', '&', '2', '&', '3', '&', '4', '&'];

/** Tap your foot: two bars of four, with the click. */
export function TapArt() {
  const { tick, playing, toggle } = usePattern(84, 1, (t, time) => click(time, t % 4 === 0));
  const cur = playing ? tick % 8 : -1;
  return (
    <>
      <Scene label="A cowboy boot tapping along to two groups of four counts: 1, 2, 3, 4, and again 1, 2, 3, 4. Each group is one bar.">
        <path d="M0 116 H320" stroke={INK} strokeWidth="5" /><path d="M0 118 H320 V184 Q320 200 304 200 H16 Q0 200 0 184 Z" fill="#432b85" />
        <g className={playing ? 'art-tap' : ''} style={{ '--beat': `${60 / 84}s` } as CSSProperties}>
          <path d="M118 12 H164 L160 66 Q166 78 192 82 Q222 86 222 104 H112 Q108 90 116 72 Z" fill={WOOD_DARK} stroke={INK} strokeWidth="5" strokeLinejoin="round" />
          <path d="M108 104 H224 V112 H146 L142 116 H112 Z" fill={INK} stroke={INK} strokeWidth="3" strokeLinejoin="round" />
          <path d="M118 12 Q141 28 164 12 L163 24 Q141 40 119 24 Z" fill={YELLOW} stroke={INK} strokeWidth="4" strokeLinejoin="round" />
          <path d="M128 48 Q140 58 152 48 M126 58 Q140 70 154 58" fill="none" stroke={ORANGE} strokeWidth="4" strokeLinecap="round" />
          <path d="M184 84 Q180 94 184 102" fill="none" stroke={INK} strokeWidth="3" />
        </g>
        <path d="M234 100 l14 -6 M232 86 l12 -10" stroke={CYAN} strokeWidth="5" strokeLinecap="round" />
        {[0, 1].map(b => (
          <g key={b}>
            <rect x={8 + b * 154} y="128" width="150" height="62" rx="14" fill={cur >= 0 && Math.floor(cur / 4) === b ? '#7458cf' : '#33206b'} stroke={INK} strokeWidth="3.5" />
            <text x={83 + b * 154} y="145" fontSize="12.5" fontWeight="600" textAnchor="middle" fill={CREAM}>{b ? 'next bar' : 'one bar'}</text>
            {[0, 1, 2, 3].map(i => {
              const on = cur === b * 4 + i;
              return <g key={i} className="art-beat" style={{ transform: `translate(${31 + b * 154 + i * 35}px, 168px) scale(${on ? 1.18 : 1})` }}><circle r="14" fill={on ? (i ? YELLOW : PINK) : CREAM} stroke={INK} strokeWidth="3" /><text y="5.5" fontSize="16" fontWeight="700" textAnchor="middle" fill={INK}>{i + 1}</text></g>;
            })}
          </g>
        ))}
      </Scene>
      <PlayButton playing={playing} onClick={toggle}>Count with me</PlayButton>
    </>
  );
}

/** The strumming hand as others see it: arm from the left, pick pointing at the strings. The pick's point is at 0,0. */
export function StrumHand() {
  return (
    <g>
      <Pick x={0} y={0} s={0.95} rot={-8} />
      <Tube d="M-190 -112 L-92 -62" w={42} fill={PINK} /><Tube d="M-96 -64 L-70 -52" w={29} />
      <Tube d="M-46 -66 Q-22 -62 -5 -34" w={17} />
      <path d="M-82 -66 Q-66 -84 -42 -76 L-26 -56 L-30 -22 Q-52 -8 -70 -24 Q-84 -36 -82 -66 Z" fill={SKIN} stroke={INK} strokeWidth="4.5" strokeLinejoin="round" />
      <path d="M-88 -72 L-70 -72 L-66 -44 L-80 -46 Z" fill={SKIN} />
      <Tube d="M-56 -24 Q-44 -8 -36 -20" w={13} /><Tube d="M-44 -34 Q-30 -14 -23 -27" w={14} />
      <Tube d="M-44 -54 Q-18 -52 -8 -26" w={16} />
      <path d="M-60 -64 L-44 -61 L-44 -46 L-60 -42 Z" fill={SKIN} />
      <path d="M-9 -34 Q-4 -30 -3 -23" fill="none" stroke={NAIL} strokeWidth="5" strokeLinecap="round" />
      <path d="M-30 -52 q4 4 4 9" fill="none" stroke={SKIN_DARK} strokeWidth="3" strokeLinecap="round" />
    </g>
  );
}

const arrow = (up: boolean, on: boolean, faint = false) => {
  const d = up ? 'M0 24 V4 M-7 11 L0 3 L7 11' : 'M0 2 V22 M-7 15 L0 23 L7 15';
  return <g transform="translate(0 130)" fill="none" strokeLinecap="round" strokeLinejoin="round" opacity={faint ? 0.35 : 1}><path d={d} stroke={INK} strokeWidth="11" /><path d={d} stroke={on ? CREAM : up ? CYAN : YELLOW} strokeWidth="5.5" /></g>;
};

/** Hand goes down on every number and comes back up on every "and". `ups` also lets the up-strokes sound. */
export function StrumArt({ ups = false }: { ups?: boolean }) {
  const Em = getChord('Em')!, bpm = 66;
  const { tick, playing, toggle } = usePattern(bpm, 2, (t, time) => {
    if (t % 2 === 0) { click(time, t % 8 === 0); strum(Em, 'down', time, { volume: 0.24 }); }
    else if (ups) strum(Em, 'up', time, { volume: 0.24 });
  });
  const cur = playing ? tick % 8 : -1, down = cur % 2 === 0;
  const lit = cur < 0 ? [] : down ? [0, 1, 2, 3, 4, 5] : ups ? [2, 3, 4, 5] : [];
  return (
    <>
      <Scene label={ups ? 'A strumming hand going down across the strings on 1, 2, 3, 4 and back up on every "and" in between.' : 'A strumming hand going down across the strings on 1, 2, 3 and 4. The 1 is marked: change chords here.'}>
        <StringsClose h={118} lit={lit} tick={tick} litColor={down ? YELLOW : CYAN} holeX={150} />
        <clipPath id="art-strum"><path d="M0 16 Q0 0 16 0 H304 Q320 0 320 16 V116 H0 Z" /></clipPath>
        <g clipPath="url(#art-strum)"><g transform="translate(172 70)"><g className={playing ? 'art-strum' : ''} style={{ '--beat': `${60 / bpm}s` } as CSSProperties}><StrumHand /></g></g></g>
        {ups
          ? <Counts names={EIGHTHS} cur={cur} above={(i, on) => arrow(i % 2 === 1, on)} color={i => (i % 2 ? CYAN : YELLOW)} />
          : <><Counts names={['1', '2', '3', '4']} cur={cur < 0 ? -1 : down ? cur / 2 : -1} above={(_, on) => arrow(false, on)} />
            <Label x={22} y={140} size={12.5} fill="#ff9ccb">new</Label><Label x={22} y={154} size={12.5} fill="#ff9ccb">chord</Label></>}
      </Scene>
      <PlayButton playing={playing} onClick={toggle}>{ups ? 'Down and up' : 'Strum with me'}</PlayButton>
    </>
  );
}

const G = getChord('G')!;
const gNote = (s: number) => OPEN_MIDI[s] + G.frets[s];
const stringAt = (s: number) => 28 + s * 15; // as in StringsClose, 118 high

/** A name tag on a string; it grows while that string sounds. */
function Pill({ x, y, fill, on, children }: { x: number; y: number; fill: string; on: boolean; children: string }) {
  return (
    <g className="art-beat" style={{ transform: `translate(${x}px, ${y}px) scale(${on ? 1.25 : 1})` }}>
      <rect x="-31" y="-10" width="62" height="20" rx="10" fill={fill} stroke={INK} strokeWidth="3" /><text y="4.8" fontSize="13.5" fontWeight="700" textAnchor="middle" fill={INK}>{children}</text>
    </g>
  );
}

/** Boom-chick on a G chord. `swap` alternates the bass string. */
export function BoomArt({ swap = false }: { swap?: boolean }) {
  const bass = (t: number) => (swap && t % 4 === 2 ? 1 : 0);
  const { tick, playing, toggle } = usePattern(92, 1, (t, time) => {
    if (t % 2 === 0) pluck(gNote(bass(t)), time, 0.6);
    else strum(G, 'down', time, { volume: 0.26, skip: 3, ring: 1.2 });
  });
  const cur = playing ? tick % 4 : -1, boom = cur % 2 === 0;
  const lit = cur < 0 ? (swap ? [0, 1] : [0]) : boom ? [bass(cur)] : [3, 4, 5];
  const pickY = cur < 0 ? stringAt(0) + 4 : boom ? stringAt(bass(cur)) + 5 : stringAt(5) + 6;
  const word = (i: number, on: boolean) => <Label x={0} y={150} size={16} fill={on ? CREAM : i % 2 ? CYAN : '#ff9ccb'}>{i % 2 ? 'chick' : 'boom'}</Label>;
  return (
    <>
      <Scene label={swap ? 'Boom on the thickest string on beat 1, chick on beat 2, boom on the next string on beat 3, chick on beat 4.' : 'Boom, one thick string, on beats 1 and 3. Chick, a brush of the thin strings, on beats 2 and 4.'}>
        <StringsClose h={118} lit={lit} litColor={cur < 0 || boom ? PINK : CYAN} tick={tick} holeX={110} />
        <g className="art-pick" style={{ transform: `translate(96px, ${pickY}px)` }}><Pick x={0} y={0} s={0.72} rot={-10} /></g>
        {cur < 0 && !swap && <><path d="M146 66 V106 M138 98 L146 107 L154 98" fill="none" stroke={INK} strokeWidth="11" strokeLinecap="round" strokeLinejoin="round" /><path d="M146 66 V106 M138 98 L146 107 L154 98" fill="none" stroke={CYAN} strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" /></>}
        {(swap ? [['beat 1', 0], ['beat 3', 1]] as const : [['boom', 0]] as const).map(([t, s]) => (
          <Pill key={t} x={s ? 202 : swap ? 150 : 198} y={stringAt(s)} fill={PINK} on={cur >= 0 && boom && bass(cur) === s}>{t}</Pill>
        ))}
        {!swap && <Pill x={198} y={stringAt(4)} fill={CYAN} on={cur >= 0 && !boom}>chick</Pill>}
        <Counts names={['1', '2', '3', '4']} cur={cur} above={word} color={i => (i % 2 ? CYAN : PINK)} />
      </Scene>
      <PlayButton playing={playing} onClick={toggle} />
    </>
  );
}

// Travis picking on G: thumb on the low E and D strings, middle on B, index on G.
const TRAVIS = [{ s: 0, f: 'thumb' }, { s: 4, f: 'middle' }, { s: 2, f: 'thumb' }, { s: 3, f: 'index' }] as const;

export function TravisArt({ fingers = false }: { fingers?: boolean }) {
  const { tick, playing, toggle } = usePattern(fingers ? 66 : 80, 2, (t, time) => {
    const hit = TRAVIS[t % 4];
    if (hit.f === 'thumb') pluck(gNote(hit.s), time, 0.55); else if (fingers) pluck(gNote(hit.s), time, 0.4);
  });
  const cur = playing ? tick % 8 : -1, now = cur < 0 ? null : TRAVIS[cur % 4];
  const sounding = now && (fingers || now.f === 'thumb') ? now : null;
  const bubble = (s: number, f: 'thumb' | 'index' | 'middle', x: number) => <Pill x={x} y={stringAt(s)} fill={FINGER[f]} on={sounding?.s === s}>{f}</Pill>;
  const dot = (i: number) => {
    const { f } = TRAVIS[i % 4];
    return fingers || f === 'thumb' ? <circle cy="144" r="8" fill={FINGER[f]} stroke={INK} strokeWidth="3" /> : null;
  };
  return (
    <>
      <Scene label={fingers ? 'On a G chord: thumb on 1, middle finger on "and", thumb on 2, index finger on "and", then the same again.' : 'The thumb plays the thickest string on beats 1 and 3, and the D string, two strings over, on beats 2 and 4.'}>
        <StringsClose h={118} lit={sounding ? [sounding.s] : []} litColor={sounding ? FINGER[sounding.f] : CREAM} tick={tick} holeX={130} />
        {bubble(0, 'thumb', 172)}{bubble(2, 'thumb', 172)}
        {fingers && <>{bubble(3, 'index', 112)}{bubble(4, 'middle', 60)}</>}
        {!fingers && [INK, CREAM].map((c, k) => <path key={c} d="M211 29 Q235 43 215 57 M226 57 l-11 1 l2 -11" fill="none" stroke={c} strokeWidth={k ? 4 : 9} strokeLinecap="round" strokeLinejoin="round" />)}
        {fingers
          ? <Counts names={EIGHTHS} cur={cur} above={dot} color={i => FINGER[TRAVIS[i % 4].f]} />
          : <Counts names={['1', '2', '3', '4']} cur={cur >= 0 ? Math.floor(cur / 2) : -1} above={(i, on) => <Label x={0} y={150} size={13.5} fill={on ? CREAM : '#ff9ccb'}>{i % 2 ? 'D string' : 'thick E'}</Label>} color={() => PINK} />}
      </Scene>
      <PlayButton playing={playing} onClick={toggle} />
    </>
  );
}

