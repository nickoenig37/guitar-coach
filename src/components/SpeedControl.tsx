// Slower / faster, in small steps. Used on every screen that plays with a beat.
export const MIN_SPEED = 0.3, MAX_SPEED = 1.2;
export const stepSpeed = (v: number, by: number) => Math.min(MAX_SPEED, Math.max(MIN_SPEED, Math.round((v + by) * 20) / 20));

export function SpeedControl({ value, onChange, note }: { value: number; onChange: (v: number) => void; note?: React.ReactNode }) {
  return (
    <div className="speed-ctl" role="group" aria-label="Speed">
      <button aria-label="Slower" disabled={value <= MIN_SPEED + 0.001} onClick={() => onChange(stepSpeed(value, -0.05))}>−</button>
      <span aria-live="polite"><b>{Math.round(value * 100)}%</b><small>{note ?? 'speed'}</small></span>
      <button aria-label="Faster" disabled={value >= MAX_SPEED - 0.001} onClick={() => onChange(stepSpeed(value, 0.05))}>+</button>
    </div>
  );
}

// The speed you chose for a step of a song is remembered for next time.
const key = 'gc.speeds';
const all = (): Record<string, number> => { try { return JSON.parse(localStorage.getItem(key) ?? '{}') ?? {}; } catch { return {}; } };
export function savedSpeed(id: string, fallback: number): number {
  const v = all()[id];
  return typeof v === 'number' && v >= MIN_SPEED && v <= MAX_SPEED ? v : fallback;
}
export function saveSpeed(id: string, v: number) {
  try { localStorage.setItem(key, JSON.stringify({ ...all(), [id]: v })); } catch { /* storage full: it just isn't remembered */ }
}
