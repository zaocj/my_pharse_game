import Phaser from 'phaser';

export type PickupKind = 'gold' | 'xp';

/** Display size (game px) of the paper pickup art; the PNGs are 96px. */
const PICKUP_ART_SIZE = 22;

/**
 * Texture + base scale for a pickup. Gold uses the loaded paper coin if present;
 * XP always uses the code-drawn mint gem (jack preferred it over the paper XP art).
 */
export function pickupArt(scene: Phaser.Scene, kind: PickupKind): { key: string; scale: number } {
    if (kind === 'gold' && scene.textures.exists('ui-coin')) {
        const f = scene.textures.getFrame('ui-coin');
        return { key: 'ui-coin', scale: PICKUP_ART_SIZE / Math.max(f.width, f.height) };
    }
    return { key: kind === 'gold' ? 'pickup-gold' : 'pickup-xp', scale: 1 };
}

export class Pickup {
    public readonly kind: PickupKind;
    public readonly value: number;
    public x: number;
    public y: number;
    public alive = true;
    /** Set at wave end: fly to the hero from anywhere on the map, ignoring pickup radius */
    public forceMagnet = false;

    private sprite: Phaser.GameObjects.Image;
    private age = 0;
    private vx: number;
    private vy: number;

    constructor(scene: Phaser.Scene, kind: PickupKind, x: number, y: number, value: number) {
        this.kind = kind;
        this.value = value;
        this.x = x;
        this.y = y;

        const angle = Math.random() * Phaser.Math.TAU;
        const popSpeed = 48 + Math.random() * 44;
        this.vx = Math.cos(angle) * popSpeed;
        this.vy = Math.sin(angle) * popSpeed;

        const art = pickupArt(scene, kind);
        this.sprite = scene.add
            .image(x, y, art.key)
            .setDepth(24)
            .setScale(0.2 * art.scale);

        scene.tweens.add({
            targets: this.sprite,
            scale: art.scale,
            duration: 180,
            ease: 'Back.easeOut',
        });
    }

    /** Returns true if collected by hero */
    public update(dt: number, heroX: number, heroY: number, heroAlive: boolean, pickupRadius: number): boolean {
        this.age += dt;
        // Initial scatter friction
        if (this.age < 0.35) {
            this.x += this.vx * dt;
            this.y += this.vy * dt;
            this.vx *= Math.pow(0.06, dt);
            this.vy *= Math.pow(0.06, dt);
        }

        if (heroAlive) {
            const dx = heroX - this.x;
            const dy = heroY - this.y;
            const dist = Math.hypot(dx, dy);
            if (dist < 22) {
                this.alive = false;
                return true;
            }
            if (this.forceMagnet) {
                // Fast enough to cross the whole map in about half a second
                const step = Math.min(dist, (700 + dist * 2.2) * dt);
                this.x += (dx / dist) * step;
                this.y += (dy / dist) * step;
            } else if (dist < pickupRadius) {
                const pullSpeed = 320 + (1 - dist / pickupRadius) * 280;
                this.x += (dx / dist) * pullSpeed * dt;
                this.y += (dy / dist) * pullSpeed * dt;
            }
        }

        const bob = Math.sin(this.age * 4.2) * 1.6;
        this.sprite.setPosition(this.x, this.y + bob);
        return false;
    }

    public destroy(): void {
        this.sprite.destroy();
    }
}
