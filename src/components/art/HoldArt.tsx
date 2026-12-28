// Pictures for "Hold the guitar and pick".
import { Guitar, Label, Pick, Scene, Tag, Tube } from './kit';
import { CYAN, INK, NAIL, NECK, NECK_DARK, PINK, SKIN, SKIN_DARK, STRING, WOOD_DARK, YELLOW } from './theme';

/** Someone sitting and facing you, so their right leg is on your left and the neck points to your right. */
export function SitArt() {
  return (
    <Scene label="A player in a cowboy hat sitting on a stool, facing you. The guitar rests on their right leg, the neck points to their left and slightly up, and the right arm lies over the body.">
      {/* stool */}
      <path d="M118 158 L108 204 M190 158 L200 204" stroke={INK} strokeWidth="11" strokeLinecap="round" /><path d="M118 158 L108 204 M190 158 L200 204" stroke={WOOD_DARK} strokeWidth="5" strokeLinecap="round" />
      <rect x="104" y="147" width="100" height="15" rx="7" fill={WOOD_DARK} stroke={INK} strokeWidth="4" />
      {/* left leg, then the body */}
      <Tube d="M168 142 L196 150 L196 210" w={24} fill="#2f6fd0" />
      <path d="M126 82 Q154 68 182 82 L180 148 H128 Z" fill={PINK} stroke={INK} strokeWidth="4.5" strokeLinejoin="round" />
      <Tube d="M140 142 L112 152 L110 210" w={26} fill="#3b82f6" />
      {/* head and hat */}
      <rect x="145" y="60" width="18" height="18" fill={SKIN} stroke={INK} strokeWidth="4" />
      <path d="M132 40 Q130 74 154 74 Q178 74 176 40 Z" fill={SKIN} stroke={INK} strokeWidth="4.5" strokeLinejoin="round" />
      <circle cx="146" cy="55" r="2.8" fill={INK} /><circle cx="163" cy="55" r="2.8" fill={INK} />
      <path d="M147 61 Q154.5 68 162 61" fill="none" stroke={INK} strokeWidth="3" strokeLinecap="round" />
      <path d="M134 38 C132 18 142 8 154 14 C166 8 176 18 174 38 Z" fill={YELLOW} stroke={INK} strokeWidth="4.5" strokeLinejoin="round" />
      <path d="M108 27 Q154 42 200 27 Q194 48 154 48 Q114 48 108 27 Z" fill={YELLOW} stroke={INK} strokeWidth="4.5" strokeLinejoin="round" />
      {/* left arm reaches the neck from behind */}
      <Tube d="M178 92 Q204 122 226 96" w={18} fill={PINK} />
      <g transform="translate(128 124) rotate(-13) scale(.88)"><Guitar /></g>
      {/* left-hand fingers on the strings */}
      {[0, 1, 2, 3].map(i => <Tube key={i} d={`M${219 + i * 9} ${108 - i * 2} V${98 - i * 2}`} w={6} edge={2} />)}
      {/* right arm over the top of the body */}
      <Tube d="M130 92 L88 92" w={19} fill={PINK} /><Tube d="M86 92 L116 116" w={14} />
      <ellipse cx="121" cy="119" rx="10" ry="8.5" transform="rotate(35 121 119)" fill={SKIN} stroke={INK} strokeWidth="3.5" />
      <Tag x={42} y={182} to={[106, 172]}>Right leg</Tag>
      <Tag x={264} y={132} to={[258, 101]}>Neck tilts up</Tag>
      <Tag x={42} y={58} to={[86, 86]}>Right arm</Tag>
    </Scene>
  );
}

