import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Mod = typeof import('../CrazyGames');

const SAVE_KEY = 'bastion_and_beyond_save_v1';

function fakeStore(): Map<string, string> & { api: Storage } {
    const m = new Map<string, string>() as Map<string, string> & { api: Storage };
    m.api = {
        getItem: (k: string) => m.get(k) ?? null,
        setItem: (k: string, v: string) => void m.set(k, v),
        removeItem: (k: string) => void m.delete(k),
    } as unknown as Storage;
    return m;
}

function fakeSdk(opts: { locale?: string; muteAudio?: boolean; env?: string; dataDisabled?: boolean } = {}) {
    const data = fakeStore();
    const calls: string[] = [];
    let settingsListener: ((s: { muteAudio: boolean }) => void) | null = null;
    let adCallbacks: { adStarted?: () => void; adFinished?: () => void; adError?: (e: unknown) => void } = {};
    const sdk = {
        environment: opts.env ?? 'crazygames',
        init: vi.fn(async () => {}),
        game: {
            gameplayStart: () => calls.push('start'),
            gameplayStop: () => calls.push('stop'),
            loadingStart: () => calls.push('loadingStart'),
            loadingStop: () => calls.push('loadingStop'),
            happytime: () => calls.push('happytime'),
            settings: { muteAudio: opts.muteAudio ?? false, disableChat: false },
            addSettingsChangeListener: (fn: (s: { muteAudio: boolean }) => void) => {
                settingsListener = fn;
            },
        },
        ad: {
            requestAd: (_type: string, cb: typeof adCallbacks) => {
                calls.push('ad');
                adCallbacks = cb;
            },
        },
        data: {
            getItem: (k: string) => {
                if (opts.dataDisabled) throw new Error('dataModuleDisabled');
                return data.get(k) ?? null;
            },
            setItem: (k: string, v: string) => {
                if (opts.dataDisabled) throw new Error('dataModuleDisabled');
                data.set(k, v);
            },
            removeItem: (k: string) => data.delete(k),
        },
        user: { systemInfo: { locale: opts.locale ?? 'en-US' } },
    };
    return {
        sdk,
        data,
        calls,
        changeSettings: (s: { muteAudio: boolean }) => settingsListener?.(s),
        ad: () => adCallbacks,
    };
}

function installGlobals(search: string, local: Map<string, string> & { api: Storage }, sdk?: unknown): void {
    const g = globalThis as unknown as Record<string, unknown>;
    g.window = { localStorage: local.api, CrazyGames: sdk ? { SDK: sdk } : undefined };
    g.location = { search, hostname: 'localhost' };
    g.document = { referrer: '' };
}

async function load(): Promise<Mod> {
    vi.resetModules();
    return import('../CrazyGames');
}

beforeEach(() => {
    vi.useFakeTimers();
});

afterEach(() => {
    vi.useRealTimers();
    const g = globalThis as unknown as Record<string, unknown>;
    delete g.window;
    delete g.location;
    delete g.document;
});

describe('CrazyGames bridge without the SDK', () => {
    it('falls back to localStorage, no locale, ads skip straight to next', async () => {
        const local = fakeStore();
        installGlobals('', local);
        const cg = await load();
        await cg.initPlatform();
        expect(cg.isSdkActive()).toBe(false);
        cg.platformStorage.setItem(SAVE_KEY, '{"bestWave":2}');
        expect(local.get(SAVE_KEY)).toBe('{"bestWave":2}');
        expect(cg.platformLocale()).toBeNull();
        const next = vi.fn();
        cg.showMidgameAd(next);
        expect(next).toHaveBeenCalledOnce();
        cg.setGameplayActive(true);
        cg.happytime();
        expect(cg.isPlatformMuted()).toBe(false);
    });

    it('ignores the SDK when it reports a disabled environment', async () => {
        const local = fakeStore();
        const f = fakeSdk({ env: 'disabled' });
        installGlobals('?useLocalSdk=true', local, f.sdk);
        const cg = await load();
        await cg.initPlatform();
        expect(cg.isSdkActive()).toBe(false);
    });

    it('initializes a pre-injected SDK on localhost (e.g. QA Tool extension) unless ?nosdk is set', async () => {
        const f = fakeSdk();
        installGlobals('', fakeStore(), f.sdk);
        const cg = await load();
        await cg.initPlatform();
        expect(cg.isSdkActive()).toBe(true);

        const f2 = fakeSdk();
        installGlobals('?nosdk=1', fakeStore(), f2.sdk);
        const cg2 = await load();
        await cg2.initPlatform();
        expect(cg2.isSdkActive()).toBe(false);
    });
});

