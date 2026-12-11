import Phaser from 'phaser';
import { Enemy } from '../entities/Enemy';
import { pickupArt, PickupKind } from '../entities/Pickup';

/** Where the HUD pills sit in game coordinates (the DOM HUD is laid over the 1280x720 canvas). */
const HUD_TARGET: Record<PickupKind, { x: number; y: number }> = {
    gold: { x: 44, y: 28 },
    xp: { x: 146, y: 28 },
};

const TEAR_POOL = 36;
const FLYER_POOL = 28;

/**
 * Pooled "juice" effects:
 * - paper tear: a dying enemy's own sprite splits into halves (Bosses: three pieces) that drift apart, spin and fade
 * - pickup flyers: collected coins / XP gems fly up to their HUD pill, which gives a small pulse
 */
export class FeedbackFx {
    private scene: Phaser.Scene;
    private tearPool: Phaser.GameObjects.Image[] = [];
    private tearCursor = 0;
    private flyerPool: Phaser.GameObjects.Image[] = [];
    private flyerCursor = 0;

    constructor(scene: Phaser.Scene) {
        this.scene = scene;
        for (let i = 0; i < TEAR_POOL; i++) {
            this.tearPool.push(scene.add.image(0, 0, '__DEFAULT').setVisible(false).setDepth(30));
        }
        for (let i = 0; i < FLYER_POOL; i++) {
            this.flyerPool.push(scene.add.image(0, 0, '__DEFAULT').setVisible(false).setDepth(70));
        }
    }

    private nextTearPiece(): Phaser.GameObjects.Image {
        const img = this.tearPool[this.tearCursor];
        this.tearCursor = (this.tearCursor + 1) % this.tearPool.length;
        this.scene.tweens.killTweensOf(img);
        return img;
    }

    /** Split the enemy's sprite into paper pieces that fall apart. */
    public tear(e: Enemy): void {
        const key = e.bodyTextureKey;
        if (!key || !this.scene.textures.exists(key)) return;
        const tex = this.scene.textures.get(key);
        const hasFrame0 = tex.has('0');
        const frame = hasFrame0 ? tex.get('0') : tex.get();
        const w = frame.width;
        const h = frame.height;
        const scale = e.getBodyScale();
        const originY = e.getBodyOriginY();
        const restY = e.getBodyRestY();
        const big = e.isBoss;
        // crop rectangles in texture pixels: left / right halves, Bosses get the right half split again
        const pieces: Array<{ crop: [number, number, number, number]; dir: number; lift: number }> = big
            ? [
                  { crop: [0, 0, w / 2, h], dir: -1, lift: 0 },
                  { crop: [w / 2, 0, w / 2, h / 2], dir: 1, lift: -1 },
                  { crop: [w / 2, h / 2, w / 2, h / 2], dir: 1, lift: 1 },
              ]
            : [
                  { crop: [0, 0, w / 2, h], dir: -1, lift: 0 },
                  { crop: [w / 2, 0, w / 2, h], dir: 1, lift: 0 },
              ];
        const spread = big ? 46 : 18 + e.radius * 0.6;
        const duration = big ? 950 : 520;
        for (const p of pieces) {
            const img = this.nextTearPiece();
            // a mirrored (left-facing) sprite shows its right crop on the left, so flip the drift too
            const worldDir = p.dir * Math.sign(scale.x || 1);
            img.setTexture(key, hasFrame0 ? 0 : undefined)
                .setOrigin(0.5, originY)
                .setCrop(p.crop[0], p.crop[1], p.crop[2], p.crop[3])
                .setPosition(e.x, e.y + restY)
                .setScale(scale.x, scale.y)
                .setAngle(0)
                .setAlpha(1)
                .setVisible(true);
            this.scene.tweens.add({
                targets: img,
                x: e.x + worldDir * spread * (0.8 + Math.random() * 0.4),
                y: e.y + restY + (big ? 30 : 14) + p.lift * spread * 0.5,
                angle: worldDir * (big ? 28 : 38) + (Math.random() - 0.5) * 16,
                alpha: 0,
                duration,
                ease: 'Quad.easeIn',
                onComplete: () => img.setVisible(false),
            });
        }
    }

    /** A collected coin / gem flies to its HUD pill. */
    public flyToHud(kind: PickupKind, x: number, y: number): void {
        const img = this.flyerPool[this.flyerCursor];
        this.flyerCursor = (this.flyerCursor + 1) % this.flyerPool.length;
        this.scene.tweens.killTweensOf(img);
        const target = HUD_TARGET[kind];
        const art = pickupArt(this.scene, kind);
        img.setTexture(art.key)
            .setPosition(x, y)
            .setScale(art.scale)
            .setAlpha(1)
            .setVisible(true);
        this.scene.tweens.add({
            targets: img,
            x: target.x,
            y: target.y,
            scale: 0.55 * art.scale,
            duration: 420,
            ease: 'Cubic.easeIn',
            onComplete: () => {
                img.setVisible(false);
                pulseHudPill(kind);
            },
        });
    }

    public destroy(): void {
        for (const img of [...this.tearPool, ...this.flyerPool]) {
            this.scene.tweens.killTweensOf(img);
            img.destroy();
        }
        this.tearPool = [];
        this.flyerPool = [];
    }
}

/** Restartable CSS pulse on a HUD pill (no flashing: a short scale bump only). */
function pulseHudPill(kind: PickupKind): void {
    const el = document.querySelector(kind === 'gold' ? '.bb-pill-gold' : '.bb-pill-xp');
    if (!el) return;
    el.classList.remove('bb-pill-pulse');
    // force reflow so the animation restarts when pickups arrive back to back
    void (el as HTMLElement).offsetWidth;
    el.classList.add('bb-pill-pulse');
}
