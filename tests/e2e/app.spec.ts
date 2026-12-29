import { AM, COUNTRY_G, EM, expect, go, liveMics, mySong, newSounds, openApp, test } from './helpers';
import type { Page } from '@playwright/test';

const startGame = (p: Page) => p.locator('.game-start .btn-big');
const stopGame = (p: Page) => p.getByRole('button', { name: 'Stop', exact: true });
const progress = (p: Page) => p.evaluate(() => JSON.parse(localStorage.getItem('gc.progress') ?? 'null'));

test('every screen opens', async ({ page }) => {
  await openApp(page);
  for (const r of ['today', 'today/done', 'learn', 'songs', 'tuner', 'chords', 'chord/G', 'strum', 'strum/popular', 'changes', 'lesson/hold', 'warmup/G,D',
    'progress', 'settings', 'tools/free', 'tools/jam', 'tools/ear', 'tools/notes', 'tools/capo', 'song/whiskey-glasses', 'song/whiskey-glasses/1',
    'song/whiskey-glasses/2', 'song/whiskey-glasses/3', 'song/whiskey-glasses/play', 'song/whiskey-glasses/recording', 'song/whiskey-glasses/sheet', 'song/whiskey-glasses/edit',
    'song/seven-nation', 'song/not-a-song', 'nowhere']) {
    await go(page, r);
    await expect(page.locator('main .page').first(), r).toBeVisible();
    await expect(page.getByText('Something went wrong on this page'), r).toHaveCount(0);
  }
});

test('first visit: welcome, first chord, then the first thing to practise', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: "Let's go" }).click();
  await page.getByRole('button', { name: /brand new/ }).click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.getByRole('button', { name: "It's already in tune" }).click();
  await page.getByRole('button', { name: /Turn on microphone/ }).click();
  await expect(page.getByText(/Listening/)).toBeVisible();
  await page.evaluate(n => window.lab.strum(n), EM);
  await page.getByRole('button', { name: 'Keep going' }).click();
  await page.getByRole('button', { name: /See today's practice/ }).click();
  await expect(page).toHaveURL(/#\/today$/);
  expect(await liveMics(page)).toBe(0);
  await expect(page.locator('.plan li').filter({ hasText: 'Learn E minor' })).not.toHaveClass(/done/); // one strum isn't learned yet
  await page.getByRole('button', { name: 'Start practice' }).click();
  await expect(page).toHaveURL(/#\/lesson\/parts$/);
  await expect(page.locator('.session-bar')).toContainText('Meet your guitar');
});

test("the browser's Back button steps back through the app", async ({ page }) => {
  await openApp(page);
  await page.locator('nav').getByRole('button', { name: 'Songs' }).click();
  await page.getByPlaceholder(/Song, artist/).fill('Wagon Wheel');
  await page.locator('.song-line .row', { hasText: 'Wagon Wheel' }).click();
  await page.getByRole('button', { name: 'Start learning' }).click();
  await expect(page).toHaveURL(/#\/song\/wagon-wheel\/1$/);
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Wagon Wheel' })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Songs', exact: true })).toBeVisible();
  await page.goBack();
  await expect(page.locator('.today')).toBeVisible();
});

test('tapping start twice, then leaving: one mic, and nothing keeps playing', async ({ page }) => {
  await openApp(page, 'song/wagon-wheel/3', { 'gc.band': 'on' });
  await page.evaluate(() => { window.lab.gumDelay = 400; });
  await startGame(page).evaluate((b: HTMLElement) => { b.click(); b.click(); });
  await expect(stopGame(page)).toBeVisible();
  expect(await liveMics(page)).toBe(1);
  await page.waitForTimeout(2500);
  await stopGame(page).click();
  expect(await newSounds(page)).toBe(0);
  // leaving while the mic is still opening
  await go(page, 'today');
  await go(page, 'song/wagon-wheel/3');
  await startGame(page).click();
  await go(page, 'today');
  await page.waitForTimeout(800);
  expect(await newSounds(page)).toBe(0);
  expect(await liveMics(page)).toBe(0);
});

