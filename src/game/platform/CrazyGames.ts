/**
 * CrazyGames HTML5 SDK v3 bridge (https://docs.crazygames.com/sdk/html5-v3/intro).
 *
 * Every call is safe without the SDK: on localhost, itch.io, file:// or when the script is blocked the game
 * falls back to localStorage, the saved locale, its own mute toggle and no ads.
 *
 * The SDK script is only loaded when the page runs on a CrazyGames domain (or with ?useLocalSdk=true, the
 * SDK's own switch for testing on localhost), so local dev stays offline-friendly and fast.
 */

type CrazyEnvironment = 'local' | 'crazygames' | 'disabled';

interface CrazySettings {
    muteAudio?: boolean;
    disableChat?: boolean;
}

interface CrazyAdCallbacks {
    adStarted?: () => void;
    adFinished?: () => void;
    adError?: (error: unknown) => void;
}

interface CrazySdk {
    init(): Promise<void>;
    environment: CrazyEnvironment;
    game: {
        gameplayStart(): void;
        gameplayStop(): void;
        loadingStart(): void;
        loadingStop(): void;
        happytime(): void;
        settings?: CrazySettings;
        addSettingsChangeListener?(listener: (settings: CrazySettings) => void): void;
    };
    ad: {
        requestAd(type: 'midgame' | 'rewarded', callbacks: CrazyAdCallbacks): void;
    };
    data?: {
        getItem(key: string): string | null;
        setItem(key: string, value: string): void;
        removeItem(key: string): void;
    };
    user?: {
        systemInfo?: { locale?: string; countryCode?: string; device?: { type?: string } };
    };
}

const SDK_URL = 'https://sdk.crazygames.com/crazygames-sdk-v3.js';
/** Give up on the SDK (and boot with local saves) if loading + init takes longer than this */
const INIT_TIMEOUT_MS = 8000;
/** Keys moved from plain localStorage into the SDK Data module the first time a player opens the game there */
const MIGRATED_KEYS = ['bastion_and_beyond_save_v1'];

let sdk: CrazySdk | null = null;
let dataOk = false;
let gameplayActive = false;
let loadingActive = false;
let adPlaying = false;
let platformMuted = false;
const muteListeners: Array<() => void> = [];

function readSdk(): CrazySdk | null {
    if (typeof window === 'undefined') return null;
    return (window as unknown as { CrazyGames?: { SDK?: CrazySdk } }).CrazyGames?.SDK ?? null;
}

function hasNoSdkFlag(): boolean {
    if (typeof location === 'undefined') return false;
    return new URLSearchParams(location.search).has('nosdk');
}

function onCrazyGamesHost(): boolean {
    if (typeof window === 'undefined' || typeof location === 'undefined') return false;
    const params = new URLSearchParams(location.search);
    if (params.get('useLocalSdk') === 'true') return true;
    if (params.has('nosdk')) return false;
    const isCg = (s: string | undefined | null) => !!s && /(^|\.|\/\/)crazygames\.[a-z.]+/i.test(s);
    if (isCg(location.hostname)) return true;
    if (typeof document !== 'undefined' && isCg(document.referrer)) return true;
    const ancestors = (location as Location & { ancestorOrigins?: DOMStringList }).ancestorOrigins;
    if (ancestors) for (let i = 0; i < ancestors.length; i++) if (isCg(ancestors.item(i))) return true;
    return false;
}

function loadScript(): Promise<void> {
    if (readSdk()) return Promise.resolve();
    return new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = SDK_URL;
        s.async = true;
        s.onload = () => resolve();
        s.onerror = () => reject(new Error('CrazyGames SDK failed to load'));
        document.head.appendChild(s);
    });
}

function safeCall(fn: (s: CrazySdk) => void): void {
    if (!sdk) return;
    try {
        fn(sdk);
    } catch (err) {
        console.warn('[CrazyGames]', err);
    }
}

function applySettings(settings: CrazySettings | undefined): void {
    const next = Boolean(settings?.muteAudio);
    if (next === platformMuted) return;
    platformMuted = next;
    for (const fn of muteListeners) fn();
}

function migrateLocalSaves(): void {
    if (!sdk?.data) return;
    for (const key of MIGRATED_KEYS) {
        try {
            if (sdk.data.getItem(key) !== null) continue;
            const local = window.localStorage.getItem(key);
            if (local !== null) sdk.data.setItem(key, local);
        } catch {
            // Data module disabled or storage blocked: nothing to move
        }
    }
}

/**
 * Load + init the SDK when on CrazyGames. Resolves once the game can boot (never rejects).
 * Must finish before any save is read, because the Data module preloads the player's data in init().
 */
export async function initPlatform(): Promise<void> {
    if (!onCrazyGamesHost() && (hasNoSdkFlag() || !readSdk())) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
        await Promise.race([
            (async () => {
                await loadScript();
                const s = readSdk();
                if (!s) throw new Error('CrazyGames SDK missing after load');
                await s.init();
                if (s.environment === 'disabled') return;
                sdk = s;
            })(),
            new Promise<void>((_, reject) => {
                timer = setTimeout(() => reject(new Error('CrazyGames SDK init timed out')), INIT_TIMEOUT_MS);
            }),
        ]);
    } catch (err) {
        console.warn('[CrazyGames] running without SDK:', err);
        sdk = null;
        return;
    } finally {
        clearTimeout(timer);
    }
    if (!sdk) return;

    try {
        // Throws dataModuleDisabled when Progress Save is off for the game
        sdk.data?.getItem('__probe__');
        dataOk = !!sdk.data;
    } catch {
        dataOk = false;
    }
    if (dataOk) migrateLocalSaves();

    applySettings(sdk.game.settings);
    safeCall((s) => s.game.addSettingsChangeListener?.((settings) => applySettings(settings)));
}

