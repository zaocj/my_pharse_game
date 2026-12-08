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

/** Call first thing in every scene's create(): world units stay 1280x720 whatever the canvas size. */
export function applyCameraScale(scene: Phaser.Scene): void {
    const cam = scene.cameras.main;
    cam.setZoom(RENDER_SCALE);
    cam.centerOn(GAME_WIDTH / 2, GAME_HEIGHT / 2);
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
