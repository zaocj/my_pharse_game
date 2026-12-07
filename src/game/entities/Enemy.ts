import Phaser from 'phaser';
import { FRONTS, MAP, PALETTE, Side } from '../config/constants';
import { ENEMY_CONFIGS, EnemyType } from '../config/gameData';

export class Enemy {
    public readonly type: EnemyType;
    public readonly side: Side;
    public readonly isElite: boolean;
    public readonly radius: number;
    public readonly color: number;
    public readonly wallDamageMult: number;
    public readonly attackRange: number;
    public readonly attackInterval: number;
    public readonly goldReward: number;
    public readonly xpReward: number;

    public x: number;
    public y: number;
    public hp: number;
    public maxHp: number;
    public damage: number;
    public baseSpeed: number;
    public attackCooldown = 0;
    public slowTimer = 0;
    public slowFactor = 1;
    public alive = true;
    public laneY: number;

    public container: Phaser.GameObjects.Container;
    private scene: Phaser.Scene;
    private bodyGfx: Phaser.GameObjects.Graphics;
    private chillRing: Phaser.GameObjects.Arc;
    private flashOverlay: Phaser.GameObjects.Arc;
    private hpBg: Phaser.GameObjects.Rectangle;
    private hpFill: Phaser.GameObjects.Rectangle;

    constructor(
        scene: Phaser.Scene,
        type: EnemyType,
        side: Side,
        x: number,
        y: number,
        waveNumber: number,
        isElite: boolean
    ) {
        this.scene = scene;
        this.type = type;
        this.side = side;
        this.isElite = isElite;
        this.x = x;
        this.y = y;
        this.laneY = y;

        const cfg = ENEMY_CONFIGS[type];
        const waveHpScale = 1 + (waveNumber - 1) * 0.22;
        const waveDmgScale = 1 + (waveNumber - 1) * 0.1;

        this.radius = Math.round(cfg.radius * (isElite ? 1.26 : 1));
        this.color = cfg.color;
        this.wallDamageMult = cfg.wallDamageMult;
        this.attackRange = cfg.attackRange;
        this.attackInterval = cfg.attackInterval;
        this.maxHp = Math.round(cfg.maxHp * waveHpScale * (isElite ? 2.3 : 1));
        this.hp = this.maxHp;
        this.damage = Math.round(cfg.damage * waveDmgScale * (isElite ? 1.45 : 1));
        this.baseSpeed = cfg.speed * (isElite ? 0.94 : 1);
        this.goldReward = Math.round(cfg.goldReward * (isElite ? 2.4 : 1));
        this.xpReward = Math.round(cfg.xpReward * (isElite ? 2.3 : 1));

        this.container = scene.add.container(x, y).setDepth(isElite ? 31 : 28);
        this.bodyGfx = scene.add.graphics();
        this.chillRing = scene.add.circle(0, 0, this.radius + 5).setStrokeStyle(2.5, PALETTE.frostBlue, 0.85).setVisible(false);
        this.flashOverlay = scene.add.circle(0, 0, this.radius + 1, 0xffffff, 0);

        const barW = Math.max(24, this.radius * 2.1);
        this.hpBg = scene.add.rectangle(0, -this.radius - 9, barW, 4, PALETTE.slateDark, 0.25).setVisible(false);
        this.hpFill = scene.add.rectangle(-barW / 2, -this.radius - 9, barW, 4, PALETTE.enemyCoral, 1).setOrigin(0, 0.5).setVisible(false);

        this.container.add([this.chillRing, this.bodyGfx, this.flashOverlay, this.hpBg, this.hpFill]);
        this.drawShape();
    }

