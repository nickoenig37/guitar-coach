import { AM, COUNTRY_G, EM, expect, liveMics, mySong, newSounds, openApp, openSong, test } from './helpers';

const rockOut = /Rock out! \(/;

test('every tab opens', async ({ page }) => {
  await openApp(page);
  const tabs = page.locator('nav button');
  const n = await tabs.count();
  expect(n).toBeGreaterThanOrEqual(4);
  for (let i = 0; i < n; i++) {
    await tabs.nth(i).click();
    await expect(page.locator('main h1').first()).toBeVisible();
    await expect(page.getByText('tripped over a cable')).toHaveCount(0);
  }
});

test('tapping start twice, then leaving: one mic, and nothing keeps playing', async ({ page }) => {
  await openApp(page, { 'gc.band': 'on' });
  await openSong(page, 'Wagon Wheel');
  await page.getByRole('button', { name: /Rhythm game/ }).click();
  await page.evaluate(() => { window.lab.gumDelay = 400; });
  await page.getByRole('button', { name: rockOut }).evaluate((b: HTMLElement) => { b.click(); b.click(); });
  await expect(page.getByRole('button', { name: '■ Stop' })).toBeVisible();
  expect(await liveMics(page)).toBe(1);
  await page.waitForTimeout(2500);
  await page.getByRole('button', { name: '■ Stop' }).click();
  expect(await newSounds(page)).toBe(0);
  // leaving while the mic is still opening
  await page.evaluate(() => { window.lab.streams.length = 0; });
  await page.locator('nav button').first().click();
  await openSong(page, 'Wagon Wheel');
  await page.getByRole('button', { name: /Rhythm game/ }).click();
  await page.getByRole('button', { name: rockOut }).click();
  await page.locator('nav button').first().click();
  await page.waitForTimeout(800);
  expect(await newSounds(page)).toBe(0);
  expect(await liveMics(page)).toBe(0);
});

test('tuner: leaving or double-tapping never leaves the mic on, and an old reading is cleared', async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { window.lab.gumDelay = 300; });
  await page.locator('nav').getByRole('button', { name: /Tuner/ }).click();
  await page.getByRole('button', { name: /Listen to me/ }).evaluate((b: HTMLElement) => { b.click(); b.click(); });
  await expect(page.getByRole('button', { name: /Stop listening/ })).toBeVisible();
  await page.evaluate(() => window.lab.strum([40], 1));
  await expect(page.getByText(/In tune!/)).toBeVisible();
  await expect(page.getByText(/In tune!/)).toHaveCount(0, { timeout: 5000 });
  await page.getByRole('button', { name: /Stop listening/ }).click();
  expect(await liveMics(page)).toBe(0);
  await page.getByRole('button', { name: /Listen to me/ }).click();
  await page.locator('nav button').first().click();
  await page.waitForTimeout(600);
  expect(await liveMics(page)).toBe(0);
});

test('microphone refused: the game and the drill do not start, tap mode is offered', async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { window.lab.deny = true; });
  await openSong(page, 'Wagon Wheel');
  await page.getByRole('button', { name: /Rhythm game/ }).click();
  await page.getByRole('button', { name: rockOut }).click();
  await expect(page.getByText(/Microphone access was blocked/)).toBeVisible();
  await expect(page.getByRole('button', { name: '■ Stop' })).toHaveCount(0);
  await page.getByRole('button', { name: /Play in tap mode/ }).click();
  await expect(page.getByRole('button', { name: '■ Stop' })).toBeVisible();
  await page.locator('nav').getByRole('button', { name: /Practice/ }).click();
  await page.getByRole('button', { name: /Start 60s/ }).click();
  await expect(page.getByText(/Microphone access was blocked/)).toBeVisible();
  await expect(page.getByRole('button', { name: /Start 60s/ })).toBeVisible();
});

test('going to the background pauses the game without scoring it', async ({ page }) => {
  await openApp(page);
  await openSong(page, 'Wagon Wheel');
  await page.getByRole('button', { name: /Rhythm game/ }).click();
  await page.getByRole('button', { name: rockOut }).click();
  await expect(page.getByRole('button', { name: '■ Stop' })).toBeVisible();
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(page.getByText(/Paused, because you left/)).toBeVisible();
  expect(await liveMics(page)).toBe(0);
  expect(await newSounds(page, 600)).toBe(0);
  expect(await page.evaluate(() => localStorage.getItem('gc.progress'))).toBeNull();
});