describe('CrazyGames bridge with the SDK', () => {
    it('uses the Data module and moves an existing local save into it once', async () => {
        const local = fakeStore();
        local.set(SAVE_KEY, '{"bestWave":7}');
        const f = fakeSdk({ locale: 'zh-CN' });
        installGlobals('?useLocalSdk=true', local, f.sdk);
        const cg = await load();
        await cg.initPlatform();
        expect(cg.isSdkActive()).toBe(true);
        expect(f.data.get(SAVE_KEY)).toBe('{"bestWave":7}');
        cg.platformStorage.setItem(SAVE_KEY, '{"bestWave":9}');
        expect(f.data.get(SAVE_KEY)).toBe('{"bestWave":9}');
        expect(local.get(SAVE_KEY)).toBe('{"bestWave":7}');
        expect(cg.platformStorage.getItem(SAVE_KEY)).toBe('{"bestWave":9}');
        expect(cg.platformLocale()).toBe('zh');
    });

    it('keeps saving locally when Progress Save is disabled', async () => {
        const local = fakeStore();
        const f = fakeSdk({ dataDisabled: true });
        installGlobals('?useLocalSdk=true', local, f.sdk);
        const cg = await load();
        await cg.initPlatform();
        cg.platformStorage.setItem(SAVE_KEY, 'x');
        expect(local.get(SAVE_KEY)).toBe('x');
    });

    it('dedupes gameplayStart/Stop and loading events', async () => {
        const f = fakeSdk();
        installGlobals('?useLocalSdk=true', fakeStore(), f.sdk);
        const cg = await load();
        await cg.initPlatform();
        cg.loadingStart();
        cg.loadingStop();
        cg.loadingStop();
        cg.setGameplayActive(true);
        cg.setGameplayActive(true);
        cg.setGameplayActive(false);
        cg.setGameplayActive(false);
        expect(f.calls).toEqual(['loadingStart', 'loadingStop', 'start', 'stop']);
    });

    it('follows the site mute setting and its changes', async () => {
        const f = fakeSdk({ muteAudio: true });
        installGlobals('?useLocalSdk=true', fakeStore(), f.sdk);
        const cg = await load();
        const seen: boolean[] = [];
        cg.onPlatformMuteChange(() => seen.push(cg.isPlatformMuted()));
        await cg.initPlatform();
        expect(cg.isPlatformMuted()).toBe(true);
        f.changeSettings({ muteAudio: false });
        expect(cg.isPlatformMuted()).toBe(false);
        expect(seen).toEqual([true, false]);
    });

    it('mutes during a midgame ad and continues once it ends, ignoring double clicks', async () => {
        const f = fakeSdk();
        installGlobals('?useLocalSdk=true', fakeStore(), f.sdk);
        const cg = await load();
        await cg.initPlatform();
        cg.setGameplayActive(true);
        const next = vi.fn();
        cg.showMidgameAd(next);
        cg.showMidgameAd(next);
        expect(f.calls.filter((c) => c === 'ad')).toHaveLength(1);
        expect(f.calls).toContain('stop');
        f.ad().adStarted?.();
        expect(cg.isPlatformMuted()).toBe(true);
        expect(next).not.toHaveBeenCalled();
        vi.advanceTimersByTime(30000);
        expect(next).not.toHaveBeenCalled();
        f.ad().adFinished?.();
        expect(cg.isPlatformMuted()).toBe(false);
        expect(next).toHaveBeenCalledOnce();
    });

    it('continues on ad error, and gives up if no ad starts within 10s', async () => {
        const f = fakeSdk();
        installGlobals('?useLocalSdk=true', fakeStore(), f.sdk);
        const cg = await load();
        await cg.initPlatform();
        const a = vi.fn();
        cg.showMidgameAd(a);
        f.ad().adError?.('adCooldown');
        expect(a).toHaveBeenCalledOnce();

        const b = vi.fn();
        cg.showMidgameAd(b);
        vi.advanceTimersByTime(10001);
        expect(b).toHaveBeenCalledOnce();
        // A late start after giving up must not leave the game muted
        f.ad().adStarted?.();
        f.ad().adFinished?.();
        expect(cg.isPlatformMuted()).toBe(false);
        expect(b).toHaveBeenCalledOnce();
    });

    it('grants rewarded ads only on adFinished, and triggers onError on adError or timeout', async () => {
        const f = fakeSdk();
        installGlobals('?useLocalSdk=true', fakeStore(), f.sdk);
        const cg = await load();
        await cg.initPlatform();
        expect(cg.isRewardedAdAvailable()).toBe(true);

        const onReward = vi.fn();
        const onError = vi.fn();
        cg.showRewardedAd({ onReward, onError });
        f.ad().adStarted?.();
        expect(cg.isPlatformMuted()).toBe(true);
        f.ad().adFinished?.();
        expect(cg.isPlatformMuted()).toBe(false);
        expect(onReward).toHaveBeenCalledOnce();
        expect(onError).not.toHaveBeenCalled();

        const r2 = vi.fn();
        const e2 = vi.fn();
        cg.showRewardedAd({ onReward: r2, onError: e2 });
        f.ad().adError?.('noFill');
        expect(r2).not.toHaveBeenCalled();
        expect(e2).toHaveBeenCalledOnce();

        const r3 = vi.fn();
        const e3 = vi.fn();
        cg.showRewardedAd({ onReward: r3, onError: e3 });
        vi.advanceTimersByTime(10001);
        expect(r3).not.toHaveBeenCalled();
        expect(e3).toHaveBeenCalledOnce();
    });

    it('denies rewarded ad fallback when on a CrazyGames host with SDK blocked', async () => {
        installGlobals('', fakeStore());
        const g = globalThis as unknown as Record<string, unknown>;
        g.location = { search: '', hostname: 'games.crazygames.com' };
        const cg = await load();
        await cg.initPlatform();
        expect(cg.isRewardedAdAvailable()).toBe(false);
        const onReward = vi.fn();
        const onError = vi.fn();
        cg.showRewardedAd({ onReward, onError });
        expect(onReward).not.toHaveBeenCalled();
        expect(onError).toHaveBeenCalledOnce();
    });
});
