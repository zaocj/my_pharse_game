import { afterEach, describe, expect, it } from 'vitest';
import { MetaSaveManager } from '../MetaSaveManager';

const KEY = 'bastion_and_beyond_save_v1';

function freshManager(saved?: object): { mgr: MetaSaveManager; store: Map<string, string> } {
    const store = new Map<string, string>();
    if (saved) store.set(KEY, JSON.stringify(saved));
    (globalThis as unknown as { window: unknown }).window = {
        localStorage: {
            getItem: (k: string) => store.get(k) ?? null,
            setItem: (k: string, v: string) => store.set(k, v),
        },
    };
    (MetaSaveManager as unknown as { instance: MetaSaveManager | null }).instance = null;
    return { mgr: MetaSaveManager.getInstance(), store };
}

afterEach(() => {
    (MetaSaveManager as unknown as { instance: MetaSaveManager | null }).instance = null;
    delete (globalThis as unknown as { window?: unknown }).window;
});

describe('MetaSaveManager settings', () => {
    it('defaults old saves to sensible volumes with shake on', () => {
        const { mgr } = freshManager({ bestWave: 3, muted: false });
        expect(mgr.getMusicVolume()).toBe(0.7);
        expect(mgr.getSfxVolume()).toBe(0.8);
        expect(mgr.isReduceShake()).toBe(false);
    });

    it('clamps bad values and persists only when asked', () => {
        const { mgr, store } = freshManager({ musicVolume: 7, sfxVolume: -1, reduceShake: 1 });
        expect(mgr.getMusicVolume()).toBe(1);
        expect(mgr.getSfxVolume()).toBe(0);
        expect(mgr.isReduceShake()).toBe(true);

        store.delete(KEY);
        mgr.setMusicVolume(0.3, false);
        expect(store.has(KEY)).toBe(false);
        mgr.setMusicVolume(0.35);
        mgr.setReduceShake(false);
        const saved = JSON.parse(store.get(KEY) ?? '{}');
        expect(saved.musicVolume).toBe(0.35);
        expect(saved.reduceShake).toBe(false);
    });

    it('shows the tutorial to new players only, and lets Settings bring it back', () => {
        expect(freshManager().mgr.isTutorialDone()).toBe(false);
        // Saves from before the field: a returning player has already played
        expect(freshManager({ bestWave: 4 }).mgr.isTutorialDone()).toBe(true);
        expect(freshManager({ bestWave: 0 }).mgr.isTutorialDone()).toBe(false);
        expect(freshManager({ bestWave: 4, tutorialDone: false }).mgr.isTutorialDone()).toBe(false);

        const { mgr, store } = freshManager({ bestWave: 0 });
        mgr.setTutorialDone(true);
        expect(JSON.parse(store.get(KEY) ?? '{}').tutorialDone).toBe(true);
        mgr.setTutorialDone(false);
        expect(mgr.isTutorialDone()).toBe(false);
    });

    it('treats the old coach flag as a finished tutorial', () => {
        const store = new Map<string, string>([['bastion_and_beyond_coach_v1', 'done']]);
        (globalThis as unknown as { window: unknown }).window = {
            localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) },
        };
        (MetaSaveManager as unknown as { instance: MetaSaveManager | null }).instance = null;
        store.set(KEY, JSON.stringify({ bestWave: 0 }));
        expect(MetaSaveManager.getInstance().isTutorialDone()).toBe(true);
    });
});