    private drawShape(): void {
        const g = this.bodyGfx;
        const r = this.radius;
        // Enemy marches inward toward Citadel: right-side enemies face left (-1), left-side face right (+1)
        const face = -FRONTS[this.side].dir;
        g.clear();

        // Elite golden halo ring
        if (this.isElite) {
            g.lineStyle(2.5, PALETTE.enemyEliteRing, 0.95);
            g.strokeCircle(0, 0, r + 4);
        }

        // Paper-cut offset shadow (always down-right +3, +5 regardless of facing)
        g.fillStyle(PALETTE.shadowColor, PALETTE.shadowAlpha);
        if (this.type === 'scout') {
            g.fillTriangle(
                face * r + PALETTE.shadowOffsetX,
                PALETTE.shadowOffsetY,
                -face * r + PALETTE.shadowOffsetX,
                -r * 0.78 + PALETTE.shadowOffsetY,
                -face * r + PALETTE.shadowOffsetX,
                r * 0.78 + PALETTE.shadowOffsetY
            );
        } else if (this.type === 'siege') {
            g.fillRoundedRect(-r + PALETTE.shadowOffsetX, -r * 0.85 + PALETTE.shadowOffsetY, r * 2, r * 1.7, 6);
        } else {
            g.fillRoundedRect(-r + PALETTE.shadowOffsetX, -r + PALETTE.shadowOffsetY, r * 2, r * 2, 7);
        }

        // Main silhouette
        g.fillStyle(this.color, 1);
        if (this.type === 'infantry') {
            g.fillRoundedRect(-r, -r, r * 2, r * 2, 7);
            g.fillStyle(PALETTE.paperWhite, 0.35);
            g.fillRoundedRect(-r + 4, -r + 4, r * 2 - 8, r * 2 - 8, 4);
        } else if (this.type === 'scout') {
            g.fillTriangle(face * r, 0, -face * r, -r * 0.8, -face * r, r * 0.8);
            g.fillStyle(PALETTE.paperWhite, 0.5);
            g.fillCircle(-face * 2, 0, 3);
        } else if (this.type === 'siege') {
            g.fillRoundedRect(-r, -r * 0.85, r * 2, r * 1.7, 6);
            g.lineStyle(3, PALETTE.slateDark, 0.85);
            g.strokeRoundedRect(-r, -r * 0.85, r * 2, r * 1.7, 6);
            // Ram head pointing inward toward the wall
            g.fillStyle(PALETTE.slateDark, 1);
            const ramX = face < 0 ? -r - 5 : r - 3;
            g.fillRoundedRect(ramX, -6, 8, 12, 3);
        } else {
            // Spear thrower pointing inward
            g.fillRoundedRect(-r, -r, r * 2, r * 2, 8);
            g.fillStyle(PALETTE.slateDark, 1);
            const spearX = face < 0 ? -r - 6 : r - 10;
            g.fillRoundedRect(spearX, -1.8, 16, 3.6, 1.5);
        }
    }

    public applySlow(factor: number, duration: number): void {
        this.slowFactor = Math.min(this.slowFactor, factor);
        this.slowTimer = Math.max(this.slowTimer, duration);
        this.chillRing.setVisible(true);
    }

    public updateTimers(dt: number): void {
        if (this.attackCooldown > 0) {
            this.attackCooldown = Math.max(0, this.attackCooldown - dt);
        }
        if (this.slowTimer > 0) {
            this.slowTimer -= dt;
            if (this.slowTimer <= 0) {
                this.slowTimer = 0;
                this.slowFactor = 1;
                this.chillRing.setVisible(false);
            }
        }
    }

    public getCurrentSpeed(): number {
        return this.baseSpeed * this.slowFactor;
    }

    public takeDamage(amount: number): boolean {
        if (!this.alive) return false;
        this.hp -= amount;

        this.flashOverlay.setAlpha(0.7);
        this.scene.tweens.add({ targets: this.flashOverlay, alpha: 0, duration: 70 });
        this.scene.tweens.add({
            targets: this.container,
            scaleX: 1.15,
            scaleY: 0.87,
            duration: 55,
            yoyo: true,
        });

        const ratio = Math.max(0, this.hp / this.maxHp);
        this.hpBg.setVisible(true);
        this.hpFill.setVisible(true);
        this.hpFill.setScale(ratio, 1);

        if (this.hp <= 0) {
            this.alive = false;
            return true;
        }
        return false;
    }

    public moveToward(tx: number, ty: number, dt: number): void {
        const dx = tx - this.x;
        const dy = ty - this.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 1) return;
        const step = Math.min(dist, this.getCurrentSpeed() * dt);
        this.x += (dx / dist) * step;
        this.y = Phaser.Math.Clamp(this.y + (dy / dist) * step, MAP.playTopY + 16, MAP.playBottomY - 12);
        this.container.setPosition(this.x, this.y);
    }

    public destroy(): void {
        this.container.destroy();
    }
}
