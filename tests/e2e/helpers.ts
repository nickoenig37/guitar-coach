import { test as base, type Page } from '@playwright/test';

/** What the page adds to `window` for the tests. */
interface Lab {
  gumDelay: number; // how long opening the mic takes, ms
  deny: boolean; // refuse the mic
  speaker: number; // 0 = headphones; above 0 the mic also hears the app, this loud (set it before the page loads)
  streams: MediaStream[];
  sounds: { at: number; ctx: BaseAudioContext; cut: boolean }[]; // every sound the app has started (cut: stopped before it sounded)
  strum(midi: number[], seconds?: number): void; // play into the fake mic
}
declare global { interface Window { lab: Lab } }

function install() {
  const lab: Lab = { gumDelay: 0, deny: false, speaker: 0, streams: [], sounds: [], strum: () => {} };
  window.lab = lab;
  const wrap = (proto: AudioScheduledSourceNode) => {
    const start = proto.start, stop = proto.stop;
    proto.start = function (...a: [number?]) {
      if (this.context !== mic) { const s = { at: a[0] ?? 0, ctx: this.context, cut: false }; lab.sounds.push(s); byNode.set(this, s); }
      return start.apply(this, a);
    };
    proto.stop = function (...a: [number?]) {
      const s = byNode.get(this);
      if (s && (a[0] ?? 0) <= s.at) s.cut = true;
      return stop.apply(this, a);
    };
  };
  const byNode = new Map<AudioScheduledSourceNode, Lab['sounds'][number]>();
  let mic: AudioContext | null = null;
  let out: MediaStreamAudioDestinationNode | null = null;
  const open = () => { if (!mic) { mic = new AudioContext(); out = mic.createMediaStreamDestination(); } return { mic, out: out! }; };
  wrap(AudioScheduledSourceNode.prototype);
  wrap(AudioBufferSourceNode.prototype);
  lab.strum = (midi, seconds = 1.2) => {
    const { mic: ac, out: to } = open(), t = ac.currentTime + 0.02;
    midi.forEach((m, i) => {
      for (let k = 1; k <= 5; k++) {
        const o = ac.createOscillator(), g = ac.createGain(), at = t + i * 0.012;
        o.frequency.value = 440 * 2 ** ((m - 69) / 12) * k;
        g.gain.setValueAtTime(0, at);
        g.gain.linearRampToValueAtTime(0.14 / (k * k), at + 0.004);
        g.gain.exponentialRampToValueAtTime(0.002, t + seconds);
        g.gain.linearRampToValueAtTime(0, t + seconds + 0.02);
        o.connect(g).connect(to); o.start(at); o.stop(t + seconds + 0.05);
      }
    });
  };
  // Through a speaker: what the app plays also reaches the mic, a little later and without the lowest bass
  const connect = AudioNode.prototype.connect as (...a: unknown[]) => unknown;
  AudioNode.prototype.connect = function (this: AudioNode, ...a: unknown[]) {
    if (lab.speaker && a[0] instanceof AudioDestinationNode && this.context !== mic) {
      const ac = this.context as AudioContext, to = ac.createMediaStreamDestination();
      const air = ac.createDelay(1), small = ac.createBiquadFilter(), loud = ac.createGain();
      air.delayTime.value = 0.05; small.type = 'highpass'; small.frequency.value = 150; loud.gain.value = lab.speaker;
      for (const [x, y] of [[this, air], [air, small], [small, loud], [loud, to]]) connect.call(x, y);
      const into = open();
      connect.call(into.mic.createMediaStreamSource(to.stream), into.out);
    }
    return connect.apply(this, a);
  } as typeof AudioNode.prototype.connect;
  navigator.mediaDevices.getUserMedia = async () => {
    await new Promise(r => setTimeout(r, lab.gumDelay));
    if (lab.deny) throw new DOMException('Permission denied', 'NotAllowedError');
    const s = open().out.stream.clone();
    lab.streams.push(s);
    return s;
  };
}

export const test = base.extend<{ errors: string[] }>({
  // any uncaught error on the page fails the test
  errors: [async ({ page }, use) => {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    await use(errors);
    if (errors.length) throw new Error('Errors on the page: ' + errors.join(' | '));
  }, { auto: true }],
  page: async ({ page }, use) => { await page.addInitScript(install); await use(page); },
});
export { expect } from '@playwright/test';

export const EM = [40, 47, 52, 55, 59, 64], AM = [45, 52, 57, 60, 64], COUNTRY_G = [43, 47, 50, 55, 62, 67];

export const liveMics = (p: Page) => p.evaluate(() => window.lab.streams.filter(s => s.getTracks().some(t => t.readyState === 'live')).length);
/** How many new sounds the app starts in the next `ms` milliseconds. */
export async function newSounds(p: Page, ms = 1500) {
  const before = await p.evaluate(() => window.lab.sounds.length);
  await p.waitForTimeout(ms);
  return await p.evaluate(n => window.lab.sounds.length - n, before);
}
/** Someone who has been through the welcome. */
export const KNOWN_PLAYER = { 'gc.profile': { level: 'some', goal: 'whiskey-glasses' } };
/** Open the app at an address like 'song/wagon-wheel/3', with some saved data (key → value; objects are stored as JSON). */
export async function openApp(p: Page, route = 'today', saved: Record<string, unknown> = {}) {
  await p.addInitScript(d => { for (const [k, v] of Object.entries(d)) if (localStorage.getItem(k) === null) localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)); },
    { 'gc.band': 'off', ...KNOWN_PLAYER, ...saved });
  await p.goto('/#/' + route);
}
/** Go to another screen inside the app (no reload). */
export const go = (p: Page, route: string) => p.evaluate(r => { location.hash = '#/' + r; }, route);
export const mySong = (src: string) => ({ 'gc.userSongs': [{ id: 'user-1', src: '{title: Zed}\n' + src }] });