/** Looking along the neck from its head: strings on the left, the player's palm on the right. */
export function ThumbArt() {
  return (
    <Scene label="The neck sliced through, seen from its end. The thumb presses on the back while a curved finger comes round from below and presses the strings on the front. There is a gap between the palm and the neck.">
      {/* hand: forearm and palm, then thumb behind */}
      <Tube d="M252 214 L222 158" w={52} />
      <Tube d="M226 146 Q222 108 204 82" w={27} />
      <path d="M212 84 Q206 72 199 70" fill="none" stroke={SKIN_DARK} strokeWidth="3" strokeLinecap="round" />
      {/* neck */}
      <path d="M136 42 H150 C182 44 190 66 190 84 C190 102 182 124 150 126 H136 Z" fill={WOOD_DARK} stroke={INK} strokeWidth="5" strokeLinejoin="round" />
      <rect x="126" y="40" width="16" height="88" rx="3" fill={NECK} stroke={INK} strokeWidth="4.5" />
      {[0, 1, 2, 3, 4, 5].map(i => <circle key={i} cx={120} cy={49 + i * 14} r={5.4 - i * 0.55} fill={STRING} stroke={INK} strokeWidth="2.5" />)}
      {/* finger coming round the front */}
      <Tube d="M206 172 Q150 178 104 152 Q72 128 78 98 Q82 77 100 77" w={27} />
      <path d="M196 160 Q210 160 215 150 L238 146 L246 176 L230 196 L196 184 Z" fill={SKIN} />
      <path d="M69 122 q8 2 13 -2 M112 142 q-2 8 -6 12" stroke={SKIN_DARK} strokeWidth="3" strokeLinecap="round" fill="none" />
      {/* air gap */}
      <path d="M160 134 Q180 132 194 120" fill="none" stroke={CYAN} strokeWidth="4" strokeDasharray="1 8" strokeLinecap="round" />
      <Tag x={274} y={62} to={[214, 88]}>Thumb</Tag>
      <Tag x={262} y={104} to={[190, 134]}>Air gap</Tag>
      <Tag x={48} y={50} to={[78, 84]}>Finger</Tag>
      <Label x={134} y={28} size={14}>Neck, seen from its end</Label>
      <Tag x={46} y={184} to={[118, 122]}>Strings</Tag>
    </Scene>
  );
}

function Fist({ thumb }: { thumb: boolean }) {
  return (
    <g>
      {/* curled fingers and palm */}
      <Tube d="M150 134 L96 138" w={26} fill={SKIN_DARK} />
      <path d="M156 34 Q118 26 104 52 L108 132 Q124 152 164 146 Z" fill={SKIN} stroke={INK} strokeWidth="5" strokeLinejoin="round" />
      {/* index finger, hooked round */}
      <Tube d="M122 52 L62 48 Q34 50 38 74 Q42 92 70 92 L104 94" w={27} />
      <path d="M112 41 L143 41 L143 66 L112 63.5 Z" fill={SKIN} />
      <Pick x={64} y={150} s={1.32} rot={4} />
      {thumb && <>
        <Tube d="M130 112 Q104 116 72 100" w={29} />
        <path d="M118 100 L150 92 L150 136 L118 126 Z" fill={SKIN} />
        <path d="M66 93 Q74 88 86 96 Q92 102 88 108 Q74 110 66 102 Q62 96 66 93 Z" fill={NAIL} stroke={SKIN_DARK} strokeWidth="2" />
      </>}
    </g>
  );
}

/** Your own right hand, seen from the thumb side. */
export function PickArt() {
  const strings = (x: number) => [0, 1, 2].map(i => <path key={i} d={`M${x} ${166 + i * 13} h148`} stroke={i % 2 ? '#c9b6ff' : STRING} strokeWidth={3.4 - i * 0.6} />);
  return (
    <Scene label="Two steps. One: lay the pick on the side of your curled index finger, point towards the strings. Two: put your thumb flat on top, so only the point sticks out." plain>
      {[0, 1].map(i => (
        <svg key={i} x={i * 164} width="156" height="200" viewBox="0 0 156 200">
          <rect width="156" height="200" rx="14" fill="#5e43b8" /><circle cx="78" cy="90" r="70" fill="#7458cf" />
          <rect x="0" y="156" width="156" height="44" fill={NECK_DARK} />{strings(4)}
          <Fist thumb={i === 1} />
          <circle cx="20" cy="20" r="13" fill={YELLOW} stroke={INK} strokeWidth="3" /><text x="20" y="25.5" fontSize="16" fontWeight="700" textAnchor="middle" fill={INK}>{i + 1}</text>
          <Label x={86} y={24} size={14}>{i ? 'Thumb on top' : 'Pick on finger'}</Label>
        </svg>
      ))}
    </Scene>
  );
}