test('tuner: an old reading is cleared, and leaving or double-tapping never leaves the mic on', async ({ page }) => {
  await openApp(page, 'tuner');
  await page.evaluate(() => { window.lab.gumDelay = 300; });
  await page.getByRole('button', { name: /Start tuning/ }).evaluate((b: HTMLElement) => { b.click(); b.click(); });
  await expect(page.getByText('Pluck the thickest string')).toBeVisible();
  await page.evaluate(() => window.lab.strum([45], 1)); // the A string, while it waits for the E
  await expect(page.getByText(/That's the A string/)).toBeVisible();
  await expect(page.getByText('Pluck the thickest string')).toBeVisible({ timeout: 5000 });
  expect(await liveMics(page)).toBe(1);
  await go(page, 'today');
  expect(await liveMics(page)).toBe(0);
  await go(page, 'tuner');
  await page.getByRole('button', { name: /Start tuning/ }).click();
  await go(page, 'today');
  await page.waitForTimeout(600);
  expect(await liveMics(page)).toBe(0);
});

test('tuner: a flat G says tighten, a sharp one loosen, a wavering one keeps its advice, a right one is ticked off', async ({ page }) => {
  await openApp(page, 'tuner');
  await page.getByRole('button', { name: /Start tuning/ }).click();
  await page.getByRole('button', { name: /3rd thinnest string, G/ }).click();
  const advice = page.locator('.tuner-advice'), pluck = (m: number, s: number) => page.evaluate(([m, s]) => window.lab.strum([m], s), [m, s]);
  await pluck(54.7, 1.5);
  await expect(advice).toHaveText('Too low: tighten it');
  await page.waitForTimeout(1500);
  await pluck(55.3, 1.5);
  await expect(advice).toHaveText('Too high: loosen it');
  await page.waitForTimeout(3300);
  await expect(advice).toHaveText('Pluck the 3rd thinnest string');
  // slightly flat, with short slips to the other side
  await page.evaluate(() => { const w = window as unknown as { said: string[] }; w.said = []; const el = document.querySelector('.tuner-advice')!; new MutationObserver(() => w.said.push(el.textContent!)).observe(el, { childList: true, characterData: true, subtree: true }); });
  for (let i = 0; i < 4; i++) { await pluck(54.85, 0.5); await page.waitForTimeout(450); await pluck(55.15, 0.12); await page.waitForTimeout(120); }
  expect(await page.evaluate(() => (window as unknown as { said: string[] }).said)).not.toContain('Too high: loosen it');
  await page.waitForTimeout(2200);
  await pluck(55, 1.5);
  await expect(page.getByRole('button', { name: /3rd thinnest string, G, in tune/ })).toBeVisible();
  await expect(advice).toHaveText('Pluck the 2nd thinnest string');
});

test('chord checks start listening by themselves, but never leave the mic on', async ({ page }) => {
  await openApp(page, 'chord/Em');
  await page.getByRole('button', { name: /Turn on microphone/ }).click();
  await expect(page.getByText(/Listening/)).toBeVisible();
  await page.evaluate(() => { window.lab.gumDelay = 300; });
  await go(page, 'chord/Am');
  await expect(page.getByText(/Listening/)).toBeVisible();
  expect(await liveMics(page)).toBe(1);
  await go(page, 'chord/D'); // opens the mic again...
  await go(page, 'today'); // ...but they've already left
  await page.waitForTimeout(700);
  expect(await liveMics(page)).toBe(0);
});

test('learning the chords of a song: each one has to be played', async ({ page }) => {
  await openApp(page, 'song/user-1/1', mySong('[Em]a [Am]b [D]c'));
  await page.getByRole('button', { name: /Turn on microphone/ }).click();
  await expect(page.getByText(/Listening/)).toBeVisible();
  await page.evaluate(n => window.lab.strum(n), EM);
  await expect(page.locator('.song-chords .active')).toHaveCount(1);
  await page.waitForTimeout(2500); // on to Am, but nobody plays
  await expect(page.locator('.song-chords .active')).toHaveCount(1);
  await expect(page.locator('.song-chords .on')).toHaveText('Am');
});

test('microphone refused: the game and the drill do not start', async ({ page }) => {
  await openApp(page, 'song/wagon-wheel/3');
  await page.evaluate(() => { window.lab.deny = true; });
  await startGame(page).click();
  await expect(page.getByText(/Microphone access was blocked/)).toBeVisible();
  await expect(startGame(page)).toBeEnabled();
  await expect(stopGame(page)).toHaveCount(0);
  await page.getByText('Options').click();
  await page.getByRole('checkbox', { name: /No guitar here/ }).check();
  await startGame(page).click();
  await expect(stopGame(page)).toBeVisible();
  await go(page, 'changes/G-D');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.getByText(/Microphone access was blocked/)).toBeVisible();
  await expect(page.getByText('seconds left')).toHaveCount(0);
});

test('going to the background pauses the game without scoring it', async ({ page }) => {
  await openApp(page, 'song/wagon-wheel/3');
  await startGame(page).click();
  await expect(stopGame(page)).toBeVisible();
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(page.getByText(/Paused, because you left/)).toBeVisible();
  expect(await liveMics(page)).toBe(0);
  expect(await newSounds(page, 600)).toBe(0);
  expect(await progress(page)).toBeNull();
});

test('speed: slower before and during the song, and remembered', async ({ page }) => {
  await openApp(page, 'song/user-1/3', mySong('[Em]a [Am]b'));
  const speed = page.getByRole('group', { name: 'Speed' });
  await expect(speed).toContainText('60%');
  await speed.getByRole('button', { name: 'Slower' }).click();
  await speed.getByRole('button', { name: 'Slower' }).click();
  await expect(speed).toContainText('50%');
  await expect(speed).toContainText('goal: 60%');
  await page.reload();
  await expect(speed).toContainText('50%');
  await speed.getByRole('button', { name: 'Faster' }).click();
  await startGame(page).click();
  await expect(stopGame(page)).toBeVisible();
  // the beat (one click each) really slows down
  const gaps = () => page.evaluate(() => { const at = [...new Set(window.lab.sounds.map(s => s.at))]; return at.at(-1)! - at.at(-2)!; });
  await page.waitForTimeout(2600);
  const before = await gaps();
  for (let i = 0; i < 4; i++) await speed.getByRole('button', { name: 'Slower' }).click();
  await expect(speed).toContainText('35%');
  await page.waitForTimeout(4500);
  expect(await gaps() / before).toBeGreaterThan(1.5);
  expect(await gaps() / before).toBeLessThan(1.65);
});

/** A WAV file of a band playing these chords, one bar each. */
function wav(chords: string[], bpm: number) {
  const PCS: Record<string, number[]> = { Em: [4, 7, 11], Am: [9, 0, 4], D: [2, 6, 9] }, rate = 22050, beat = 60 / bpm;
  const x = new Float32Array(Math.round((1 + chords.length * 4 * beat + 1) * rate));
  chords.forEach((c, bar) => { for (let b = 0; b < 4; b++) {
    const from = Math.round((1 + (bar * 4 + b) * beat) * rate);
    for (let i = 0; i < beat * rate; i++) {
      const t = i / rate, tone = (m: number) => Math.sin(2 * Math.PI * 440 * 2 ** ((m - 69) / 12) * t);
      x[from + i] += Math.exp(-2 * t) * (PCS[c].reduce((s, p) => s + 0.06 * (tone(p + 60) + tone(p + 72) / 2), 0) + 0.1 * tone(PCS[c][0] + 36)) + (Math.random() - 0.5) * (b ? 0.2 : 0.5) * Math.exp(-60 * t);
    }
  } });
  const out = Buffer.alloc(44 + x.length * 2);
  out.write('RIFF', 0); out.writeUInt32LE(36 + x.length * 2, 4); out.write('WAVEfmt ', 8); out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(1, 22);
  out.writeUInt32LE(rate, 24); out.writeUInt32LE(rate * 2, 28); out.writeUInt16LE(2, 32); out.writeUInt16LE(16, 34); out.write('data', 36); out.writeUInt32LE(x.length * 2, 40);
  x.forEach((v, i) => out.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32000), 44 + i * 2));
  return out;
}
test('playing with your own recording: finds its beat, keeps the file, and plays it without gaps, also slower', async ({ page }) => {
  await openApp(page, 'song/user-1/recording', { ...mySong('{tempo: 100}\n[Em]a [Am]b [D]c [Em]d'), 'gc.band': 'on' });
  const file = page.getByLabel('Choose a music file');
  await file.setInputFiles({ name: 'locked.m4p', mimeType: 'audio/mp4', buffer: Buffer.from('not music at all') });
  await expect(page.getByRole('alert')).toContainText("I can't open that file");
  await file.setInputFiles({ name: 'Zed.wav', mimeType: 'audio/wav', buffer: wav(['Em', 'Am', 'D', 'Em', 'Em', 'Am', 'D', 'Em', 'Am', 'D', 'Am', 'D', 'Em', 'Am', 'D', 'Em'], 103) });
  await expect(startGame(page)).toBeVisible({ timeout: 20_000 });
  await page.reload(); // still there
  await expect(startGame(page)).toBeVisible({ timeout: 20_000 });
  await page.getByText('Something off with the recording?').click();
  await expect(page.getByText('Zed.wav · 103 beats a minute')).toBeVisible();
  // the pieces of the recording: each one starts exactly where the one before ends
  await page.evaluate(() => {
    const w = window as unknown as { pieces: [number, number][] }, start = AudioBufferSourceNode.prototype.start;
    w.pieces = [];
    AudioBufferSourceNode.prototype.start = function (...a: [number?, number?]) { if (this.buffer && this.buffer.length % 1024 === 0) w.pieces.push([a[0] ?? 0, this.buffer.duration]); return start.apply(this, a); };
  });
  await startGame(page).click();
  await expect(stopGame(page)).toBeVisible();
  await page.waitForTimeout(6000);
  await page.getByRole('group', { name: 'Speed' }).getByRole('button', { name: 'Slower' }).click();
  await page.waitForTimeout(2500);
  const pieces = await page.evaluate(() => (window as unknown as { pieces: [number, number][] }).pieces);
  expect(pieces.length).toBeGreaterThan(20);
  for (let i = 1; i < pieces.length; i++) expect(Math.abs(pieces[i][0] - pieces[i - 1][0] - pieces[i - 1][1])).toBeLessThan(0.002);
  await stopGame(page).click();
  expect(await newSounds(page, 600)).toBe(0);
});

