/**
 * Phone / tablet support.
 *
 * - Which controls to show comes from the device class: CrazyGames SDK `systemInfo.device.type` when the SDK
 *   runs (their rule: never pick mobile controls from touch support alone), otherwise the user agent /
 *   primary pointer. `?device=mobile|tablet|desktop` forces it for testing.
 * - The DOM overlay (HUD, menus, modals) is laid out for at least 960x500 CSS px. Smaller viewports (phones in
 *   landscape) scale the whole overlay down with --ui-z instead of squeezing every panel.
 * - The game is landscape-only: phones/tablets held upright get a "rotate your device" screen (RotatePrompt).
 */
import { platformDeviceType } from './CrazyGames';

export type DeviceType = 'desktop' | 'tablet' | 'mobile';

/** Overlay design minimum: below this many CSS px the whole DOM UI scales down */
export const UI_MIN_WIDTH = 960;
export const UI_MIN_HEIGHT = 500;

export interface DeviceHints {
    search: string;
    sdkType: DeviceType | null;
    userAgent: string;
    maxTouchPoints: number;
    coarsePointer: boolean;
}

/** Pure: decide the device class from the URL override, the SDK, then the browser. */
export function resolveDeviceType(h: DeviceHints): DeviceType {
    const forced = new URLSearchParams(h.search).get('device');
    if (forced === 'desktop' || forced === 'tablet' || forced === 'mobile') return forced;
    if (h.sdkType) return h.sdkType;
    const ua = h.userAgent;
    if (/iPad|Tablet|PlayBook|Silk/i.test(ua)) return 'tablet';
    // iPadOS reports itself as a Mac; only real iPads have a multi-touch screen
    if (/Macintosh/i.test(ua) && h.maxTouchPoints > 1) return 'tablet';
    if (/Android/i.test(ua) && !/Mobile/i.test(ua)) return 'tablet';
    if (/iPhone|iPod|Android|Mobile|IEMobile|Opera Mini/i.test(ua)) return 'mobile';
    // Unknown UA whose main pointer is a finger (no mouse at all): treat as a phone-like device
    if (h.coarsePointer && h.maxTouchPoints > 0) return 'mobile';
    return 'desktop';
}

/** Pure: overlay scale for a viewport (1 = native size). */
export function computeUiScale(width: number, height: number): number {
    if (width <= 0 || height <= 0) return 1;
    const z = Math.min(1, width / UI_MIN_WIDTH, height / UI_MIN_HEIGHT);
    return Math.max(0.5, Math.round(z * 1000) / 1000);
}

let deviceType: DeviceType = 'desktop';
let initialised = false;
let portraitBlocked = false;
const orientationListeners: Array<(blocked: boolean) => void> = [];

export function getDeviceType(): DeviceType {
    return deviceType;
}

/** Touch controls & wording (no key caps, "tap" instead of "press"). False until initDevice() ran. */
export function isTouchUi(): boolean {
    return deviceType !== 'desktop';
}

/** True while a phone/tablet is held upright and play is blocked by the rotate prompt. */
export function isPortraitBlocked(): boolean {
    return portraitBlocked;
}

export function onPortraitBlockedChange(fn: (blocked: boolean) => void): () => void {
    orientationListeners.push(fn);
    return () => {
        const i = orientationListeners.indexOf(fn);
        if (i >= 0) orientationListeners.splice(i, 1);
    };
}

function applyLayout(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const z = computeUiScale(w, h);
    const root = document.documentElement;
    root.style.setProperty('--ui-z', String(z));
    document.body.classList.toggle('ui-scaled', z < 1);

    const blocked = isTouchUi() && h > w;
    document.body.classList.toggle('is-portrait-blocked', blocked);
    if (blocked !== portraitBlocked) {
        portraitBlocked = blocked;
        for (const fn of orientationListeners.slice()) fn(blocked);
    }
}

/** Call once after the platform SDK is ready (so its device type is known) and before the game boots. */
export function initDevice(): void {
    if (initialised || typeof window === 'undefined') return;
    initialised = true;
    deviceType = resolveDeviceType({
        search: window.location.search,
        sdkType: platformDeviceType(),
        userAgent: navigator.userAgent || '',
        maxTouchPoints: navigator.maxTouchPoints || 0,
        coarsePointer: window.matchMedia?.('(pointer: coarse)').matches ?? false,
    });
    document.body.classList.toggle('is-touch-ui', isTouchUi());
    document.body.dataset.device = deviceType;

    applyLayout();
    window.addEventListener('resize', applyLayout);
    window.addEventListener('orientationchange', () => {
        applyLayout();
        // iOS reports the new size a moment after the event
        setTimeout(applyLayout, 250);
    });
}
