// Can the microphone hear the backing band? With headphones on it can't; through a speaker it can, and then the
// band's own playing would be scored as yours. So before the count-in the drummer plays three quick hits at
// uneven gaps. Out of a speaker, all of them come back through the mic with exactly the same delay. A player who
// strums along with the count-in doesn't know those hits are coming, so their strums don't line up with them.

/** When the test hits sound, in seconds from the first one. Uneven, so no steady strumming can match them. */
export const PROBE_TIMES = [0, 0.23, 0.6];
/** How long before the count-in the test hits start. */
export const PROBE_LEAD = 1.3;

const MAX_DELAY = 0.45; // speaker → room → mic, including slow Bluetooth speakers
const TOLERANCE = 0.015; // a person can't repeat a delay this exactly; a speaker always does

/** How many clicks have an onset exactly `delay` later. */
const matches = (clicks: number[], onsets: number[], delay: number) =>
  clicks.filter(c => onsets.some(o => Math.abs(o - c - delay) <= TOLERANCE)).length;

/** Did the mic hear the test hits (and the count-in sticks)? All times are in seconds on the audio clock. */
export function hearsBand(probes: number[], sticks: number[], onsets: number[]): boolean {
  for (const o of onsets) {
    for (const p of probes) {
      const delay = o - p;
      if (delay < -TOLERANCE || delay > MAX_DELAY) continue;
      const heard = matches(probes, onsets, delay);
      if (heard === probes.length) return true;
      // one hit was masked by a noise, but the count-in came back with the same delay too
      if (heard >= 2 && matches(sticks, onsets, delay) >= 2) return true;
    }
  }
  return false;
}