const BAND_OFF = /I could hear the band through your microphone/;
test('through a speaker, the band switches itself off', async ({ page }) => {
  await page.addInitScript(() => { window.lab.speaker = 0.3; });
  await openApp(page, 'song/country-four/3', { 'gc.band': 'on' });
  await startGame(page).click();
  await expect(page.getByText(BAND_OFF)).toBeVisible({ timeout: 15_000 });
});

test('strumming along with the count-in, headphones on: the band stays', async ({ page }) => {
  await openApp(page, 'song/country-four/3', { 'gc.band': 'on' });
  await startGame(page).click();
  await expect(stopGame(page)).toBeVisible();
  await page.evaluate(async notes => { // strum exactly on the count-in's stick clicks
    const { sounds } = window.lab;
    while (!sounds.length) await new Promise(r => setTimeout(r, 20));
    const first = sounds[0].at;
    for (let next = first + 1.2, n = 0; n < 4; await new Promise(r => setTimeout(r, 20))) {
      const click = sounds.find(s => s.at >= next);
      if (!click) continue;
      setTimeout(() => window.lab.strum(notes, 0.8), (click.at - click.ctx.currentTime) * 1000);
      next = click.at + 1; n++;
    }
  }, COUNTRY_G);
  await expect(page.getByText('Hearing G')).toBeVisible();
  await page.waitForTimeout(3000); // into the song
  await expect(page.getByText(BAND_OFF)).toHaveCount(0);
});

