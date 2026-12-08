import Phaser from 'phaser';
import { PALETTE } from '../config/constants';
import { Enemy } from './Enemy';

export type ProjectileKind = 'heroArrow' | 'heroBolt' | 'heroNail' | 'heroWave' | 'sentryShot' | 'archerArrow' | 'frostOrb' | 'mortarShell' | 'enemySpear';

export interface ProjectileConfig {
    kind: ProjectileKind;
    x: number;
    y: number;
    vx: number;
    vy: number;
    damage: number;
    color: number;
    radius: number;
    pierce?: number;
    bounces?: number;
    splashRadius?: number;
    slowFactor?: number;
    slowDuration?: number;
    targetX?: number;
    targetY?: number;
    maxLife?: number;
    /** Push-back per hit, px */
    knockback?: number;
}

export class Projectile {
    public readonly kind: ProjectileKind;
    public readonly color: number;
    public readonly radius: number;
    public damage: number;
    public readonly splashRadius: number;
    public readonly slowFactor: number;
    public readonly slowDuration: number;
    public readonly isHostile: boolean;

    public x: number;
    public y: number;
    public prevX: number;
    public prevY: number;
    public vx: number;
    public vy: number;
    public pierceLeft: number;
    public bouncesLeft: number;
    public skyNetBoosted = false;
    public readonly knockback: number;
    public life: number;
    public alive = true;
    public hitEnemies: Set<Enemy> = new Set();

    // Mortar arc data
    public startX: number;
    public startY: number;
    public targetX: number;
    public targetY: number;
    public flightTime = 0;
    public totalFlightTime = 0.65;

    public shape: Phaser.GameObjects.Graphics;
    private shadowDot: Phaser.GameObjects.Arc | null = null;

    constructor(scene: Phaser.Scene, cfg: ProjectileConfig) {
        this.kind = cfg.kind;
        this.knockback = cfg.knockback ?? 0;
        this.x = cfg.x;
        this.y = cfg.y;
        this.prevX = cfg.x;
        this.prevY = cfg.y;
        this.vx = cfg.vx;
        this.vy = cfg.vy;
        this.damage = cfg.damage;
        this.color = cfg.color;
        this.radius = cfg.radius;
        this.pierceLeft = cfg.pierce ?? 0;
        this.bouncesLeft = cfg.bounces ?? 0;
        this.splashRadius = cfg.splashRadius ?? 0;
        this.slowFactor = cfg.slowFactor ?? 1;
        this.slowDuration = cfg.slowDuration ?? 0;
        this.isHostile = cfg.kind === 'enemySpear';
        this.life = cfg.maxLife ?? 2.2;

        this.startX = cfg.x;
        this.startY = cfg.y;
        this.targetX = cfg.targetX ?? cfg.x;
        this.targetY = cfg.targetY ?? cfg.y;
        if (this.kind === 'mortarShell') {
            const dist = Phaser.Math.Distance.Between(this.startX, this.startY, this.targetX, this.targetY);
            this.totalFlightTime = Phaser.Math.Clamp(dist / 360, 0.42, 0.88);
            this.shadowDot = scene.add
                .circle(this.startX, this.startY, 5, PALETTE.shadowColor, 0.18)
                .setDepth(25);
        }

        this.shape = scene.add.graphics({ x: this.x, y: this.y }).setDepth(38);
        this.drawSelf();
    }

    private drawSelf(): void {
        const g = this.shape;
        g.clear();
        const angle = Math.atan2(this.vy, this.vx);
        if (this.kind === 'mortarShell') {
            g.fillStyle(PALETTE.slateDark, 1);
            g.fillCircle(0, 0, this.radius);
            g.fillStyle(PALETTE.mortarClay, 1);
            g.fillCircle(-1, -1, this.radius * 0.55);
        } else if (this.kind === 'heroWave') {
            // Sword wave: a paper-white crescent facing its flight direction
            g.setRotation(angle);
            const r = this.radius;
            g.fillStyle(PALETTE.heroSageDark, 0.55);
            g.beginPath();
            g.arc(-4, 2, r + 2, -1.15, 1.15, false);
            g.arc(-10, 2, r - 2, 1.0, -1.0, true);
            g.closePath();
            g.fillPath();
            g.fillStyle(this.color, 0.95);
            g.beginPath();
            g.arc(-4, 0, r + 2, -1.15, 1.15, false);
            g.arc(-10, 0, r - 2, 1.0, -1.0, true);
            g.closePath();
            g.fillPath();
        } else if (this.kind === 'frostOrb') {
            g.fillStyle(PALETTE.frostBlue, 1);
            g.fillCircle(0, 0, this.radius);
            g.fillStyle(PALETTE.paperWhite, 0.85);
            g.fillCircle(0, 0, this.radius * 0.45);
        } else {
            // Arrow / Bolt / Spear
            g.setRotation(angle);
            const len = this.kind === 'heroBolt' ? 16 : this.kind === 'enemySpear' ? 15 : this.kind === 'heroNail' || this.kind === 'sentryShot' ? 9 : 12;
            const thick = this.kind === 'heroBolt' ? 4 : 3;
            g.fillStyle(this.color, 1);
            g.fillRoundedRect(-len / 2, -thick / 2, len, thick, 1.5);
            g.fillStyle(PALETTE.slateDark, 0.9);
            g.fillTriangle(len / 2 + 3, 0, len / 2 - 3, -thick, len / 2 - 3, thick);
        }
    }

    /** Returns true when a mortar shell lands at its target */
    public update(dt: number): boolean {
        this.prevX = this.x;
        this.prevY = this.y;

        if (this.kind === 'mortarShell') {
            this.flightTime += dt;
            const t = Math.min(1, this.flightTime / this.totalFlightTime);
            const groundX = Phaser.Math.Linear(this.startX, this.targetX, t);
            const groundY = Phaser.Math.Linear(this.startY, this.targetY, t);
            const arcHeight = Math.sin(t * Math.PI) * 58;
            this.x = groundX;
            this.y = groundY - arcHeight;
            this.shape.setPosition(this.x, this.y);
            this.shape.setScale(1 + Math.sin(t * Math.PI) * 0.45);
            if (this.shadowDot) {
                this.shadowDot.setPosition(groundX, groundY);
                this.shadowDot.setScale(0.75 + t * 0.65);
            }
            if (t >= 1) {
                this.x = this.targetX;
                this.y = this.targetY;
                this.alive = false;
                return true;
            }
            return false;
        }

        this.x += this.vx * dt;
        this.y += this.vy * dt;
        this.life -= dt;
        this.shape.setPosition(this.x, this.y);

        if (this.life <= 0 || this.x < -40 || this.x > 1340 || this.y < -40 || this.y > 760) {
            this.alive = false;
        }
        return false;
    }

    public redirectTo(vx: number, vy: number, newLife = 0.7): void {
        this.vx = vx;
        this.vy = vy;
        this.life = Math.max(this.life, newLife);
        this.shape.setRotation(Math.atan2(this.vy, this.vx));
    }

    public destroy(): void {
        this.shape.destroy();
        this.shadowDot?.destroy();
    }
}