test('a frozen page does not play the missed beats all at once', async ({ page }) => {
  await openApp(page);
  await page.locator('nav').getByRole('button', { name: /Strum/ }).click();
  await page.getByRole('button', { name: '▶ Start' }).click();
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
  await openApp(page);
  await openSong(page, 'Ode to Joy');
  await page.getByRole('button', { name: /Tab$/ }).click();
  await page.getByRole('button', { name: /Play it for me/ }).click();
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: '■ Stop' }).click();
  expect(await page.evaluate(() => window.lab.sounds.filter(s => s.at > s.ctx.currentTime && !s.cut).length)).toBe(0);
});

test('"Wait for me" walks past chords it has no shape for, and accepts the country G', async ({ page }) => {
  await openApp(page, mySong('[Em]a [Gm]b [Am]c [G]d [Cadd9]e'));
  await openSong(page, 'Zed');
  await page.getByRole('button', { name: /Wait for me/ }).click();
  await page.getByRole('button', { name: /Start listening/ }).click();
  const current = page.locator('.seg.current .seg-chord');
  for (const [notes, next] of [[EM, 'Am'], [AM, 'G'], [COUNTRY_G, 'Cadd9']] as const) {
    await page.waitForTimeout(500);
    await page.evaluate(n => window.lab.strum(n), [...notes]);
    await expect(current).toHaveText(next);
  }
});

test('easy chords change a pasted song and keep you on the same tab', async ({ page }) => {
  await openApp(page, mySong('G    F\nhello there\nC    Bm\nbye now'));
  await openSong(page, 'Zed');
  await page.getByRole('button', { name: /Play along/ }).click();
  await expect(page.locator('.seg-chord').nth(1)).toHaveText('F');
  await page.getByRole('checkbox', { name: /Easy chords/ }).check();
  await expect(page.locator('.seg-chord').nth(1)).toHaveText('Fmaj7');
});

test('the last bar is played to the end, and tapping earns no guitar stickers', async ({ page }) => {
  await openApp(page, { ...mySong('{tempo: 120}\n[G] [C]'), 'gc.band': 'on' });
  await openSong(page, 'Zed');
  await page.getByRole('button', { name: /Rhythm game/ }).click();
  await page.getByRole('button', { name: /Easy: one/ }).click();
  await page.getByRole('checkbox', { name: /Tap mode/ }).check();
  await page.evaluate(() => { window.lab.sounds.length = 0; });
  await page.getByRole('button', { name: rockOut }).click();
  await expect(page.getByRole('button', { name: '■ Stop' })).toBeVisible();
  // tap both strums exactly: 1 bar of count-in, then one strum per bar, at 90 BPM
  const from = await page.waitForFunction(() => window.lab.sounds.length && Math.min(...window.lab.sounds.map(s => s.at))).then(h => h.jsonValue());
  await page.evaluate(t0 => {
    const ctx = window.lab.sounds[0].ctx as AudioContext, bar = 4 * 60 / 90;
    for (const k of [1, 2]) setTimeout(() => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' })), (t0 + k * bar - ctx.currentTime + (ctx.outputLatency || 0)) * 1000);
  }, from);
  await expect(page.locator('.results')).toContainText('100%', { timeout: 15_000 });
  const last = await page.evaluate(() => Math.max(...window.lab.sounds.map(s => s.at)));
  expect(last - from).toBeGreaterThan(7.9); // 3 bars = 8 s, then the band's final chord
  const p = await page.evaluate(() => JSON.parse(localStorage.getItem('gc.progress')!));
  expect(p.practiceDays).toHaveLength(1);
  expect(p.fiveStars ?? 0).toBe(0);
});

test('two open tabs keep each other\'s progress', async ({ page, context }) => {
  await openApp(page);
  const other = await context.newPage();
  await other.goto('/');
  await page.evaluate(() => localStorage.setItem('gc.progress', JSON.stringify({ learned: { Em: 3 } })));
  await other.locator('nav').getByRole('button', { name: /Chords/ }).click();
  await expect(other.getByText('✓ Learned')).toHaveCount(1);
});