export function isSdkActive(): boolean {
    return sdk !== null;
}

/** Save storage: the SDK Data module (cloud saves for signed-in players) when available, else localStorage. */
export const platformStorage = {
    getItem(key: string): string | null {
        if (dataOk && sdk?.data) {
            try {
                return sdk.data.getItem(key);
            } catch {
                // fall through to local
            }
        }
        try {
            return window.localStorage.getItem(key);
        } catch {
            return null;
        }
    },
    setItem(key: string, value: string): void {
        if (dataOk && sdk?.data) {
            try {
                sdk.data.setItem(key, value);
                return;
            } catch (err) {
                console.warn('[CrazyGames] data.setItem failed, saving locally', err);
            }
        }
        try {
            window.localStorage.setItem(key, value);
        } catch {
            // Ignore quota/private-mode storage errors
        }
    },
};

/** Player's language from the SDK (null outside CrazyGames). */
export function platformLocale(): 'en' | 'zh' | null {
    const raw = sdk?.user?.systemInfo?.locale;
    if (!raw) return null;
    return raw.toLowerCase().startsWith('zh') ? 'zh' : 'en';
}

/**
 * Device class from the SDK (null outside CrazyGames). CrazyGames asks games to pick mobile controls from
 * this, not from touch support (touch laptops are desktops).
 */
export function platformDeviceType(): 'desktop' | 'tablet' | 'mobile' | null {
    const raw = sdk?.user?.systemInfo?.device?.type;
    return raw === 'desktop' || raw === 'tablet' || raw === 'mobile' ? raw : null;
}

/** Report whether the player is actively playing right now. Cheap to call every frame (deduped). */
export function setGameplayActive(active: boolean): void {
    if (active === gameplayActive) return;
    gameplayActive = active;
    safeCall((s) => (active ? s.game.gameplayStart() : s.game.gameplayStop()));
}

export function loadingStart(): void {
    if (loadingActive) return;
    loadingActive = true;
    safeCall((s) => s.game.loadingStart());
}

export function loadingStop(): void {
    if (!loadingActive) return;
    loadingActive = false;
    safeCall((s) => s.game.loadingStop());
}

/** Site celebration (confetti). Use sparingly: victory, a real new record. */
export function happytime(): void {
    safeCall((s) => s.game.happytime());
}

/** True while an ad overlay is playing (callers treat this as paused/non-gameplay). */
export function isAdPlaying(): boolean {
    return adPlaying;
}

/** True while the SDK wants the game silent (site mute setting, or an ad is playing). */
export function isPlatformMuted(): boolean {
    return platformMuted || adPlaying;
}

export function onPlatformMuteChange(fn: () => void): void {
    muteListeners.push(fn);
}

function setAdPlaying(playing: boolean): void {
    if (playing === adPlaying) return;
    adPlaying = playing;
    for (const fn of muteListeners) fn();
}

/**
 * Show a midgame or rewarded ad, preventing concurrent calls and handling SDK silence/errors.
 */
let adPending = false;

export interface RewardedAdCallbacks {
    onReward: () => void;
    onError?: () => void;
}

/** True when rewarded ads can be offered (active SDK, or local Vite dev preview outside CrazyGames). */
export function isRewardedAdAvailable(): boolean {
    if (sdk !== null) return true;
    const isDev = Boolean((import.meta as ImportMeta & { env?: { DEV?: boolean } }).env?.DEV);
    return isDev && !onCrazyGamesHost();
}

function runAdRequest(type: 'midgame' | 'rewarded', onFinish: () => void, onFail: () => void): void {
    if (!sdk) {
        onFail();
        return;
    }
    // A second click while the first ad request is in flight is ignored (no double restart/reward)
    if (adPending) return;
    adPending = true;
    let done = false;
    const finish = (ok: boolean) => {
        if (done) return;
        done = true;
        adPending = false;
        if (ok) onFinish();
        else onFail();
    };
    setGameplayActive(false);
    let started = false;
    // Never strand the player on a modal if the SDK goes quiet before an ad starts
    const timeoutId = setTimeout(() => {
        if (!started) finish(false);
    }, 10000);
    const clearPendingTimeout = () => clearTimeout(timeoutId);
    try {
        sdk.ad.requestAd(type, {
            adStarted: () => {
                started = true;
                clearPendingTimeout();
                setAdPlaying(true);
            },
            adFinished: () => {
                clearPendingTimeout();
                setAdPlaying(false);
                finish(true);
            },
            adError: () => {
                clearPendingTimeout();
                setAdPlaying(false);
                finish(false);
            },
        });
    } catch {
        clearPendingTimeout();
        setAdPlaying(false);
        finish(false);
    }
}

/**
 * Show a midgame ad (between runs), then run `next`. Without the SDK, on adblock, cooldown or error
 * `next` runs right away. Audio is muted while the ad plays; callers only use this from non-gameplay screens.
 */
export function showMidgameAd(next: () => void): void {
    if (!sdk) {
        next();
        return;
    }
    runAdRequest('midgame', next, next);
}

/**
 * Show a rewarded ad. Only grants the reward on `adFinished` (or local Vite dev outside CrazyGames).
 * Errors, adblock, or timeouts invoke `onError` without granting the reward.
 */
export function showRewardedAd(callbacks: RewardedAdCallbacks): void {
    if (!sdk) {
        if (isRewardedAdAvailable()) callbacks.onReward();
        else callbacks.onError?.();
        return;
    }
    runAdRequest('rewarded', callbacks.onReward, () => callbacks.onError?.());
}
