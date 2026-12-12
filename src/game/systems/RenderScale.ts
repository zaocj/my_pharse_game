import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH } from '../config/constants';

/**
 * Crisp rendering on big / Retina screens.
 *
 * The world is laid out in 1280x720 units, but drawing it into a 1280x720 canvas and letting the browser
 * stretch that canvas makes shapes soft and text blurry (a 2x Retina laptop shows every pixel 2-3 times).
 * Instead the canvas gets as many real pixels as it will be shown at (up to 2x), and each scene's camera
 * zooms by the same factor, so game code keeps using 1280x720 coordinates. Text is rasterised at that
 * resolution too. Chosen once at start-up (resizing later still works, just stretched).
 */
function computeRenderScale(): number {
    if (typeof window === 'undefined') return 1;
    const dpr = window.devicePixelRatio || 1;
    const fit = Math.min(window.innerWidth / GAME_WIDTH, window.innerHeight / GAME_HEIGHT);
    // Round up to half steps so a 1.3x display still gets 1.5x pixels; cap the fill cost at 2x (3x+ costs a lot of GPU fill on laptops)
    const raw = Math.ceil(dpr * fit * 2) / 2;
    return Math.max(1, Math.min(2, raw));
}

export const RENDER_SCALE = computeRenderScale();

let followMode = false;

/**
 * Phones/tablets: the canvas fills the whole (landscape) screen instead of letterboxing a tiny 16:9 board,
 * the battle camera is zoomed in and follows the hero. Desktop keeps the fixed full-board view.
 */
export function isFollowCamera(): boolean {
    return followMode;
}

/** Landscape screen size in CSS px (a phone held upright still gets its landscape size). */
function landscapeCss(): { w: number; h: number } {
    const a = window.innerWidth;
    const b = window.innerHeight;
    return { w: Math.max(a, b), h: Math.min(a, b) };
}

/** Canvas pixels per CSS px in follow mode (Retina, capped at 2x for fill cost). */
function touchPixelRatio(): number {
    return Math.max(1, Math.min(2, window.devicePixelRatio || 1));
}

/** Canvas size for the game config; call once at start-up after the device class is known. */
export function gameCanvasSize(touchUi: boolean): { width: number; height: number } {
    followMode = touchUi && typeof window !== 'undefined';
    if (!followMode) return { width: GAME_WIDTH * RENDER_SCALE, height: GAME_HEIGHT * RENDER_SCALE };
    const { w, h } = landscapeCss();
    const k = touchPixelRatio();
    return { width: Math.round(w * k), height: Math.round(h * k) };
}

/** Follow mode: resize the canvas when the landscape screen size changes (address bar, split view...). */
export function trackTouchResize(game: Phaser.Game): void {
    if (!followMode) return;
    const onResize = () => {
        if (window.innerHeight > window.innerWidth) return; // upright: rotate prompt covers it, keep landscape size
        const { w, h } = landscapeCss();
        const k = touchPixelRatio();
        const width = Math.round(w * k);
        const height = Math.round(h * k);
        if (width !== game.scale.gameSize.width || height !== game.scale.gameSize.height) game.scale.resize(width, height);
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', () => setTimeout(onResize, 250));
}

/** CSS px the top HUD bar covers on a phone (overlay is scaled, so roughly constant) */
const BATTLE_HUD_CSS = 48;

/** World units of map height a phone shows in battle: about 0.8 CSS px per unit, never less than 420. */
export function battleVisibleHeight(cssHeight: number): number {
    return Math.max(420, Math.min(GAME_HEIGHT, cssHeight / 0.8));
}

/**
 * Call first thing in every scene's create(): world units stay 1280x720 whatever the canvas size.
 * Desktop: the whole board, zoomed to the canvas resolution. Follow mode: the board covers the screen
 * (edges may be cropped); pass `follow` (the battle scene's hero) to zoom in further and track it.
 */
export function applyCameraScale(scene: Phaser.Scene, follow?: Phaser.GameObjects.Components.Transform & Phaser.GameObjects.GameObject): void {
    const cam = scene.cameras.main;
    if (!followMode) {
        cam.setZoom(RENDER_SCALE);
        cam.centerOn(GAME_WIDTH / 2, GAME_HEIGHT / 2);
        return;
    }
    const apply = () => {
        const { width, height } = scene.scale.gameSize;
        cam.setSize(width, height);
        const visH = follow ? battleVisibleHeight(landscapeCss().h) : GAME_HEIGHT;
        cam.setZoom(Math.max(width / GAME_WIDTH, height / GAME_HEIGHT, height / visH));
        if (follow) {
            // Let the camera scroll a little past the top edge so the top pads never sit under the HUD bar
            const worldPerCss = height / landscapeCss().h / cam.zoom;
            const topPad = Math.round(BATTLE_HUD_CSS * worldPerCss);
            cam.setBounds(0, -topPad, GAME_WIDTH, GAME_HEIGHT + topPad);
        } else {
            cam.setBounds(0, 0, GAME_WIDTH, GAME_HEIGHT);
        }
        if (follow) cam.startFollow(follow, true, 0.14, 0.14);
        else cam.centerOn(GAME_WIDTH / 2, GAME_HEIGHT / 2);
    };
    apply();
    scene.scale.on('resize', apply, scene);
    scene.events.once('shutdown', () => scene.scale.off('resize', apply, scene));
}

let textPatched = false;

/** Text objects default to 1x textures; make them render at the canvas resolution unless set explicitly. */
export function patchTextResolution(): void {
    if (textPatched || RENDER_SCALE === 1) return;
    textPatched = true;
    const proto = Phaser.GameObjects.TextStyle.prototype as unknown as {
        setStyle: (this: { resolution: number }, ...args: unknown[]) => unknown;
    };
    const original = proto.setStyle;
    proto.setStyle = function (this: { resolution: number }, ...args: unknown[]) {
        const out = original.apply(this, args);
        if (!this.resolution || this.resolution === 1) this.resolution = RENDER_SCALE;
        return out;
    };
}
