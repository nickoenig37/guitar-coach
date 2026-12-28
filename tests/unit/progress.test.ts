import { beforeEach, describe, expect, it, vi } from 'vitest';

let store: Record<string, string>;
beforeEach(() => {
  store = {};
  vi.stubGlobal('localStorage', { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; } });
  vi.resetModules();
});
const saved = () => JSON.parse(store['gc.progress']);

describe('progress', () => {
  it('repairs damaged data instead of crashing', async () => {
    store['gc.progress'] = JSON.stringify({
      learned: { G: 3, C: 'x' }, drillBest: null, practiceDays: ['2026-01-01', 5], bestStreak: 'lots', fiveStars: 2,
      history: { a: 5, b: [{ d: '2026-01-01', a: 80 }, null, { d: 1, a: 2 }] },
    });
    const { updateProgress } = await import('../../src/progress');
    updateProgress(p => p);
    expect(saved()).toMatchObject({ learned: { G: 3 }, drillBest: {}, fiveStars: 2, history: { b: [{ d: '2026-01-01', a: 80 }] } });
    expect(saved().learned.C).toBeUndefined();
    expect(saved().history.a).toBeUndefined();
    expect(saved().bestStreak).toBeUndefined();
    expect(saved().practiceDays[0]).toBe('2026-01-01');
  });
  it.each(['not json', '[]', 'null', '5'])('starts empty from %s', async raw => {
    store['gc.progress'] = raw;
    const { updateProgress } = await import('../../src/progress');
    updateProgress(p => ({ ...p, learned: { G: 1 } }));
    expect(saved().learned).toEqual({ G: 1 });
  });
  it('keeps what another tab saved in the meantime', async () => {
    const { updateProgress } = await import('../../src/progress');
    updateProgress(p => ({ ...p, learned: { ...p.learned, Em: 3 } }));
    store['gc.progress'] = JSON.stringify({ ...saved(), learned: { ...saved().learned, Am: 3 } }); // the other tab
    updateProgress(p => ({ ...p, learned: { ...p.learned, G: 1 } }));
    expect(saved().learned).toEqual({ Em: 3, Am: 3, G: 1 });
  });
});