test('a frozen page does not play the missed beats all at once', async ({ page }) => {
  await openApp(page, 'strum/down4');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.waitForTimeout(800);
  const late = await page.evaluate(async () => {
    const n = window.lab.sounds.length, end = performance.now() + 3000;
    while (performance.now() < end) { /* frozen */ }
    const now = window.lab.sounds[0].ctx.currentTime;
    await new Promise(r => setTimeout(r, 200));
    return window.lab.sounds.slice(n).filter(s => s.at < now - 0.15).length;
  });
  expect(late).toBe(0);
});

test('"Play it for me" stops when told to', async ({ page }) => {
  await openApp(page, 'song/ode-joy');
  await page.getByText('Hear it and see the tab').click();
  await page.getByRole('button', { name: /Play it for me/ }).click();
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: '■ Stop' }).click();
  expect(await page.evaluate(() => window.lab.sounds.filter(s => s.at > s.ctx.currentTime && !s.cut).length)).toBe(0);
});

test('the song waits for each chord, walks past ones it has no shape for, and accepts the country G', async ({ page }) => {
  await openApp(page, 'song/user-1/2', mySong('[Em]a [Gm]b [Am]c [G]d [Cadd9]e'));
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  const current = page.locator('.seg.current .seg-chord');
  for (const [notes, next] of [[EM, 'Am'], [AM, 'G'], [COUNTRY_G, 'Cadd9']] as const) {
    await page.waitForTimeout(500);
    await page.evaluate(n => window.lab.strum(n), [...notes]);
    await expect(current).toHaveText(next);
    await page.waitForTimeout(700); // one strum moves on by one chord only
    await expect(current).toHaveText(next);
  }
});

test('holding a wrong chord and letting it fade does not break the page', async ({ page }) => {
  await openApp(page, 'song/straight-narrow/2');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  for (let i = 0; i < 2; i++) {
    await page.waitForTimeout(400);
    await page.evaluate(n => window.lab.strum(n, 4), AM); // it wants Em
    await expect(page.getByText(/I hear .*Looking for Em/)).toBeVisible();
    await expect(page.getByText('Strum Em', { exact: true })).toBeVisible({ timeout: 8000 }); // faded: back to asking
  }
  await page.evaluate(n => window.lab.strum(n), EM);
  await expect(page.locator('.seg.current .seg-chord')).toHaveText('C');
});

