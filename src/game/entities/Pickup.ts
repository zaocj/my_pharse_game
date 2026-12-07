import Phaser from 'phaser';

export type PickupKind = 'gold' | 'xp';

export class Pickup {
    public readonly kind: PickupKind;
    public readonly value: number;
    public x: number;
    public y: number;
    public alive = true;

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

        this.sprite = scene.add
            .image(x, y, kind === 'gold' ? 'pickup-gold' : 'pickup-xp')
            .setDepth(24)
            .setScale(0.2);

        scene.tweens.add({
            targets: this.sprite,
            scale: 1,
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
            if (dist < pickupRadius) {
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
