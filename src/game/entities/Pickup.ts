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
    private baseScale: number;
    private hopHeight: number;
    private age = 0;
    private vx: number;
    private vy: number;

    constructor(scene: Phaser.Scene, kind: PickupKind, x: number, y: number, value: number) {
        this.kind = kind;
        this.value = value;
        this.x = x;
        this.y = y;

        const angle = Math.random() * Phaser.Math.TAU;
        const popSpeed = 62 + Math.random() * 54;
        this.vx = Math.cos(angle) * popSpeed;
        this.vy = Math.sin(angle) * popSpeed;
        this.hopHeight = 13 + Math.random() * 10;

        const art = pickupArt(scene, kind);
        this.baseScale = art.scale;
        this.sprite = scene.add
            .image(x, y, art.key)
            .setDepth(24)
            .setScale(0.25 * art.scale);

        scene.tweens.add({
            targets: this.sprite,
            scale: art.scale,
            duration: 170,
            ease: 'Back.easeOut',
        });
    }

    /** Returns true if collected by hero */
    public update(dt: number, heroX: number, heroY: number, heroAlive: boolean, pickupRadius: number): boolean {
        this.age += dt;
        // Initial scatter friction
        if (this.age < 0.42) {
            this.x += this.vx * dt;
            this.y += this.vy * dt;
            this.vx *= Math.pow(0.05, dt);
            this.vy *= Math.pow(0.05, dt);
        }

        let pulling = false;
        if (heroAlive) {
            const dx = heroX - this.x;
            const dy = heroY - this.y;
            const dist = Math.hypot(dx, dy);
            if (dist < 24) {
                this.alive = false;
                return true;
            }
            if (this.forceMagnet) {
                pulling = true;
                // Fast enough to cross the whole map in about half a second
                const step = Math.min(dist, (760 + dist * 2.4) * dt);
                this.x += (dx / dist) * step;
                this.y += (dy / dist) * step;
            } else if (dist < pickupRadius) {
                pulling = true;
                const pullSpeed = 360 + (1 - dist / pickupRadius) * 320;
                this.x += (dx / dist) * pullSpeed * dt;
                this.y += (dy / dist) * pullSpeed * dt;
            }
        }

        // Physical two-stage pop arc on spawn, then gentle idle float
        let hop = 0;
        if (this.age < 0.28) {
            hop = Math.sin((this.age / 0.28) * Math.PI) * this.hopHeight;
        } else if (this.age < 0.42) {
            hop = Math.sin(((this.age - 0.28) / 0.14) * Math.PI) * (this.hopHeight * 0.34);
        } else if (!pulling) {
            hop = -Math.sin(this.age * 4.4) * 1.8;
        }
        if (pulling && this.age >= 0.18) {
            this.sprite.setScale(this.baseScale * 1.12);
        }
        this.sprite.setPosition(this.x, this.y - hop);
        return false;
    }

    public destroy(): void {
        this.sprite.destroy();
    }
}