test('easy chords also work on a pasted song', async ({ page }) => {
  await openApp(page, 'song/user-1', mySong('G    F\nhello there\nC    Bm\nbye now'));
  await page.getByText(/Capo and easier chords/).click();
  await page.getByRole('checkbox', { name: /Easier chords/ }).check();
  await expect(page.locator('.song-chords button')).toHaveText(['G', 'Fmaj7', 'C', 'Bm7']);
});

test('the last bar is played to the end, and tapping earns no guitar stickers', async ({ page }) => {
  await openApp(page, 'song/user-1/3', { ...mySong('{tempo: 150}\n[G] [C]'), 'gc.band': 'on' });
  await page.getByText('Options').click();
  await page.getByRole('checkbox', { name: /No guitar here/ }).check();
  await page.evaluate(() => { window.lab.sounds.length = 0; });
  await startGame(page).click();
  await expect(stopGame(page)).toBeVisible();
  // tap both strums exactly: 1 bar of count-in, then one strum per bar, at 60% of 150 = 90 BPM
  const from = await page.waitForFunction(() => window.lab.sounds.length && Math.min(...window.lab.sounds.map(s => s.at))).then(h => h.jsonValue());
  await page.evaluate(t0 => {
    const ctx = window.lab.sounds[0].ctx as AudioContext, bar = 4 * 60 / 90;
    for (const k of [1, 2]) setTimeout(() => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' })), (t0 + k * bar - ctx.currentTime + (ctx.outputLatency || 0)) * 1000);
  }, from);
  await expect(page.locator('.results')).toContainText('100%', { timeout: 15_000 });
  const last = await page.evaluate(() => Math.max(...window.lab.sounds.map(s => s.at)));
  expect(last - from).toBeGreaterThan(7.9); // 3 bars = 8 s, then the band's final chord
  const p = await progress(page);
  expect(p.practiceDays).toHaveLength(1);
  expect(p.fiveStars ?? 0).toBe(0);
  expect(p.songStages['user-1'] ?? 0).toBe(0);
});

test("two open tabs keep each other's progress", async ({ page, context }) => {
  await openApp(page, 'chords');
  const other = await context.newPage();
  await other.goto('/#/chords');
  await page.evaluate(() => localStorage.setItem('gc.progress', JSON.stringify({ learned: { Em: 3 } })));
  await expect(other.locator('.chord-card .badge')).toHaveCount(1);
});

test('a string that did not ring: says which finger to check, shows it, and offers the string check', async ({ page }) => {
  await openApp(page, 'chord/Am');
  await page.getByRole('button', { name: /Turn on microphone/ }).click();
  await expect(page.getByText(/Listening/)).toBeVisible();
  const quietB = AM.filter(n => n !== 60);
  await page.evaluate(n => window.lab.strum(n), quietB);
  await expect(page.getByText("Almost! The B string didn't ring. Check your index finger.")).toBeVisible();
  await expect(page.getByRole('img', { name: /B did not ring/ })).toBeVisible();
  await expect(page.locator('.hits .on')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Pick the strings one at a time' })).toHaveCount(0);
  await page.waitForTimeout(1300);
  await page.evaluate(n => window.lab.strum(n), quietB); // second miss in a row
  await page.getByRole('button', { name: 'Pick the strings one at a time' }).click();
  await page.getByRole('button', { name: 'Check the whole chord' }).click();
  await expect(page.getByText(/Listening/)).toBeVisible();
  await page.evaluate(n => window.lab.strum(n), AM);
  await expect(page.locator('.hits .on')).toHaveCount(1);
  expect(await liveMics(page)).toBe(1);
});

test('the example chord the app plays itself is not judged', async ({ page }) => {
  await page.addInitScript(() => { window.lab.speaker = 0.8; });
  await openApp(page, 'chord/Am');
  await page.getByRole('button', { name: /Turn on microphone/ }).click();
  await expect(page.getByText(/Listening/)).toBeVisible();
  await page.getByRole('button', { name: 'Hear it' }).click();
  await page.waitForTimeout(3500);
  await expect(page.locator('.hits .on')).toHaveCount(0);
  await expect(page.getByText(/Listening/)).toBeVisible(); // nothing said about it either
  await page.evaluate(n => window.lab.strum(n), AM);
  await expect(page.locator('.hits .on')).toHaveCount(1);
});
