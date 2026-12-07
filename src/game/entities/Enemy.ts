import Phaser from 'phaser';
import { BALANCE, FRONTS, MAP, PALETTE, Side } from '../config/constants';
import { ENEMY_CONFIGS, EnemyType } from '../config/gameData';
import { TranslationKey } from '../i18n/I18nManager';
import { scaledEnemyStats } from '../systems/EnemyScaling';

export class Enemy {
    public readonly type: EnemyType;
    public readonly nameKey: TranslationKey;
    public readonly side: Side;
    public readonly isElite: boolean;
    public readonly isFlying: boolean;
    public readonly isBoss: boolean;
    public readonly isSummon: boolean;
    public frontalReduction: number;
    public readonly frontalConeDeg: number;
    public shieldBroken = false;
    public readonly slowFloor: number;
    public readonly radius: number;
    public readonly color: number;
    public readonly wallDamageMult: number;
    public readonly attackRange: number;
    public readonly attackInterval: number;
    public readonly goldReward: number;
    public readonly xpReward: number;
    /** Damage multiplier against towers (Sapper) */
    public readonly turretDamageMult: number;
    /** Speed aura this enemy projects onto nearby allies (War Drummer); 0 radius = none */
    public readonly auraRadius: number;
    public readonly auraSpeedMult: number;
    /** Speed bonus received from a nearby War Drummer this frame (set by CombatSystem) */
    public auraBuffMult = 1;

    public x: number;
    public y: number;
    public hp: number;
    public maxHp: number;
    public damage: number;
    public baseSpeed: number;
    public speedBonusMult = 1;
    public attackCooldown = 0;
    public blockFxCooldown = 0;
    public slowTimer = 0;
    public slowFactor = 1;
    public alive = true;
    public laneY: number;

