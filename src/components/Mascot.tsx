// "Picky", the guitar-pick mascot.
type Mood = 'happy' | 'rock' | 'cheer' | 'think';

export function Mascot({ mood = 'happy', size = 90 }: { mood?: Mood; size?: number }) {
  const INK = '#160b33';
  return (
    <svg viewBox="0 0 120 130" width={size} height={size * 130 / 120} className={'mascot mascot-' + mood} aria-hidden="true">
      {/* arms */}
      {mood === 'rock' || mood === 'cheer' ? (
        <>
          <path d="M18 62 Q4 40 12 22" stroke={INK} strokeWidth="7" fill="none" strokeLinecap="round" />
          <path d="M102 62 Q116 40 108 22" stroke={INK} strokeWidth="7" fill="none" strokeLinecap="round" />
          {mood === 'rock' ? (
            <>
              <text x="0" y="22" fontSize="20">🤘</text><text x="96" y="22" fontSize="20">🤘</text>
            </>
          ) : (
            <><circle cx="12" cy="20" r="7" fill="#ffd23f" stroke={INK} strokeWidth="3" /><circle cx="108" cy="20" r="7" fill="#ffd23f" stroke={INK} strokeWidth="3" /></>
          )}
        </>
      ) : (
        <>
          <path d="M18 66 Q6 76 12 90" stroke={INK} strokeWidth="7" fill="none" strokeLinecap="round" />
          <path d="M102 66 Q114 76 108 90" stroke={INK} strokeWidth="7" fill="none" strokeLinecap="round" />
        </>
      )}
      {/* the pick body */}
      <path d="M60 124 C 40 104 12 70 14 44 C 16 18 40 8 60 8 C 80 8 104 18 106 44 C 108 70 80 104 60 124 Z"
        fill="#ff4f9a" stroke={INK} strokeWidth="6" strokeLinejoin="round" />
      <path d="M30 30 C 36 20 48 16 58 16" stroke="#ffd0e6" strokeWidth="6" fill="none" strokeLinecap="round" />
      {/* face */}
      {mood === 'think' ? (
        <><ellipse cx="44" cy="50" rx="6" ry="7" fill={INK} /><ellipse cx="76" cy="50" rx="6" ry="7" fill={INK} /></>
      ) : mood === 'rock' ? (
        <><path d="M36 52 L52 48" stroke={INK} strokeWidth="6" strokeLinecap="round" /><path d="M84 52 L68 48" stroke={INK} strokeWidth="6" strokeLinecap="round" /></>
      ) : (
        <>
          <ellipse cx="44" cy="50" rx="8" ry="10" fill="#fff" stroke={INK} strokeWidth="3.5" />
          <ellipse cx="76" cy="50" rx="8" ry="10" fill="#fff" stroke={INK} strokeWidth="3.5" />
          <circle cx="46" cy="52" r="4" fill={INK} /><circle cx="78" cy="52" r="4" fill={INK} />
        </>
      )}
      <circle cx="34" cy="66" r="5" fill="#ff9ccb" /><circle cx="86" cy="66" r="5" fill="#ff9ccb" />
      {mood === 'think'
        ? <path d="M50 74 Q60 70 70 74" stroke={INK} strokeWidth="5" fill="none" strokeLinecap="round" />
        : <path d="M44 68 Q60 92 76 68 Z" fill={INK} stroke={INK} strokeWidth="4" strokeLinejoin="round" />}
      {mood !== 'think' && <path d="M52 80 Q60 86 68 80" fill="#ff7a7a" />}
    </svg>
  );
}

export function SpeechBubble({ children }: { children: React.ReactNode }) {
  return <div className="speech">{children}</div>;
}