    // Flight & visual motion state
    public flyAge = 0;
    public readonly flyPhase: number;
    public enraged = false;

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
        isElite: boolean,
        isSummon = false,
        heat = 0
    ) {
        this.scene = scene;
        this.type = type;
        this.side = side;
        this.isElite = isElite;
        this.isSummon = isSummon;
        this.x = x;
        this.y = y;
        this.laneY = y;
        this.flyPhase = Math.random() * Phaser.Math.TAU;

        const cfg = ENEMY_CONFIGS[type];
        this.nameKey = cfg.nameKey;
        this.isFlying = Boolean(cfg.isFlying);
        this.isBoss = Boolean(cfg.isBoss);
        this.frontalReduction = cfg.frontalReduction ?? 0;
        this.frontalConeDeg = cfg.frontalConeDeg ?? 0;
        this.slowFloor = cfg.slowFloor ?? 0.35;

        const stats = scaledEnemyStats(type, waveNumber, isElite, isSummon, heat);
        this.turretDamageMult = cfg.turretDamageMult ?? 1;
        this.auraRadius = cfg.auraRadius ?? 0;
        this.auraSpeedMult = cfg.auraSpeedMult ?? 1;
        this.radius = stats.radius;
        this.color = cfg.color;
        this.wallDamageMult = cfg.wallDamageMult;
        this.attackRange = cfg.attackRange;
        this.attackInterval = cfg.attackInterval;
        this.maxHp = stats.maxHp;
        this.hp = this.maxHp;
        this.damage = stats.damage;
        this.baseSpeed = stats.speed;
        this.goldReward = stats.goldReward;
        this.xpReward = stats.xpReward;

        const depth = this.isFlying ? 37 : this.isBoss ? 33 : isElite ? 31 : 28;
        this.container = scene.add.container(x, y).setDepth(depth);
        this.bodyGfx = scene.add.graphics();
        this.chillRing = scene.add
            .circle(0, 0, this.radius + 5)
            .setStrokeStyle(2.5, PALETTE.frostBlue, 0.85)
            .setVisible(false);
        this.flashOverlay = scene.add.circle(0, 0, this.radius + 1, 0xffffff, 0);

        const barW = Math.max(24, this.radius * 2.1);
        this.hpBg = scene.add.rectangle(0, -this.radius - 9, barW, 4, PALETTE.slateDark, 0.25).setVisible(false);
        this.hpFill = scene.add
            .rectangle(-barW / 2, -this.radius - 9, barW, 4, PALETTE.enemyCoral, 1)
            .setOrigin(0, 0.5)
            .setVisible(false);

        this.container.add([this.chillRing, this.bodyGfx, this.flashOverlay, this.hpBg, this.hpFill]);
        this.drawShape();
    }

    /** Horizontal facing direction (-1 = left, +1 = right), pointing inward toward Citadel. */
    public getFaceDir(): -1 | 1 {
        return (-FRONTS[this.side].dir) as -1 | 1;
    }

    public setEnraged(enraged: boolean): void {
        if (this.enraged === enraged) return;
        this.enraged = enraged;
        this.speedBonusMult = enraged ? BALANCE.bossEnrageSpeedMult : 1;
        this.drawShape();
    }

    private drawShape(): void {
        const g = this.bodyGfx;
        const r = this.radius;
        const face = this.getFaceDir();
        g.clear();

        // Elite golden halo ring (non-boss elites)
        if (this.isElite && !this.isBoss) {
            g.lineStyle(2.5, PALETTE.enemyEliteRing, 0.95);
            g.strokeCircle(0, 0, r + 4);
        }

        if (this.type === 'kite') {
            // Airborne paper kite: softer offset shadow underneath + diamond body + thin tail string
            const sOx = PALETTE.shadowOffsetX + 2;
            const sOy = PALETTE.shadowOffsetY + 9; // airborne: shadow sits further below than ground units
            g.fillStyle(PALETTE.shadowColor, 0.11);
            g.fillPoints(
                [
                    new Phaser.Math.Vector2(face * (r + 3) + sOx, sOy),
                    new Phaser.Math.Vector2(sOx, -r * 0.85 + sOy),
                    new Phaser.Math.Vector2(-face * (r + 2) + sOx, sOy),
                    new Phaser.Math.Vector2(sOx, r * 0.85 + sOy),
                ],
                true
            );

            // Delicate trailing tail string behind kite
            g.lineStyle(1.6, PALETTE.slateMid, 0.65);
            g.beginPath();
            g.moveTo(-face * (r + 1), 0);
            g.lineTo(-face * (r + 10), 3);
            g.lineTo(-face * (r + 18), -2);
            g.strokePath();
            // Tiny paper bows on tail
            g.fillStyle(PALETTE.paperWhite, 0.9);
            g.fillCircle(-face * (r + 10), 3, 2.2);
            g.fillCircle(-face * (r + 18), -2, 2);

            // Kite diamond body
            const kitePts = [
                new Phaser.Math.Vector2(face * (r + 3), 0),
                new Phaser.Math.Vector2(0, -r * 0.85),
                new Phaser.Math.Vector2(-face * (r + 2), 0),
                new Phaser.Math.Vector2(0, r * 0.85),
            ];
            g.fillStyle(this.color, 1);
            g.fillPoints(kitePts, true);
            g.lineStyle(1.8, PALETTE.paperWhite, 0.9);
            g.strokePoints(kitePts, true, true);
            // Cross spars
            g.lineStyle(1.2, PALETTE.paperWhite, 0.55);
            g.lineBetween(-face * (r + 1), 0, face * (r + 2), 0);
            g.lineBetween(0, -r * 0.8, 0, r * 0.8);
            return;
        }

        if (this.type === 'mothership') {
            this.drawMothership(g, r, face);
            return;
        }

        if (this.type === 'siegeTower') {
            this.drawSiegeTower(g, r, face);
            return;
        }

        if (this.type === 'colossus') {
            // Layered Morandi Paper Colossus Boss
            g.fillStyle(PALETTE.shadowColor, PALETTE.shadowAlpha);
            g.fillRoundedRect(-r + PALETTE.shadowOffsetX + 1, -r + PALETTE.shadowOffsetY + 2, r * 2, r * 2, 12);

            // Outer heavy paper armor slab
            g.fillStyle(this.color, 1);
            g.fillRoundedRect(-r, -r, r * 2, r * 2, 12);
            g.lineStyle(this.enraged ? 3.5 : 2.5, this.enraged ? PALETTE.enemyCoral : PALETTE.slateDark, 0.95);
            g.strokeRoundedRect(-r, -r, r * 2, r * 2, 12);

            // Shoulder pauldron blocks
            g.fillStyle(PALETTE.slateDark, 1);
            g.fillRoundedRect(-r + 4, -r + 4, r * 2 - 8, 12, 4);
            g.fillRoundedRect(-r + 4, r - 16, r * 2 - 8, 12, 4);

            // Inner layered torso plate
            g.fillStyle(PALETTE.slateMid, 1);
            g.fillRoundedRect(-r * 0.56, -r * 0.44, r * 1.12, r * 0.88, 7);

            // Golden crest & directional visor
            g.fillStyle(PALETTE.goldMustard, 1);
            g.fillCircle(0, 0, 8);
            g.fillStyle(PALETTE.paperWhite, 0.9);
            g.fillRoundedRect(face > 0 ? 10 : -18, -7, 8, 14, 3);
            return;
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
        } else if (this.type === 'sapper') {
            g.fillPoints(Enemy.hexPoints(r, PALETTE.shadowOffsetX, PALETTE.shadowOffsetY), true);
        } else if (this.type === 'spear' || this.type === 'drummer') {
            g.fillCircle(PALETTE.shadowOffsetX, PALETTE.shadowOffsetY, r);
        } else {
            g.fillRoundedRect(-r + PALETTE.shadowOffsetX, -r + PALETTE.shadowOffsetY, r * 2, r * 2, 7);
        }

        // Main silhouette
        g.fillStyle(this.color, 1);
        if (this.type === 'infantry') {
            g.fillRoundedRect(-r, -r, r * 2, r * 2, 7);
            g.fillStyle(PALETTE.paperWhite, 0.35);
            g.fillRoundedRect(-r + 4, -r + 4, r * 2 - 8, r * 2 - 8, 4);
            // Short sword held on the facing side
            g.fillStyle(PALETTE.slateDark, 1);
            g.fillRoundedRect(face > 0 ? r - 2 : -r - 8, -r * 0.55, 10, 3.4, 1.4);
            g.fillRect(face > 0 ? r - 3 : -r + 1, -r * 0.55 - 2.5, 2, 8.4);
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
            // Two cart wheels along the bottom edge
            g.fillStyle(PALETTE.slateDark, 1);
            g.fillCircle(-r * 0.5, r * 0.85, 4.6);
            g.fillCircle(r * 0.5, r * 0.85, 4.6);
            g.fillStyle(PALETTE.paperWhite, 0.85);
            g.fillCircle(-r * 0.5, r * 0.85, 1.6);
            g.fillCircle(r * 0.5, r * 0.85, 1.6);
        } else if (this.type === 'sapper') {
            // Clay sapper: hexagon body + slate pickaxe held toward the wall
            g.fillPoints(Enemy.hexPoints(r, 0, 0), true);
            g.fillStyle(PALETTE.paperWhite, 0.4);
            g.fillCircle(-face * 3, -2, 3.2);
            g.lineStyle(2.6, PALETTE.slateDark, 1);
            g.lineBetween(face * (r - 4), r * 0.5, face * (r + 6), -r * 0.6);
            g.fillStyle(PALETTE.slateDark, 1);
            g.fillTriangle(face * (r + 1), -r * 0.95, face * (r + 11), -r * 0.45, face * (r + 4), -r * 0.2);
        } else if (this.type === 'drummer') {
            // Faint aura disc showing the drum's reach + round drum body with gold skin
            // (kept very faint: several drummers on screen must not turn into a wall of pink circles)
            g.fillStyle(PALETTE.enemyCoral, 0.025);
            g.fillCircle(0, 0, this.auraRadius);
            g.lineStyle(1, PALETTE.enemyCoral, 0.12);
            g.strokeCircle(0, 0, this.auraRadius);
            g.fillStyle(this.color, 1);
            g.fillCircle(0, 0, r);
            g.fillStyle(PALETTE.goldMustard, 1);
            g.fillCircle(0, 0, r * 0.62);
            g.lineStyle(2, PALETTE.slateDark, 0.8);
            g.strokeCircle(0, 0, r * 0.62);
            // Two drumsticks resting on the drum skin
            g.lineStyle(2.4, PALETTE.slateDark, 1);
            g.lineBetween(-r * 0.15, -r * 0.1, -r * 0.75, -r * 1.05);
            g.lineBetween(r * 0.15, -r * 0.1, r * 0.75, -r * 1.05);
            g.fillStyle(PALETTE.paperWhite, 1);
            g.fillCircle(-r * 0.15, -r * 0.1, 2.2);
            g.fillCircle(r * 0.15, -r * 0.1, 2.2);
        } else if (this.type === 'shield') {
            // Coral rounded square body
            g.fillRoundedRect(-r, -r, r * 2, r * 2, 7);
            g.fillStyle(PALETTE.paperWhite, 0.32);
            g.fillRoundedRect(-r + 4, -r + 4, r * 2 - 8, r * 2 - 8, 4);

            // Curved #2F3542 paper shield on the facing side + standard shadow (hidden when shattered)
            if (!this.shieldBroken) {
                const arcCenter = face * 2;
                const arcR = r + 5;
                const startAng = face > 0 ? -1.05 : Math.PI - 1.05;
                const endAng = face > 0 ? 1.05 : Math.PI + 1.05;

                g.lineStyle(6.5, PALETTE.shadowColor, PALETTE.shadowAlpha);
                g.beginPath();
                g.arc(arcCenter + PALETTE.shadowOffsetX, PALETTE.shadowOffsetY, arcR, startAng, endAng, false);
                g.strokePath();

                g.lineStyle(6, PALETTE.slateDark, 1);
                g.beginPath();
                g.arc(arcCenter, 0, arcR, startAng, endAng, false);
                g.strokePath();

                g.lineStyle(1.8, PALETTE.slateMid, 0.9);
                g.beginPath();
                g.arc(arcCenter, 0, arcR - 1.5, startAng + 0.12, endAng - 0.12, false);
                g.strokePath();
            }
        } else {
            // Spear thrower: round body with a long spear across it, tip pointing inward
            g.fillCircle(0, 0, r);
            g.fillStyle(PALETTE.paperWhite, 0.35);
            g.fillCircle(-face * 3, 3, r * 0.42);
            g.fillStyle(PALETTE.slateDark, 1);
            g.fillRoundedRect(-r - 4, -1.6, r * 2 + 8, 3.2, 1.4);
            const tipX = face * (r + 4);
            g.fillTriangle(tipX, -4.5, tipX, 4.5, tipX + face * 9, 0);
        }
    }

    /** Flat-sided hexagon (points left/right) used for the sapper silhouette and its shadow. */
    private static hexPoints(r: number, ox: number, oy: number): Phaser.Math.Vector2[] {
        const pts: Phaser.Math.Vector2[] = [];
        for (let i = 0; i < 6; i++) {
            const a = (Math.PI / 3) * i;
            pts.push(new Phaser.Math.Vector2(ox + Math.cos(a) * r * 1.05, oy + Math.sin(a) * r * 0.95));
        }
        return pts;
    }

    /** Flying Boss: wide layered kite hull with paper sails and a gold core. */
    private drawMothership(g: Phaser.GameObjects.Graphics, r: number, face: number): void {
        const hull = (ox: number, oy: number) => [
            new Phaser.Math.Vector2(face * (r + 6) + ox, oy),
            new Phaser.Math.Vector2(face * r * 0.2 + ox, -r * 0.95 + oy),
            new Phaser.Math.Vector2(-face * (r + 4) + ox, -r * 0.35 + oy),
            new Phaser.Math.Vector2(-face * (r + 4) + ox, r * 0.35 + oy),
            new Phaser.Math.Vector2(face * r * 0.2 + ox, r * 0.95 + oy),
        ];
        g.fillStyle(PALETTE.shadowColor, 0.11);
        g.fillPoints(hull(PALETTE.shadowOffsetX + 3, PALETTE.shadowOffsetY + 8), true);
        g.fillStyle(this.color, 1);
        g.fillPoints(hull(0, 0), true);
        g.lineStyle(this.enraged ? 3.5 : 2.2, this.enraged ? PALETTE.enemyHeavy : PALETTE.paperWhite, 0.95);
        g.strokePoints(hull(0, 0), true, true);
        // Paper sails
        g.fillStyle(PALETTE.paperWhite, 0.75);
        g.fillTriangle(-face * 4, -r * 0.7, -face * (r * 0.75), -r * 0.2, -face * 4, -r * 0.1);
        g.fillTriangle(-face * 4, r * 0.7, -face * (r * 0.75), r * 0.2, -face * 4, r * 0.1);
        // Spars + gold core
        g.lineStyle(1.4, PALETTE.paperWhite, 0.6);
        g.lineBetween(-face * (r + 2), 0, face * (r + 4), 0);
        g.fillStyle(PALETTE.goldMustard, 1);
        g.fillCircle(face * 6, 0, 7);
    }

    /** Ground Boss: tall slate tower on a wooden base with a mortar mouth facing the wall. */
    private drawSiegeTower(g: Phaser.GameObjects.Graphics, r: number, face: number): void {
        g.fillStyle(PALETTE.shadowColor, PALETTE.shadowAlpha);
        g.fillRoundedRect(-r * 0.8 + PALETTE.shadowOffsetX, -r + PALETTE.shadowOffsetY, r * 1.6, r * 2, 8);
        // Wooden base
        g.fillStyle(PALETTE.mortarClay, 1);
        g.fillRoundedRect(-r, r * 0.45, r * 2, r * 0.55, 5);
        // Tower body
        g.fillStyle(this.color, 1);
        g.fillRoundedRect(-r * 0.8, -r, r * 1.6, r * 1.6, 8);
        g.lineStyle(this.enraged ? 3.5 : 2.5, this.enraged ? PALETTE.enemyCoral : PALETTE.slateDark, 0.95);
        g.strokeRoundedRect(-r * 0.8, -r, r * 1.6, r * 1.6, 8);
        // Battlement teeth
        g.fillStyle(PALETTE.slateDark, 1);
        for (let i = -1; i <= 1; i++) {
            g.fillRoundedRect(i * r * 0.5 - 5, -r - 6, 10, 9, 2);
        }
        // Wheels
        g.fillStyle(PALETTE.slateDark, 1);
        g.fillCircle(-r * 0.6, r * 0.95, 6);
        g.fillCircle(r * 0.6, r * 0.95, 6);
        // Mortar mouth toward the wall
        g.fillStyle(PALETTE.slateDark, 1);
        g.fillRoundedRect(face > 0 ? r * 0.55 : -r * 0.55 - 14, -r * 0.45, 14, 12, 4);
        g.fillStyle(PALETTE.goldMustard, 1);
        g.fillCircle(0, -r * 0.2, 6);
    }

    public get isSlowed(): boolean {
        return this.slowTimer > 0;
    }

    public shatterShield(): boolean {
        if (this.shieldBroken || this.frontalReduction <= 0) return false;
        this.shieldBroken = true;
        this.frontalReduction = 0;
        this.drawShape();
        return true;
    }

    public applySlow(factor: number, duration: number): void {
        const effectiveFactor = Math.max(this.slowFloor, factor);
        this.slowFactor = Math.min(this.slowFactor, effectiveFactor);
        this.slowTimer = Math.max(this.slowTimer, duration);
        this.chillRing.setVisible(true);
    }

    public updateTimers(dt: number): void {
        this.flyAge += dt;
        if (this.attackCooldown > 0) {
            this.attackCooldown = Math.max(0, this.attackCooldown - dt);
        }
        if (this.blockFxCooldown > 0) {
            this.blockFxCooldown = Math.max(0, this.blockFxCooldown - dt);
        }
        if (this.slowTimer > 0) {
            this.slowTimer -= dt;
            if (this.slowTimer <= 0) {
                this.slowTimer = 0;
                this.slowFactor = 1;
                this.chillRing.setVisible(false);
            }
        }
        if (this.isFlying) {
            this.bodyGfx.y = Math.sin(this.flyAge * 5.2 + this.flyPhase) * 3;
        }
    }

    public getCurrentSpeed(): number {
        return this.baseSpeed * this.speedBonusMult * this.auraBuffMult * this.slowFactor;
    }

    public takeDamage(amount: number): boolean {
        if (!this.alive) return false;
        this.hp -= amount;

        // Restart the hit feedback instead of stacking tweens: with fast attacks, overlapping yoyo tweens
        // each start from a mid-squash scale and can leave the enemy permanently stretched.
        this.scene.tweens.killTweensOf(this.flashOverlay);
        this.scene.tweens.killTweensOf(this.container);
        this.container.setScale(1);
        this.flashOverlay.setAlpha(0.7);
        this.scene.tweens.add({ targets: this.flashOverlay, alpha: 0, duration: 70 });
        this.scene.tweens.add({
            targets: this.container,
            scaleX: this.isBoss ? 1.05 : 1.15,
            scaleY: this.isBoss ? 0.96 : 0.87,
            duration: 55,
            yoyo: true,
        });

        // Boss displays HP via top DOM Boss bar; non-bosses show floating micro HP bar
        if (!this.isBoss) {
            const ratio = Math.max(0, this.hp / this.maxHp);
            this.hpBg.setVisible(true);
            this.hpFill.setVisible(true);
            this.hpFill.setScale(ratio, 1);
        }

        if (this.hp <= 0) {
            this.hp = 0;
            this.alive = false;
            return true;
        }
        return false;
    }

    /** Small shove along (dx, dy) from a heavy hit. Bosses don't budge; elites move half as far. */
    public knockback(dx: number, dy: number): void {
        if (this.isBoss || !this.alive) return;
        const k = this.isElite ? 0.5 : 1;
        this.x = Phaser.Math.Clamp(this.x + dx * k, 10, 1270);
        this.y = Phaser.Math.Clamp(this.y + dy * k, MAP.playTopY + 16, MAP.playBottomY - 12);
        this.container.setPosition(this.x, this.y);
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
        this.scene.tweens.killTweensOf(this.flashOverlay);
        this.scene.tweens.killTweensOf(this.container);
        this.container.destroy();
    }
}
